# Testing guidelines

Member 08 coordinates quality assurance; every feature owner writes focused tests for their own module. Tests must verify published behavior and must not redefine the shared API or database contract.

## Test levels

- **Unit:** deterministic validation, date/amount/status rules, response mapping, and isolated UI behavior.
- **Integration:** Express route to service/repository against a disposable PostgreSQL database; verify constraints and transaction rollback.
- **Contract/API:** requests and responses match `API_DOCUMENTATION.md`, including auth/role rules, validation, status codes, and error envelope.
- **End-to-end:** browser workflow from search through reservation, payment-pending display, callback result, and transaction history. Browser tests live under `frontend/tests/`; Member 08 owns cross-module E2E coverage.
- **Payment-provider:** sandbox/manual tests for Daraja request formation; deterministic stubs for callback success, failure, duplicate, malformed, and delayed cases.
- **Security:** authorization/ownership checks, input bounds, SQL parameterization, session/CSRF behavior, callback correlation, secret/log review, and rate limits.

## Booking-to-payment workflow

At minimum verify:

1. A public visitor can browse, but cannot create a booking or read private history.
2. A student can reserve a valid available whole room; the server computes total from nightly rate and dates.
3. Invalid dates, over-capacity guests, inactive rooms, and overlapping reservations are rejected.
4. An STK Push acceptance creates only a pending attempt; the booking is not confirmed.
5. Only a correlated, validated successful callback changes transaction/payment/booking together.
6. Duplicate and concurrent callbacks do not create duplicate receipts or repeated transitions.
7. Failed/ambiguous callbacks never mark the booking confirmed.
8. A student cannot read another user's booking/payment; an admin can access approved administrative reports.
9. A transaction failure rolls back every related financial/reservation state update.

## Test data and tools

Use synthetic accounts/phone numbers and a disposable local/test PostgreSQL database. Never call production Daraja or use real personal/payment data in automated tests. The project keeps dependencies minimal; select a JS test runner/API test library with owner agreement when test suites are implemented. Postman is suitable for manual API exploration; committed automated tests remain the regression source of truth.

## Pull request expectations

Run the relevant module tests, frontend/backend lint, and build checks. Add regression cases for defects. Document tests that require credentials or external sandbox access and keep them opt-in. Member 08 runs integration suites against the shared contract before pull requests merge to `main`.
