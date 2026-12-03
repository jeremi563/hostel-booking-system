# Integration guide

Publish schema and connection behavior before feature owners integrate repositories. Members 02–07 own feature-specific data access and business logic while using the shared pool/transaction seam. Runtime imports use `backend/src/config/database.js` and `backend/src/utils/transaction.js`; the `pg` pool must not be instantiated by individual feature modules.

Coordination contracts:

- Member 2 — hostel and room repository SQL must preserve active flags, room uniqueness, and foreign keys.
- Member 3 — authentication repository SQL must preserve unique emails and the `student`/`admin` role constraint.
- Member 4 — booking repository SQL must use the shared transaction pool and rely on the GiST overlap constraint.
- Member 6 — M-Pesa repository SQL must use unique checkout IDs and unique non-null receipts.
- Member 7 — transaction history queries must use the booking/payment/M-Pesa indexes and never expose secrets.
- Member 8 — integration tests must use `campusstay_test` and must not mutate development or production data.

Coordinate migration changes with affected owners and update `DATABASE_DOCUMENTATION.md` plus API docs in the same change. The booking exclusion and atomic callback updates are correctness requirements, not optional optimizations.
