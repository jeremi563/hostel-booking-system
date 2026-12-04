import { paymentError } from "../errors.js";
import * as repository from "../repositories/payment.repository.js";
import { processVerifiedOutcome } from "./daraja.service.js";

const STILL_PROCESSING_CODE = 4999;

function readUniqueMetadata(items, name) {
  const matches = items.filter((item) => item?.Name === name);
  if (matches.length !== 1) {
    return null;
  }
  return matches[0].Value ?? null;
}

export function parseCallback(body) {
  const callback = body?.Body?.stkCallback;
  if (
    !callback ||
    typeof callback !== "object" ||
    typeof callback.CheckoutRequestID !== "string" ||
    callback.CheckoutRequestID.length > 128 ||
    typeof callback.MerchantRequestID !== "string" ||
    callback.MerchantRequestID.length > 128 ||
    !Number.isSafeInteger(callback.ResultCode) ||
    callback.ResultCode < 0
  ) {
    return null;
  }

  const result = {
    checkoutRequestId: callback.CheckoutRequestID,
    merchantRequestId: callback.MerchantRequestID,
    resultCode: callback.ResultCode,
    resultDescription:
      typeof callback.ResultDesc === "string"
        ? callback.ResultDesc.slice(0, 256)
        : "",
    amount: null,
    receipt: null,
    phone: null,
  };
  if (callback.ResultCode === 0) {
    const items = callback.CallbackMetadata?.Item;
    if (!Array.isArray(items) || items.length > 32) {
      return result;
    }
    result.amount = readUniqueMetadata(items, "Amount");
    result.receipt = readUniqueMetadata(items, "MpesaReceiptNumber");
    result.phone = readUniqueMetadata(items, "PhoneNumber");
  }
  return result;
}

function safeCallbackData(callback) {
  return {
    checkout_request_id: callback.checkoutRequestId,
    merchant_request_id: callback.merchantRequestId,
    result_code: callback.resultCode,
    amount: callback.amount,
    receipt: callback.receipt,
  };
}

async function retainUncertainCallback(db, attempt, callback, withTransaction, reason) {
  return withTransaction(async (client) => {
    const context = await repository.lockAttemptContext(client, attempt.id);
    if (!context?.attempt) {
      return { outcome: "ignored_unknown" };
    }
    if (context.attempt.status === "succeeded") {
      return { outcome: "duplicate" };
    }
    await repository.updateAttemptFromCallback(client, attempt.id, {
      status: "unknown",
      resultCode: callback.resultCode,
      resultDescription: reason,
      receipt: null,
      callbackPayload: safeCallbackData(callback),
      reconciliationRequired: true,
    });
    return { outcome: "needs_reconciliation" };
  }, db);
}

export async function processCallback(db, body, withTransaction, provider) {
  const callback = parseCallback(body);
  if (!callback) {
    return { outcome: "ignored_malformed" };
  }

  const attempt = await repository.findAttemptByCheckoutId(
    db,
    callback.checkoutRequestId,
  );
  if (!attempt) {
    return { outcome: "ignored_unknown" };
  }
  if (callback.merchantRequestId !== attempt.merchant_request_id) {
    return { outcome: "ignored_mismatch" };
  }
  if (attempt.status === "succeeded") {
    return { outcome: "duplicate" };
  }

  let verification;
  try {
    verification = await provider.queryStkPush({
      checkoutRequestId: callback.checkoutRequestId,
      merchantRequestId: callback.merchantRequestId,
    });
  } catch {
    return retainUncertainCallback(
      db,
      attempt,
      callback,
      withTransaction,
      "Daraja verification was unavailable; reconciliation is required.",
    );
  }

  const verifiedResultCode = Number(verification.ResultCode);
  const correlationMatches =
    verification.CheckoutRequestID === callback.checkoutRequestId &&
    verification.MerchantRequestID === callback.merchantRequestId &&
    Number.isSafeInteger(verifiedResultCode) &&
    verifiedResultCode >= 0 &&
    (verification.ResponseCode === undefined ||
      String(verification.ResponseCode) === "0") &&
    verifiedResultCode === callback.resultCode;
  if (!correlationMatches) {
    return retainUncertainCallback(
      db,
      attempt,
      callback,
      withTransaction,
      "Callback and Daraja verification did not correlate.",
    );
  }

  const amount =
    verification.Amount === undefined ? callback.amount : verification.Amount;
  const receipt =
    verification.MpesaReceiptNumber === undefined
      ? callback.receipt
      : verification.MpesaReceiptNumber;
  const phone =
    verification.PhoneNumber === undefined
      ? callback.phone
      : verification.PhoneNumber;
  const callbackAmountMatches =
    verification.Amount === undefined ||
    callback.amount === null ||
    Number(verification.Amount) === Number(callback.amount);
  const callbackReceiptMatches =
    verification.MpesaReceiptNumber === undefined ||
    callback.receipt === null ||
    verification.MpesaReceiptNumber === callback.receipt;
  const callbackPhoneMatches =
    verification.PhoneNumber === undefined ||
    callback.phone === null ||
    String(verification.PhoneNumber).replace(/\D/g, "") ===
      String(callback.phone).replace(/\D/g, "");
  if (
    !callbackAmountMatches ||
    !callbackReceiptMatches ||
    !callbackPhoneMatches
  ) {
    return retainUncertainCallback(
      db,
      attempt,
      callback,
      withTransaction,
      "Callback settlement details were incomplete or did not match Daraja verification.",
    );
  }

  return processVerifiedOutcome(
    db,
    {
      ...callback,
      amount,
      receipt,
      phone,
    },
    withTransaction,
  );
}

// Asks Daraja about attempts that are still open, so the dashboard stays
// correct even when a callback is delayed or never arrives.
export async function syncOpenAttempts(db, withTransaction, provider, limit = 5) {
  const attemptIds = await repository.listOpenAttemptIds(db, limit);
  for (const attemptId of attemptIds) {
    try {
      await reconcileAttempt(db, attemptId, withTransaction, provider);
    } catch {
      // Daraja is unavailable or still processing; try again on the next run.
      await repository.touchAttempt(db, attemptId);
    }
  }
  return attemptIds.length;
}

export async function reconcileAttempt(
  db,
  attemptId,
  withTransaction,
  provider,
) {
  const attempt = await repository.findAttemptForAdmin(db, attemptId);
  if (!attempt) {
    throw paymentError(404, "NOT_FOUND", "Payment attempt not found.");
  }
  if (!attempt.checkout_request_id || !attempt.merchant_request_id) {
    throw paymentError(
      409,
      "CONFLICT",
      "The attempt has no provider correlation identifiers; manual review is required.",
    );
  }

  let verification;
  try {
    verification = await provider.queryStkPush({
      checkoutRequestId: attempt.checkout_request_id,
      merchantRequestId: attempt.merchant_request_id,
    });
  } catch {
    throw paymentError(
      502,
      "PROVIDER_ERROR",
      "Daraja payment status could not be verified.",
    );
  }
  if (
    verification.CheckoutRequestID !== attempt.checkout_request_id ||
    verification.MerchantRequestID !== attempt.merchant_request_id ||
    (verification.ResponseCode !== undefined &&
      String(verification.ResponseCode) !== "0")
  ) {
    return retainUncertainCallback(
      db,
      attempt,
      {
        checkoutRequestId: attempt.checkout_request_id,
        merchantRequestId: attempt.merchant_request_id,
        resultCode: Number.isSafeInteger(Number(verification.ResultCode))
          ? Number(verification.ResultCode)
          : -1,
        amount: verification.Amount ?? null,
        receipt: verification.MpesaReceiptNumber ?? null,
      },
      withTransaction,
      "Daraja reconciliation response did not correlate.",
    );
  }

  const resultCode = Number(verification.ResultCode);
  if (resultCode === STILL_PROCESSING_CODE) {
    return { outcome: "still_processing" };
  }
  if (!Number.isSafeInteger(resultCode) || resultCode < 0) {
    return retainUncertainCallback(
      db,
      attempt,
      {
        checkoutRequestId: attempt.checkout_request_id,
        merchantRequestId: attempt.merchant_request_id,
        resultCode: -1,
        amount: verification.Amount ?? null,
        receipt: verification.MpesaReceiptNumber ?? null,
      },
      withTransaction,
      "Daraja reconciliation returned an invalid transaction result.",
    );
  }

  if (resultCode !== 0) {
    return processVerifiedOutcome(
      db,
      {
        checkoutRequestId: attempt.checkout_request_id,
        merchantRequestId: attempt.merchant_request_id,
        resultCode,
        resultDescription: verification.ResultDesc,
      },
      withTransaction,
    );
  }

  // Daraja's status query does not echo settlement details. If a success
  // callback was stored earlier (but could not be verified then), the query
  // above has now confirmed it, so its amount and receipt can be applied.
  const stored =
    attempt.callback_payload?.result_code === 0 &&
    attempt.callback_payload.receipt &&
    attempt.callback_payload.amount !== null
      ? attempt.callback_payload
      : null;
  const amount = verification.Amount ?? stored?.amount;
  const receipt = verification.MpesaReceiptNumber ?? stored?.receipt;
  const phone = verification.PhoneNumber ?? (stored ? attempt.phone_number : undefined);

  if (amount === undefined || receipt === undefined || phone === undefined) {
    return retainUncertainCallback(
      db,
      attempt,
      {
        checkoutRequestId: attempt.checkout_request_id,
        merchantRequestId: attempt.merchant_request_id,
        resultCode,
        amount: verification.Amount ?? null,
        receipt: verification.MpesaReceiptNumber ?? null,
      },
      withTransaction,
      "Daraja status did not include settlement details; manual reconciliation is required.",
    );
  }

  return processVerifiedOutcome(
    db,
    {
      checkoutRequestId: attempt.checkout_request_id,
      merchantRequestId: attempt.merchant_request_id,
      resultCode,
      resultDescription: verification.ResultDesc,
      amount,
      receipt,
      phone,
    },
    withTransaction,
  );
}
