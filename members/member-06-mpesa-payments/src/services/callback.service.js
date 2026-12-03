export function parseCallback(body) {
  const cb = body?.Body?.stkCallback;

  if (!cb || !cb.CheckoutRequestID || typeof cb.ResultCode !== 'number') {
    return null; // malformed, ignore it
  }

  const result = {
    checkoutRequestId: cb.CheckoutRequestID,
    resultCode: cb.ResultCode,
    resultDesc: cb.ResultDesc,
    status: cb.ResultCode === 0 ? 'succeeded' : 'failed',
    receipt: null,
    amount: null,
  };

  if (cb.ResultCode === 0) {
    const items = cb.CallbackMetadata?.Item ?? [];
    const get = (name) => items.find((i) => i.Name === name)?.Value ?? null;
    result.receipt = get('MpesaReceiptNumber');
    result.amount = get('Amount');
  }

  return result;
}

export async function processCallback(db, body) {
  const cb = parseCallback(body);
  if (!cb) return { outcome: 'ignored_malformed' };

  await db.query('BEGIN');
  try {
    const found = await db.query(
      'SELECT id, payment_id, amount, status FROM mpesa_transactions WHERE checkout_request_id = $1 FOR UPDATE',
      [cb.checkoutRequestId]
    );
    const tx = found.rows[0];
    if (!tx) {
      await db.query('ROLLBACK');
      return { outcome: 'ignored_unknown' };
    }
    if (tx.status !== 'pending') {
      await db.query('ROLLBACK');
      return { outcome: 'duplicate' };
    }

    const pay = await db.query(
      'SELECT id, booking_id FROM payments WHERE id = $1 FOR UPDATE',
      [tx.payment_id]
    );
    const payment = pay.rows[0];

    const safePayload = JSON.stringify({
      resultCode: cb.resultCode,
      resultDesc: cb.resultDesc,
      amount: cb.amount,
    });

    if (cb.status === 'succeeded') {
      const amountOk = Number(cb.amount) === Number(tx.amount);
      if (!amountOk || !cb.receipt) {
        await db.query(
          `UPDATE mpesa_transactions
             SET status = 'unknown', result_code = $2, result_description = $3,
                 callback_payload = $4, updated_at = now()
           WHERE id = $1`,
          [tx.id, cb.resultCode, cb.resultDesc, safePayload]
        );
        await db.query('COMMIT');
        return { outcome: 'needs_review' };
      }

      await db.query(
        `UPDATE mpesa_transactions
           SET status = 'succeeded', result_code = $2, result_description = $3,
               mpesa_receipt_number = $4, callback_payload = $5,
               completed_at = now(), updated_at = now()
         WHERE id = $1`,
        [tx.id, cb.resultCode, cb.resultDesc, cb.receipt, safePayload]
      );
      await db.query(
        `UPDATE payments SET status = 'succeeded', paid_at = now(), updated_at = now()
         WHERE id = $1 AND status IN ('pending', 'processing', 'failed')`,
        [payment.id]
      );
      await db.query(
        `UPDATE bookings SET status = 'confirmed', updated_at = now()
         WHERE id = $1 AND status = 'awaiting_payment'`,
        [payment.booking_id]
      );
      await db.query('COMMIT');
      return { outcome: 'succeeded' };
    }

    const txStatus = cb.resultCode === 1032 ? 'cancelled' : 'failed';
    await db.query(
      `UPDATE mpesa_transactions
         SET status = $2, result_code = $3, result_description = $4,
             callback_payload = $5, completed_at = now(), updated_at = now()
       WHERE id = $1`,
      [tx.id, txStatus, cb.resultCode, cb.resultDesc, safePayload]
    );
    await db.query(
      `UPDATE payments SET status = 'failed', updated_at = now()
       WHERE id = $1 AND status IN ('pending', 'processing')`,
      [payment.id]
    );
    await db.query('COMMIT');
    return { outcome: txStatus };
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  }
}