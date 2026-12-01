# Shared tests

This directory is reserved for cross-module test suites. Member 08 coordinates these tests; feature owners maintain focused unit tests in their owned modules. Tests must use disposable databases and synthetic data, and must verify the shared contracts rather than define new behavior. See `docs/TESTING_GUIDELINES.md`.
