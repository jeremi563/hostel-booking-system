import { paymentError, paymentValidationError } from "../errors.js";
import * as repository from "../repositories/payment.repository.js";

const ACTIVE_ATTEMPT_STATUSES = new Set(["pending", "unknown"]);
const AMBIGUOUS_RESULT_CODES = new Set([1037]);

export function normalizePhone(input) {
  if (typeof input !== "string" || !/^[+()\d\s-]+$/.test(input.trim())) {
    throw paymentValidationError(
      "phone_number",
      "must be a valid Kenyan mobile number",
    );
  }
  const digits = input.replace(/\D/g, "");
  let normalized;
  if (digits.length === 10 && digits.startsWith("0")) {
    normalized = `254${digits.slice(1)}`;
  } else if (digits.length === 12 && digits.startsWith("254")) {
    normalized = digits;
  } else if (digits.length === 9 && /^[17]/.test(digits)) {
    normalized = `254${digits}`;
  }
  if (!normalized || !/^254[17]\d{8}$/.test(normalized)) {
    throw paymentValidationError(
      "phone_number",
      "must be a valid Kenyan mobile number",
    );
  }
  return normalized;
}

function validateIdempotencyKey(value) {
  if (
    typeof value !== "string" ||
    value.length < 8 ||
    value.length > 128 ||
    !/^[A-Za-z0-9._:-]+$/.test(value)
  ) {
    throw paymentValidationError(
      "Idempotency-Key",
      "must contain 8 to 128 safe characters",
    );
  }
  return value;
}

function toWholeKes(amount) {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(String(amount));
  if (!match) {
    throw new Error("Stored payment amount is not a valid KES decimal.");
  }
  if ((match[2] ?? "").padEnd(2, "0") !== "00") {
    throw paymentError(
      409,
      "CONFLICT",
      "M-Pesa STK Push supports whole-KES amounts only for this payment.",
    );
  }
  const whole = Number(match[1]);
  if (!Number.isSafeInteger(whole) || whole < 1) {
    throw paymentError(409, "CONFLICT", "The payment amount is not payable.");
  }
  return whole;
}

function attemptResponse(attempt, paymentId) {
  return {
    data: {
      payment_id: paymentId,
      attempt_id: attempt.id,
      status: attempt.status,
      amount: attempt.amount,
      checkout_request_id: attempt.checkout_request_id ?? null,
      reconciliation_required: attempt.reconciliation_required,
    },
  };
}

async function setInitiationOutcome(
  db,
  attemptId,
  withTransaction,
  { status, description, reconciliationRequired },
) {
  return withTransaction(async (client) => {
    const context = await repository.lockAttemptContext(client, attemptId);
    if (!context?.attempt) {
      throw paymentError(500, "INTERNAL_ERROR", "Payment attempt was not found.");
    }
    if (context.attempt.status !== "pending") {
      return context.attempt;
    }
    await repository.updateAttemptStatus(client, attemptId, {
      status,
      resultDescription: description,
      reconciliationRequired,
    });
    if (status === "failed") {
      await repository.failPaymentIfNoActiveAttempts(
        client,
        context.attempt.payment_id,
        attemptId,
      );
    }
    return {
      ...context.attempt,
      status,
      reconciliation_required: reconciliationRequired,
    };
  }, db);
}

export async function initiateStkPush(
  db,
  { paymentId, userId, phone, idempotencyKey },
  withTransaction,
  provider,
) {
  const normalizedPhone = normalizePhone(phone);
  const key = validateIdempotencyKey(idempotencyKey);
  try {
    provider.assertConfigured?.();
  } catch {
    throw paymentError(
      503,
      "PROVIDER_ERROR",
      "M-Pesa payment service is not configured.",
    );
  }

  const prepared = await withTransaction(async (client) => {
    const room = await repository.lockPaymentRoom(client, paymentId, userId);
    if (!room) {
      throw paymentError(404, "NOT_FOUND", "Payment not found.");
    }

    const attempts = await repository.lockPaymentAttempts(client, paymentId);
    const payment = await repository.lockPayment(client, paymentId);
    const booking = await repository.lockBooking(client, room.booking_id);
    if (!payment || !booking) {
      throw paymentError(404, "NOT_FOUND", "Payment not found.");
    }

    const previousAttempt = attempts.find(
      (attempt) => attempt.idempotency_key === key,
    );
    if (previousAttempt) {
      if (previousAttempt.phone_number !== normalizedPhone) {
        throw paymentError(
          409,
          "CONFLICT",
          "This idempotency key was already used with a different phone number.",
        );
      }
      return { attempt: previousAttempt, reused: true };
    }
    if (booking.status !== "awaiting_payment") {
      throw paymentError(
        409,
        "CONFLICT",
        "Only an awaiting-payment booking can be paid.",
      );
    }
    if (!["pending", "failed"].includes(payment.status)) {
      throw paymentError(
        409,
        "CONFLICT",
        "This payment obligation cannot accept another attempt.",
      );
    }
    if (attempts.some((attempt) => ACTIVE_ATTEMPT_STATUSES.has(attempt.status))) {
      throw paymentError(
        409,
        "CONFLICT",
        "A payment attempt is already active or requires reconciliation.",
      );
    }

    const amount = toWholeKes(payment.amount);
    const attempt = await repository.insertAttempt(client, {
      paymentId,
      phone: normalizedPhone,
      amount: payment.amount,
      idempotencyKey: key,
    });
    await repository.setPaymentProcessing(client, paymentId);
    return { attempt, amount, reused: false };
  }, db);

  if (prepared.reused) {
    return {
      ...attemptResponse(prepared.attempt, paymentId),
      statusCode: ACTIVE_ATTEMPT_STATUSES.has(prepared.attempt.status) ? 202 : 200,
    };
  }

  let providerResponse;
  try {
    providerResponse = await provider.initiateStkPush({
      phone: normalizedPhone,
      amount: prepared.amount,
      accountReference: paymentId.slice(0, 12),
      description: "CampusStay booking",
    });
  } catch (error) {
    if (error?.outcome === "definite") {
      const failed = await setInitiationOutcome(
        db,
        prepared.attempt.id,
        withTransaction,
        {
          status: "failed",
          description: "Daraja rejected the payment request.",
          reconciliationRequired: false,
        },
      );
      throw paymentError(
        502,
        "PROVIDER_ERROR",
        "Daraja did not accept the payment request.",
        [{ attempt_id: failed.id }],
      );
    }

    const unknown = await setInitiationOutcome(
      db,
      prepared.attempt.id,
      withTransaction,
      {
        status: "unknown",
        description: "Provider outcome is uncertain; reconcile before retrying.",
        reconciliationRequired: true,
      },
    );
    return {
      ...attemptResponse(unknown, paymentId),
      statusCode: 202,
      data: {
        ...attemptResponse(unknown, paymentId).data,
        message: "Payment outcome is uncertain; do not retry before reconciliation.",
      },
    };
  }

  let updated;
  try {
    updated = await withTransaction(async (client) => {
      const context = await repository.lockAttemptContext(
        client,
        prepared.attempt.id,
      );
      if (!context?.attempt) {
        throw paymentError(500, "INTERNAL_ERROR", "Payment attempt was not found.");
      }
      if (context.attempt.status === "pending") {
        await repository.updateAttemptProviderResponse(
          client,
          prepared.attempt.id,
          providerResponse,
        );
        return {
          ...context.attempt,
          merchant_request_id: providerResponse.MerchantRequestID,
          checkout_request_id: providerResponse.CheckoutRequestID,
        };
      }
      return context.attempt;
    }, db);
  } catch {
    try {
      updated = await setInitiationOutcome(
        db,
        prepared.attempt.id,
        withTransaction,
        {
          status: "unknown",
          description:
            "Daraja accepted the request but local correlation needs reconciliation.",
          reconciliationRequired: true,
        },
      );
    } catch {
      throw paymentError(
        503,
        "PROVIDER_ERROR",
        "The payment request may have been accepted; do not retry before checking payment status.",
        [{ attempt_id: prepared.attempt.id }],
      );
    }
  }

  return {
    ...attemptResponse(updated, paymentId),
    statusCode: 202,
  };
}

export async function getPaymentDetails(db, paymentId, userId, role) {
  const payment =
    role === "admin"
      ? await repository.getPayment(db, paymentId)
      : await repository.findPaymentForOwner(db, paymentId, userId);
  if (!payment) {
    throw paymentError(404, "NOT_FOUND", "Payment not found.");
  }
  return {
    data: {
      id: payment.id,
      booking_id: payment.booking_id,
      amount: payment.amount,
      currency: payment.currency,
      status: payment.status,
      paid_at: payment.paid_at,
      booking_status: payment.booking_status,
    },
  };
}

export async function getPaymentAttempt(
  db,
  paymentId,
  attemptId,
  userId,
  role,
) {
  const attempt =
    role === "admin"
      ? await repository.findAttemptForAdmin(db, attemptId)
      : await repository.findAttemptForOwner(db, paymentId, attemptId, userId);
  if (!attempt || attempt.payment_id !== paymentId) {
    throw paymentError(404, "NOT_FOUND", "Payment attempt not found.");
  }
  return {
    data: {
      id: attempt.id,
      payment_id: attempt.payment_id,
      amount: attempt.amount,
      status: attempt.status,
      checkout_request_id: attempt.checkout_request_id,
      reconciliation_required: attempt.reconciliation_required,
      mpesa_receipt_number:
        attempt.status === "succeeded" ? attempt.mpesa_receipt_number : null,
      result_code: attempt.result_code,
      created_at: attempt.created_at,
      payment_status: attempt.payment_status,
    },
  };
}

export async function getReconciliationQueue(db) {
  const attempts = await repository.listReconciliationRequired(db);
  return {
    data: attempts.map((attempt) => ({
      attempt_id: attempt.attempt_id,
      payment_id: attempt.payment_id,
      booking_id: attempt.booking_id,
      checkout_request_id: attempt.checkout_request_id,
      attempt_status: attempt.attempt_status,
      payment_status: attempt.payment_status,
      booking_status: attempt.booking_status,
      amount: attempt.amount,
      result_code: attempt.result_code,
      created_at: attempt.created_at,
    })),
    meta: { total: attempts.length, limit: 100 },
  };
}

function parseProviderAmount(value) {
  if (!Number.isSafeInteger(Number(value)) || Number(value) < 1) {
    return null;
  }
  return `${Number(value)}.00`;
}

export async function processVerifiedOutcome(
  db,
  outcome,
  withTransaction,
) {
  const found = await repository.findAttemptByCheckoutId(
    db,
    outcome.checkoutRequestId,
  );
  if (!found) {
    return { outcome: "ignored_unknown" };
  }
  if (
    typeof outcome.merchantRequestId !== "string" ||
    outcome.merchantRequestId !== found.merchant_request_id
  ) {
    return { outcome: "ignored_mismatch" };
  }
  if (found.status === "succeeded") {
    return { outcome: "duplicate" };
  }
  if (found.status === "failed" || found.status === "cancelled") {
    if (Number(outcome.resultCode) !== 0) {
      return { outcome: "duplicate" };
    }
  }

  const resultCode = Number(outcome.resultCode);
  const safeCallback = {
    checkout_request_id: outcome.checkoutRequestId,
    merchant_request_id: outcome.merchantRequestId,
    result_code: Number.isInteger(resultCode) ? resultCode : null,
    amount: outcome.amount ?? null,
    receipt: outcome.receipt ?? null,
  };
  try {
    return await withTransaction(async (client) => {
    const context = await repository.lockAttemptContext(client, found.id);
    if (!context?.attempt || !context.payment || !context.booking) {
      return { outcome: "ignored_unknown" };
    }
    if (
      context.attempt.checkout_request_id !== outcome.checkoutRequestId ||
      context.attempt.merchant_request_id !== outcome.merchantRequestId
    ) {
      return { outcome: "ignored_mismatch" };
    }
    if (context.attempt.status === "succeeded") {
      return { outcome: "duplicate" };
    }

    if (!Number.isInteger(resultCode) || resultCode < 0) {
      await repository.updateAttemptFromCallback(client, found.id, {
        status: "unknown",
        resultCode: null,
        resultDescription: "Provider returned an invalid transaction result.",
        receipt: null,
        callbackPayload: safeCallback,
        reconciliationRequired: true,
      });
      return { outcome: "needs_reconciliation" };
    }

    if (resultCode !== 0) {
      if (AMBIGUOUS_RESULT_CODES.has(resultCode)) {
        await repository.updateAttemptFromCallback(client, found.id, {
          status: "unknown",
          resultCode,
          resultDescription:
            "Provider result is ambiguous; reconciliation is required.",
          receipt: null,
          callbackPayload: safeCallback,
          reconciliationRequired: true,
        });
        return { outcome: "needs_reconciliation" };
      }
      const status = resultCode === 1032 ? "cancelled" : "failed";
      await repository.updateAttemptFromCallback(client, found.id, {
        status,
        resultCode,
        resultDescription: "Provider reported that the payment did not succeed.",
        receipt: null,
        callbackPayload: safeCallback,
        reconciliationRequired: false,
      });
      await repository.failPaymentIfNoActiveAttempts(
        client,
        context.payment.id,
        found.id,
      );
      return { outcome: status };
    }

    const callbackAmount = parseProviderAmount(outcome.amount);
    const expectedAmount = parseProviderAmount(context.payment.amount);
    const normalizedPhone =
      typeof outcome.phone === "string"
        ? outcome.phone.replace(/\D/g, "")
        : String(outcome.phone ?? "");
    const phoneMatches =
      normalizedPhone.length === 12 &&
      normalizedPhone === context.attempt.phone_number;
    const receiptValid =
      typeof outcome.receipt === "string" &&
      /^[A-Za-z0-9]{5,20}$/.test(outcome.receipt);
    const amountMatches =
      callbackAmount !== null &&
      callbackAmount === expectedAmount &&
      callbackAmount === context.attempt.amount;
    if (!amountMatches || !phoneMatches || !receiptValid) {
      await repository.updateAttemptFromCallback(client, found.id, {
        status: "unknown",
        resultCode,
        resultDescription: "Provider success details did not match the stored payment.",
        receipt: null,
        callbackPayload: safeCallback,
        reconciliationRequired: true,
      });
      return { outcome: "needs_reconciliation" };
    }

    await repository.updateAttemptFromCallback(client, found.id, {
      status: "succeeded",
      resultCode,
      resultDescription: "Payment success verified with Daraja.",
      receipt: outcome.receipt,
      callbackPayload: safeCallback,
      reconciliationRequired:
        context.booking.status !== "awaiting_payment" ||
        context.payment.status === "succeeded",
    });
    await repository.updatePaymentFromProvider(
      client,
      context.payment.id,
      "succeeded",
    );

    if (context.booking.status === "awaiting_payment") {
      const confirmed = await repository.confirmBooking(
        client,
        context.booking.id,
      );
      if (!confirmed) {
        await repository.updateAttemptFromCallback(client, found.id, {
          status: "succeeded",
          resultCode,
          resultDescription: "Verified payment requires booking reconciliation.",
          receipt: outcome.receipt,
          callbackPayload: safeCallback,
          reconciliationRequired: true,
        });
        return { outcome: "late_payment_requires_reconciliation" };
      }
      return { outcome: "succeeded" };
    }

    return { outcome: "late_payment_requires_reconciliation" };
    }, db);
  } catch (error) {
    if (
      error?.code !== "23505" ||
      !String(error.constraint).includes("mpesa_receipt_number")
    ) {
      throw error;
    }
    return withTransaction(async (client) => {
      const context = await repository.lockAttemptContext(client, found.id);
      if (!context?.attempt) {
        return { outcome: "ignored_unknown" };
      }
      if (context.attempt.status === "succeeded") {
        return { outcome: "duplicate" };
      }
      await repository.updateAttemptFromCallback(client, found.id, {
        status: "unknown",
        resultCode,
        resultDescription:
          "Provider receipt conflicts with an existing transaction; manual review is required.",
        receipt: null,
        callbackPayload: safeCallback,
        reconciliationRequired: true,
      });
      return { outcome: "needs_reconciliation" };
    }, db);
  }
}