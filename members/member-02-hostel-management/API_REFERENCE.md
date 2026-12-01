# API reference

Full shapes and errors: [central API documentation](../../docs/API_DOCUMENTATION.md).

- Public catalog: `GET /api/v1/hostels`, `GET /api/v1/hostels/{hostel_id}`.
- Public rooms: `GET /api/v1/hostels/{hostel_id}/rooms`, `GET /api/v1/rooms/{room_id}`.
- Admin catalog: `POST/PATCH/DELETE /api/v1/admin/hostels[/{hostel_id}]`.
- Admin rooms: `POST /api/v1/admin/hostels/{hostel_id}/rooms`, `PATCH/DELETE /api/v1/admin/rooms/{room_id}`.

Only admin users may mutate catalog data; deletion deactivates records and preserves history.
