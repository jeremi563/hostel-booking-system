import pool from '../../../../backend/src/config/database.js';
import { initiateStkPush } from '../services/daraja.service.js';
import { processCallback } from '../services/callback.service.js';

export async function startStkPush(req, res) {
  try {
    const userId = req.auth?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const { paymentId } = req.params;
    const owned = await pool.query(
      `SELECT p.id FROM payments p
         JOIN bookings b ON b.id = p.booking_id
        WHERE p.id = $1 AND b.user_id = $2`,
      [paymentId, userId]
    );
    if (owned.rowCount === 0) {
      return res.status(404).json({ error: 'Payment not found' });
    }

    const result = await initiateStkPush(pool, {
      paymentId,
      phone: req.body?.phone,
    });
    return res.status(202).json(result);
  } catch (err) {
    if (err.message === 'Invalid Kenyan phone number') {
      return res.status(400).json({ error: err.message });
    }
    if (err.message.startsWith('Payment cannot be started')) {
      return res.status(409).json({ error: err.message });
    }
    console.error('STK push failed:', err.message);
    return res.status(502).json({ error: 'Could not start payment' });
  }
}

export async function mpesaCallback(req, res) {
  const client = await pool.connect();
  try {
    await processCallback(client, req.body);
  } catch (err) {
    console.error('Callback processing failed:', err.message);
  } finally {
    client.release();
  }
  return res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
}

export async function getPayment(req, res) {
  try {
    const userId = req.auth?.userId;
    if (!userId) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const found = await pool.query(
      `SELECT p.id, p.booking_id, p.amount, p.currency, p.status, p.paid_at
         FROM payments p
         JOIN bookings b ON b.id = p.booking_id
        WHERE p.id = $1 AND (b.user_id = $2 OR $3 = 'admin')`,
      [req.params.paymentId, userId, req.auth.role]
    );
    if (found.rowCount === 0) {
      return res.status(404).json({ error: 'Payment not found' });
    }
    return res.json(found.rows[0]);
  } catch (err) {
    console.error('Get payment failed:', err.message);
    return res.status(500).json({ error: 'Could not load payment' });
  }
}