import { paymentError, paymentValidationError } from "../errors.js";
import {
  getReconciliationQueue,
  getPaymentAttempt,
  getPaymentDetails,
  initiateStkPush,
} from "../services/daraja.service.js";
import { processCallback, reconcileAttempt } from "../services/callback.service.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function readUuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw paymentValidationError(field, "must be a valid UUID");
  }
  return value;
}

function assertAuthenticated(req) {
  if (
    !req.auth ||
    typeof req.auth.userId !== "string" ||
    req.auth.userId.length === 0
  ) {
    throw paymentError(
      401,
      "UNAUTHENTICATED",
      "Authentication is required.",
    );
  }
}

export function createPaymentController({
  db,
  withTransaction,
  provider,
}) {
  return {
    startStkPush: async (req, res) => {
      assertAuthenticated(req);
      const paymentId = readUuid(req.params.paymentId, "payment_id");
      if (
        !req.body ||
        typeof req.body !== "object" ||
        Array.isArray(req.body) ||
        Object.keys(req.body).some((key) => key !== "phone_number")
      ) {
        throw paymentValidationError("body", "contains unsupported fields");
      }
      const result = await initiateStkPush(
        db,
        {
          paymentId,
          userId: req.auth.userId,
          phone: req.body.phone_number,
          idempotencyKey: req.get("Idempotency-Key"),
        },
        withTransaction,
        provider,
      );
      return res.status(result.statusCode).json({ data: result.data });
    },

    mpesaCallback: async (req, res) => {
      try {
        await processCallback(db, req.body, withTransaction, provider);
      } catch {
        console.error("Payment callback persistence failed.", {
          request_id: req.id,
        });
        return res.status(503).json({
          ResultCode: 1,
          ResultDesc: "Callback could not be durably processed.",
        });
      }
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    },

    getPayment: async (req, res) => {
      assertAuthenticated(req);
      if (!["student", "admin"].includes(req.auth.role)) {
        throw paymentError(403, "FORBIDDEN", "You do not have access to this resource.");
      }
      const paymentId = readUuid(req.params.paymentId, "payment_id");
      const result = await getPaymentDetails(
        db,
        paymentId,
        req.auth.userId,
        req.auth.role,
      );
      return res.status(200).json(result);
    },

    getPaymentAttempt: async (req, res) => {
      assertAuthenticated(req);
      if (!["student", "admin"].includes(req.auth.role)) {
        throw paymentError(403, "FORBIDDEN", "You do not have access to this resource.");
      }
      const paymentId = readUuid(req.params.paymentId, "payment_id");
      const attemptId = readUuid(req.params.attemptId, "attempt_id");
      const result = await getPaymentAttempt(
        db,
        paymentId,
        attemptId,
        req.auth.userId,
        req.auth.role,
      );
      return res.status(200).json(result);
    },

    reconcilePaymentAttempt: async (req, res) => {
      assertAuthenticated(req);
      if (req.auth.role !== "admin") {
        throw paymentError(403, "FORBIDDEN", "Administrator access is required.");
      }
      if (Object.keys(req.query).length > 0) {
        throw paymentValidationError(
          Object.keys(req.query)[0],
          "is not allowed",
        );
      }
      if (
        req.body !== undefined &&
        (req.body === null ||
          typeof req.body !== "object" ||
          Array.isArray(req.body) ||
          Object.keys(req.body).length > 0)
      ) {
        throw paymentValidationError("body", "must be empty");
      }
      const attemptId = readUuid(req.params.attemptId, "attempt_id");
      const result = await reconcileAttempt(
        db,
        attemptId,
        withTransaction,
        provider,
      );
      return res.status(200).json({ data: result });
    },

    checkPaymentAttempt: async (req, res) => {
      assertAuthenticated(req);
      const paymentId = readUuid(req.params.paymentId, "payment_id");
      const attemptId = readUuid(req.params.attemptId, "attempt_id");
      const read = () =>
        getPaymentAttempt(db, paymentId, attemptId, req.auth.userId, "student");
      const current = await read();
      if (
        ["pending", "unknown"].includes(current.data.status) &&
        current.data.checkout_request_id
      ) {
        await reconcileAttempt(db, attemptId, withTransaction, provider);
      }
      return res.status(200).json(await read());
    },

    listReconciliationRequired: async (req, res) => {
      assertAuthenticated(req);
      if (req.auth.role !== "admin") {
        throw paymentError(403, "FORBIDDEN", "Administrator access is required.");
      }
      if (Object.keys(req.query).length > 0) {
        throw paymentValidationError(
          Object.keys(req.query)[0],
          "is not allowed",
        );
      }
      return res.status(200).json(await getReconciliationQueue(db));
    },
  };
}