export function isKenyanPhone(value) {
  if (typeof value !== "string" || !/^[+()\d\s-]+$/.test(value.trim())) {
    return false;
  }
  const digits = value.replace(/\D/g, "");
  return /^(?:0[17]\d{8}|254[17]\d{8}|[17]\d{8})$/.test(digits);
}

export function paymentIsTerminal(payment, attempt) {
  return (
    ["succeeded", "failed", "cancelled", "refunded"].includes(payment?.status) ||
    ["confirmed", "expired", "cancelled"].includes(payment?.booking_status) ||
    ["succeeded", "failed", "cancelled"].includes(attempt?.status)
  );
}

export function getOutcomeMessage(payment, attempt) {
  if (payment?.status === "succeeded" && payment.booking_status === "confirmed") {
    return "Payment verified. Your booking is confirmed.";
  }
  if (payment?.status === "succeeded") {
    return "Payment was verified, but the booking is no longer active. Contact CampusStay support for manual review.";
  }
  if (attempt?.status === "unknown" || attempt?.reconciliation_required) {
    return "The payment outcome is still being checked. Do not retry this payment; refresh status later.";
  }
  if (attempt?.status === "pending") {
    return "STK Push requested. Approve the prompt on your phone; this does not confirm payment yet.";
  }
  if (payment?.status === "processing") {
    return "A payment attempt is still unresolved. Refresh the status and do not retry until its outcome is known.";
  }
  if (attempt?.status === "failed" || attempt?.status === "cancelled" || payment?.status === "failed") {
    return "This payment attempt did not complete. You can start another attempt explicitly.";
  }
  return "";
}
