# Integration guide

Member 04 creates the booking and its full payment obligation. Member 05 supplies PostgreSQL schema, unique IDs, and transaction utilities. Member 03 supplies authenticated owner checks for initiation; callbacks bypass user auth but require provider correlation/validation. Member 07 reads stored attempts without changing them; Member 01 displays server status. Coordinate Daraja sandbox/account setup outside source control and keep all credentials on the backend.
