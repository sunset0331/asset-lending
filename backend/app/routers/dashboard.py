"""
Dashboard router — headline stats, breakdowns, weekly chart.
All queries run on the server; no data is returned to the browser for client-side filtering.
"""
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.auth import require_librarian
from app.database import get_db
from app.models import (
    CatalogueItem,
    Custodian,
    Loan,
    LoanStatus,
    User,
)
from app.schemas import (
    CustodianStat,
    DashboardOut,
    StatusBreakdown,
    WeeklyReturn,
)

router = APIRouter(prefix="/dashboard", tags=["dashboard"])


@router.get("", response_model=DashboardOut)
def get_dashboard(db: Session = Depends(get_db), _: User = Depends(require_librarian)):
    now = datetime.now(timezone.utc)
    week_start = now - timedelta(days=now.weekday())  # Monday of current week

    # ── Headline numbers ──────────────────────────────────────────────────────
    items_out = db.query(Loan).filter(Loan.status == LoanStatus.issued).count()

    items_overdue = db.query(Loan).filter(
        Loan.status == LoanStatus.issued,
        Loan.due_date < now,
    ).count()

    returned_this_week = db.query(Loan).filter(
        Loan.status == LoanStatus.returned,
        Loan.returned_at >= week_start,
    ).count()

    total_catalogue = db.query(CatalogueItem).filter(CatalogueItem.archived == False).count()  # noqa

    # ── Status breakdown ──────────────────────────────────────────────────────
    requested_count = db.query(Loan).filter(Loan.status == LoanStatus.requested).count()
    issued_count = db.query(Loan).filter(
        Loan.status == LoanStatus.issued,
        Loan.due_date >= now,
    ).count()
    returned_count = db.query(Loan).filter(Loan.status == LoanStatus.returned).count()
    lost_count = db.query(Loan).filter(Loan.status == LoanStatus.lost).count()

    status_breakdown = StatusBreakdown(
        requested=requested_count,
        issued=issued_count,
        overdue=items_overdue,
        returned=returned_count,
        lost=lost_count,
    )

    # ── Custodian stats ───────────────────────────────────────────────────────
    librarians = db.query(User).filter(User.role == "librarian").all()
    custodian_stats = []
    for lib in librarians:
        items_count = db.query(Custodian).filter(Custodian.librarian_id == lib.id).count()
        if items_count == 0:
            continue
        item_ids = [
            c.item_id
            for c in db.query(Custodian).filter(Custodian.librarian_id == lib.id).all()
        ]
        open_loans = db.query(Loan).filter(
            Loan.item_id.in_(item_ids),
            Loan.status.in_([LoanStatus.requested, LoanStatus.issued]),
        ).count()
        overdue_loans = db.query(Loan).filter(
            Loan.item_id.in_(item_ids),
            Loan.status == LoanStatus.issued,
            Loan.due_date < now,
        ).count()
        custodian_stats.append(
            CustodianStat(
                librarian_id=lib.id,
                librarian_name=lib.full_name,
                items_count=items_count,
                open_loans=open_loans,
                overdue_loans=overdue_loans,
            )
        )

    # ── Weekly returns chart (last 8 weeks) ───────────────────────────────────
    weekly_returns = []
    for i in range(7, -1, -1):
        wk_start = (now - timedelta(weeks=i)).replace(
            hour=0, minute=0, second=0, microsecond=0
        ) - timedelta(days=((now - timedelta(weeks=i)).weekday()))
        wk_end = wk_start + timedelta(days=7)
        count = db.query(Loan).filter(
            Loan.status == LoanStatus.returned,
            Loan.returned_at >= wk_start,
            Loan.returned_at < wk_end,
        ).count()
        weekly_returns.append(WeeklyReturn(week_start=wk_start.date().isoformat(), count=count))

    return DashboardOut(
        items_out=items_out,
        items_overdue=items_overdue,
        returned_this_week=returned_this_week,
        total_catalogue=total_catalogue,
        status_breakdown=status_breakdown,
        custodian_stats=custodian_stats,
        weekly_returns=weekly_returns,
    )
