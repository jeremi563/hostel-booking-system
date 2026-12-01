# Tasks

- [ ] Confirm exact Daraja product/version callback and acknowledgment requirements.
- [ ] Implement server-side token handling and STK requests from persisted payment values.
- [ ] Persist one transaction attempt per provider request and correlate checkout IDs.
- [ ] Validate, verify, and idempotently process success/failure/duplicate/late callbacks.
- [ ] Atomically update transaction, payment, and booking through shared `pg` transaction utilities.
- [ ] Redact logs, protect credentials, handle timeouts/ambiguous results, and provide reconciliation.
- [ ] Test with sandbox/stubs; never use frontend success claims.
