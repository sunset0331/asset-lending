# Schema

## Tables

### `users`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK, default gen_random_uuid() |
| email | VARCHAR(255) | Unique, indexed |
| hashed_password | VARCHAR(255) | bcrypt hash |
| full_name | VARCHAR(255) | |
| role | ENUM(librarian, member) | NOT NULL |
| created_at | TIMESTAMPTZ | server default now() |

### `catalogue_items`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| title | VARCHAR(255) | NOT NULL |
| category | VARCHAR(100) | NOT NULL |
| code | VARCHAR(100) | Unique, indexed |
| archived | BOOLEAN | Default false |
| created_by_id | UUID | FK → users.id |
| created_at | TIMESTAMPTZ | |
| updated_at | TIMESTAMPTZ | |

### `custodians` (many-to-many join table)
| Column | Type | Notes |
|--------|------|-------|
| item_id | UUID | PK, FK → catalogue_items.id ON DELETE CASCADE |
| librarian_id | UUID | PK, FK → users.id ON DELETE CASCADE |
| assigned_at | TIMESTAMPTZ | |

**Relationship:** Many librarians ↔ many items. Composite PK enforces uniqueness.

### `loans`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| item_id | UUID | FK → catalogue_items.id, indexed |
| borrower_id | UUID | FK → users.id, indexed |
| issued_by_id | UUID | FK → users.id, nullable |
| status | ENUM(requested, issued, returned, lost) | CHECK constraint |
| requested_at | TIMESTAMPTZ | NOT NULL |
| issued_at | TIMESTAMPTZ | Nullable |
| due_date | TIMESTAMPTZ | Nullable (set when issued) |
| returned_at | TIMESTAMPTZ | Nullable |

**Note:** `overdue` is NOT a stored status. It is computed as `status = 'issued' AND due_date < now()` wherever a loan is displayed.

### `loan_events` (append-only audit log)
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| loan_id | UUID | FK → loans.id, indexed |
| event_type | ENUM(requested, issued, returned, lost, note_added) | |
| actor_id | UUID | FK → users.id |
| note | TEXT | Nullable |
| created_at | TIMESTAMPTZ | |

**Immutability:** No UPDATE or DELETE is ever issued against this table by application code. In production, the DB role used by the app would be granted INSERT-only privilege on this table.

### `alert_dismissals`
| Column | Type | Notes |
|--------|------|-------|
| id | UUID | PK |
| loan_id | UUID | FK → loans.id, UNIQUE |
| dismissed_by_id | UUID | FK → users.id |
| dismissed_at | TIMESTAMPTZ | |

**Design choice:** Keyed by `loan_id` not `item_id`. This means dismissing an overdue alert is specific to that loan instance. If the item later gets a new loan that also becomes overdue, there is no dismissal record for that new `loan_id`, so the alert reappears automatically — no extra logic needed.

## Relationships

- `users` → `loans` (borrower): one-to-many
- `users` → `loans` (issued_by): one-to-many
- `catalogue_items` → `loans`: one-to-many
- `loans` → `loan_events`: one-to-many (append-only)
- `catalogue_items` ↔ `users`: many-to-many via `custodians`
- `loans` → `alert_dismissals`: one-to-one

## Constraints (DB vs Application)

| Constraint | Where enforced |
|-----------|---------------|
| Unique email | DB (UNIQUE constraint) |
| Unique item code | DB (UNIQUE constraint) |
| Valid loan status values | DB (CHECK constraint) + application Enum |
| Role values | DB (ENUM type) |
| No open loan on issue | Application (server checks before transition) |
| Legal state transitions | Application (state machine in loans router) |
| Append-only loan_events | Application convention (no UPDATE/DELETE issued) |

## Deliberate denormalisation

None. The schema is fully normalised. `overdue` status is computed, not stored, to avoid the denormalisation problem of a stored computed field going stale.

## What would break first at 100x data?

1. **The loan list query** — server-side pagination is in place, but the `search` path joins across `catalogue_items` and `users` tables without a composite index. At ~10M loans, full-table scans would appear. Fix: GIN index on `to_tsvector(title || borrower_name)`.
2. **Alert count query** — currently loads all overdue loans and all dismissals into memory to compute the difference. At scale, replace with a single `LEFT JOIN` + `COUNT` SQL query.
3. **Dashboard custodian stats** — runs N queries (one per librarian) in Python. Replace with a single SQL query using `GROUP BY`.
