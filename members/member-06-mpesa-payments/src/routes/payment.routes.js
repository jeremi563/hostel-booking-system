import { createPaymentController } from "../controllers/payment.controller.js";

export function createPaymentRoutes({
  createRouter,
  db,
  withTransaction,
  authenticate,
  requireRole,
  protectStateChange,
  provider,
}) {
  if (
    typeof createRouter !== "function" ||
    !db ||
    typeof db.query !== "function" ||
    typeof db.connect !== "function" ||
    typeof withTransaction !== "function" ||
    typeof authenticate !== "function" ||
    typeof requireRole !== "function" ||
    typeof protectStateChange !== "function" ||
    !provider ||
    typeof provider.initiateStkPush !== "function" ||
    typeof provider.queryStkPush !== "function"
  ) {
    throw new Error("Payment routes require shared database, auth, transaction, and provider dependencies.");
  }

  const router = createRouter();
  const controller = createPaymentController({
    db,
    withTransaction,
    provider,
  });
  const studentMutation = [
    authenticate,
    protectStateChange,
    requireRole("student"),
  ];
  const adminMutation = [
    authenticate,
    protectStateChange,
    requireRole("admin"),
  ];

  router.post(
    "/payments/mpesa/callback",
    controller.mpesaCallback,
  );
  router.post(
    "/payments/:paymentId/mpesa-stk-push",
    ...studentMutation,
    controller.startStkPush,
  );
  router.get(
    "/payments/:paymentId/attempts/:attemptId",
    authenticate,
    controller.getPaymentAttempt,
  );
  router.post(
    "/payments/:paymentId/attempts/:attemptId/check",
    ...studentMutation,
    controller.checkPaymentAttempt,
  );
  router.get("/payments/:paymentId", authenticate, controller.getPayment);
  router.post(
    "/admin/payment-attempts/:attemptId/reconcile",
    ...adminMutation,
    controller.reconcilePaymentAttempt,
  );
  router.get(
    "/admin/payment-reconciliation",
    authenticate,
    requireRole("admin"),
    controller.listReconciliationRequired,
  );

  return router;
}