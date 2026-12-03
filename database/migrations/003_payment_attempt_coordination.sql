ALTER TABLE mpesa_transactions
  ALTER COLUMN checkout_request_id DROP NOT NULL;

ALTER TABLE mpesa_transactions
  ADD COLUMN idempotency_key text,
  ADD COLUMN reconciliation_required boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX mpesa_transactions_payment_idempotency_key_uidx
  ON mpesa_transactions (payment_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
