
/**
 * CampusStay - Member 03: Authentication & Users
 *
 * Handles HTTP requests and responses for authentication.
 * Business logic is delegated to auth.service.js.
 *
 * Session-cookie configuration is supplied by the shared backend.
 */

export function createAuthController({
  authService,
  setSessionCookie,
  clearSessionCookie,
}) {
  if (!authService || !setSessionCookie || !clearSessionCookie) {
    throw new Error("Authentication controller dependencies are required.");
  }

  return {
    // POST /api/v1/auth/register
    async register(req, res, next) {
      try {
        const result = await authService.register(req.body);

        await setSessionCookie(res, result.session);

        return res.status(201).json({
          data: result.user,
        });
      } catch (error) {
        next(error);
      }
    },

    // POST /api/v1/auth/login
    async login(req, res, next) {
      try {
        const result = await authService.login(req.body);

        await setSessionCookie(res, result.session);

        return res.status(200).json({
          data: result.user,
        });
      } catch (error) {
        next(error);
      }
    },

    // POST /api/v1/auth/logout
    async logout(req, res, next) {
      try {
        await authService.logout(req.auth.sessionId);

        await clearSessionCookie(res);

        return res.status(204).send();
      } catch (error) {
        next(error);
      }
    },

    // GET /api/v1/auth/me
    async getCurrentUser(req, res, next) {
      try {
        const user = await authService.getCurrentUser(req.auth.userId);

        return res.status(200).json({
          data: user,
        });
      } catch (error) {
        next(error);
      }
    },

    // PATCH /api/v1/users/me
    async updateProfile(req, res, next) {
      try {
        const user = await authService.updateProfile(
          req.auth.userId,
          req.body,
        );

        return res.status(200).json({
          data: user,
        });
      } catch (error) {
        next(error);
      }
    },
  };
}
