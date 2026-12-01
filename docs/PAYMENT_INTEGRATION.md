# M-Pesa payment integration

## Trust and ownership

Member 06 owns Daraja integration and payment processing; Member 05 owns shared PostgreSQL transaction infrastructure; Member 04 owns booking state and amount calculation; Member 07 owns transaction history. The browser never receives Daraja credentials and cannot set payment/booking status.

## Required server environment

The root `.env.example` documents:

- `DARAJA_BASE_URL` (sandbox during development).
- `DARAJA_CONSUMER_KEY`, `DARAJA_CONSUMER_SECRET`.
- `DARAJA_SHORTCODE`, `DARAJA_PASSKEY`.
- `DARAJA_CALLBACK_URL` (public HTTPS URL in an environment reachable by Safaricom).
- `DARAJA_TRANSACTION_TYPE`.

Use sandbox credentials locally, store production secrets in deployment secret storage, rotate them when exposed, and never put `VITE_` in secret variable names.

## Access token and STK Push

The backend obtains a Daraja OAuth access token with server credentials and reuses it only for its provider-defined lifetime. The server initiates STK Push using the configured shortcode/passkey, a server-generated timestamp/password, amount from the persisted payment, customer phone, callback URL, and stable payment account reference/description. Validate and normalize the phone number before calling Daraja. Never accept amount, shortcode, callback URL, or credentials from the browser.

The initial STK response carries provider request identifiers and indicates request acceptance only. Persist a pending `mpesa_transactions` attempt linked to the payment and return a pending response to the client. If the provider times out after accepting a request, do not blindly create unbounded retries; record the uncertainty and reconcile.

## Callback processing

The callback endpoint is `POST /api/v1/payments/mpesa/callback`. It must be reachable over HTTPS without user login, but should use a difficult-to-guess route, strict body/schema/size limits, rate limiting, request logging without sensitive values, provider identifier correlation, and the strongest Daraja-supported verification available. Safaricom callbacks do not substitute for independent server-side verification when callback identity or content is uncertain; do not rely on source IP alone as authentication.

Processing requirements:

1. Parse the expected callback envelope and correlate `CheckoutRequestID` to one stored transaction.
2. Reject or safely record unknown/malformed callbacks without changing booking/payment state.
3. Confirm expected amount and request identity; retain unresolved cases as pending/unknown and reconcile with Daraja rather than mark paid.
4. In one PostgreSQL transaction, lock the relevant payment/booking/attempt rows; apply the callback only if the stored state allows it.
5. On verified success, persist receipt/result, mark transaction and payment `succeeded`, set `paid_at`, and mark booking `confirmed` atomically.
6. On a verified failure/cancellation, update only the attempt/payment according to allowed transitions. Do not confirm the booking.
7. Treat repeated callbacks as idempotent; unique checkout/receipt constraints and conditional updates prevent duplicate effects.
8. Acknowledge according to Daraja's callback contract after durable handling; operational failure must be observable and retry/reconciliation-safe.

Do not store complete callback bodies indefinitely. If `callback_payload` is retained for audit/debugging, redact personal data/secrets, restrict access, and set a retention policy.

## Pending and failed outcomes

An accepted STK request remains `pending`; a timeout/ambiguous callback remains pending or `unknown`. A failed attempt can be retried only through an authorized, bounded payment flow. The single `payments` row describes the booking obligation while each attempt is a separate M-Pesa transaction. Bookings are confirmed only after verified successful payment. Pending booking expiry and cancellation/refund rules are not yet approved.

## Verification and security

- Test against Daraja sandbox and simulated valid/invalid/duplicate/late callbacks.
- Compare callback amount and IDs to persisted values, never frontend values.
- Enforce idempotency under concurrent duplicate deliveries.
- Use parameterized SQL and database transactions for related changes.
- Keep secrets server-side, mask phone numbers in logs/UI, redact provider payloads, and restrict administrator reports.
- Reconcile provider records with local transaction records before claiming payment success in uncertain cases.
