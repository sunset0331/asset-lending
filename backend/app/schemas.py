"""
Pydantic request/response schemas for the API.
"""
from datetime import datetime
from typing import Optional
from uuid import UUID

from pydantic import BaseModel, EmailStr

from app.models import EventType, LoanStatus, UserRole


# ── Auth ──────────────────────────────────────────────────────────────────────

class SignUpRequest(BaseModel):
    email: EmailStr
    password: str
    full_name: str
    role: UserRole = UserRole.member


class SignInRequest(BaseModel):
    email: EmailStr
    password: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: UUID
    email: str
    full_name: str
    role: UserRole
    created_at: datetime

    class Config:
        from_attributes = True


# ── Catalogue ─────────────────────────────────────────────────────────────────

class CatalogueItemCreate(BaseModel):
    title: str
    category: str
    code: str


class CatalogueItemUpdate(BaseModel):
    title: Optional[str] = None
    category: Optional[str] = None
    code: Optional[str] = None


class CatalogueItemOut(BaseModel):
    id: UUID
    title: str
    category: str
    code: str
    archived: bool
    created_by_id: UUID
    created_at: datetime
    updated_at: datetime
    open_loan: Optional[str] = None  # effective status of any open loan

    class Config:
        from_attributes = True


# ── Loans ─────────────────────────────────────────────────────────────────────

class LoanCreate(BaseModel):
    item_id: UUID
    borrower_id: Optional[UUID] = None  # if omitted, uses current user


class LoanIssue(BaseModel):
    due_date: datetime
    note: Optional[str] = None


class LoanReturn(BaseModel):
    note: Optional[str] = None


class LoanLost(BaseModel):
    note: Optional[str] = None


class LoanEventOut(BaseModel):
    id: UUID
    event_type: EventType
    actor_id: UUID
    actor_name: str
    note: Optional[str]
    created_at: datetime

    class Config:
        from_attributes = True


class LoanOut(BaseModel):
    id: UUID
    item_id: UUID
    item_title: str
    item_code: str
    borrower_id: UUID
    borrower_name: str
    borrower_email: str
    issued_by_id: Optional[UUID]
    issued_by_name: Optional[str]
    status: str          # includes 'overdue' computed value
    requested_at: datetime
    issued_at: Optional[datetime]
    due_date: Optional[datetime]
    returned_at: Optional[datetime]
    events: list[LoanEventOut] = []

    class Config:
        from_attributes = True


class PaginatedLoans(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[LoanOut]


# ── Custodians ────────────────────────────────────────────────────────────────

class CustodianAssign(BaseModel):
    librarian_id: UUID


class CustodianOut(BaseModel):
    item_id: UUID
    librarian_id: UUID
    librarian_name: str
    librarian_email: str
    assigned_at: datetime

    class Config:
        from_attributes = True


# ── Dashboard ─────────────────────────────────────────────────────────────────

class WeeklyReturn(BaseModel):
    week_start: str  # ISO date string
    count: int


class StatusBreakdown(BaseModel):
    requested: int
    issued: int
    overdue: int
    returned: int
    lost: int


class CustodianStat(BaseModel):
    librarian_id: UUID
    librarian_name: str
    items_count: int
    open_loans: int
    overdue_loans: int


class DashboardOut(BaseModel):
    items_out: int
    items_overdue: int
    returned_this_week: int
    total_catalogue: int
    status_breakdown: StatusBreakdown
    custodian_stats: list[CustodianStat]
    weekly_returns: list[WeeklyReturn]


# ── Alerts ────────────────────────────────────────────────────────────────────

class AlertOut(BaseModel):
    loan_id: UUID
    item_id: UUID
    item_title: str
    item_code: str
    borrower_id: UUID
    borrower_name: str
    due_date: datetime
    days_overdue: int

    class Config:
        from_attributes = True


# ── Bulk ─────────────────────────────────────────────────────────────────────

class BulkReturnRequest(BaseModel):
    loan_ids: list[UUID]
    note: Optional[str] = None


class BulkReturnResult(BaseModel):
    loan_id: UUID
    success: bool
    message: str


class BulkImportRowResult(BaseModel):
    row: int
    success: bool
    code: Optional[str]
    message: str
