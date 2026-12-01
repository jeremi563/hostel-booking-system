# Member 02 — Hostel management

Owns public hostel/room discovery, details, filtering, availability display, and administrator hostel/room management interfaces. Assigned source files are under `src/`. Administrators manage listings; self-service hostel-owner accounts are out of scope.

Use the central API and database contracts. Availability is date-range based for whole rooms; booking conflict guarantees belong to Member 04 and PostgreSQL, not the UI.
