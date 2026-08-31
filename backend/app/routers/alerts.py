"""
Overdue alerts router.

An alert appears for every loan that is:
  - status = issued
  - due_date < now
  - no AlertDismissal record for that loan_id

A librarian can dismiss an alert. If the same item later gets a new loan
that also becomes overdue, there will be no dismissal for the NEW loan_id,
so the alert reappears automatically — no extra logic needed.
"""
from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.auth import require_librarian
from app.database import get_db
from app.models import AlertDismissal, Loan, LoanStatus, User
from app.schemas import AlertOut

router = APIRouter(prefix="/alerts", tags=["alerts"])


@router.get("", response_model=list[AlertOut])
def list_alerts(db: Session = Depends(get_db), _: User = Depends(require_librarian)):
    """Return all overdue loans that have not been dismissed."""
    now = datetime.now(timezone.utc)

    # Overdue loans = issued + past due date
    overdue_loans = (
        db.query(Loan)
        .filter(Loan.status == LoanStatus.issued, Loan.due_date < now)
        .all()
    )

    # Filter out dismissed ones
    dismissed_loan_ids = {
        d.loan_id
        for d in db.query(AlertDismissal).all()
    }

    alerts = []
    for loan in overdue_loans:
        if loan.id not in dismissed_loan_ids:
            delta = now - loan.due_date.replace(tzinfo=timezone.utc)
            alerts.append(
                AlertOut(
                    loan_id=loan.id,
                    item_id=loan.item_id,
                    item_title=loan.item.title,
                    item_code=loan.item.code,
                    borrower_id=loan.borrower_id,
                    borrower_name=loan.borrower.full_name,
                    due_date=loan.due_date,
                    days_overdue=delta.days,
                )
            )

    return sorted(alerts, key=lambda a: a.days_overdue, reverse=True)


@router.get("/count", response_model=dict)
def alert_count(db: Session = Depends(get_db), _: User = Depends(require_librarian)):
    """Fast endpoint for the nav badge — returns just the count."""
    now = datetime.now(timezone.utc)
    overdue_ids = {
        l.id
        for l in db.query(Loan)
        .filter(Loan.status == LoanStatus.issued, Loan.due_date < now)
        .all()
    }
    dismissed_ids = {d.loan_id for d in db.query(AlertDismissal).all()}
    count = len(overdue_ids - dismissed_ids)
    return {"count": count}


@router.post("/{loan_id}/dismiss", status_code=204)
def dismiss_alert(
    loan_id: UUID,
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    """Dismiss the overdue alert for a specific loan."""
    loan = db.query(Loan).filter(Loan.id == loan_id).first()
    if not loan:
        raise HTTPException(status_code=404, detail="Loan not found")

    existing = db.query(AlertDismissal).filter(AlertDismissal.loan_id == loan_id).first()
    if existing:
        return  # Already dismissed — idempotent

    dismissal = AlertDismissal(loan_id=loan_id, dismissed_by_id=librarian.id)
    db.add(dismissal)
    db.commit()
