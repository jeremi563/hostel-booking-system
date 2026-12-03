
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

export function createAuthenticationMiddleware({
  sessionService,
  getSessionId,
}) {
  if (!sessionService || !getSessionId) {
    throw new Error("Authentication middleware dependencies are required.");
  }

  async function authenticate(req, res, next) {
    try {
      const sessionId = getSessionId(req);

      if (!sessionId) {
        throw new AuthenticationError();
      }

      const session = await sessionService.resolve(sessionId);

      if (!session || !session.userId || !session.role) {
        throw new AuthenticationError();
      }

      req.auth = {
        userId: session.userId,
        sessionId: session.id ?? sessionId,
        role: session.role,
      };

      return next();
    }     } catch (error) {
      return next(error);
    }
  }

  function requireRole(...allowedRoles) {
    if (
      allowedRoles.length === 0 ||
      allowedRoles.some((role) => !["student", "admin"].includes(role))
    ) {
      throw new Error("Valid allowed roles must be provided.");
    }

    return function authorizeRole(req, res, next) {
      if (!req.auth) {
        return next(new AuthenticationError());
      }

      if (!allowedRoles.includes(req.auth.role)) {
        return next(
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
