// =============================================================================
// transaction.controller.js  (Member 07)
//
// PURPOSE
//   The "HTTP" layer. A controller receives the request (`req`), decides
//   whether the caller is allowed in, asks the service to do the work, and
//   sends the response (`res`). It contains no SQL and no business rules.
//
// WHO IS THE USER?
//   Member 03's authentication middleware must run BEFORE these handlers and
//   set `req.auth = { userId, sessionId, role }`. We do not build authentication
//   here. If `req.auth` is missing we answer 401, so the
//   endpoints are safe ("fail closed") even if the middleware is forgotten.
//
// WHY A FACTORY FUNCTION?
//   The handlers need a database connection (`db`). Member 05 owns the shared
//   connection pool, so whoever builds the app passes it in:
//       const controller = createTransactionController(pool);
// =============================================================================

import { randomUUID } from "node:crypto";
import {
  getTransactionSummary,
  listAdminTransactions,
  listStudentTransactions,
  TransactionValidationError,
} from "../services/transaction.service.js";

// Sends an error in the shared error format from docs/API_CONTRACT.md.
function sendError(req, res, status, code, message, details = []) {
  return res.status(status).json({
    error: {
      code,
      message,
      details,
      // Use the request id from the app's logging middleware if one exists;
      // otherwise make one so every error still carries an id.
      request_id: req.id ?? `req_${randomUUID()}`,
    },
  });
}

// Checks "is someone logged in, and do they have the right role?".
// Returns true if the request may continue. Otherwise it has already sent a
// 401 or 403 response and returns false - the handler must then `return`.
function isAllowed(req, res, requiredRole) {
  const auth = req.auth;

  if (
    !auth ||
    typeof auth.userId !== "string" ||
    auth.userId.length === 0
  ) {
    sendError(req, res, 401, "UNAUTHENTICATED", "Authentication is required.");
    return false;
  }

  if (auth.role !== requiredRole) {
    sendError(req, res, 403, "FORBIDDEN", "You do not have access to this resource.");
    return false;
  }

  return true;
}

// Turns any error thrown by the service into the right HTTP response.
function handleError(req, res, error) {
  if (error instanceof TransactionValidationError) {
    return sendError(req, res, 400, "VALIDATION_ERROR", error.message, error.details);
  }

  // Unexpected problem (database down, bug...). Log the message for
  // developers, but give the client only a generic message: never return SQL,
  // stack traces or database details.
  console.error("Transaction request failed:", error.message);
  return sendError(req, res, 500, "INTERNAL_ERROR", "An unexpected error occurred.");
}

export function createTransactionController(db) {
  // GET /api/v1/users/me/transactions  (students only)
  async function listMyTransactions(req, res) {
    if (!isAllowed(req, res, "student")) {
      return;
    }

    try {
      // IMPORTANT: the user id comes from req.auth (set by the login system),
      // NEVER from req.query or req.body. A `?user_id=...` parameter is
      // simply ignored, so a student cannot ask for someone else's records.
      const result = await listStudentTransactions(
        db,
        req.auth.userId,
        req.query,
      );
      return res.status(200).json(result);
    } catch (error) {
      return handleError(req, res, error);
    }
  }

  // GET /api/v1/admin/transactions  (admins only)
  async function listAllTransactions(req, res) {
    if (!isAllowed(req, res, "admin")) {
      return;
    }

    try {
      const result = await listAdminTransactions(db, req.query);
      return res.status(200).json(result);
    } catch (error) {
      return handleError(req, res, error);
    }
  }

  // GET /api/v1/admin/reports/transactions/summary  (admins only)
  async function getSummary(req, res) {
    if (!isAllowed(req, res, "admin")) {
      return;
    }

    try {
      const result = await getTransactionSummary(db, req.query);
      return res.status(200).json(result);
    } catch (error) {
      return handleError(req, res, error);
    }
  }

  return { listMyTransactions, listAllTransactions, getSummary };
}
