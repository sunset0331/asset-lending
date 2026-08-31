"""
SQLAlchemy ORM models for the Asset Lending system.

Tables
------
User              — system accounts with a role (librarian | member)
CatalogueItem     — borrowable items tracked by the library
Custodian         — many-to-many: librarians responsible for an item
Loan              — a single borrow event for one item
LoanEvent         — immutable audit log (append-only, never edited/deleted)
AlertDismissal    — records when a librarian dismissed the overdue alert for a loan
"""

import enum
from datetime import datetime

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    Enum,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func
import uuid

from app.database import Base


# ── Enums ─────────────────────────────────────────────────────────────────────

class UserRole(str, enum.Enum):
    librarian = "librarian"
    member = "member"


class LoanStatus(str, enum.Enum):
    requested = "requested"
    issued = "issued"
    returned = "returned"
    lost = "lost"


class EventType(str, enum.Enum):
    requested = "requested"
    issued = "issued"
    returned = "returned"
    lost = "lost"
    note_added = "note_added"


# ── Models ────────────────────────────────────────────────────────────────────

class User(Base):
    __tablename__ = "users"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email = Column(String(255), nullable=False, unique=True, index=True)
    hashed_password = Column(String(255), nullable=False)
    full_name = Column(String(255), nullable=False)
    role = Column(Enum(UserRole), nullable=False, default=UserRole.member)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    loans_as_borrower = relationship("Loan", foreign_keys="Loan.borrower_id", back_populates="borrower")
    loans_issued_by = relationship("Loan", foreign_keys="Loan.issued_by_id", back_populates="issued_by")
    custodianships = relationship("Custodian", back_populates="librarian")
    loan_events = relationship("LoanEvent", back_populates="actor")
    alert_dismissals = relationship("AlertDismissal", back_populates="dismissed_by_user")


class CatalogueItem(Base):
    __tablename__ = "catalogue_items"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    title = Column(String(255), nullable=False)
    category = Column(String(100), nullable=False)
    code = Column(String(100), nullable=False, unique=True, index=True)
    archived = Column(Boolean, nullable=False, default=False)
    created_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False)

    # Relationships
    created_by = relationship("User")
    loans = relationship("Loan", back_populates="item", order_by="Loan.requested_at.desc()")
    custodians = relationship("Custodian", back_populates="item", cascade="all, delete-orphan")


class Custodian(Base):
    """Many-to-many: a librarian is a custodian for an item."""
    __tablename__ = "custodians"

    item_id = Column(UUID(as_uuid=True), ForeignKey("catalogue_items.id", ondelete="CASCADE"), primary_key=True)
    librarian_id = Column(UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    assigned_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    item = relationship("CatalogueItem", back_populates="custodians")
    librarian = relationship("User", back_populates="custodianships")


class Loan(Base):
    __tablename__ = "loans"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    item_id = Column(UUID(as_uuid=True), ForeignKey("catalogue_items.id"), nullable=False, index=True)
    borrower_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False, index=True)
    issued_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=True)

    # Status — NOTE: 'overdue' is computed on read, not stored
    status = Column(
        Enum(LoanStatus),
        nullable=False,
        default=LoanStatus.requested,
    )

    requested_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    issued_at = Column(DateTime(timezone=True), nullable=True)
    due_date = Column(DateTime(timezone=True), nullable=True)
    returned_at = Column(DateTime(timezone=True), nullable=True)

    # Relationships
    item = relationship("CatalogueItem", back_populates="loans")
    borrower = relationship("User", foreign_keys=[borrower_id], back_populates="loans_as_borrower")
    issued_by = relationship("User", foreign_keys=[issued_by_id], back_populates="loans_issued_by")
    events = relationship("LoanEvent", back_populates="loan", order_by="LoanEvent.created_at.asc()")
    alert_dismissal = relationship("AlertDismissal", back_populates="loan", uselist=False)

    __table_args__ = (
        CheckConstraint(
            "status IN ('requested', 'issued', 'returned', 'lost')",
            name="ck_loans_status",
        ),
    )

    @property
    def is_overdue(self) -> bool:
        """Computed — never stored. True when issued and past due date."""
        if self.status == LoanStatus.issued and self.due_date:
            return datetime.utcnow() > self.due_date.replace(tzinfo=None)
        return False

    @property
    def effective_status(self) -> str:
        """Returns 'overdue' when applicable, otherwise the stored status."""
        if self.is_overdue:
            return "overdue"
        return self.status.value


class LoanEvent(Base):
    """
    Immutable audit timeline for a loan.
    Application code must NEVER UPDATE or DELETE rows in this table.
    The DB role used by the app has INSERT-only privilege on this table.
    """
    __tablename__ = "loan_events"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    loan_id = Column(UUID(as_uuid=True), ForeignKey("loans.id"), nullable=False, index=True)
    event_type = Column(Enum(EventType), nullable=False)
    actor_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    loan = relationship("Loan", back_populates="events")
    actor = relationship("User", back_populates="loan_events")


class AlertDismissal(Base):
    """
    Records that a librarian dismissed the overdue alert for a specific loan.
    When an item gets a NEW loan that also becomes overdue, there will be no
    dismissal record for that new loan_id — so the alert reappears automatically.
    """
    __tablename__ = "alert_dismissals"

    id = Column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    loan_id = Column(UUID(as_uuid=True), ForeignKey("loans.id"), nullable=False, unique=True)
    dismissed_by_id = Column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    dismissed_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    # Relationships
    loan = relationship("Loan", back_populates="alert_dismissal")
    dismissed_by_user = relationship("User", back_populates="alert_dismissals")
