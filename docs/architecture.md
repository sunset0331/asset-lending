# Architecture

## Moving pieces and how they talk

The system has three distinct components:

1. **Frontend** — Next.js 14 (App Router, TypeScript) hosted on Vercel. Communicates with the backend exclusively over HTTP REST. Stores the JWT in `localStorage` and sends it as a Bearer token on every request.

2. **Backend** — FastAPI (Python 3.12) hosted on Render. Exposes a JSON REST API under `/api/`. Handles all business logic, role enforcement, state machine transitions, and data access. Stateless — every request is independently authenticated via JWT.

3. **Database** — PostgreSQL managed by Supabase. The backend is the only component that talks to the database (via SQLAlchemy 2.0 + psycopg2). The frontend never touches the database directly.

```
Browser (Next.js on Vercel)
        |  HTTPS REST
        ↓
FastAPI backend (Render)
        |  SQLAlchemy / psycopg2
        ↓
PostgreSQL (Supabase)
```

## Where each piece runs

| Component | Host | URL pattern |
|-----------|------|-------------|
| Frontend | Vercel | `https://<app>.vercel.app` |
| Backend API | Render | `https://<app>.onrender.com` |
| Database | Supabase | Internal connection string (never exposed) |

## Representative request path: Member requests an item

1. Member clicks "Request Item" on the item detail page (`/catalogue/:id`).
2. Browser calls `POST /api/loans` with `{ item_id }` and the Bearer JWT.
3. FastAPI middleware validates the JWT via `python-jose`, extracts `user_id` and `role`.
4. The `create_loan` endpoint checks:
   - Item exists and is not archived.
   - No open loan (requested or issued) already exists for this item — if so, returns 409.
5. A new `Loan` row is inserted with `status = 'requested'`.
6. A `LoanEvent` row is inserted (`event_type = 'requested'`, `actor_id = user_id`) — this is the start of the immutable timeline.
7. The committed loan is serialized to JSON and returned with `201 Created`.
8. The frontend navigates to `/my-loans`.

## What was decided not to build

- **Separate "overdue" status column** — overdue is computed on read (`status=issued AND due_date < now()`), not stored. This keeps the state machine clean and avoids a background job.
- **Separate notification emails** — out of scope; alerts live in the UI only.
- **Hold/reservation queue** — stretch goal, not implemented.
- **Multiple copies of same title** — each item is a distinct physical unit with its own code.
