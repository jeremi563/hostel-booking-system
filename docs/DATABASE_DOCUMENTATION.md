# Database documentation

The PostgreSQL schema is in the ordered SQL files under `database/migrations/`. The native Node.js `pg` package is the only database driver; SQL is handwritten and parameterized. There is no ORM.

## Tables

| Table | Purpose | Important columns and constraints |
| --- | --- | --- |
| `users` | Student and administrator accounts | `id uuid` PK; unique `email`; `password_hash`; name/phone; `role` is `student` or `admin`; timestamps |
| `auth_sessions` | Revocable server-side browser sessions | HMAC-SHA-256 token hash PK; user FK with cascade; expiry and last-seen timestamps; raw cookie tokens are never stored |
| `hostels` | University hostel catalog | `id uuid` PK; name, description, address, `image_urls text[]`, active flag; `created_by` FK to `users` |
| `rooms` | Whole-room inventory and nightly price | `id uuid` PK; `hostel_id` FK; room number unique per hostel; positive `nightly_rate numeric(12,2)`; positive `capacity`; active flag |
| `bookings` | Room reservation over dates | `id uuid` PK; user and room FKs; `check_in`, `check_out`; guest count; trusted `total_amount`; KES currency; standardized status; no overlapping active date ranges for a room |
| `payments` | Full payment obligation for one booking | `id uuid` PK; unique `booking_id` FK; amount/currency; payment status; `paid_at` |
| `mpesa_transactions` | Each M-Pesa STK Push attempt/callback result | `id uuid` PK; `payment_id` FK; provider request IDs; result; nullable unique `checkout_request_id` until provider response; nullable per-payment idempotency key; unique nullable receipt; phone, amount, status, reconciliation flag, sanitized callback data and timestamps |

Application IDs are generated UUIDs. Migration 001 enables `pgcrypto` for `gen_random_uuid()` and `btree_gist` for the room/date exclusion constraint. Migration 002 adds the revocable auth-session store.

## Relationships

```mermaid
erDiagram
  USERS ||--o{ AUTH_SESSIONS : authenticates
  USERS ||--o{ HOSTELS : creates
  USERS ||--o{ BOOKINGS : makes
  HOSTELS ||--o{ ROOMS : contains
  ROOMS ||--o{ BOOKINGS : reserved_for
  BOOKINGS ||--o| PAYMENTS : has_one
  PAYMENTS ||--o{ MPESA_TRANSACTIONS : attempted_as
```

A payment is the logical amount owed for a booking and is unique per booking. Each `mpesa_transactions` row is a separate STK Push attempt. This preserves retry history and provider receipts without creating multiple payment obligations. A pending attempt and `processing` payment are committed before the provider call so booking expiry cannot release a room during initiation. A booking is not paid because a request was initiated: independently verified results update the attempt, payment, and eligible booking together.

## Status values

- Booking: `awaiting_payment`, `confirmed`, `cancelled`, `expired`.
- Payment: `pending`, `processing`, `succeeded`, `failed`, `cancelled`, `refunded`.
- M-Pesa transaction: `pending`, `succeeded`, `failed`, `cancelled`, `unknown`.

`cancelled`, `expired`, and `refunded` values exist for operational completeness. User-initiated cancellation/refund policy remains unapproved. Unpaid bookings default to a configurable 15-minute payment window (`BOOKING_PAYMENT_WINDOW_MINUTES`); the operational expiry command expires only due `awaiting_payment` bookings whose payment is pending/failed/cancelled and which have no pending, unknown, or succeeded provider attempt. A verified late payment is stored as succeeded while its booking remains expired; `reconciliation_required` marks it for manual handling.

## Constraints, indexes, and integrity

- User email, hostel/room number, payment/booking relation, provider checkout ID, and non-null M-Pesa receipt are unique.
- Session cookies contain 256-bit random tokens; PostgreSQL stores only a keyed hash using `SESSION_SECRET`, and expiry is enforced on every resolution.
- Rates, payment amounts, transaction amounts, guest counts, room capacities, and date ranges are constrained to valid positive values.
- Domain-record foreign keys use `ON DELETE RESTRICT` to preserve booking/payment audit history; auth sessions cascade when a user is deleted.
- A partial GiST exclusion constraint blocks overlapping `[check_in, check_out)` ranges for one room while a booking is `awaiting_payment` or `confirmed`.
- Indexes support active catalog lookups, a user's booking history, booking status/date operations, and payment transaction history/reporting.
- Amounts use `numeric`, not floating-point. API JSON serializes money as decimal strings.
- Use a SQL transaction for callback updates; enforce idempotency with unique provider identifiers and conditional state transitions.
- Migration 003 allows a durable pre-request attempt without a provider checkout ID, adds a per-payment idempotency key, and records reconciliation-required cases.

## Normalization and future considerations

Core entities are separated by responsibility. Hostel images are stored as a simple `text[]` for the initial scope; if images need metadata, ordering, moderation, or storage-provider keys, normalize them into a `hostel_images` table via an approved migration. `total_amount` and `payments.amount` are intentional snapshots/obligations, not duplicate sources of current room pricing. A payment must match the immutable booking amount. Do not change a booked rate when a room rate changes.

## Migration policy

Migrations are ordered, reviewed SQL files. Apply them to an empty development database with `psql`; do not edit an already-applied migration. Add a forward migration for changes. Production rollout, backup, rollback, scheduling `npm run bookings:expire`, and monitoring the admin reconciliation queue require deployment decisions. STK Push supports whole-KES values; the API rejects fractional-KES obligations instead of rounding. An initiation timeout without a provider checkout ID cannot be queried automatically and requires manual provider-side investigation.

## Integration test results

Verified on PostgreSQL 18.6 using the disposable `campusstay_test` database:

| Test | Expected | Actual |
| --- | --- | --- |
| Database connection | Successful | Passed |
| Migrations | Seven required tables created | Passed |
| Duplicate email | Rejected | Passed |
| Invalid foreign key | Rejected | Passed |
| Invalid financial/capacity values | Rejected | Passed |
| Overlapping booking | Rejected | Passed |
| Adjacent booking | Accepted | Passed |
| Duplicate checkout ID | Rejected | Passed |
| Successful transaction | Committed | Passed |
| Failed transaction | Rolled back | Passed |
| Concurrent booking | No double booking | Passed |
| Payment uniqueness | Rejected duplicate booking payment | Passed |
| Invalid booking dates | Rejected | Passed |
| Duplicate M-Pesa receipt | Rejected | Passed |
| Database isolation | Test database isolated | Passed |
