"""
Custodians router — librarian's personal view of items they are responsible for.
Assignment/removal is handled in /catalogue/{item_id}/custodians.
"""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import require_librarian
from app.database import get_db
from app.models import Custodian, LoanStatus, Loan, User
from app.schemas import CatalogueItemOut

router = APIRouter(prefix="/custodians", tags=["custodians"])


@router.get("/mine", response_model=list[CatalogueItemOut])
def my_items(
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    """Return all catalogue items this librarian is a custodian for."""
    custodianships = (
        db.query(Custodian)
        .filter(Custodian.librarian_id == librarian.id)
        .all()
    )

    results = []
    for c in custodianships:
        item = c.item
        open_loan = None
        for loan in item.loans:
            if loan.status in (LoanStatus.requested, LoanStatus.issued):
                open_loan = loan.effective_status
                break

        out = CatalogueItemOut(
            id=item.id,
            title=item.title,
            category=item.category,
            code=item.code,
            archived=item.archived,
            created_by_id=item.created_by_id,
            created_at=item.created_at,
            updated_at=item.updated_at,
            open_loan=open_loan,
        )
        results.append(out)

    return sorted(results, key=lambda i: i.title)
