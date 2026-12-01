# API reference

This infrastructure module owns no public business endpoints. It supports the routes in the [central API contract](../../docs/API_DOCUMENTATION.md) with shared PostgreSQL connectivity and transaction behavior.

Schema source: `database/migrations/001_initial_schema.sql`. Driver: native `pg`, parameterized SQL only. Never expose database connection settings through the frontend or responses.
