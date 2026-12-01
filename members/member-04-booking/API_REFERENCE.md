# API reference

See [the central API contract](../../docs/API_DOCUMENTATION.md) for all examples and errors.

- `POST /api/v1/bookings` — create booking and pending payment obligation.
- `GET /api/v1/bookings` — own history.
- `GET /api/v1/bookings/{booking_id}` — owner or administrator detail.
- `GET /api/v1/admin/bookings` — administrator list.

Client-submitted price/status is never authoritative. No cancellation route is approved.
