# M-Pesa payment integration

## Trust and ownership

Member 06 owns Daraja integration and payment processing; Member 05 owns shared PostgreSQL transaction infrastructure; Member 04 owns booking state and amount calculation; Member 07 owns transaction history. The browser never receives Daraja credentials and cannot set payment/booking status.

## Required server environment

Configure these server-only variables:

- `DARAJA_ENVIRONMENT` (`sandbox` or `production`; defaults from `DARAJA_BASE_URL`, otherwise sandbox outside production). `DARAJA_BASE_URL` must match the selected environment: `https://sandbox.safaricom.co.ke` or `https://api.safaricom.co.ke`.
- `DARAJA_CONSUMER_KEY`, `DARAJA_CONSUMER_SECRET`.
- `DARAJA_SHORTCODE`, `DARAJA_PASSKEY`.
- `DARAJA_CALLBACK_URL` (public HTTPS URL in an environment reachable by Safaricom).
- `DARAJA_TRANSACTION_TYPE` (`CustomerPayBillOnline` or `CustomerBuyGoodsOnline`).

Configuration is validated when payment initiation or provider verification is attempted. Production mode refuses sandbox selection, and production Daraja configuration requires `NODE_ENV=production` to prevent accidental live requests from local or test environments. Use sandbox credentials locally, store production secrets in deployment secret storage, rotate them when exposed, and never put `VITE_` in secret variable names.

## Access token and STK Push

The backend obtains a Daraja OAuth access token with server credentials and reuses it only for its provider-defined lifetime. The server initiates STK Push using the configured shortcode/passkey, a server-generated timestamp/password, amount from the persisted payment, customer phone, callback URL, and stable payment account reference/description. Validate and normalize the phone number before calling Daraja. Never accept amount, shortcode, callback URL, or credentials from the browser.

The initial STK response carries provider request identifiers and indicates request acceptance only. Require an `Idempotency-Key`; lock the room/payment in the same order used by expiry, persist a pending `mpesa_transactions` attempt, set the payment to `processing`, commit, and only then call Daraja. This protects the booking while the request is in flight. Use a whole-KES amount from the payment obligation; fractional amounts are rejected, never rounded.

If the provider times out after accepting a request, mark the attempt `unknown` and `reconciliation_required`, and never retry it automatically. If timeout happens before a checkout ID is returned, automatic STK query is impossible; keep the booking reserved for manual provider-side investigation.

## Callback processing

The callback endpoint is `POST /api/v1/payments/mpesa/callback`. It must be reachable over HTTPS without user login, but should use a difficult-to-guess route, strict body/schema/size limits, rate limiting, request logging without sensitive values, provider identifier correlation, and the strongest Daraja-supported verification available. Safaricom callbacks do not substitute for independent server-side verification when callback identity or content is uncertain; do not rely on source IP alone as authentication.

Processing requirements:

1. Parse the expected callback envelope and correlate both `CheckoutRequestID` and `MerchantRequestID` to one stored attempt.
2. Reject or safely record unknown/malformed callbacks without changing booking/payment state.
3. Independently query Daraja STK status for the stored checkout ID. Require matching checkout/merchant identifiers and result code; compare callback amount and phone to the persisted obligation/attempt. Require a syntactically valid, unique receipt. Do not use the callback alone as proof.
4. If query or callback data is incomplete, inconsistent, or uncertain, persist `unknown` plus `reconciliation_required`; do not change payment or booking state to success.
5. In one PostgreSQL transaction, lock room, attempts, payment, and booking in the same order as expiry; apply a verified result only if the stored state allows it.
6. On verified success for an awaiting-payment booking, persist receipt/result, mark attempt and payment `succeeded`, set `paid_at`, and mark the booking `confirmed` atomically.
7. On a verified failure/cancellation, update only the attempt/payment according to allowed transitions. Do not confirm the booking.
8. A verified late payment is recorded as succeeded, but the expired/cancelled booking remains unchanged and the attempt is flagged for manual review. No automatic refund is supported.
7. Treat repeated callbacks as idempotent; unique checkout/receipt constraints and conditional updates prevent duplicate effects.
8. Acknowledge according to Daraja's callback contract after durable handling; operational failure must be observable and retry/reconciliation-safe.

Do not store complete callback bodies indefinitely. If `callback_payload` is retained for audit/debugging, redact personal data/secrets, restrict access, and set a retention policy.

## Pending and failed outcomes

An accepted STK request remains `pending`; a timeout/ambiguous callback remains `unknown` and cannot be retried until reconciled. A definitely rejected attempt may be retried using a new idempotency key. The single `payments` row describes the booking obligation while each attempt is a separate M-Pesa transaction. Bookings are confirmed only after independently queried success. The 15-minute booking expiry skips pending/unknown/succeeded attempts and is safe against initiation/callback races.

## Verification and security

- Test against Daraja sandbox and simulated valid/invalid/duplicate/late callbacks; automated tests use a mocked provider and never issue real payments.
- Compare callback amount and IDs to persisted values, never frontend values.
- Enforce idempotency under concurrent duplicate deliveries.
- Use parameterized SQL and database transactions for related changes.
- Keep secrets server-side, mask phone numbers in logs/UI, redact provider payloads, and restrict administrator reports.
- Reconcile provider records with local transaction records before claiming payment success in uncertain cases.

## Trust limitations and operational review

Daraja callbacks do not include a cryptographic signature that this integration can validate. Public callback reachability and source IP are not authentication. STK Push Query independently confirms the checkout/merchant correlation and provider result; where it does not return amount, phone, or receipt, callback values are checked against the local obligation, format-validated, and constrained by unique receipt storage, but are not independently echoed by that query. Keep unresolved cases in the administrator reconciliation queue and confirm exact Daraja product/version behavior in sandbox before production deployment.
