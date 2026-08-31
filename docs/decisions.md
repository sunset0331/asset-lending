# Decisions

## Decision 1 — FastAPI (Python) over Next.js API Routes

- **Chose:** FastAPI (Python 3.12, venv) for the backend, Next.js for the frontend only
- **Rejected:** Next.js API routes (full-stack monorepo in one Node.js app)
- **Why:** The assignment explicitly allows any stack, and a pure Python backend with its own venv was a stated preference. FastAPI is also an excellent fit for complex business logic like state machines — the type annotations and Pydantic models make it easy to write and test correct transition logic. The cost is a separate deploy (Render for backend, Vercel for frontend), but that's a reasonable trade-off.

## Decision 2 — Overdue computed on read, not stored

- **Chose:** Compute overdue as `status = 'issued' AND due_date < now()` on every read
- **Rejected:** A stored `overdue` status field, or a background cron job to transition loans to `overdue`
- **Why:** Storing overdue as a status creates a denormalisation problem: you either need a cron job to keep it current, or it goes stale. Computing it on read is always correct, free of race conditions, and requires no background process. The tradeoff is that every loan serialisation does a timestamp comparison — trivial cost at this scale.

## Decision 3 — Alert dismissal keyed by loan_id, not item_id

- **Chose:** `alert_dismissals(loan_id UNIQUE)` — one record per loan
- **Rejected:** `alert_dismissals(item_id UNIQUE)` — one record per item
- **Why:** The assignment requires "if the item is later issued again and becomes overdue on the new loan, the alert returns." If dismissal is keyed by item_id, re-triggering requires actively deleting the dismissal record when a new loan is issued — that's extra logic that can be forgotten. Keying by loan_id means the re-alert is free: a new loan has a new loan_id, and there is no dismissal record for it, so the alert appears automatically.

## Decision 4 — SQLAlchemy 2.0 + Alembic over raw psycopg2 or Supabase SDK

- **Chose:** SQLAlchemy 2.0 ORM with Alembic migrations
- **Rejected:** Raw `psycopg2` queries, or the Supabase Python client (which wraps the REST API)
- **Why:** Raw SQL is fine for simple queries but becomes error-prone for complex joins (loan search across 3 tables) and makes refactoring harder. The Supabase client wraps the PostgREST API rather than connecting directly to PostgreSQL, which adds a network hop and limits query expressiveness. SQLAlchemy gives type-safe models, composable queries, and migration history via Alembic — all with a direct DB connection.

## Decision 5 — Server-enforced roles with simple JWT, no Supabase Auth

- **Chose:** Custom JWT auth (python-jose + passlib/bcrypt), role stored in token payload
- **Rejected:** Supabase Auth (handles JWTs, OAuth, magic links)
- **Why:** Initially planned to use Supabase Auth to reduce auth boilerplate. **Later reversed:** Supabase Auth's role/metadata system adds complexity when the backend needs to read custom claims — it requires verifying the Supabase JWT secret and parsing their specific payload format. Writing a simple auth module (50 lines) gives full control and is straightforward to audit. The assignment explicitly asks about decisions you can explain under questioning — a homegrown auth module is much easier to reason about than a third-party service's JWT implementation.
- **Later reversed:** Started with Supabase Auth, then switched to custom JWT after encountering friction with the role claim flow.
