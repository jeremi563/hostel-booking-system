# API reference

Full shapes and errors: [central API documentation](../../docs/API_DOCUMENTATION.md).

- Public catalog: `GET /api/v1/hostels`, `GET /api/v1/hostels/{hostel_id}`.
- Public rooms: `GET /api/v1/hostels/{hostel_id}/rooms`, `GET /api/v1/rooms/{room_id}`.
- Admin catalog: `GET/POST /api/v1/admin/hostels`, `PATCH/DELETE /api/v1/admin/hostels/{hostel_id}`.
- Admin rooms: `GET/POST /api/v1/admin/hostels/{hostel_id}/rooms`, `PATCH/DELETE /api/v1/admin/rooms/{room_id}`.

Only admin users may access admin listings or mutate catalog data. Admin listings include inactive records; deletion deactivates records and preserves history. Reactivation uses `PATCH` with `is_active: true`. Public date-filtered room listings omit rooms with overlapping active bookings.
