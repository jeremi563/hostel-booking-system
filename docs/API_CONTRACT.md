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
- Payment: `pending | processing | succeeded | failed | cancelled | refunded`
- M-Pesa transaction: `pending | succeeded | failed | cancelled | unknown`
- User role: `student | admin`

User cancellation/refund transitions remain subject to policy approval. Unpaid bookings default to a configurable 15-minute payment window (`BOOKING_PAYMENT_WINDOW_MINUTES`); an operational expiry job may expire due bookings only when no unresolved provider attempt exists.

## Request and response shapes

Registration accepts `email`, `password`, `first_name`, `last_name`, and optional `phone_number`; role is always assigned by the server. Login accepts `email` and `password`. User-safe objects contain `id`, `email`, `first_name`, `last_name`, `phone_number`, `role`, and timestamps, never `password_hash`.

Hostel objects contain `id`, `name`, `description`, `address`, `image_urls`, `is_active`, timestamps, and `rooms` only when requested. Room objects contain `id`, `hostel_id`, `room_number`, `description`, `nightly_rate`, `capacity`, `is_active`, and optionally `available`.

Booking creation accepts `room_id`, `check_in`, `check_out`, and `guest_count`; never accepts an authoritative amount/status. Booking response contains IDs, dates, guest count, calculated `total_amount`, `currency`, `status`, timestamps, and optionally payment summary.

Payment objects contain `id`, `booking_id`, `amount`, `currency`, `status`, `paid_at`, and timestamps. Transaction objects contain `id`, `payment_id`, provider receipt/request identifiers where safe, phone number masked for display, amount, status, and timestamps. Do not return callback payloads or credentials.

## Callback and state invariants

The callback route is publicly reachable by Safaricom and excluded from user-session authentication. Only a callback correlated to a persisted checkout request may mutate state. Validate callback shape and expected payment amount/phone/identifiers; where the callback is ambiguous, retain `unknown`/pending and reconcile rather than mark paid. Apply successful transaction, payment, and booking changes atomically and idempotently. An STK request accepted response is pending, not proof of payment.

## Endpoint catalog

The complete route-by-route reference, including examples, parameters, headers, errors, and validation, is in [API_DOCUMENTATION.md](API_DOCUMENTATION.md). Proposed cancellation and refund operations are intentionally excluded pending policy approval.
