# System architecture

## Runtime shape

The browser loads the React/Vite application. It calls a versioned Express REST API over HTTPS in deployed environments. The API owns validation, authentication/authorization, reservation rules, payment orchestration, and SQL access. PostgreSQL is the source of truth. Only the backend communicates with Daraja.

```mermaid
flowchart LR
  Browser[React client] -->|HTTPS /api/v1| API[Express REST API]
  API -->|parameterized SQL via pg| DB[(PostgreSQL)]
  API -->|OAuth token + STK Push| Daraja[Safaricom Daraja]
  Daraja -->|asynchronous callback| Callback[Public callback route]
  Callback --> API
  API -->|booking/payment/transaction reads| Browser
```

## Frontend architecture

`frontend/` is the only home for browser application source and browser end-to-end tests. `frontend/src/` contains the React/Vite app, shared shell, pages, styles, and feature modules; Member 02's hostel UI lives in `frontend/src/features/hostel-management/`. Member ownership is documented under `members/`, not implemented as a second frontend source tree. Integrate changes through reviewed pull requests. The browser may display payment state but must never assert that payment succeeded.

## Backend architecture

`backend/` hosts the Express application and versioned routes. Keep route registration, request validation, controllers, business services, and repositories distinct. Authentication middleware resolves the user; role middleware authorizes protected operations. Database work uses `pg` with parameterized SQL. The database/backend member owns shared pool and transaction utilities; feature owners own their business rules and repositories in coordination with that member.

The backend is organized around these modules:

| Module | Owner | Owns |
| --- | --- | --- |
| Shared UI | Member 01 | Layout, navigation, footer, auth screens, shared presentation |
| Hostel/rooms | Member 02 | Catalog, search/filter, room availability and admin editing |
| Authentication | Member 03 | Credentials, sessions, user profile, role checks |
| Booking | Member 04 | Reservation validation, pricing snapshot, overlap prevention, booking history |
| Database/backend infrastructure | Member 05 | PostgreSQL pool, SQL schema/migrations, shared transaction utilities |
| M-Pesa payments | Member 06 | Daraja client, STK Push, callback processing, payment state |
| Transactions/reporting | Member 07 | Transaction history and administrative summaries |
| QA | Member 08 | Test strategy, contract/integration tests, release checks |

## API communication and identity

All application endpoints use `/api/v1`. Authenticated requests use a server-managed session cookie (HttpOnly, Secure in production, SameSite=Lax) and JSON. The browser sends the cookie automatically; state-changing browser requests also require CSRF protection (same-site origin checks plus a CSRF token if the final session implementation requires one). Public catalog routes and the Daraja callback are exceptions. The callback has no end-user session and must be correlated to a stored checkout request and checked against provider data before state changes.

Session-cookie authentication is the initial proposed mechanism because it avoids exposing bearer credentials to browser JavaScript. Confirm cookie/session persistence and CSRF strategy before implementation if deployment constraints differ.

## Authentication flow

```mermaid
sequenceDiagram
  actor Student
  participant UI as React client
  participant API as Express API
  participant DB as PostgreSQL
  Student->>UI: Submit registration/login
  UI->>API: POST /api/v1/auth/register or /login
  API->>DB: Read/write user (password hash only)
  DB-->>API: User record
  API-->>UI: Set HttpOnly session cookie + safe user object
  UI->>API: Authenticated request with cookie
  API->>DB: Resolve session/user and authorize role
```

Password hashes and session secrets never go to the client. Login errors should not disclose whether an email exists.

## Booking workflow

The API derives price from the room record; it ignores any client-submitted price. It validates dates and guest count against room capacity. PostgreSQL's exclusion constraint prevents overlapping active reservations for one room using checkout-exclusive `[check_in, check_out)` date ranges. An `awaiting_payment` booking reserves the room until payment succeeds, the booking is explicitly expired, or an approved cancellation policy releases it. The timeout/expiry policy needs to be agreed before automatic expiry is implemented.

## M-Pesa payment workflow

```mermaid
sequenceDiagram
  actor Student
  participant UI as React client
  participant API as Express API
  participant DB as PostgreSQL
  participant Daraja as Safaricom Daraja
  Student->>UI: Enter phone and pay
  UI->>API: POST /api/v1/payments/{paymentId}/mpesa-stk-push
  API->>DB: Verify owner, amount, payment and booking state
  API->>Daraja: OAuth token, then STK Push (server-side credentials)
  Daraja-->>API: Accepted request and CheckoutRequestID
  API->>DB: Persist pending M-Pesa transaction
  API-->>UI: Accepted/pending, not paid
  Daraja->>API: POST /api/v1/payments/mpesa/callback
  API->>DB: Correlate, validate and atomically update transaction/payment/booking
  API-->>Daraja: Acknowledge callback
  UI->>API: GET booking/payment/transaction state
  API-->>UI: Authoritative status
```

An accepted STK request means only that a prompt was requested. A booking becomes `confirmed` only in the same database transaction that records a verified successful callback and marks the payment `succeeded`. Duplicate callbacks must not duplicate receipts or repeat state transitions.

## Transaction history

`payments` represent one full payment obligation for a booking. `mpesa_transactions` represent individual provider attempts and their receipts/results. A user's transaction view joins attempts through the payment and booking, filters by the authenticated user, and returns only safe provider fields. Administrative summaries aggregate persisted records, not frontend state.

## Module integration rules

- Each feature has one owner; shared cross-cutting infrastructure belongs to Member 05.
- API paths, JSON shapes, status values, and database columns are centralized in `API_DOCUMENTATION.md`, `API_CONTRACT.md`, and `DATABASE_DOCUMENTATION.md`.
- Changes to these contracts are proposed in a PR, reviewed by affected owners, and reflected in all relevant docs/migrations before implementation.
- Member 08 writes tests against the published contracts; they do not redefine behavior in tests.
- No module may directly expose Daraja credentials, make booking state depend on client claims, or independently create duplicate tables/endpoints.
