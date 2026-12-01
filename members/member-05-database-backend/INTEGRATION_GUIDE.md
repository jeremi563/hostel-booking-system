# Integration guide

Publish schema and connection behavior before feature owners integrate repositories. Members 02–07 own feature-specific data access and business logic while using the shared pool/transaction seam. Coordinate migration changes with affected owners and update `DATABASE_DOCUMENTATION.md` plus API docs in the same change. The booking exclusion and atomic callback updates are correctness requirements, not optional optimizations.
