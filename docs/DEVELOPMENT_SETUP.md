# Development setup

## Requirements

- Node.js 22.13+ LTS and npm.
- PostgreSQL 15+ with `btree_gist` available.
- Git, a terminal, and Postman (or equivalent HTTP client).
- A Daraja sandbox account only when payment integration is being tested; no credentials are needed for general setup.

## Clone and configure

```sh
git clone <repository-url>
cd hostel-booking-system
git switch main
cp .env.example .env
```

Edit `.env` for local PostgreSQL credentials and a generated local `SESSION_SECRET`. Keep `.env` untracked. Do not put Daraja credentials in frontend variables; Vite-exposed variables are public.

## PostgreSQL

Create a local role/database using your local PostgreSQL administration method; example with `psql` as a database administrator:

```sql
CREATE ROLE campusstay_app LOGIN PASSWORD 'replace-with-local-password';
CREATE DATABASE campusstay OWNER campusstay_app;
```

Apply the initial schema:

```sh
psql "postgresql://campusstay_app:replace-with-local-password@localhost:5432/campusstay" \
  -v ON_ERROR_STOP=1 -f database/migrations/001_initial_schema.sql
psql "postgresql://campusstay_app:replace-with-local-password@localhost:5432/campusstay" \
  -v ON_ERROR_STOP=1 -f database/migrations/002_auth_sessions.sql
```

The migration enables `pgcrypto` for UUID generation and `btree_gist` for overlap prevention. If the extensions are unavailable, install the PostgreSQL contrib package for your distribution or request database administrator support; do not remove the exclusion constraint as a workaround.

## Install and run

```sh
cd frontend && npm install
npm run dev
```

In another terminal:

```sh
cd backend && npm install
npm run dev
```

The backend currently mounts authentication and transaction routes under `/api/v1`, along with health and schema-readiness checks. Configure `FRONTEND_ORIGIN` to the exact browser origin. For cookie sessions, use the same hostname for the frontend and API (for example, both `localhost`); `localhost` and `127.0.0.1` are different cookie sites. Generate a high-entropy `SESSION_SECRET` (at least 32 characters in production) and keep it outside source control.

Hostel/room routes have no backend implementation yet. Booking still uses a placeholder database client, and payment routes remain unmounted pending callback validation and owner review. Do not treat those modules as integrated or expose their routes until the blockers are resolved.

## Checks and API testing

```sh
cd frontend && npm run lint && npm run build
cd backend && npm run lint
cd backend && npm run test:db:connection
cd backend && npm run test:db
cd backend && npm run test:auth
cd backend && npm run test:transactions
```

`npm run test:db` uses `TEST_DATABASE_URL` or the `TEST_PG*` variables when supplied. Otherwise it derives a local test database name by appending `_test` to `PGDATABASE`. The command refuses remote hosts and database names that are not test-only, creates the local test database if needed, applies unapplied SQL migrations, then runs the database suite. The database role must be allowed to create a database the first time. Tests truncate only this validated local `_test` database; they never connect to production.

The backend exposes `GET /api/v1/health` for database connectivity and `GET /api/v1/ready` for schema readiness. The test database runner applies all unapplied migrations, including the auth-session migration. Use the Postman requests/examples in `API_DOCUMENTATION.md` only for mounted endpoints.

Use the Postman requests/examples in `API_DOCUMENTATION.md` after corresponding endpoints are implemented. Use a disposable local database for tests; never use production data.

## Configuration reference

See the root `.env.example` for PostgreSQL, ports, frontend origin, session configuration, and server-side Daraja settings. Backend code must validate required environment variables at startup and fail explicitly when configuration is invalid.
