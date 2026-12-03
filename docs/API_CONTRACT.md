# Shared API contract

This is the single source of truth for frontend/backend integration. All application routes are under `/api/v1`, use JSON, and use the exact names/status values below. Do not add a competing endpoint or database model without an approved contract change.

## Conventions

- JSON request/response fields use `snake_case`; database columns use the same names.
- UUID resources are represented as strings. Dates are `YYYY-MM-DD`; timestamps are ISO 8601 UTC.
- Money is a decimal string, for example `"12500.00"`; currency is `"KES"`.
- Authenticated requests use an HttpOnly session cookie; unsafe browser requests must pass CSRF/origin protection. Admin routes require role `admin`.
- The request body must never determine the booking price or payment success state.
- Collection responses use `{ "data": [...], "meta": { "page": 1, "page_size": 20, "total": 0 } }`.

## Standard error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed.",
    "details": [{ "field": "check_out", "issue": "must be after check_in" }],
    "request_id": "req_01H..."
  }
}
```

`details` may be an empty array. Never return stack traces, SQL, credentials, password hashes, or raw provider secrets. Standard codes: `VALIDATION_ERROR` (400), `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `RATE_LIMITED` (429), `PROVIDER_ERROR` (502), `INTERNAL_ERROR` (500).

## Standardized state

- Booking: `awaiting_payment | confirmed | cancelled | expired`
- Payment obligation: `pending | processing | succeeded | failed | cancelled | refunded`
- M-Pesa attempt: `pending | succeeded | failed | cancelled | unknown`; `reconciliation_required` is a separate persisted flag.
- User role: `student | admin`

User cancellation/refund transitions remain subject to policy approval. Unpaid bookings default to a configurable 15-minute payment window (`BOOKING_PAYMENT_WINDOW_MINUTES`); an operational expiry job may expire due bookings only when no pending, unknown, or succeeded provider attempt exists. STK initiation persists a pending attempt before contacting Daraja.

## Request and response shapes

Registration accepts `email`, `password`, `first_name`, `last_name`, and optional `phone_number`; role is always assigned by the server. Login accepts `email` and `password`. User-safe objects contain `id`, `email`, `first_name`, `last_name`, `phone_number`, `role`, and timestamps, never `password_hash`.

Hostel objects contain `id`, `name`, `description`, `address`, `image_urls`, `is_active`, timestamps, and `rooms` only when requested. Room objects contain `id`, `hostel_id`, `room_number`, `description`, `nightly_rate`, `capacity`, `is_active`, and optionally `available`.

Booking creation accepts `room_id`, `check_in`, `check_out`, and `guest_count`; never accepts an authoritative amount/status. Booking response contains IDs, dates, guest count, calculated `total_amount`, `currency`, `status`, timestamps, and optionally payment summary.

Payment objects contain `id`, `booking_id`, `amount`, `currency`, `status`, `paid_at`, and timestamps. Transaction objects contain `id`, `payment_id`, provider receipt/request identifiers where safe, phone number masked for display, amount, status, and timestamps. Do not return callback payloads or credentials.

## Callback and state invariants

The callback route is publicly reachable by Daraja and excluded from user-session authentication. Daraja callbacks are not cryptographically signed in this integration; correlate checkout and merchant request IDs and independently query STK status before changing state. Validate callback amount and phone against persisted values, require a valid unique receipt, and retain unresolved attempts for reconciliation rather than marking them paid. Apply verified attempt/payment/booking changes atomically and idempotently. A late verified payment is recorded but never revives an expired booking; flag it for manual review. An STK request accepted response is pending, not proof of payment.

## Endpoint catalog

The complete route-by-route reference, including examples, parameters, headers, errors, and validation, is in [API_DOCUMENTATION.md](API_DOCUMENTATION.md). Proposed cancellation and refund operations are intentionally excluded pending policy approval.
