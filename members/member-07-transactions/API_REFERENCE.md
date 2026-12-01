# API reference

See the [central API contract](../../docs/API_DOCUMENTATION.md) for examples, filtering, pagination, and response fields.

- `GET /api/v1/users/me/transactions` — student-owned history.
- `GET /api/v1/admin/transactions` — administrator transaction search.
- `GET /api/v1/admin/reports/transactions/summary` — admin date-range totals.

Mask personal phone data; never expose raw callbacks or provider credentials.
