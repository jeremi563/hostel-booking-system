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