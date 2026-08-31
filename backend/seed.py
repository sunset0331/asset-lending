"""
Seed script — populates the database with demo data for the evaluators.

Run: python seed.py

Creates:
  - 2 librarians, 3 members
  - 12 catalogue items across 4 categories
  - A mix of requested, issued, overdue, returned, and lost loans
  - Custodian assignments
  - Loan events for each transition
"""
import os
import sys
from datetime import datetime, timedelta, timezone

# Ensure we can import app modules
sys.path.insert(0, os.path.dirname(__file__))

from dotenv import load_dotenv
load_dotenv()

from app.database import SessionLocal, engine
from app.models import (
    AlertDismissal,
    Base,
    CatalogueItem,
    Custodian,
    EventType,
    Loan,
    LoanEvent,
    LoanStatus,
    User,
    UserRole,
)
from app.auth import hash_password

Base.metadata.create_all(bind=engine)

db = SessionLocal()

def clear():
    db.query(AlertDismissal).delete()
    db.query(LoanEvent).delete()
    db.query(Loan).delete()
    db.query(Custodian).delete()
    db.query(CatalogueItem).delete()
    db.query(User).delete()
    db.commit()

def make_user(email, name, role, password="demo1234"):
    u = User(email=email, full_name=name, hashed_password=hash_password(password), role=role)
    db.add(u)
    return u

def make_item(title, category, code, created_by):
    i = CatalogueItem(title=title, category=category, code=code, created_by_id=created_by.id)
    db.add(i)
    return i

def make_loan(item, borrower, issued_by=None, status=LoanStatus.requested, days_ago=3, due_days=7):
    now = datetime.now(timezone.utc)
    requested_at = now - timedelta(days=days_ago)
    loan = Loan(
        item_id=item.id,
        borrower_id=borrower.id,
        status=status,
        requested_at=requested_at,
    )
    if status in (LoanStatus.issued, LoanStatus.returned, LoanStatus.lost):
        loan.issued_at = requested_at + timedelta(hours=2)
        loan.due_date = now + timedelta(days=due_days) if due_days > 0 else now - timedelta(days=abs(due_days))
        loan.issued_by_id = issued_by.id if issued_by else None
    if status == LoanStatus.returned:
        loan.returned_at = now - timedelta(days=1)
    db.add(loan)
    return loan

def make_event(loan, event_type, actor, note=None, created_at=None):
    e = LoanEvent(
        loan_id=loan.id,
        event_type=event_type,
        actor_id=actor.id,
        note=note,
        created_at=created_at or datetime.now(timezone.utc),
    )
    db.add(e)

clear()

# ── Users ─────────────────────────────────────────────────────────────────────
lib1 = make_user("librarian@demo.com", "Alice Librarian", UserRole.librarian)
lib2 = make_user("lib2@demo.com", "Bob Librarian", UserRole.librarian)
mem1 = make_user("member@demo.com", "Carol Member", UserRole.member)
mem2 = make_user("david@demo.com", "David Member", UserRole.member)
mem3 = make_user("eva@demo.com", "Eva Member", UserRole.member)
db.flush()

# ── Items ─────────────────────────────────────────────────────────────────────
items_data = [
    ("Canon EOS R50 Camera", "Photography", "CAM-001"),
    ("Sony A7 III Camera", "Photography", "CAM-002"),
    ("DJI Mini 3 Drone", "Photography", "DRN-001"),
    ("Epson EB-W52 Projector", "AV Equipment", "PRJ-001"),
    ("Bose S1 Pro Speaker", "AV Equipment", "SPK-001"),
    ("Rode NT-USB Microphone", "AV Equipment", "MIC-001"),
    ("Makita Drill Set", "Power Tools", "TLS-001"),
    ("DeWalt Circular Saw", "Power Tools", "TLS-002"),
    ("Bosch Jigsaw", "Power Tools", "TLS-003"),
    ("MacBook Pro 14\" (Loaner)", "Computers", "LAP-001"),
    ("iPad Pro 12.9\"", "Computers", "TAB-001"),
    ("Portable HDD 2TB", "Computers", "STR-001"),
]

items = [make_item(t, c, code, lib1) for t, c, code in items_data]
db.flush()

# ── Custodians ────────────────────────────────────────────────────────────────
for item in items[:6]:
    db.add(Custodian(item_id=item.id, librarian_id=lib1.id))
for item in items[5:]:
    db.add(Custodian(item_id=item.id, librarian_id=lib2.id))
db.flush()

now = datetime.now(timezone.utc)

# ── Returned loan ─────────────────────────────────────────────────────────────
l_returned = make_loan(items[11], mem1, lib1, LoanStatus.returned, days_ago=14, due_days=-1)
db.flush()
make_event(l_returned, EventType.requested, mem1, created_at=now - timedelta(days=14))
make_event(l_returned, EventType.issued, lib1, note="Condition checked. Good.", created_at=now - timedelta(days=13))
make_event(l_returned, EventType.returned, lib1, note="Returned on time.", created_at=now - timedelta(days=1))

# ── Overdue loans ─────────────────────────────────────────────────────────────
l_overdue1 = make_loan(items[0], mem2, lib1, LoanStatus.issued, days_ago=10, due_days=-3)
db.flush()
make_event(l_overdue1, EventType.requested, mem2, created_at=now - timedelta(days=10))
make_event(l_overdue1, EventType.issued, lib1, created_at=now - timedelta(days=9))

l_overdue2 = make_loan(items[3], mem3, lib1, LoanStatus.issued, days_ago=15, due_days=-5)
db.flush()
make_event(l_overdue2, EventType.requested, mem3, created_at=now - timedelta(days=15))
make_event(l_overdue2, EventType.issued, lib1, note="Demo projector loan", created_at=now - timedelta(days=14))

# ── Active issued loans ───────────────────────────────────────────────────────
l_issued1 = make_loan(items[1], mem1, lib2, LoanStatus.issued, days_ago=2, due_days=5)
db.flush()
make_event(l_issued1, EventType.requested, mem1, created_at=now - timedelta(days=2))
make_event(l_issued1, EventType.issued, lib2, created_at=now - timedelta(days=1))

l_issued2 = make_loan(items[6], mem2, lib2, LoanStatus.issued, days_ago=1, due_days=13)
db.flush()
make_event(l_issued2, EventType.requested, mem2, created_at=now - timedelta(days=1))
make_event(l_issued2, EventType.issued, lib2, note="Deposit confirmed", created_at=now - timedelta(hours=20))

# ── Requested loans ───────────────────────────────────────────────────────────
l_req1 = make_loan(items[4], mem3, status=LoanStatus.requested, days_ago=1)
db.flush()
make_event(l_req1, EventType.requested, mem3, created_at=now - timedelta(days=1))

l_req2 = make_loan(items[9], mem1, status=LoanStatus.requested, days_ago=0)
db.flush()
make_event(l_req2, EventType.requested, mem1)

# ── Lost loan ─────────────────────────────────────────────────────────────────
l_lost = make_loan(items[7], mem3, lib1, LoanStatus.lost, days_ago=20, due_days=-10)
l_lost.status = LoanStatus.lost
db.flush()
make_event(l_lost, EventType.requested, mem3, created_at=now - timedelta(days=20))
make_event(l_lost, EventType.issued, lib1, created_at=now - timedelta(days=19))
make_event(l_lost, EventType.lost, lib1, note="Borrower reported item missing. Investigating.", created_at=now - timedelta(days=5))

# ── A few more returned loans (for weekly chart data) ─────────────────────────
for i, (item, member, days_back) in enumerate([
    (items[10], mem1, 8), (items[2], mem2, 12), (items[5], mem3, 6),
    (items[8], mem1, 3), (items[11], mem2, 20),
]):
    loan = make_loan(item, member, lib1, LoanStatus.returned, days_ago=days_back + 2, due_days=-(days_back - 1))
    db.flush()
    make_event(loan, EventType.requested, member, created_at=now - timedelta(days=days_back + 2))
    make_event(loan, EventType.issued, lib1, created_at=now - timedelta(days=days_back + 1))
    make_event(loan, EventType.returned, lib1, created_at=now - timedelta(days=days_back))

db.commit()
db.close()

print("✅ Seed complete!")
print("\nDemo credentials (password: demo1234 for all):")
print("  Librarian: librarian@demo.com")
print("  Librarian: lib2@demo.com")
print("  Member:    member@demo.com")
print("  Member:    david@demo.com")
print("  Member:    eva@demo.com")
