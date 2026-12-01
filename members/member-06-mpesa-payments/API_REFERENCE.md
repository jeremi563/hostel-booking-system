# API reference

Full callback and endpoint details: [central API documentation](../../docs/API_DOCUMENTATION.md).

- `POST /api/v1/payments/{payment_id}/mpesa-stk-push` — authenticated student initiates prompt.
- `POST /api/v1/payments/mpesa/callback` — public provider callback; no user session.
- `GET /api/v1/payments/{payment_id}` — owner/admin reads authoritative status.

The initiation response is `202`/pending. Only verified callback processing changes payment and booking to success/confirmed.
