from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.auth import get_current_user, require_librarian
from app.database import get_db
from app.models import CatalogueItem, Custodian, Loan, LoanStatus, User
from app.schemas import (
    CatalogueItemCreate,
    CatalogueItemOut,
    CatalogueItemUpdate,
    CustodianAssign,
    CustodianOut,
)

router = APIRouter(prefix="/catalogue", tags=["catalogue"])


def _open_loan_status(item: CatalogueItem) -> Optional[str]:
    """Return the effective status of any open loan on this item, or None."""
    for loan in item.loans:
        if loan.status in (LoanStatus.requested, LoanStatus.issued):
            return loan.effective_status
    return None


def _item_to_out(item: CatalogueItem) -> CatalogueItemOut:
    out = CatalogueItemOut.model_validate(item)
    out.open_loan = _open_loan_status(item)
    return out


# ── List / Get ────────────────────────────────────────────────────────────────

@router.get("", response_model=list[CatalogueItemOut])
def list_items(
    search: Optional[str] = Query(None),
    category: Optional[str] = Query(None),
    include_archived: bool = Query(False),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    q = db.query(CatalogueItem)
    if not include_archived:
        q = q.filter(CatalogueItem.archived == False)  # noqa: E712
    if search:
        q = q.filter(CatalogueItem.title.ilike(f"%{search}%"))
    if category:
        q = q.filter(CatalogueItem.category == category)
    items = q.order_by(CatalogueItem.title).all()
    return [_item_to_out(i) for i in items]


@router.get("/{item_id}", response_model=CatalogueItemOut)
def get_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return _item_to_out(item)


# ── Create / Edit (librarian only) ────────────────────────────────────────────

@router.post("", response_model=CatalogueItemOut, status_code=201)
def create_item(
    payload: CatalogueItemCreate,
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    if db.query(CatalogueItem).filter(CatalogueItem.code == payload.code).first():
        raise HTTPException(status_code=409, detail=f"Item code '{payload.code}' already exists")

    item = CatalogueItem(
        title=payload.title,
        category=payload.category,
        code=payload.code,
        created_by_id=librarian.id,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _item_to_out(item)


@router.put("/{item_id}", response_model=CatalogueItemOut)
def update_item(
    item_id: UUID,
    payload: CatalogueItemUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_librarian),
):
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    if payload.title is not None:
        item.title = payload.title
    if payload.category is not None:
        item.category = payload.category
    if payload.code is not None:
        existing = db.query(CatalogueItem).filter(
            CatalogueItem.code == payload.code,
            CatalogueItem.id != item_id,
        ).first()
        if existing:
            raise HTTPException(status_code=409, detail=f"Item code '{payload.code}' already in use")
        item.code = payload.code

    db.commit()
    db.refresh(item)
    return _item_to_out(item)


# ── Archive / Restore (librarian only) ───────────────────────────────────────

@router.post("/{item_id}/archive", response_model=CatalogueItemOut)
def archive_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_librarian),
):
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if item.archived:
        raise HTTPException(status_code=409, detail="Item is already archived")
    item.archived = True
    db.commit()
    db.refresh(item)
    return _item_to_out(item)


@router.post("/{item_id}/restore", response_model=CatalogueItemOut)
def restore_item(
    item_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_librarian),
):
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    if not item.archived:
        raise HTTPException(status_code=409, detail="Item is not archived")
    item.archived = False
    db.commit()
    db.refresh(item)
    return _item_to_out(item)


# ── Custodians ────────────────────────────────────────────────────────────────

@router.get("/{item_id}/custodians", response_model=list[CustodianOut])
def get_custodians(
    item_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")
    return [
        CustodianOut(
            item_id=c.item_id,
            librarian_id=c.librarian_id,
            librarian_name=c.librarian.full_name,
            librarian_email=c.librarian.email,
            assigned_at=c.assigned_at,
        )
        for c in item.custodians
    ]


@router.post("/{item_id}/custodians", response_model=CustodianOut, status_code=201)
def assign_custodian(
    item_id: UUID,
    payload: CustodianAssign,
    db: Session = Depends(get_db),
    _: User = Depends(require_librarian),
):
    item = db.query(CatalogueItem).filter(CatalogueItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Item not found")

    librarian = db.query(User).filter(User.id == payload.librarian_id).first()
    if not librarian or librarian.role.value != "librarian":
        raise HTTPException(status_code=400, detail="Target user must be a librarian")

    existing = db.query(Custodian).filter(
        Custodian.item_id == item_id,
        Custodian.librarian_id == payload.librarian_id,
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="Already a custodian for this item")

    custodian = Custodian(item_id=item_id, librarian_id=payload.librarian_id)
    db.add(custodian)
    db.commit()
    db.refresh(custodian)
    return CustodianOut(
        item_id=custodian.item_id,
        librarian_id=custodian.librarian_id,
        librarian_name=librarian.full_name,
        librarian_email=librarian.email,
        assigned_at=custodian.assigned_at,
    )


@router.delete("/{item_id}/custodians/{librarian_id}", status_code=204)
def remove_custodian(
    item_id: UUID,
    librarian_id: UUID,
    db: Session = Depends(get_db),
    _: User = Depends(require_librarian),
):
    custodian = db.query(Custodian).filter(
        Custodian.item_id == item_id,
        Custodian.librarian_id == librarian_id,
    ).first()
    if not custodian:
        raise HTTPException(status_code=404, detail="Custodian assignment not found")
    db.delete(custodian)
    db.commit()
