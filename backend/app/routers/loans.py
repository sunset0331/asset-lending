"""
Loans router — full lifecycle with server-enforced state machine.

State machine:
  requested → issued       (librarian only)
  issued    → returned     (librarian only)
  issued    → lost         (librarian only)
  Any other transition → 409 with an explanation message.

Overdue is computed on read from: status=issued AND due_date < now().
It is never stored as a status field.

While any loan for an item is in status requested or issued (including overdue),
the server refuses to issue that item on a different loan.
"""
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_librarian
from app.database import get_db
from app.models import (
    CatalogueItem,
    EventType,
    Loan,
    LoanEvent,
    LoanStatus,
    User,
    UserRole,
)
from app.schemas import (
    LoanCreate,
    LoanEventOut,
    LoanIssue,
    LoanLost,
    LoanOut,
    LoanReturn,
    PaginatedLoans,
)

router = APIRouter(prefix="/loans", tags=["loans"])

OPEN_STATUSES = (LoanStatus.requested, LoanStatus.issued)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _loan_to_out(loan: Loan) -> LoanOut:
    issued_by_name = loan.issued_by.full_name if loan.issued_by else None
    events = [
        LoanEventOut(
            id=e.id,
            event_type=e.event_type,
            actor_id=e.actor_id,
            actor_name=e.actor.full_name,
            note=e.note,
            created_at=e.created_at,
        )
        for e in loan.events
    ]
    return LoanOut(
        id=loan.id,
        item_id=loan.item_id,
        item_title=loan.item.title,
        item_code=loan.item.code,
        borrower_id=loan.borrower_id,
        borrower_name=loan.borrower.full_name,
        borrower_email=loan.borrower.email,
        issued_by_id=loan.issued_by_id,
        issued_by_name=issued_by_name,
        status=loan.effective_status,
        requested_at=loan.requested_at,
        issued_at=loan.issued_at,
        due_date=loan.due_date,
        returned_at=loan.returned_at,
        events=events,
    )


def _record_event(db: Session, loan: Loan, event_type: EventType, actor: User, note: Optional[str] = None):
    event = LoanEvent(
        loan_id=loan.id,
        event_type=event_type,
        actor_id=actor.id,
        note=note,
    )
    db.add(event)


def _has_open_loan(db: Session, item_id: UUID, exclude_loan_id: Optional[UUID] = None) -> bool:
    """True if the item has any open (requested or issued) loan."""
    q = db.query(Loan).filter(
        Loan.item_id == item_id,
        Loan.status.in_(OPEN_STATUSES),
    )
    if exclude_loan_id:
        q = q.filter(Loan.id != exclude_loan_id)
    return q.first() is not None


# ── List (server-side filter/search/sort/paginate) ────────────────────────────

@router.get("", response_model=PaginatedLoans)
def list_loans(
    search: Optional[str] = Query(None, description="Search item title or borrower name"),
    loan_status: Optional[str] = Query(None, alias="status"),
    item_id: Optional[UUID] = Query(None),
    borrower_id: Optional[UUID] = Query(None),
    sort_by: str = Query("requested_at", regex="^(requested_at|due_date|status)$"),
    sort_dir: str = Query("desc", regex="^(asc|desc)$"),
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = db.query(Loan)

    # Members can only see their own loans
    if current_user.role == UserRole.member:
        q = q.filter(Loan.borrower_id == current_user.id)

    # Search — joins are handled lazily via relationship columns
    if search:
        q = q.join(CatalogueItem, Loan.item_id == CatalogueItem.id).join(
            User, Loan.borrower_id == User.id
        ).filter(
            or_(
                CatalogueItem.title.ilike(f"%{search}%"),
                User.full_name.ilike(f"%{search}%"),
            )
        )

    if item_id:
        q = q.filter(Loan.item_id == item_id)
    if borrower_id:
        q = q.filter(Loan.borrower_id == borrower_id)

    # Status filter — 'overdue' is special: filter issued + past due
    if loan_status:
        if loan_status == "overdue":
            q = q.filter(
                Loan.status == LoanStatus.issued,
                Loan.due_date < datetime.now(timezone.utc),
            )
        elif loan_status in ("requested", "issued", "returned", "lost"):
            q = q.filter(Loan.status == LoanStatus(loan_status))

    # Sorting
    sort_col = getattr(Loan, sort_by)
    q = q.order_by(sort_col.desc() if sort_dir == "desc" else sort_col.asc())

    total = q.count()
    loans = q.offset((page - 1) * page_size).limit(page_size).all()

    return PaginatedLoans(
        total=total,
        page=page,
        page_size=page_size,
        items=[_loan_to_out(l) for l in loans],
    )


# ── Get single loan with full timeline ───────────────────────────────────────

@router.get("/{loan_id}", response_model=LoanOut)
def get_loan(
    loan_id: UUID,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")
    if current_user.role == UserRole.member and loan.borrower_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only view your own loans")
    return _loan_to_out(loan)


# ── Create loan ───────────────────────────────────────────────────────────────

@router.post("", response_model=LoanOut, status_code=201)
def create_loan(
    payload: LoanCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Members create a loan for themselves (request).
    Librarians can create a loan for any borrower.
    """
    item = db.query(CatalogueItem).filter(CatalogueItem.id == payload.item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Catalogue item not found")
    if item.archived:
        raise HTTPException(status_code=409, detail="Cannot request an archived item")

    # Determine borrower
    if current_user.role == UserRole.member:
        borrower_id = current_user.id
    else:
        borrower_id = payload.borrower_id or current_user.id

    # Check for open loans on this item
    if _has_open_loan(db, payload.item_id):
        raise HTTPException(
            status_code=409,
            detail="This item already has an open loan (requested or issued). It cannot be requested again until the current loan is closed.",
        )

    loan = Loan(item_id=payload.item_id, borrower_id=borrower_id, status=LoanStatus.requested)
    db.add(loan)
    db.flush()  # get loan.id before recording event

    _record_event(db, loan, EventType.requested, current_user)
    db.commit()
    db.refresh(loan)
    return _loan_to_out(loan)


# ── Issue ─────────────────────────────────────────────────────────────────────

@router.post("/{loan_id}/issue", response_model=LoanOut)
def issue_loan(
    loan_id: UUID,
    payload: LoanIssue,
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")

    if loan.status != LoanStatus.requested:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot issue a loan that is currently '{loan.effective_status}'. Only 'requested' loans can be issued.",
        )

    # Double-check no other open loan on this item
    if _has_open_loan(db, loan.item_id, exclude_loan_id=loan_id):
        raise HTTPException(
            status_code=409,
            detail="Another open loan exists for this item. It must be closed before issuing.",
        )

    now = datetime.now(timezone.utc)
    loan.status = LoanStatus.issued
    loan.issued_at = now
    loan.issued_by_id = librarian.id
    loan.due_date = payload.due_date

    _record_event(db, loan, EventType.issued, librarian, note=payload.note)
    db.commit()
    db.refresh(loan)
    return _loan_to_out(loan)


# ── Return ────────────────────────────────────────────────────────────────────

@router.post("/{loan_id}/return", response_model=LoanOut)
def return_loan(
    loan_id: UUID,
    payload: LoanReturn,
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")

    if loan.status != LoanStatus.issued:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot return a loan that is currently '{loan.effective_status}'. Only 'issued' (or overdue) loans can be returned.",
        )

    loan.status = LoanStatus.returned
    loan.returned_at = datetime.now(timezone.utc)

    _record_event(db, loan, EventType.returned, librarian, note=payload.note)
    db.commit()
    db.refresh(loan)
    return _loan_to_out(loan)


# ── Mark Lost ─────────────────────────────────────────────────────────────────

@router.post("/{loan_id}/lost", response_model=LoanOut)
def mark_lost(
    loan_id: UUID,
    payload: LoanLost,
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")

    if loan.status != LoanStatus.issued:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot mark as lost a loan that is currently '{loan.effective_status}'. Only 'issued' (or overdue) loans can be marked lost.",
        )

    loan.status = LoanStatus.lost

    _record_event(db, loan, EventType.lost, librarian, note=payload.note)
    db.commit()
    db.refresh(loan)
    return _loan_to_out(loan)


# ── Get all loans for an item ─────────────────────────────────────────────────

@router.get("/by-item/{item_id}", response_model=list[LoanOut])
def loans_for_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    """Returns every loan ever made against a catalogue item."""
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return [_loan_to_out(l) for l in item.loans]
