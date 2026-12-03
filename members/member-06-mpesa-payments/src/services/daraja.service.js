import { sendStkPush } from '../providers/daraja.client.js';
export function normalizePhone(input) {
  const digits = String(input ?? '').replace(/\D/g, '');

  let phone = null;
  if (digits.length === 10 && digits.startsWith('0')) {
    phone = `254${digits.slice(1)}`;
  } else if (digits.length === 12 && digits.startsWith('254')) {
    phone = digits;
  }

  if (!phone || !/^254[17]\d{8}$/.test(phone)) {
    throw new Error('Invalid Kenyan phone number');
  }
  return phone;
}

export async function initiateStkPush(db, { paymentId, phone }) {
  const msisdn = normalizePhone(phone);

  const found = await db.query(
    'SELECT id, amount, status FROM payments WHERE id = $1',
    [paymentId]
  );
  const payment = found.rows[0];
  if (!payment) throw new Error('Payment not found');
  if (!['pending', 'failed'].includes(payment.status)) {
    throw new Error(`Payment cannot be started (status: ${payment.status})`);
  }

  const reply = await sendStkPush({
    phone: msisdn,
    amount: Math.ceil(Number(payment.amount)),
    accountReference: String(payment.id).slice(0, 12),
    description: 'Hostel booking',
  });

  await db.query(
    `INSERT INTO mpesa_transactions
       (payment_id, merchant_request_id, checkout_request_id, phone_number, amount, status)
     VALUES ($1, $2, $3, $4, $5, 'pending')`,
    [payment.id, reply.MerchantRequestID, reply.CheckoutRequestID, msisdn, payment.amount]
  );

  return { checkoutRequestId: reply.CheckoutRequestID, status: 'pending' };
}