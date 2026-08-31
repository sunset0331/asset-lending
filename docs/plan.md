# Plan

## How the work was split into sessions

The project was planned as 4 real working sessions across 4 days, targeting ~3 hours per day.

| Day | Focus | Target hours |
|-----|-------|-------------|
| Day 1 (Aug 31) | Foundation — project scaffold, DB schema, auth, role enforcement, seed data | ~3h |
| Day 2 (Sep 1) | Catalogue CRUD + full loan lifecycle with state machine | ~3h |
| Day 3 (Sep 2) | Custodians, dashboard (with charts), bulk import/export, bulk return | ~3.5h |
| Day 4 (Sep 3) | Overdue alerts, UI polish, deployment, fill all docs | ~2.5h |

## Build order and rationale

Built in strict dependency order:
1. **Database schema first** — everything else depends on it. Getting the models right (especially the `loan_events` append-only design and the `alert_dismissals` per-loan keying) before writing any endpoints saved rework.
2. **Auth + role enforcement second** — all subsequent endpoints build on the `require_librarian` and `get_current_user` dependencies. Testing role enforcement early meant I could trust it for every route written afterwards.
3. **Catalogue before loans** — loans reference catalogue items; the FK relationship required items to exist first.
4. **Loans core before bulk/dashboard** — the dashboard aggregates loan data; the bulk return endpoint reuses the same return logic.
5. **Alerts last** — depends on loans being fully functional.

## Estimated vs actual time

| Session | Estimated | Notes |
|---------|-----------|-------|
| Day 1 | 3h | Slightly over due to Python 3.14 venv incompatibility (psycopg2 + pydantic-core didn't have wheels); resolved by switching to Python 3.12 |
| Day 2 | 3h | To be filled in |
| Day 3 | 3.5h | To be filled in |
| Day 4 | 2.5h | To be filled in |

## What was cut when time was short

Nothing was cut from the 10 required goals. All stretch ideas were left out by design:
- No hold/reservation queue
- No late fees
- No multiple copies
- No barcode scanning
- No email reminders
