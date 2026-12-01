# Database documentation

The PostgreSQL schema is in `database/migrations/001_initial_schema.sql`. The native Node.js `pg` package is the only database driver; SQL is handwritten and parameterized. There is no ORM.

## Tables

| Table | Purpose | Important columns and constraints |
| --- | --- | --- |
| `users` | Student and administrator accounts | `id uuid` PK; unique `email`; `password_hash`; name/phone; `role` is `student` or `admin`; timestamps |
| `hostels` | University hostel catalog | `id uuid` PK; name, description, address, `image_urls text[]`, active flag; `created_by` FK to `users` |
| `rooms` | Whole-room inventory and nightly price | `id uuid` PK; `hostel_id` FK; room number unique per hostel; positive `nightly_rate numeric(12,2)`; positive `capacity`; active flag |
| `bookings` | Room reservation over dates | `id uuid` PK; user and room FKs; `check_in`, `check_out`; guest count; trusted `total_amount`; KES currency; standardized status; no overlapping active date ranges for a room |
| `payments` | Full payment obligation for one booking | `id uuid` PK; unique `booking_id` FK; amount/currency; payment status; `paid_at` |
| `mpesa_transactions` | Each M-Pesa STK Push attempt/callback result | `id uuid` PK; `payment_id` FK; provider request IDs; result; unique `checkout_request_id`; unique nullable receipt; phone, amount, status, callback payload and timestamps |

All IDs are generated UUIDs. `gen_random_uuid()` is built into supported modern PostgreSQL versions. `btree_gist` is enabled for the room/date exclusion constraint.

## Relationships

```mermaid
erDiagram
  USERS ||--o{ HOSTELS : creates
  USERS ||--o{ BOOKINGS : makes
  HOSTELS ||--o{ ROOMS : contains
  ROOMS ||--o{ BOOKINGS : reserved_for
  BOOKINGS ||--o| PAYMENTS : has_one
  PAYMENTS ||--o{ MPESA_TRANSACTIONS : attempted_as
```

A payment is the logical amount owed for a booking and is unique per booking. Each `mpesa_transactions` row is a separate STK Push attempt. This preserves retry history and provider receipts without creating multiple payment obligations. A booking is not paid because a request was initiated: verified callback processing updates the attempt, payment, and booking together.

## Status values

- Booking: `awaiting_payment`, `confirmed`, `cancelled`, `expired`.
- Payment: `pending`, `processing`, `succeeded`, `failed`, `cancelled`, `refunded`.
- M-Pesa transaction: `pending`, `succeeded`, `failed`, `cancelled`, `unknown`.

`cancelled`, `expired`, and `refunded` values exist for operational completeness, but user cancellation/refund policy and automatic expiry rules are not approved. Do not implement those transitions until approved.

## Constraints, indexes, and integrity

- User email, hostel/room number, payment/booking relation, provider checkout ID, and non-null M-Pesa receipt are unique.
- Rates, payment amounts, transaction amounts, guest counts, room capacities, and date ranges are constrained to valid positive values.
- Foreign keys use `ON DELETE RESTRICT` to preserve booking/payment audit history.
- A partial GiST exclusion constraint blocks overlapping `[check_in, check_out)` ranges for one room while a booking is `awaiting_payment` or `confirmed`.
- Indexes support active catalog lookups, a user's booking history, booking status/date operations, and payment transaction history/reporting.
- Amounts use `numeric`, not floating-point. API JSON serializes money as decimal strings.
- Use a SQL transaction for callback updates; enforce idempotency with unique provider identifiers and conditional state transitions.

## Normalization and future considerations

Core entities are separated by responsibility. Hostel images are stored as a simple `text[]` for the initial scope; if images need metadata, ordering, moderation, or storage-provider keys, normalize them into a `hostel_images` table via an approved migration. `total_amount` and `payments.amount` are intentional snapshots/obligations, not duplicate sources of current room pricing. A payment must match the immutable booking amount. Do not change a booked rate when a room rate changes.

## Migration policy

Migrations are ordered, reviewed SQL files. Apply them to an empty development database with `psql`; do not edit an already-applied migration. Add a forward migration for changes. Production rollout, backup, rollback, and the automatic `awaiting_payment` expiry duration require deployment decisions.
