# Coding standards

## JavaScript and React

- Use JavaScript ES modules, two-space indentation, semicolons, and double-quoted strings consistent with existing configs.
- Use descriptive `camelCase` variables/functions and `PascalCase` React component names; constants use `UPPER_SNAKE_CASE` only when genuinely constant configuration.
- Keep React components focused, accessible, and responsive. Use semantic HTML, labels, keyboard support, and avoid duplicating API/business rules in the UI.
- Keep network access in a feature API module; handle loading, empty, success, and error states explicitly.
- Do not add dependencies without an identified need and team approval.

## Express routes, controllers, services, middleware

- Route modules declare HTTP method/path and compose validation/auth middleware.
- Controllers translate HTTP input/output; services own business rules; repositories own SQL.
- Validate all client input at the HTTP edge and enforce authorization on the server for every protected resource.
- Use explicit async error propagation and centralized error formatting; do not swallow errors or return success-shaped fallbacks.
- Keep the callback public to the provider but tightly validate/correlate it and acknowledge only after durable processing.

## PostgreSQL and SQL

- Use native `pg`; no Prisma, Sequelize, TypeORM, query-builder ORM, or other ORM.
- Parameterize every user-controlled SQL value. Never interpolate user input into SQL text.
- Use migrations for schema changes. Preserve audit history and use restrictive foreign keys for bookings/payments.
- Use explicit transactions for operations that update multiple financial/reservation records; always release clients in `finally`.
- Store money in PostgreSQL `numeric`, expose decimal strings, and compute booking totals server-side.
- Prevent date-overlap races using the approved exclusion constraint; translate constraint violations to a stable `409 CONFLICT`.

## Security and errors

- Keep secrets in environment variables; never commit credentials, `.env`, session tokens, or real Daraja keys.
- Hash passwords with an approved password-hashing library before implementation; never log passwords or full payment payloads.
- Restrict admin operations by role and ensure users can only access their own records.
- Never trust frontend success claims or STK Push acceptance as payment confirmation.
- Return the common error envelope from `API_CONTRACT.md`; do not expose internal stack/SQL/provider details.

## Organization and naming

- Follow the ownership map in `TEAM_RESPONSIBILITIES.md`. Shared code belongs in shared paths only after owner review.
- Routes use plural resource names and `/api/v1`; JSON and database fields use `snake_case`.
- Keep all browser application source and browser end-to-end tests under `frontend/`, in the assigned owner paths documented in `TEAM_RESPONSIBILITIES.md`. Member folders contain task/ownership documentation, not duplicate frontend source.
- Backend module work may start in its assigned member workspace, but integrate reviewed runtime code into `backend/src/`; do not retain duplicate runtime copies.
- Add focused tests at the module's public interface and integration tests for shared workflows.

## Git and review

- Branch from `main` as `feature/member-0N-short-description`; use `fix/` or `docs/` variants when appropriate.
- Use imperative Conventional Commit-style messages, e.g. `feat(booking): validate room date overlap`.
- PRs target `main`, identify module owners, explain contract impact, provide tests, and update docs/migrations where needed.
- Require at least one reviewer from an affected module; cross-module/API/database/payment changes require review from each affected owner.
- Resolve conflicts by discussing ownership and preserving both intentional changes; never force-push `main`.
