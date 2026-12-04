# CampusStay

CampusStay is a university hostel discovery, reservation, and payment platform. This repository is a collaboration-ready project foundation: its shared architecture, database schema, API contract, setup guidance, and eight member work areas are documented. Frontend application source belongs under `frontend/`; member folders document ownership and retain backend work stubs where applicable.

## Start here

1. Read [the project overview](docs/PROJECT_OVERVIEW.md) and [system architecture](docs/SYSTEM_ARCHITECTURE.md).
2. Read [member responsibilities](docs/TEAM_RESPONSIBILITIES.md), then the `README.md` in your member directory.
3. Use the single shared contract in [API documentation](docs/API_DOCUMENTATION.md) and [database documentation](docs/DATABASE_DOCUMENTATION.md); do not invent parallel interfaces or schema.
4. Follow [development setup](docs/DEVELOPMENT_SETUP.md) and [member guidelines](docs/MEMBER_GUIDELINES.md).

## Repository map

| Path | Purpose |
| --- | --- |
| `frontend/` | Vite/React application, all browser source, styles, and browser tests |
| `backend/` | Express API shell and shared backend configuration |
| `database/` | PostgreSQL schema and future migrations |
| `docs/` | Architecture, API contract, setup, payment, and team documentation |
| `tests/` | Shared test plan and future cross-module test suites |
| `members/` | Eight assignment guides and backend module work areas |
| `scripts/` | Shared development/maintenance scripts |

## Current decisions

The initial contract targets one university; platform administrators manage hostel records; reservations cover a whole room; the full booking amount is due; a booking is confirmed only after verified payment. Cancellation and refund policy is unresolved and must be approved before implementing cancellation/refund behavior.

## Collaboration

`main` is the only shared branch. Each member creates a feature branch from `main` and opens a pull request back to `main`; do not create or use a `develop` branch.

### Frontend ownership

All browser application source and browser end-to-end tests live inside `frontend/`. Member 01 owns the shared shell, layout, and authentication presentation in `frontend/src/`; Member 02 owns hostel UI under `frontend/src/features/hostel-management/`. Their `members/` directories retain assignments and integration guides, not duplicate frontend source.

## Development status

This is a scaffold, not a running application. No application features have been implemented. Dependency manifests and lockfiles are included; see [the setup guide](docs/DEVELOPMENT_SETUP.md) for installation and development commands.

## Running the app

1. Copy `.env.example` to `.env`, fill it in, and apply `database/migrations/*.sql` in order.
2. `cd backend && npm install && npm run dev`
3. `cd frontend && npm install && npm run dev`
4. Register an account, then make it an administrator: `cd backend && npm run admin:promote -- you@example.com`

Hostel photos are saved in `backend/uploads/` (override with `UPLOAD_DIR`). Include that folder in backups, and use persistent storage when deploying.

For M-Pesa, `DARAJA_CALLBACK_URL` must be a public HTTPS URL that forwards to the backend port. While the backend runs it also checks open payments and releases overdue unpaid bookings every 30 seconds.
