import { collectionFrom, requestJson } from "./apiClient.js";

export async function getPayment(paymentId, { signal } = {}) {
  const payload = await requestJson(
    `/payments/${encodeURIComponent(paymentId)}`,
    { signal },
  );
  return payload?.data;
}

export async function getPaymentAttempt(paymentId, attemptId, { signal } = {}) {
  const payload = await requestJson(
    `/payments/${encodeURIComponent(paymentId)}/attempts/${encodeURIComponent(attemptId)}`,
    { signal },
  );
  return payload?.data;
}

export async function initiateStkPush(paymentId, phoneNumber, idempotencyKey) {
  const payload = await requestJson(
    `/payments/${encodeURIComponent(paymentId)}/mpesa-stk-push`,
    {
      method: "POST",
      headers: { "Idempotency-Key": idempotencyKey },
      body: { phone_number: phoneNumber },
    },
  );
  return payload?.data;
}

export async function getMyTransactions({
  status,
  from,
  to,
  page = 1,
  pageSize = 20,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (status) params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const payload = await requestJson(`/users/me/transactions?${params}`, {
    signal,
  });
  return collectionFrom(payload, "transaction history");
}

export async function getAdminTransactions({
  status,
  from,
  to,
  page = 1,
  pageSize = 20,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (status) params.set("status", status);
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const payload = await requestJson(`/admin/transactions?${params}`, {
    signal,
  });
  return collectionFrom(payload, "admin transaction list");
}

export async function getAdminTransactionSummary({ from, to, signal } = {}) {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const payload = await requestJson(
    `/admin/reports/transactions/summary?${params}`,
    { signal },
  );
  return payload?.data;
}

export async function getPaymentReconciliationQueue({ signal } = {}) {
  const payload = await requestJson("/admin/payment-reconciliation", { signal });
  if (!Array.isArray(payload?.data)) {
    throw new Error("The reconciliation response did not match the API contract.");
  }
  return payload.data;
}

export async function reconcilePaymentAttempt(attemptId) {
  const payload = await requestJson(
    `/admin/payment-attempts/${encodeURIComponent(attemptId)}/reconcile`,
    { method: "POST" },
  );
  return payload?.data;
}

export async function checkPaymentAttempt(paymentId, attemptId) {
  const payload = await requestJson(
    `/payments/${encodeURIComponent(paymentId)}/attempts/${encodeURIComponent(attemptId)}/check`,
    { method: "POST" },
  );
  return payload?.data;
}
