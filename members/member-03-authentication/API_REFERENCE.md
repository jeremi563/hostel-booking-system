# API reference

Full request/response contract: [central API documentation](../../docs/API_DOCUMENTATION.md).

- `POST /api/v1/auth/register`
- `POST /api/v1/auth/login`
- `POST /api/v1/auth/logout`
- `GET /api/v1/auth/me`
- `PATCH /api/v1/users/me`

Registration cannot set role. Authentication state is resolved from the server session; browser identity claims are not trusted.
