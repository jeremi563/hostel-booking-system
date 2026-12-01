# API reference

This UI module consumes the central [API contract](../../docs/API_DOCUMENTATION.md); it does not define endpoints.

- Auth screens: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/logout`, `GET /api/v1/auth/me`.
- Profile-aware layout: `PATCH /api/v1/users/me`.
- Shared UI should use feature-owned clients for hostels, bookings, payments, and transactions rather than duplicating their request logic.

All authenticated calls use the approved session/CSRF mechanism. Render the standardized error envelope; never infer payment success from the browser.
