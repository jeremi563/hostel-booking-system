# CampusStay

CampusStay is a university hostel discovery, reservation, and payment platform. This repository is a collaboration-ready project foundation: its shared architecture, database schema, API contract, setup guidance, and eight member work areas are documented. Member-owned application source placeholders are intentionally empty.

## Start here

1. Read [the project overview](docs/PROJECT_OVERVIEW.md) and [system architecture](docs/SYSTEM_ARCHITECTURE.md).
2. Read [member responsibilities](docs/TEAM_RESPONSIBILITIES.md), then the `README.md` in your member directory.
3. Use the single shared contract in [API documentation](docs/API_DOCUMENTATION.md) and [database documentation](docs/DATABASE_DOCUMENTATION.md); do not invent parallel interfaces or schema.
4. Follow [development setup](docs/DEVELOPMENT_SETUP.md) and [member guidelines](docs/MEMBER_GUIDELINES.md).

## Repository map

| Path | Purpose |
| --- | --- |
| `frontend/` | Vite/React application shell and shared frontend configuration |
| `backend/` | Express API shell and shared backend configuration |
| `database/` | PostgreSQL schema and future migrations |
| `docs/` | Architecture, API contract, setup, payment, and team documentation |
| `tests/` | Shared test plan and future cross-module test suites |
| `members/` | Eight owned module work areas; source placeholders are empty |
| `scripts/` | Shared development/maintenance scripts |

## Current decisions

The initial contract targets one university; platform administrators manage hostel records; reservations cover a whole room; the full booking amount is due; a booking is confirmed only after verified payment. Cancellation and refund policy is unresolved and must be approved before implementing cancellation/refund behavior.

## Collaboration

`main` is the only shared branch. Each member creates a feature branch from `main` and opens a pull request back to `main`; do not create or use a `develop` branch.

## Development status

This is a scaffold, not a running application. No application features have been implemented. Dependency manifests and lockfiles are included; see [the setup guide](docs/DEVELOPMENT_SETUP.md) for installation and development commands.
