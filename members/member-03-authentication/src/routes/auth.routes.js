
/**
 * CampusStay - Member 03: Authentication & Users
 *
 * Defines authentication and current-user API routes.
 *
 * Mount this router at /api/v1 in the shared backend.
 */

import { Router } from "express";

export function createAuthRoutes({
  authController,
  authenticate,
  protectStateChange,
}) {
  if (!authController || !authenticate || !protectStateChange) {
    throw new Error("Authentication route dependencies are required.");
  }

  const router = Router();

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
