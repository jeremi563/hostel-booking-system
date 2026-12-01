# Member 06 — M-Pesa payment integration

Owns Daraja OAuth access, STK Push initiation, callback processing/verification, payment attempts, and payment status transitions. Assigned source placeholders are under `src/`.

Credentials remain server-side. STK acceptance is pending, not payment success. Only a verified, correlated callback can atomically mark a payment succeeded and its booking confirmed.
