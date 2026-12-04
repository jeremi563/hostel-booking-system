import { randomUUID } from "node:crypto";
import express from "express";
import pool from "./config/database.js";
import { createAuthenticationIntegration } from "./integrations/authentication.js";
import { createHostelRouter } from "./features/hostel-management/routes.js";
import { createDarajaClient } from "../../members/member-06-mpesa-payments/src/providers/daraja.client.js";
import { createPaymentRoutes } from "../../members/member-06-mpesa-payments/src/routes/payment.routes.js";
import bookingModule from "../../members/member-04-booking/src/routes/booking.routes.js";
import bookingValidation from "../../members/member-04-booking/src/validation.js";
import { createTransactionRouter } from "../../members/member-07-transactions/src/routes/transaction.routes.js";
import { withTransaction } from "./utils/transaction.js";
import { createUploadRouter } from "./features/uploads/routes.js";

const REQUIRED_SCHEMA = {
  users: [
    "id",
    "email",
    "password_hash",
    "first_name",
    "last_name",
    "phone_number",
    "role",
    "created_at",
    "updated_at",
  ],
  auth_sessions: ["token_hash", "user_id", "expires_at", "last_seen_at"],
  hostels: ["id", "name", "description", "address", "image_urls", "is_active", "created_by"],
  rooms: [
    "id",
    "hostel_id",
    "room_number",
    "nightly_rate",
    "capacity",
    "is_active",
    "created_at",
    "updated_at",
  ],
  bookings: [
    "id",
    "user_id",
    "room_id",
    "check_in",
    "check_out",
    "guest_count",
    "total_amount",
    "currency",
    "status",
  ],
  payments: ["id", "booking_id", "amount", "currency", "status", "paid_at"],
  mpesa_transactions: [
    "id",
    "payment_id",
    "checkout_request_id",
    "mpesa_receipt_number",
    "idempotency_key",
    "phone_number",
    "amount",
    "status",
    "callback_payload",
    "reconciliation_required",
  ],
};

const ALLOWED_METHODS = new Set(["GET", "HEAD", "POST", "PATCH", "DELETE"]);
const ALLOWED_HEADERS = new Set([
  "content-type",
  "idempotency-key",
  "x-request-id",
]);
const { createBookingRouter } = bookingModule;
const { readPaymentWindowMinutes } = bookingValidation;

function getAllowedOrigins(env) {
  const configuredOrigin =
    env.FRONTEND_ORIGIN ??
    (env.NODE_ENV === "production" ? undefined : "http://127.0.0.1:5173");
  if (!configuredOrigin) {
    throw new Error("FRONTEND_ORIGIN must be configured in production.");
  }

  let parsedOrigin;
  try {
    parsedOrigin = new URL(configuredOrigin);
  } catch {
    throw new Error("FRONTEND_ORIGIN must be a valid absolute URL origin.");
  }

  if (
    parsedOrigin.origin !== configuredOrigin ||
    !["http:", "https:"].includes(parsedOrigin.protocol) ||
    parsedOrigin.username ||
    parsedOrigin.password ||
    (env.NODE_ENV === "production" && parsedOrigin.protocol !== "https:")
  ) {
    throw new Error("FRONTEND_ORIGIN must be an origin; production requires HTTPS.");
  }

  const origins = new Set([parsedOrigin.origin]);
  // In development the same site is reachable as localhost and 127.0.0.1.
  if (env.NODE_ENV !== "production") {
    const alias = { localhost: "127.0.0.1", "127.0.0.1": "localhost" }[parsedOrigin.hostname];
    if (alias) {
      origins.add(parsedOrigin.origin.replace(parsedOrigin.hostname, alias));
    }
  }
  return origins;
}

function createHttpError(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  return error;
}

function createCorsMiddleware(allowedOrigins) {
  return function cors(req, res, next) {
    const origin = req.get("origin");

    if (origin && !allowedOrigins.has(origin)) {
      return next(
        createHttpError(403, "FORBIDDEN", "Request origin is not allowed."),
      );
    }

    if (origin) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Expose-Headers", "X-Request-ID");
      res.vary("Origin");
    }

    if (req.method !== "OPTIONS") {
      return next();
    }

    if (!origin) {
      return next(
        createHttpError(403, "FORBIDDEN", "CORS preflight requires an Origin."),
      );
    }

    const requestedMethod = req.get("access-control-request-method");
    if (requestedMethod && !ALLOWED_METHODS.has(requestedMethod.toUpperCase())) {
      return next(
        createHttpError(403, "FORBIDDEN", "CORS method is not allowed."),
      );
    }

    const requestedHeaders = (req.get("access-control-request-headers") ?? "")
      .split(",")
      .map((header) => header.trim().toLowerCase())
      .filter(Boolean);
    if (requestedHeaders.some((header) => !ALLOWED_HEADERS.has(header))) {
      return next(
        createHttpError(403, "FORBIDDEN", "CORS request headers are not allowed."),
      );
    }

    res.setHeader(
      "Access-Control-Allow-Methods",
      [...ALLOWED_METHODS, "OPTIONS"].join(", "),
    );
    if (requestedHeaders.length > 0) {
      res.setHeader("Access-Control-Allow-Headers", requestedHeaders.join(", "));
    }
    res.setHeader("Access-Control-Max-Age", "600");
    res.vary("Access-Control-Request-Method");
    res.vary("Access-Control-Request-Headers");
    return res.status(204).end();
  };
}

export async function checkSchemaReadiness(db) {
  const tableNames = Object.keys(REQUIRED_SCHEMA);
  const result = await db.query(
    `SELECT table_name, column_name
       FROM information_schema.columns
      WHERE table_schema = current_schema()
        AND table_name = ANY($1::text[])`,
    [tableNames],
  );
  const availableColumns = new Map();
  for (const row of result.rows) {
    if (!availableColumns.has(row.table_name)) {
      availableColumns.set(row.table_name, new Set());
    }
    availableColumns.get(row.table_name).add(row.column_name);
  }

  const missing = [];
  for (const [tableName, columns] of Object.entries(REQUIRED_SCHEMA)) {
    for (const column of columns) {
      if (!availableColumns.get(tableName)?.has(column)) {
        missing.push(`${tableName}.${column}`);
      }
    }
  }

  if (missing.length > 0) {
    throw new Error("Required database schema is incomplete.");
  }
}

function errorResponse(req, res, statusCode, code, message, details = []) {
  return res.status(statusCode).json({
    error: {
      code,
      message,
      details,
      request_id: req.id,
    },
  });
}

export function createApp({
  db = pool,
  authIntegration,
  env = process.env,
  paymentProvider,
} = {}) {
  if (!db || typeof db.query !== "function") {
    throw new TypeError("The application requires a PostgreSQL-compatible pool.");
  }

  const allowedOrigins = getAllowedOrigins(env);
  const auth =
    authIntegration ??
    createAuthenticationIntegration({
      db,
      createRouter: () => express.Router(),
      allowedOrigins,
      env,
    });
  const provider = paymentProvider ?? createDarajaClient({ env });

  const app = express();
  app.disable("x-powered-by");
  app.use((req, res, next) => {
    req.id = `req_${randomUUID()}`;
    res.setHeader("X-Request-ID", req.id);
    return next();
  });
  app.use(createCorsMiddleware(allowedOrigins));
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/v1/health", async (_req, res) => {
    try {
      await db.query("SELECT 1");
      return res.status(200).json({ status: "ok", database: "connected" });
    } catch {
      return res
        .status(503)
        .json({ status: "error", database: "disconnected" });
    }
  });

  app.get("/api/v1/ready", async (_req, res) => {
    let database = "disconnected";
    try {
      await db.query("SELECT 1");
      database = "connected";
      await checkSchemaReadiness(db);
      return res
        .status(200)
        .json({ status: "ready", database: "connected", schema: "ready" });
    } catch (error) {
      console.error("Database readiness check failed:", error.message);
      return res.status(503).json({
        status: "error",
        database,
        schema: database === "connected" ? "not_ready" : "unknown",
      });
    }
  });

  app.use("/api/v1", auth.router);
  app.use(
    "/api/v1",
    createUploadRouter({
      authenticate: auth.authenticate,
      requireRole: auth.requireRole,
      protectStateChange: auth.protectStateChange,
      env,
    }),
  );
  app.use(
    "/api/v1",
    createTransactionRouter(db, () => express.Router(), auth.authenticate),
  );
  app.use(
    "/api/v1",
    createHostelRouter(
      db,
      () => express.Router(),
      auth.authenticate,
      auth.requireRole,
      auth.protectStateChange,
    ),
  );
  app.use(
    "/api/v1",
    createBookingRouter({
      createRouter: () => express.Router(),
      db,
      withTransaction,
      authenticate: auth.authenticate,
      requireRole: auth.requireRole,
      protectStateChange: auth.protectStateChange,
      windowMinutes: readPaymentWindowMinutes(
        env.BOOKING_PAYMENT_WINDOW_MINUTES,
      ),
    }),
  );
  app.use(
    "/api/v1",
    createPaymentRoutes({
      createRouter: () => express.Router(),
      db,
      withTransaction,
      authenticate: auth.authenticate,
      requireRole: auth.requireRole,
      protectStateChange: auth.protectStateChange,
      provider,
    }),
  );

  app.use((req, _res, next) => {
    next(createHttpError(404, "NOT_FOUND", "Route not found."));
  });

  app.use((error, req, res, _next) => {
    if (res.headersSent) {
      return;
    }

    let statusCode = Number.isInteger(error.statusCode)
      ? error.statusCode
      : Number.isInteger(error.status)
        ? error.status
        : 500;
    let code = error.code;
    let message = error.message;

    if (error.type === "entity.too.large") {
      statusCode = 413;
      code = "PAYLOAD_TOO_LARGE";
      message = "Request body is too large.";
    } else if (error.type === "entity.parse.failed") {
      statusCode = 400;
      code = "VALIDATION_ERROR";
      message = "Request body must contain valid JSON.";
    }

    if (statusCode < 400 || statusCode > 599) {
      statusCode = 500;
    }

    if (statusCode >= 500) {
      console.error("Unhandled API error:", error.message);
      code =
        statusCode === 502 && error.code === "PROVIDER_ERROR"
          ? "PROVIDER_ERROR"
          : "INTERNAL_ERROR";
      message = "An unexpected error occurred.";
    } else if (typeof code !== "string" || typeof message !== "string") {
      code = statusCode === 404 ? "NOT_FOUND" : "VALIDATION_ERROR";
      message = statusCode === 404 ? "Route not found." : "Request failed.";
    }

    return errorResponse(
      req,
      res,
      statusCode,
      code,
      message,
      Array.isArray(error.details) ? error.details : [],
    );
  });

  return app;
}

const app = createApp();

export default app;
