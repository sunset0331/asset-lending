# AI Prompts Log

This file records the AI prompts used during this project, in order, grouped by task.

## Project planning and architecture

**Prompt:** "Give me an implementation plan for an asset lending library management system with FastAPI backend + Next.js frontend. Needs: auth with roles (librarian/member), catalogue CRUD, loan lifecycle state machine, overdue computed on read, bulk CSV import/export, dashboard with charts, immutable audit timeline, overdue alerts with dismiss. Show 4 days of git commits. Python venv for backend."

**What it produced:** A detailed stack decision, 4-day commit schedule, database schema, and API route list.

**What was good:** The overall structure was solid. The alert dismissal design (keying by loan_id rather than item_id for automatic re-alert) was correctly identified.

**What was wrong / what I changed:** The initial plan suggested Supabase Auth, which I reversed during implementation because the JWT claim handling added unnecessary complexity. I also had to fix a Tailwind v4 incompatibility — the AI generated `@layer components` with `@apply` directives, which don't work in Tailwind v4 (the version installed by the latest create-next-app). I rewrote globals.css as pure CSS component classes instead.

---

## FastAPI backend — models and state machine

**Prompt:** "Write SQLAlchemy 2.0 models for: users (with role enum), catalogue_items, custodians (many-to-many), loans (with status enum, overdue computed as property), loan_events (append-only audit log), alert_dismissals (keyed by loan_id). Include an is_overdue property and effective_status property on Loan."

**What it produced:** The full models.py with correct relationships and properties.

**What was good:** The `is_overdue` and `effective_status` pattern was implemented cleanly.

**What needed fixing:** The initial `updated_at` column used `onupdate=func.now()` which works for SQLAlchemy Core but not the ORM — had to verify that `server_default` and `onupdate` work correctly with the version used.

---

## FastAPI backend — loan state machine

**Prompt:** "Write the FastAPI loans router with: server-enforced state machine (requested→issued, issued→returned, issued→lost), 409 errors with explanatory messages for illegal transitions, double-issue prevention, server-side search/filter/sort/pagination, overdue filter (status=issued AND due_date < now()), immutable event recording on every transition."

**What it produced:** The full loans.py router.

**What was good:** The state machine logic was correct on first generation. The `_has_open_loan` helper correctly excludes the current loan when checking for conflicts during the issue action.

**What needed fixing:** Members seeing all loans — the server-side member restriction (`if current_user.role == member: filter by borrower_id`) was missing from the first draft and had to be added explicitly.

---

## Frontend — Tailwind v4 CSS fix

**Prompt:** "The CSS uses @layer components + @apply which fails in Tailwind v4 with 'Cannot apply unknown utility class'. Rewrite globals.css as pure CSS component classes compatible with Tailwind v4 (@import 'tailwindcss' instead of @tailwind base/components/utilities)."

**What it produced:** The corrected globals.css with pure CSS component classes.

**What was good:** Correctly identified the v4 change from `@tailwind` directives to `@import "tailwindcss"`.

**What was wrong:** First attempt still included some Tailwind utility references inside the CSS file. Final version uses only standard CSS values (no Tailwind classes referenced inside the CSS file itself), which is the correct approach for v4.

---

## Seed data

**Prompt:** "Write a Python seed script that creates: 2 librarians, 3 members, 12 catalogue items across 4 categories, custodian assignments, and a realistic mix of loans (overdue, issued, requested, returned, lost) with enough data to show the weekly returns chart over 8 weeks."

**What it produced:** seed.py with a full dataset.

**What was good:** The variety of loan states was realistic and covers all statuses needed for the dashboard.

**What needed fixing:** The `make_loan` helper initially set `due_date` using `now() + timedelta(days=due_days)` without handling the sign for overdue loans (which need a negative offset). Had to adjust the helper to handle `due_days < 0` for past-due dates.
