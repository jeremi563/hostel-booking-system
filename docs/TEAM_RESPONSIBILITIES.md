# Team responsibilities and ownership

The eight member folders define implementation ownership, not separate products. Frontend source is implemented only under `frontend/`; backend source is integrated under `backend/`. Member folders retain ownership guides and backend work stubs where applicable, never duplicate browser source. Each member reads the whole project contract, stays within assigned scope, and coordinates interface changes with affected owners.

| Member | Module / owns | Dependencies | Expected deliverables and checks |
| --- | --- | --- | --- |
| 01 — Frontend & UI | `frontend/src/{App.jsx,components/{Navbar,Layout,Footer}.jsx,pages/{HomePage,LoginPage,RegisterPage}.jsx,styles/global.css}` | Auth contract from 03; catalog/booking/payment flows from 02/04/06/07 | Responsive accessible layout, navigation/footer, homepage, login/register UI; test component states, keyboard/accessibility, and API error/loading flows |
| 02 — Hostel management | Frontend UI in `frontend/src/features/hostel-management/`; hostel/room endpoints in `backend/src`; schema coordination with 05 | Database tables from 05; public/admin authorization from 03; UI shell from 01 | Hostel/room browse/detail/filter and admin forms; test filtering, validation, availability, inactive listings and API contract |
| 03 — Authentication & users | `members/member-03-authentication/src/{middleware,routes,controllers,services}/`; auth/user endpoints | Session/security decisions, `users` schema and pg infra from 05; UI integration from 01 | Registration, login/logout, current-user/profile, role/ownership middleware; test password handling, session lifecycle, role restrictions and errors |
| 04 — Booking & reservation | `members/member-04-booking/src/{routes,controllers,services,repositories}/`; booking routes/rules | Room/rate data from 02/05; authenticated identity from 03; payment obligation handoff to 06; tests with 08 | Server-priced booking, date/capacity validation, overlap prevention, history; test concurrent conflicts and transaction rollback |
| 05 — Database & backend infrastructure | `members/member-05-database-backend/src/{config,repositories,utils}/`; `database/migrations/` and backend shared DB config | Schema consumers from all feature owners; requires owner review of data changes | Native `pg` pool/config, SQL migrations, common transaction/error utilities; test migrations, constraints, pool behavior and rollback |
| 06 — M-Pesa payment integration | `members/member-06-mpesa-payments/src/{routes,controllers,services,providers}/`; payment and callback routes | Booking/payment records from 04/05; auth/ownership from 03; transaction views from 07 | Daraja token/STK/callback flow, idempotent verified payment state updates; test sandbox/stubs, duplicate/invalid/late callbacks, no false success |
| 07 — Transaction history & reporting | `members/member-07-transactions/src/{routes,controllers,services}/`; transaction endpoints and UI | Persisted attempts/payments from 05/06; auth/role checks from 03; UI shell from 01 | Student transaction history and admin reports; test scope/role filters, masking, pagination, status and totals |
| 08 — Testing & QA | `members/member-08-testing/{unit,integration}/`; browser E2E tests in `frontend/tests/e2e/`; shared `tests/` | Published interfaces and implementations from all members; schedules integration with each owner | Contract/regression suite, full booking-to-payment verification, defect reports and release checks; use synthetic data and non-production payment systems |

## Files and ownership rules

Frontend owners edit their assigned files directly in `frontend/src/`; do not create frontend implementation files under `members/`. Member 01 owns shared shell/presentation paths; Member 02 owns the hostel feature subtree. Member 08 owns cross-module browser tests in `frontend/tests/e2e/`. Backend module placeholders remain under the appropriate member directories during development and are integrated into `backend/src/` through reviewed PRs. Member 05 owns migrations and database infrastructure, not each feature's business rules. Feature members can own repositories for their feature in consultation with Member 05.

## Dependencies and handoffs

- Member 05 publishes stable schema/connection contracts before dependent implementations.
- Member 03 provides authenticated identity and role checks used by protected modules.
- Member 02 provides active room/rate/availability data; Member 04 uses it but owns reservation guarantees.
- Member 04 creates a booking and full payment obligation; Member 06 owns payment attempts and verified callback transitions.
- Member 07 reads persisted payment/transaction records; it does not initiate payments or change payment state.
- Member 01 consumes all user-facing module contracts and does not own server authorization or payment decisions.
- Member 08 validates integrated workflows and reports failures to the code owner; feature owners fix their code.

## Integration requirements

Every PR must state affected endpoints/schema/statuses, tests run, and integration dependencies. Contract changes require sign-off from every affected owner and an update to API/schema docs plus migration before implementation merges. Changes involving payment, auth, or reservation integrity need review by their owners and Member 05 when database behavior is involved.
