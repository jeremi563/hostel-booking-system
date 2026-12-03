// =============================================================================
// transaction.routes.js  (Member 07)
//
// PURPOSE
//   Connects URLs to controller functions. Nothing else happens here.
//
// HOW TO MOUNT IT (done in backend/src/app.js, which is not Member 07's file):
//
//     import { createTransactionRouter } from "<path>/transaction.routes.js";
//     app.use("/api/v1", authenticationMiddleware);          // Member 03: sets req.auth
//     app.use("/api/v1", createTransactionRouter(pool));     // pool: Member 05's pg pool
//
// The full URLs below are written out here (instead of mounting this router
// at "/users" or "/admin") because the three endpoints live under different
// prefixes. Mounting at "/api/v1" gives:
//     GET /api/v1/users/me/transactions
//     GET /api/v1/admin/transactions
//     GET /api/v1/admin/reports/transactions/summary
// =============================================================================

import { Router } from "express";
import { createTransactionController } from "../controllers/transaction.controller.js";

export function createTransactionRouter(db) {
  const router = Router();
  const controller = createTransactionController(db);

  router.get("/users/me/transactions", controller.listMyTransactions);
  router.get("/admin/transactions", controller.listAllTransactions);
  router.get("/admin/reports/transactions/summary", controller.getSummary);

  return router;
}
