# Member guidelines

## Get started

1. Clone the repository and switch to `main`.
2. Read `README.md`, `PROJECT_OVERVIEW.md`, `SYSTEM_ARCHITECTURE.md`, the API and database contracts, and your member directory's `README.md`.
3. Install Node.js 22, npm, and PostgreSQL 15+ with `btree_gist`; configure a local `.env` from `.env.example`.
4. Install dependencies from `frontend/` and `backend/` with `npm install`. Do not commit generated `node_modules/` or local `.env`.
5. Coordinate API/database questions with the listed owners before coding.

## Work and ownership

- Work only in your assigned module paths from `TEAM_RESPONSIBILITIES.md`, and coordinate shared files with their owner.
- All frontend application code and browser tests must be created under `frontend/`; do not put browser source in a member directory. Member folders retain assignment guides and backend work stubs where applicable.
- Integrate reviewed backend runtime code into `backend/src/`; do not leave duplicate runtime implementations in member workspaces.
- Keep the shared API and SQL schema contract unchanged unless a contract change is proposed and approved by all affected owners.
- Use mock adapters only in tests; do not add them as production fallbacks.

## Branch, commit, and PR

- Branch from `main`: `feature/member-01-short-description` through `feature/member-08-short-description`; use `fix/` or `docs/` for non-feature work.
- Commit in imperative Conventional Commit style, e.g. `feat(hostels): add listing filters`.
- Keep PRs small, identify the module owner, describe testing, note API/database impact, and update docs/migrations together.
- Target `main` in every pull request. Do not commit directly to `main`.
- Request review from each affected module owner; payments, schema, auth, and reservation concurrency need explicit expert review.

## Coordination and conflicts

- Use issues to assign one accountable owner and identify dependencies before implementation.
- Agree on interface and sample request/response before parallel frontend/backend work.
- Pull/rebase from `main` frequently. For conflicts, discuss semantics with both owners, preserve intended changes, and rerun tests; do not blindly choose one side or force-push `main`.
- Pair on integration when a change crosses modules. Member 08 tracks blockers and verifies the complete workflow.

## Testing

Run the module's focused tests plus lint/build. Use disposable databases and synthetic data. Report sandbox/manual requirements explicitly. See `TESTING_GUIDELINES.md` and the member-specific `TASKS.md`.
