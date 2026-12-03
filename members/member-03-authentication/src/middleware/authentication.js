
import { randomUUID } from "node:crypto";

/**
 * CampusStay - Member 03: Authentication & Users
 *
 * Resolves server-side sessions and enforces role-based access.
 * Cookie extraction and session persistence are injected by the
 * shared backend; this module creates neither.
 */

export class AuthenticationError extends Error {
  constructor(
    message = "Authentication required.",
    statusCode = 401,
    code = "UNAUTHENTICATED",
  ) {
    super(message);
    this.name = "AuthenticationError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

function sendAuthenticationError(req, res, error) {
  return res.status(error.statusCode).json({
    error: {
      code: error.code,
      message: error.message,
      details: [],
      request_id: req.id ?? `req_${randomUUID()}`,
    },
  });
}

export function createAuthenticationMiddleware({
  sessionService,
  getSessionId,
}) {
  if (!sessionService || !getSessionId) {
    throw new Error("Authentication middleware dependencies are required.");
  }

  async function authenticate(req, res, next) {
    const sessionId = getSessionId(req);

    if (!sessionId) {
      return sendAuthenticationError(req, res, new AuthenticationError());
    }

    let session;
    try {
      session = await sessionService.resolve(sessionId);
    } catch (error) {
      return next(error);
    }

    if (
      !session ||
      typeof session.userId !== "string" ||
      session.userId.length === 0
    ) {
      return sendAuthenticationError(req, res, new AuthenticationError());
    }

    if (!["student", "admin"].includes(session.role)) {
      return sendAuthenticationError(
        req,
        res,
        new AuthenticationError(
          "You do not have permission to perform this action.",
          403,
          "FORBIDDEN",
        ),
      );
    }

    req.auth = {
      userId: session.userId,
      sessionId: session.id ?? sessionId,
      role: session.role,
    };

    return next();
  }

  function requireRole(...allowedRoles) {
    if (
      allowedRoles.length === 0 ||
      allowedRoles.some((role) => !["student", "admin"].includes(role))
    ) {
      throw new Error("Valid allowed roles must be provided.");
    }

    return function authorizeRole(req, res, next) {
      if (
        !req.auth ||
        typeof req.auth.userId !== "string" ||
        req.auth.userId.length === 0
      ) {
        return sendAuthenticationError(req, res, new AuthenticationError());
      }

      if (!allowedRoles.includes(req.auth.role)) {
        return sendAuthenticationError(
          req,
          res,
          new AuthenticationError(
            "You do not have permission to perform this action.",
            403,
            "FORBIDDEN",
          ),
        );
      }

      return next();
    };
  }

  return {
    authenticate,
    requireRole,
  };
}
