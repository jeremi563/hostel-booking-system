# Integration guide

Coordinate test cases with each module owner before integration. Keep browser end-to-end test source in `frontend/tests/e2e/`; this member directory is for QA guidance and non-browser testing work. Use disposable PostgreSQL and synthetic users/phone numbers; use Daraja sandbox or deterministic provider stubs, never production funds or real personal data. Member 08 owns cross-module regression coverage but feature owners implement fixes. Require contract docs, migration updates, and callback/booking integrity checks before recommending merge to `main`.
