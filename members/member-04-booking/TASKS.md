# Tasks

- [ ] Validate active room, dates, guest count, and whole-room capacity.
- [ ] Compute a trusted total from stored nightly rate and checkout-exclusive dates.
- [ ] Atomically create booking and one payment obligation.
- [ ] Enforce no overlapping `awaiting_payment`/`confirmed` booking via approved database constraint.
- [ ] Implement owner-scoped booking list/detail and admin list.
- [ ] Coordinate payment handoff/status transitions with Member 06; test concurrent conflict and rollback.
- [ ] Do not implement cancellation, refunds, or automatic expiry until policy is approved.
