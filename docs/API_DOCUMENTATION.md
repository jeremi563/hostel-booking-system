# REST API documentation

This is the complete REST route contract for CampusStay. All paths use the `/api/v1` prefix. No route should be added or renamed independently of this document and `API_CONTRACT.md`.

The contract currently defines **31 feature endpoints**: authentication/users (5), hostel management (6), room management (6), bookings (3), payment status/attempt status (2), STK Push (1), callbacks (1), student transaction history (1), and administrator operations (6). Health and readiness are separate infrastructure endpoints.

## Conventions applying to every endpoint

- Unless noted otherwise, request and response content type is `application/json`.
- Authenticated requests use the proposed session cookie; unsafe browser requests also pass CSRF/origin protection. `admin` means a signed-in user whose server-side role is `admin`; `student` means role `student`.
- No `password_hash`, Daraja credential, full callback payload, or unmasked phone number appears in a response.
- Dates use `YYYY-MM-DD`; timestamps use ISO 8601 UTC. Money is a decimal string in KES.
- List query parameters: `page` (1-based, default 1), `page_size` (default 20, maximum 100). A list response is `{ "data": [], "meta": { "page": 1, "page_size": 20, "total": 0 } }`.
- Errors use `{ "error": { "code": "...", "message": "...", "details": [], "request_id": "..." } }`. Examples: `{"error":{"code":"VALIDATION_ERROR","message":"Request validation failed.","details":[{"field":"email","issue":"must be valid"}],"request_id":"req_example"}}`.
- Common errors: `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`. External provider failures or missing Daraja configuration may return `502`/`503 PROVIDER_ERROR`.
- “No body” means no request body. IDs in paths are UUID strings. Pagination and validation requirements apply even if omitted from an endpoint-specific list.

## Infrastructure health

### `GET /api/v1/health`

- **Purpose / access:** Verify that the backend process can reach PostgreSQL. Public infrastructure check.
- **Success:** `200 OK`; `{"status":"ok","database":"connected"}`.
- **Errors:** `503 Service Unavailable`; `{"status":"error","database":"disconnected"}`.
- **Security:** The response must not expose database credentials, hostnames, usernames, or internal connection details.

### `GET /api/v1/ready`

- **Purpose / access:** Verify PostgreSQL connectivity and that the required CampusStay schema, including `auth_sessions`, is present. Public infrastructure check.
- **Success:** `200 OK`; `{"status":"ready","database":"connected","schema":"ready"}`.
- **Errors:** `503 Service Unavailable`; a generic status body reports database connectivity and schema readiness without exposing SQL or missing object details.

## 1. Authentication and users

### `POST /api/v1/auth/register`

- **Purpose / access:** Create a student account. Public; role is assigned as `student`.
- **Headers/params:** `Content-Type: application/json`; no path/query parameters.
- **Body:** `{"email":"alex@example.edu","password":"Use-a-long-unique-password","first_name":"Alex","last_name":"Kimani","phone_number":"+254712345678"}` (`phone_number` optional).
- **Success:** `201 Created`; `{"data":{"id":"a12e4567-e89b-12d3-a456-426614174000","email":"alex@example.edu","first_name":"Alex","last_name":"Kimani","phone_number":"+254712345678","role":"student","created_at":"2026-01-01T10:00:00Z"}}`; establishes session cookie.
- **Errors:** `400 VALIDATION_ERROR`, `409 CONFLICT` for duplicate email, `429 RATE_LIMITED`, `500 INTERNAL_ERROR`.
- **Validation:** Normalize email; valid email and unique; password meets agreed minimum length/strength; required names non-empty and bounded; optional phone normalized to supported international format. Never accept role or hash from client.

### `POST /api/v1/auth/login`

- **Purpose / access:** Authenticate a user. Public.
- **Headers/params:** JSON; no path/query parameters.
- **Body:** `{"email":"alex@example.edu","password":"Use-a-long-unique-password"}`.
- **Success:** `200 OK`; sets session cookie and returns `{"data":{"id":"a12e4567-e89b-12d3-a456-426614174000","email":"alex@example.edu","first_name":"Alex","last_name":"Kimani","phone_number":"+254712345678","role":"student"}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED` (generic credentials message), `429 RATE_LIMITED`, `500 INTERNAL_ERROR`.
- **Validation:** Both fields required; apply rate limits; do not reveal whether the email exists.

### `POST /api/v1/auth/logout`

- **Purpose / access:** End the current session. Authenticated user, either role.
- **Headers/params:** Session cookie and CSRF/origin protection; no path/query/body.
- **Success:** `204 No Content`; expires/revokes the session.
- **Errors:** `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.
- **Validation:** Revoke only the caller's session; repeated logout may safely return `204`.

### `GET /api/v1/auth/me`

- **Purpose / access:** Read the current safe user profile. Authenticated user, either role.
- **Headers/params:** Session cookie; no query/body.
- **Success:** `200 OK`; `{"data":{"id":"a12e4567-e89b-12d3-a456-426614174000","email":"alex@example.edu","first_name":"Alex","last_name":"Kimani","phone_number":"+254712345678","role":"student","created_at":"2026-01-01T10:00:00Z","updated_at":"2026-01-01T10:00:00Z"}}`.
- **Errors:** `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.
- **Validation:** Resolve identity from the server session; never accept a user ID in the request.

### `PATCH /api/v1/users/me`

- **Purpose / access:** Update the caller's editable profile fields. Authenticated user, either role.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; no path/query.
- **Body:** `{"first_name":"Alexandra","phone_number":"+254712345678"}`; editable fields are `first_name`, `last_name`, `phone_number`.
- **Success:** `200 OK`; `{"data":{"id":"a12e4567-e89b-12d3-a456-426614174000","email":"alex@example.edu","first_name":"Alexandra","last_name":"Kimani","phone_number":"+254712345678","role":"student","updated_at":"2026-01-01T10:05:00Z"}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.
- **Validation:** At least one allowed field; reject unknown fields including `role`, `email`, and `password_hash`; names bounded/non-empty when provided; normalize optional phone.

## 2. Hostel management

### `GET /api/v1/hostels`

- **Purpose / access:** Browse active hostel listings. Public.
- **Headers/params:** Optional query: `q`, `page`, `page_size`; no body.
- **Success:** `200 OK`; `{"data":[{"id":"b12e4567-e89b-12d3-a456-426614174000","name":"North Campus Hostel","description":"Near the main campus.","address":"University Road","image_urls":[],"is_active":true}],"meta":{"page":1,"page_size":20,"total":1}}`.
- **Errors:** `400 VALIDATION_ERROR`, `500 INTERNAL_ERROR`.
- **Validation:** Bound/trim `q`; pagination limits apply; public results include active hostels only.

### `GET /api/v1/hostels/{hostel_id}`

- **Purpose / access:** Read an active hostel's details. Public.
- **Headers/params:** UUID path parameter; no query/body.
- **Success:** `200 OK`; `{"data":{"id":"b12e4567-e89b-12d3-a456-426614174000","name":"North Campus Hostel","description":"Near the main campus.","address":"University Road","image_urls":[],"is_active":true,"created_at":"2026-01-01T10:00:00Z"}}`.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Require a UUID; inactive hostels are not public.

### `GET /api/v1/admin/hostels`

- **Purpose / access:** List all hostel listings, including inactive records. Admin only.
- **Headers/params:** Session cookie; optional `q`, `page`, and `page_size`; no body.
- **Success:** `200 OK`; same collection shape as `GET /api/v1/hostels`, including each hostel's `is_active` state.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `500 INTERNAL_ERROR`.
- **Validation:** Search and pagination use the public listing rules. This endpoint is required to discover inactive records for reactivation.

### `POST /api/v1/admin/hostels`

- **Purpose / access:** Create hostel listing. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; no path/query.
- **Body:** `{"name":"North Campus Hostel","description":"Near the main campus.","address":"University Road","image_urls":[]}`.
- **Success:** `201 Created`; returns the created hostel as in the detail response.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `500 INTERNAL_ERROR`.
- **Validation:** Required trimmed name (maximum 120 characters), description (2000), address (300), and `image_urls` array (maximum 20 absolute HTTP(S) URLs, without credentials); server sets creator and active state. Unknown fields are rejected.

### `PATCH /api/v1/admin/hostels/{hostel_id}`

- **Purpose / access:** Update hostel listing fields. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; UUID path.
- **Body:** `{"description":"Updated description.","is_active":true}`; any subset of `name`, `description`, `address`, `image_urls`, `is_active`.
- **Success:** `200 OK`; `{"data":{"id":"b12e4567-e89b-12d3-a456-426614174000","name":"North Campus Hostel","description":"Updated description.","address":"University Road","image_urls":[],"is_active":true,"updated_at":"2026-01-01T10:05:00Z"}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID and at least one permitted field; validate each field as for create; reject creator/timestamp fields.

### `DELETE /api/v1/admin/hostels/{hostel_id}`

- **Purpose / access:** Deactivate a hostel (soft delete to preserve reservation history). Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection; UUID path; no body.
- **Success:** `204 No Content`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID; do not hard-delete referenced hostel/room history; behavior for existing future reservations must preserve those bookings and is an admin workflow concern.

## 3. Room management

### `GET /api/v1/hostels/{hostel_id}/rooms`

- **Purpose / access:** List active rooms and optional date-range availability. Public.
- **Headers/params:** UUID path; optional `check_in`, `check_out`, `guest_count`, `page`, `page_size`; no body.
- **Success:** `200 OK`; `{"data":[{"id":"c12e4567-e89b-12d3-a456-426614174000","hostel_id":"b12e4567-e89b-12d3-a456-426614174000","room_number":"A-12","description":"Two-person room","nightly_rate":"1250.00","capacity":2,"is_active":true,"available":true}],"meta":{"page":1,"page_size":20,"total":1}}`.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Hostel UUID; if either date is provided, both valid dates required and checkout after check-in; guest count must be a positive integer; only active rooms in active hostels are listed. `guest_count` filters out rooms whose capacity is too small. When both dates are supplied, only rooms with no overlapping `awaiting_payment` or `confirmed` booking are returned, with `available: true`; unavailable rooms are omitted rather than presented as bookable.

### `GET /api/v1/rooms/{room_id}`

- **Purpose / access:** Read active room details. Public.
- **Headers/params:** UUID path; no query/body.
- **Success:** `200 OK`; `{"data":{"id":"c12e4567-e89b-12d3-a456-426614174000","hostel_id":"b12e4567-e89b-12d3-a456-426614174000","room_number":"A-12","description":"Two-person room","nightly_rate":"1250.00","capacity":2,"is_active":true}}`.
- **Errors:** `400 VALIDATION_ERROR`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID; expose only rooms whose hostel is active.

### `GET /api/v1/admin/hostels/{hostel_id}/rooms`

- **Purpose / access:** List all rooms for a hostel, including inactive rooms and rooms under an inactive hostel. Admin only.
- **Headers/params:** Session cookie; UUID hostel path; optional `page` and `page_size`; no body.
- **Success:** `200 OK`; the standard room collection shape, including each room's `is_active` state.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Require a valid hostel UUID. Use this endpoint to find inactive rooms for reactivation.

### `POST /api/v1/admin/hostels/{hostel_id}/rooms`

- **Purpose / access:** Create a room in an active hostel. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; UUID hostel path.
- **Body:** `{"room_number":"A-12","description":"Two-person room","nightly_rate":"1250.00","capacity":2}`.
- **Success:** `201 Created`; `{"data":{"id":"c12e4567-e89b-12d3-a456-426614174000","hostel_id":"b12e4567-e89b-12d3-a456-426614174000","room_number":"A-12","description":"Two-person room","nightly_rate":"1250.00","capacity":2,"is_active":true}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `500 INTERNAL_ERROR`.
- **Validation:** Positive decimal rate with at most 10 integer and 2 fractional digits, positive 32-bit integer capacity, room number (maximum 50 characters), and description (maximum 2000); unique room number within hostel; active parent hostel required. Unknown fields, including client-supplied availability state, are rejected.

### `PATCH /api/v1/admin/rooms/{room_id}`

- **Purpose / access:** Update room details or listing state. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; UUID path.
- **Body:** `{"nightly_rate":"1350.00","is_active":true}`; subset of `room_number`, `description`, `nightly_rate`, `capacity`, `is_active`.
- **Success:** `200 OK`; `{"data":{"id":"c12e4567-e89b-12d3-a456-426614174000","hostel_id":"b12e4567-e89b-12d3-a456-426614174000","room_number":"A-12","description":"Two-person room","nightly_rate":"1350.00","capacity":2,"is_active":true}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID and one allowed field; same constraints as create; `is_active` must be boolean; capacity cannot be lowered below guests on affected `awaiting_payment` or `confirmed` bookings. Unknown fields are rejected.

### `DELETE /api/v1/admin/rooms/{room_id}`

- **Purpose / access:** Deactivate a room while retaining its booking history. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection; UUID path; no body.
- **Success:** `204 No Content`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID; soft-deactivate only; do not remove referenced booking/payment history.

## 4. Booking and reservations

### `POST /api/v1/bookings`

- **Purpose / access:** Reserve an available room and create its payment obligation. Student only.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; no path/query.
- **Body:** `{"room_id":"c12e4567-e89b-12d3-a456-426614174000","check_in":"2026-09-01","check_out":"2026-09-04","guest_count":2}`.
- **Success:** `201 Created`; `{"data":{"id":"d12e4567-e89b-12d3-a456-426614174000","room_id":"c12e4567-e89b-12d3-a456-426614174000","check_in":"2026-09-01","check_out":"2026-09-04","guest_count":2,"total_amount":"3750.00","currency":"KES","status":"awaiting_payment","payment":{"id":"e12e4567-e89b-12d3-a456-426614174000","status":"pending","amount":"3750.00","currency":"KES"}}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `500 INTERNAL_ERROR`.
- **Validation:** Require active room/hostel, valid checkout-exclusive dates, positive guest count within capacity, and no active overlap. Server calculates nights and amount from persisted rate. In a database transaction create booking and one payment; database exclusion conflict maps to `409`.

### `GET /api/v1/bookings`

- **Purpose / access:** List caller's booking history. Student only.
- **Headers/params:** Session cookie; optional `status`, `page`, `page_size`; no body.
- **Success:** `200 OK`; `{"data":[{"id":"d12e4567-e89b-12d3-a456-426614174000","room_id":"c12e4567-e89b-12d3-a456-426614174000","check_in":"2026-09-01","check_out":"2026-09-04","guest_count":2,"total_amount":"3750.00","currency":"KES","status":"awaiting_payment"}],"meta":{"page":1,"page_size":20,"total":1}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.
- **Validation:** Status must be a defined booking status; always scope to session user, ignoring any user ID supplied by client.

### `GET /api/v1/bookings/{booking_id}`

- **Purpose / access:** Read one booking with payment summary. Owning student or admin.
- **Headers/params:** Session cookie; UUID path; no query/body.
- **Success:** `200 OK`; returns the booking response from create with safe payment status.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID; student access is owner-scoped; avoid disclosing another user's record existence (return `404`).

Bookings are reserved and priced in one PostgreSQL transaction. The database exclusion constraint and room-row lock prevent overlapping reservations from exceeding whole-room capacity; checkout is exclusive, so a new stay may begin on the previous booking's checkout date. The authenticated student is always the owner; client-supplied user IDs, prices, and statuses are not accepted.

## 5. Payments

### `GET /api/v1/payments/{payment_id}`

- **Purpose / access:** Read authoritative payment status. Owning student or admin.
- **Headers/params:** Session cookie; UUID path; no query/body.
- **Success:** `200 OK`; returns the payment amount/status and linked booking status in a `data` envelope.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Require UUID; enforce owner scope through booking; admins may read any payment. `processing` means an attempt is underway or unresolved, not that payment succeeded.

### `GET /api/v1/payments/{payment_id}/attempts/{attempt_id}`

- **Purpose / access:** Read one M-Pesa attempt. Payment owner or admin.
- **Headers/params:** Session cookie; payment and attempt UUIDs; no query/body.
- **Success:** `200 OK`; returns attempt ID, payment ID, amount, attempt status, checkout request ID, result code, reconciliation flag, and receipt only after verified success.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `500 INTERNAL_ERROR`.
- **Validation:** Student access is scoped through the booking owner; another user's attempt returns `404`.

## 6. M-Pesa STK Push

### `POST /api/v1/payments/{payment_id}/mpesa-stk-push`

- **Purpose / access:** Request an STK prompt for the persisted full payment. Owning student only.
- **Headers/params:** Session cookie, CSRF/origin protection, JSON; UUID path; required `Idempotency-Key` header (8–128 safe characters).
- **Body:** `{"phone_number":"+254712345678"}`.
- **Success:** `202 Accepted`; response includes `payment_id`, `attempt_id`, `status: "pending"`, server-derived amount, and provider checkout ID when available. Repeating the same key and phone returns the same attempt; a different key while an attempt is pending/unknown returns `409`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `502 PROVIDER_ERROR`, `503 PROVIDER_ERROR`, `500 INTERNAL_ERROR`.
- **Validation:** Require a normalized Kenyan mobile number; payment belongs to caller and its booking is awaiting payment; amount/reference/shortcode/callback URL are server-derived. STK Push accepts whole-KES amounts only; fractional-KES obligations are rejected rather than rounded. Persist a pending attempt before the network request. A timeout returns `202` with `status: "unknown"` and `reconciliation_required: true`; do not retry an uncertain attempt using a new key. Request acceptance is not proof of payment.

## 7. Payment callbacks

### `POST /api/v1/payments/mpesa/callback`

- **Purpose / access:** Receive asynchronous Daraja STK Push result. Public provider callback; no user session. Public reachability is required and does not mean callbacks are trusted.
- **Headers/params:** `Content-Type: application/json`; no query/path parameters beyond fixed path.
- **Body:** Daraja callback envelope, for example `{"Body":{"stkCallback":{"MerchantRequestID":"29115-34620561-1","CheckoutRequestID":"ws_CO_01012026100000000000000000","ResultCode":0,"ResultDesc":"The service request is processed successfully","CallbackMetadata":{"Item":[{"Name":"Amount","Value":3750},{"Name":"MpesaReceiptNumber","Value":"QAB123XYZ"},{"Name":"PhoneNumber","Value":254712345678}]}}}}`.
- **Success:** `200 OK`; `{"ResultCode":0,"ResultDesc":"Accepted"}` after durable processing or safe recording as unresolved. Daraja acknowledgment/retry behavior must be confirmed for the configured product/version.
- **Errors:** Malformed/unmatched callbacks must not mutate payment state; use provider-compatible acknowledgment where needed, while recording an observable internal error. Internal `500` is appropriate only when durable handling failed and provider retry semantics are confirmed. The callback sender does not receive application error details.
- **Validation:** Bound body size; validate required structure; correlate both checkout and merchant request IDs; independently query Daraja STK status before changing state; compare result codes, callback amount, and phone to persisted values; require a valid unique receipt; update attempt/payment/booking atomically; idempotently accept duplicates. Unknown or mismatched callbacks never confirm a booking. Daraja does not provide a documented cryptographic callback signature in this integration; public reachability and source IP are not treated as authentication.

## 8. Transaction history

### `GET /api/v1/users/me/transactions`

- **Purpose / access:** List the current student's M-Pesa attempts and receipt/status history. Student only.
- **Headers/params:** Session cookie; optional `status`, `from`, `to`, `page`, `page_size`; no body.
- **Success:** `200 OK`; `{"data":[{"id":"f12e4567-e89b-12d3-a456-426614174000","payment_id":"e12e4567-e89b-12d3-a456-426614174000","booking_id":"d12e4567-e89b-12d3-a456-426614174000","mpesa_receipt_number":null,"phone_number":"+254***45678","amount":"3750.00","status":"pending","created_at":"2026-08-01T10:00:00Z"}],"meta":{"page":1,"page_size":20,"total":1}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `500 INTERNAL_ERROR`.
- **Validation:** Valid status/date range; always scope records through the caller's bookings; mask phone and exclude callback payload.

## 9. Administrative operations

### `GET /api/v1/admin/bookings`

- **Purpose / access:** Search reservation records for operations. Admin only.
- **Headers/params:** Session cookie; optional `status`, `hostel_id`, `check_in_from`, `check_in_to`, `page`, `page_size`; no body.
- **Success:** `200 OK`; `{"data":[{"id":"d12e4567-e89b-12d3-a456-426614174000","user_id":"a12e4567-e89b-12d3-a456-426614174000","room_id":"c12e4567-e89b-12d3-a456-426614174000","check_in":"2026-09-01","check_out":"2026-09-04","guest_count":2,"total_amount":"3750.00","currency":"KES","status":"confirmed","payment_status":"succeeded"}],"meta":{"page":1,"page_size":20,"total":1}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `500 INTERNAL_ERROR`.
- **Validation:** Validate status/date range, hostel UUID, and pagination; return minimum personal data required for administration.

### `GET /api/v1/admin/payment-reconciliation`

- **Purpose / access:** List payment attempts explicitly flagged for manual reconciliation. Admin only.
- **Headers/params:** Session cookie; no query/body.
- **Success:** `200 OK`; returns a bounded list of attempt, payment, and booking IDs/statuses, amount, checkout ID, and result code. No phone number or raw callback payload is included.
- **Errors:** `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `500 INTERNAL_ERROR`.

### `POST /api/v1/admin/payment-attempts/{attempt_id}/reconcile`

- **Purpose / access:** Query Daraja status for a persisted attempt and safely apply an independently verified result. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection; attempt UUID; no query/body.
- **Success:** `200 OK`; returns the reconciliation outcome. A provider result without settlement details remains flagged for manual review.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `502 PROVIDER_ERROR`, `500 INTERNAL_ERROR`.
- **Validation:** Requires stored provider checkout and merchant request IDs. Attempts without a checkout ID after a request timeout cannot be queried automatically and require manual provider-side investigation; do not resend the STK request.

### `POST /api/v1/admin/bookings/{booking_id}/expire`

- **Purpose / access:** Operationally expire one eligible unpaid reservation. Admin only.
- **Headers/params:** Session cookie, CSRF/origin protection; UUID path; no query/body.
- **Success:** `200 OK`; returns the booking with `status: "expired"` and its payment obligation with `status: "cancelled"`. Repeating an expiry for an already expired booking is idempotent.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `404 NOT_FOUND`, `409 CONFLICT`, `500 INTERNAL_ERROR`.
- **Validation:** Only due `awaiting_payment` bookings with no unresolved M-Pesa attempt may expire. Confirmed, processing, succeeded, pending-provider, or unknown-provider payments remain reserved.

### `GET /api/v1/admin/transactions`

- **Purpose / access:** Search M-Pesa attempts and payment records. Admin only.
- **Headers/params:** Session cookie; optional `status`, `from`, `to`, `page`, `page_size`; no body.
- **Success:** `200 OK`; `{"data":[{"id":"f12e4567-e89b-12d3-a456-426614174000","payment_id":"e12e4567-e89b-12d3-a456-426614174000","booking_id":"d12e4567-e89b-12d3-a456-426614174000","mpesa_receipt_number":"QAB123XYZ","phone_number":"+254***45678","amount":"3750.00","status":"succeeded","created_at":"2026-08-01T10:00:00Z"}],"meta":{"page":1,"page_size":20,"total":1}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `500 INTERNAL_ERROR`.
- **Validation:** Valid status/date range and pagination; mask phone number and exclude raw callback payload/secrets.

### `GET /api/v1/admin/reports/transactions/summary`

- **Purpose / access:** Aggregate transaction totals by status for an administrative date range. Admin only.
- **Headers/params:** Session cookie; optional `from`, `to` date query; no body.
- **Success:** `200 OK`; `{"data":{"from":"2026-08-01","to":"2026-08-31","currency":"KES","counts":{"pending":2,"succeeded":18,"failed":1},"amounts":{"succeeded":"67500.00"}}}`.
- **Errors:** `400 VALIDATION_ERROR`, `401 UNAUTHENTICATED`, `403 FORBIDDEN`, `500 INTERNAL_ERROR`.
- **Validation:** Require valid ordered dates when provided; aggregate persisted records using documented status definitions; do not treat pending attempts as revenue.

## Decisions requiring approval before implementation

1. Session-cookie persistence and CSRF mechanism are proposed, not yet deployment-approved. The API examples assume HttpOnly session cookies.
2. Daraja callback acknowledgment, available verification/reconciliation path, and provider retry behavior must be checked against the exact Daraja product/version before implementation.
3. Cancellation/refund endpoints and state transitions are omitted because policy is pending.
4. The configurable payment window defaults to 15 minutes; set `BOOKING_PAYMENT_WINDOW_MINUTES` (1–10080) to override it. Run `npm run bookings:expire` periodically from a supervised scheduler. Expiry is idempotent and skips pending/unknown/succeeded provider attempts. Payment attempts are committed before Daraja is called, so expiry sees and preserves in-flight attempts.
5. A provider-confirmed payment for an already expired booking is recorded as a succeeded payment/attempt, but the booking remains expired and the attempt is flagged for manual reconciliation. No automatic refund is performed.
6. STK Push Query independently confirms checkout/merchant correlation and provider result. The query response does not always return settlement metadata; when amount, phone, or receipt data cannot be independently corroborated, the attempt remains unresolved. Callbacks have no cryptographic signature validation.
7. An STK request that times out before a checkout ID is returned is never retried automatically. It remains reserved for manual provider-side investigation because Daraja offers no idempotency key for the outbound request.
8. Registration/password policy limits, administrator account provisioning, and image hosting/storage method need deployment/product policy; no public admin signup or file-upload endpoint is defined.
