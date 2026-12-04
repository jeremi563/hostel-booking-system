export async function lockPaymentRoom(client, paymentId, userId) {
  const result = await client.query(
    `SELECT r.id::text AS room_id, b.id::text AS booking_id
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
       JOIN rooms r ON r.id = b.room_id
      WHERE p.id = $1 AND b.user_id = $2
      FOR UPDATE OF r`,
    [paymentId, userId],
  );
  return result.rows[0] ?? null;
}

export async function lockPaymentAttempts(client, paymentId) {
  const result = await client.query(
    `SELECT id::text AS id, payment_id::text AS payment_id,
            idempotency_key, phone_number, amount::text AS amount, status,
            merchant_request_id, checkout_request_id,
            reconciliation_required, mpesa_receipt_number,
            result_code, result_description, created_at, updated_at
       FROM mpesa_transactions
      WHERE payment_id = $1
      ORDER BY id
      FOR UPDATE`,
    [paymentId],
  );
  return result.rows;
}

export async function lockPayment(client, paymentId) {
  const result = await client.query(
    `SELECT id::text AS id, booking_id::text AS booking_id,
            amount::text AS amount, currency, status, paid_at
       FROM payments
      WHERE id = $1
      FOR UPDATE`,
    [paymentId],
  );
  return result.rows[0] ?? null;
}

export async function lockBooking(client, bookingId) {
  const result = await client.query(
    `SELECT id::text AS id, status
       FROM bookings
      WHERE id = $1
      FOR UPDATE`,
    [bookingId],
  );
  return result.rows[0] ?? null;
}

export async function insertAttempt(client, attempt) {
  const result = await client.query(
    `INSERT INTO mpesa_transactions
       (payment_id, phone_number, amount, status, idempotency_key)
     VALUES ($1, $2, $3, 'pending', $4)
     RETURNING id::text AS id, payment_id::text AS payment_id,
               amount::text AS amount, phone_number, status,
               checkout_request_id, reconciliation_required`,
    [attempt.paymentId, attempt.phone, attempt.amount, attempt.idempotencyKey],
  );
  return result.rows[0];
}

export async function setPaymentProcessing(client, paymentId) {
  await client.query(
    `UPDATE payments
        SET status = 'processing', updated_at = now()
      WHERE id = $1 AND status IN ('pending', 'failed')`,
    [paymentId],
  );
}

export async function updateAttemptProviderResponse(
  client,
  attemptId,
  providerResponse,
) {
  const result = await client.query(
    `UPDATE mpesa_transactions
        SET merchant_request_id = $2,
            checkout_request_id = $3,
            updated_at = now()
      WHERE id = $1 AND status = 'pending'
      RETURNING id::text AS id`,
    [
      attemptId,
      providerResponse.MerchantRequestID,
      providerResponse.CheckoutRequestID,
    ],
  );
  return result.rowCount > 0;
}

export async function updateAttemptStatus(
  client,
  attemptId,
  { status, resultCode, resultDescription, reconciliationRequired },
) {
  await client.query(
    `UPDATE mpesa_transactions
        SET status = $2,
            result_code = $3,
            result_description = $4,
            reconciliation_required = $5,
            updated_at = now()
      WHERE id = $1`,
    [
      attemptId,
      status,
      resultCode ?? null,
      resultDescription,
      reconciliationRequired,
    ],
  );
}

export async function failPaymentIfNoActiveAttempts(
  client,
  paymentId,
  excludingAttemptId,
) {
  const active = await client.query(
    `SELECT 1
       FROM mpesa_transactions
      WHERE payment_id = $1
        AND id <> $2
        AND status IN ('pending', 'unknown')
      LIMIT 1`,
    [paymentId, excludingAttemptId],
  );
  if (active.rowCount === 0) {
    await client.query(
      `UPDATE payments
          SET status = 'failed', updated_at = now()
        WHERE id = $1 AND status = 'processing'`,
      [paymentId],
    );
  }
}

export async function findPaymentForOwner(db, paymentId, userId) {
  const result = await db.query(
    `SELECT p.id::text AS id, p.booking_id::text AS booking_id,
            p.amount::text AS amount, p.currency, p.status, p.paid_at,
            b.status AS booking_status
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
      WHERE p.id = $1 AND b.user_id = $2`,
    [paymentId, userId],
  );
  return result.rows[0] ?? null;
}

export async function findAttemptForOwner(db, paymentId, attemptId, userId) {
  const result = await db.query(
    `SELECT mt.id::text AS id, mt.payment_id::text AS payment_id,
            mt.amount::text AS amount, mt.status, mt.checkout_request_id,
            mt.reconciliation_required, mt.mpesa_receipt_number,
            mt.result_code, mt.result_description, mt.created_at,
            p.status AS payment_status
       FROM mpesa_transactions mt
       JOIN payments p ON p.id = mt.payment_id
       JOIN bookings b ON b.id = p.booking_id
      WHERE p.id = $1 AND mt.id = $2 AND b.user_id = $3`,
    [paymentId, attemptId, userId],
  );
  return result.rows[0] ?? null;
}

export async function findAttemptByCheckoutId(db, checkoutRequestId) {
  const result = await db.query(
    `SELECT mt.id::text AS id, mt.payment_id::text AS payment_id,
            mt.amount::text AS amount, mt.phone_number, mt.status,
            mt.checkout_request_id, mt.merchant_request_id,
            mt.reconciliation_required, mt.mpesa_receipt_number,
            p.booking_id::text AS booking_id, p.status AS payment_status,
            b.status AS booking_status
       FROM mpesa_transactions mt
       JOIN payments p ON p.id = mt.payment_id
       JOIN bookings b ON b.id = p.booking_id
      WHERE mt.checkout_request_id = $1`,
    [checkoutRequestId],
  );
  return result.rows[0] ?? null;
}

export async function findAttemptForAdmin(db, attemptId) {
  const result = await db.query(
    `SELECT mt.id::text AS id, mt.payment_id::text AS payment_id,
            mt.amount::text AS amount, mt.status, mt.checkout_request_id,
            mt.merchant_request_id, mt.reconciliation_required,
            mt.mpesa_receipt_number, mt.result_code, mt.result_description,
            mt.phone_number, mt.callback_payload, mt.created_at,
            p.booking_id::text AS booking_id, p.status AS payment_status,
            b.status AS booking_status
       FROM mpesa_transactions mt
       JOIN payments p ON p.id = mt.payment_id
       JOIN bookings b ON b.id = p.booking_id
      WHERE mt.id = $1`,
    [attemptId],
  );
  return result.rows[0] ?? null;
}

export async function lockAttemptContext(client, attemptId) {
  const context = await client.query(
    `SELECT r.id::text AS room_id, b.id::text AS booking_id,
            p.id::text AS payment_id
       FROM mpesa_transactions mt
       JOIN payments p ON p.id = mt.payment_id
       JOIN bookings b ON b.id = p.booking_id
       JOIN rooms r ON r.id = b.room_id
      WHERE mt.id = $1
      FOR UPDATE OF r`,
    [attemptId],
  );
  const row = context.rows[0];
  if (!row) {
    return null;
  }
  const attempts = await lockPaymentAttempts(client, row.payment_id);
  const payment = await lockPayment(client, row.payment_id);
  const booking = await lockBooking(client, row.booking_id);
  return {
    attempt: attempts.find((attempt) => attempt.id === attemptId) ?? null,
    attempts,
    payment,
    booking,
  };
}

export async function updateAttemptFromCallback(
  client,
  attemptId,
  update,
) {
  await client.query(
    `UPDATE mpesa_transactions
        SET status = $2,
            result_code = $3,
            result_description = $4,
            mpesa_receipt_number = COALESCE($5, mpesa_receipt_number),
            callback_payload = $6::jsonb,
            reconciliation_required = $7,
            completed_at = CASE
              WHEN $2 IN ('succeeded', 'failed', 'cancelled') THEN now()
              ELSE completed_at
            END,
            updated_at = now()
      WHERE id = $1`,
    [
      attemptId,
      update.status,
      update.resultCode,
      update.resultDescription,
      update.receipt,
      JSON.stringify(update.callbackPayload),
      update.reconciliationRequired,
    ],
  );
}

export async function updatePaymentFromProvider(client, paymentId, status) {
  await client.query(
    `UPDATE payments
        SET status = $2,
            paid_at = CASE WHEN $2 = 'succeeded' THEN COALESCE(paid_at, now()) ELSE paid_at END,
            updated_at = now()
      WHERE id = $1`,
    [paymentId, status],
  );
}

export async function confirmBooking(client, bookingId) {
  const result = await client.query(
    `UPDATE bookings
        SET status = 'confirmed', updated_at = now()
      WHERE id = $1 AND status = 'awaiting_payment'
      RETURNING id::text AS id`,
    [bookingId],
  );
  return result.rowCount > 0;
}

export async function getPayment(db, paymentId) {
  const result = await db.query(
    `SELECT p.id::text AS id, p.booking_id::text AS booking_id,
            p.amount::text AS amount, p.currency, p.status, p.paid_at,
            p.created_at, b.status AS booking_status
       FROM payments p
       JOIN bookings b ON b.id = p.booking_id
      WHERE p.id = $1`,
    [paymentId],
  );
  return result.rows[0] ?? null;
}

export async function getReconciliationAttempts(db, paymentId) {
  const result = await db.query(
    `SELECT id::text AS id, checkout_request_id, merchant_request_id,
            status, reconciliation_required
       FROM mpesa_transactions
      WHERE payment_id = $1 AND status IN ('pending', 'unknown')
      ORDER BY created_at, id`,
    [paymentId],
  );
  return result.rows;
}

export async function listReconciliationRequired(db) {
  const result = await db.query(
    `SELECT mt.id::text AS attempt_id, mt.payment_id::text AS payment_id,
            p.booking_id::text AS booking_id,
            mt.checkout_request_id, mt.status AS attempt_status,
            mt.amount::text AS amount, mt.result_code,
            mt.created_at, p.status AS payment_status,
            b.status AS booking_status
       FROM mpesa_transactions mt
       JOIN payments p ON p.id = mt.payment_id
       JOIN bookings b ON b.id = p.booking_id
      WHERE mt.reconciliation_required
         OR (mt.status = 'pending' AND mt.checkout_request_id IS NULL)
      ORDER BY mt.updated_at, mt.id
      LIMIT 100`,
  );
  return result.rows;
}

export async function listOpenAttemptIds(db, limit) {
  const result = await db.query(
    `SELECT id::text AS id
       FROM mpesa_transactions
      WHERE status IN ('pending', 'unknown')
        AND checkout_request_id IS NOT NULL
        AND created_at > now() - interval '24 hours'
        AND updated_at < now() - interval '30 seconds'
      ORDER BY updated_at
      LIMIT $1`,
    [limit],
  );
  return result.rows.map((row) => row.id);
}

export async function touchAttempt(db, attemptId) {
  await db.query("UPDATE mpesa_transactions SET updated_at = now() WHERE id = $1", [
    attemptId,
  ]);
}
