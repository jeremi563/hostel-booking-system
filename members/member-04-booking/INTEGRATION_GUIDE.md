# Integration guide

Member 02 supplies room/catalog data; Member 03 supplies authenticated identity; Member 05 owns schema and PostgreSQL transaction utilities; Member 06 consumes the generated payment obligation and alone confirms paid bookings. Member 07 reads persisted status; Member 01 presents it. Use a single database transaction for booking/payment creation and rely on the exclusion constraint for race-safe conflicts. Notify Member 08 of contract changes and concurrency cases.
