
/**
 * CampusStay - Member 03: Authentication & Users
 *
 * Defines authentication and current-user API routes.
 *
 * Mount this router at /api/v1 in the shared backend.
 */

export function createAuthRoutes({
  authController,
  authenticate,
  protectStateChange,
  createRouter,
}) {
  if (
    !authController ||
    !authenticate ||
    !protectStateChange ||
    typeof createRouter !== "function"
  ) {
    throw new Error("Authentication route dependencies are required.");
  }

  const router = createRouter();

  // Public routes
  router.post(
    "/auth/register",
    protectStateChange,
    authController.register,
  );

  router.post(
    "/auth/login",
    protectStateChange,
    authController.login,
  );

  // Authenticated routes
  router.post(
    "/auth/logout",
    authenticate,
    protectStateChange,
    authController.logout,
  );

  router.get(
    "/auth/me",
    authenticate,
    authController.getCurrentUser,
  );

  router.patch(
    "/users/me",
    authenticate,
    protectStateChange,
    authController.updateProfile,
  );

  return router;
}
