"""
Bulk operations router:
  - POST /bulk/import  — CSV upload of catalogue items
  - POST /bulk/return  — Return multiple loans in one action
  - GET  /bulk/export  — CSV download of all currently open loans
"""
import csv
import io
from datetime import datetime, timezone
from typing import Optional
from uuid import UUID

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.auth import require_librarian
from app.database import get_db
from app.models import (
    CatalogueItem,
    EventType,
    Loan,
    LoanEvent,
    LoanStatus,
    User,
)
from app.schemas import BulkImportRowResult, BulkReturnRequest, BulkReturnResult

router = APIRouter(prefix="/bulk", tags=["bulk"])

REQUIRED_CSV_COLUMNS = {"title", "category", "code"}


# ── CSV Import ────────────────────────────────────────────────────────────────

@router.post("/import", response_model=list[BulkImportRowResult])
async def bulk_import(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    """
    Import catalogue items from a CSV file.
    Required columns: title, category, code
    Returns a per-row report. Valid rows are still imported even if others fail.
    """
    content = await file.read()
    try:
        text = content.decode("utf-8-sig")  # Handle BOM from Excel exports
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be UTF-8 encoded")

    reader = csv.DictReader(io.StringIO(text))
    if not reader.fieldnames:
        raise HTTPException(status_code=400, detail="CSV file is empty or has no header row")

    columns = {c.strip().lower() for c in reader.fieldnames}
    missing = REQUIRED_CSV_COLUMNS - columns
    if missing:
        raise HTTPException(
            status_code=400,
            detail=f"CSV is missing required columns: {', '.join(sorted(missing))}",
        )

    results = []
    for row_num, row in enumerate(reader, start=2):  # 1-indexed, row 1 is header
        title = (row.get("title") or "").strip()
        category = (row.get("category") or "").strip()
        code = (row.get("code") or "").strip()

        # Validate
        if not title:
            results.append(BulkImportRowResult(row=row_num, success=False, code=code, message="Missing title"))
            continue
        if not category:
            results.append(BulkImportRowResult(row=row_num, success=False, code=code, message="Missing category"))
            continue
        if not code:
            results.append(BulkImportRowResult(row=row_num, success=False, code=code, message="Missing code"))
            continue

        existing = db.query(CatalogueItem).filter(CatalogueItem.code == code).first()
        if existing:
            results.append(BulkImportRowResult(
                row=row_num, success=False, code=code,
                message=f"Item code '{code}' already exists"
            ))
            continue

        # Import
        item = CatalogueItem(title=title, category=category, code=code, created_by_id=librarian.id)
        db.add(item)
        results.append(BulkImportRowResult(row=row_num, success=True, code=code, message="Imported successfully"))

    db.commit()
    return results


# ── Bulk Return ───────────────────────────────────────────────────────────────

@router.post("/return", response_model=list[BulkReturnResult])
def bulk_return(
    payload: BulkReturnRequest,
    db: Session = Depends(get_db),
    librarian: User = Depends(require_librarian),
):
    """
    Process returns for multiple loans at once.
    Returns a per-loan report — successes and rejections (e.g. already returned).
    """
    results = []
    now = datetime.now(timezone.utc)

    for loan_id in payload.loan_ids:
        loan = db.query(Loan).filter(Loan.id == loan_id).first()
        if not loan:
            results.append(BulkReturnResult(loan_id=loan_id, success=False, message="Loan not found"))
            continue

        if loan.status != LoanStatus.issued:
            results.append(BulkReturnResult(
                loan_id=loan_id,
                success=False,
                message=f"Cannot return — loan is currently '{loan.effective_status}'",
            ))
            continue

        loan.status = LoanStatus.returned
        loan.returned_at = now
        event = LoanEvent(
            loan_id=loan.id,
            event_type=EventType.returned,
            actor_id=librarian.id,
            note=payload.note,
        )
        db.add(event)
        results.append(BulkReturnResult(loan_id=loan_id, success=True, message="Returned successfully"))

    db.commit()
    return results


# ── CSV Export ────────────────────────────────────────────────────────────────

@router.get("/export")
def export_open_loans(
    db: Session = Depends(get_db),
    _: User = Depends(require_librarian),
):
    """Download all currently open (issued) loans as a CSV file."""
    open_loans = (
        db.query(Loan)
        .filter(Loan.status == LoanStatus.issued)
        .order_by(Loan.due_date.asc())
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["item_title", "item_code", "category", "borrower_name", "borrower_email", "issued_at", "due_date", "overdue"])

    now = datetime.now(timezone.utc)
    for loan in open_loans:
        is_overdue = loan.due_date and loan.due_date.replace(tzinfo=timezone.utc) < now
        writer.writerow([
            loan.item.title,
            loan.item.code,
            loan.item.category,
            loan.borrower.full_name,
            loan.borrower.email,
            loan.issued_at.isoformat() if loan.issued_at else "",
            loan.due_date.isoformat() if loan.due_date else "",
            "Yes" if is_overdue else "No",
        ])

    output.seek(0)
    filename = f"open_loans_{datetime.now(timezone.utc).strftime('%Y%m%d_%H%M')}.csv"
    return StreamingResponse(
        io.BytesIO(output.getvalue().encode("utf-8")),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
