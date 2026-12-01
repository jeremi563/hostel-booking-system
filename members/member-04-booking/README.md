# Member 04 — Booking & reservation

Owns whole-room reservation creation, server-side booking validation/pricing, status transitions, overlap prevention, and student booking history. Assigned source placeholders are under `src/`.

The server calculates full KES price from the room rate and stay duration. A successful booking starts `awaiting_payment`; it becomes `confirmed` only after Member 06 processes verified payment. Cancellation/refund and pending expiry policies await approval.
