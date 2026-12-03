// =============================================================================
// REAL-HTTP test. It starts a small Express server and calls the three
// endpoints with fetch().
//
// The login in this file is a TEST-ONLY fake: it reads two headers and sets
// req.auth. Real login is Member 03's job.
// =============================================================================
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { createFakeDb, makeRow } from "./fake-db.js";

const requireFromBackend = createRequire(
  new URL("../../../backend/package.json", import.meta.url),
);
const express = requireFromBackend("express");
const { createTransactionRouter } = await import(
  "../src/routes/transaction.routes.js"
);

const STUDENT_ID = "11111111-1111-1111-1111-111111111111";

describe(
  "HTTP routes",
  { skip: false },
  () => {
    let server;
    let baseUrl;
    let db;

    function get(path, { role, userId } = {}) {
      const headers = {};
      if (role) {
        headers["x-test-role"] = role;
        headers["x-test-user-id"] = userId ?? STUDENT_ID;
      }
      return fetch(`${baseUrl}/api/v1${path}`, { headers });
    }

    before(async () => {
      db = createFakeDb({
        rows: [makeRow()],
        statusTotals: [{ status: "succeeded", count: 1, total_amount: "3750.00" }],
      });

      const app = express();
      app.use((req, _res, next) => {
        const role = req.get("x-test-role");
        if (role) {
          req.auth = {
            userId: req.get("x-test-user-id"),
            role,
            sessionId: "test-session",
          };
        }
        next();
      });
      app.use(
        "/api/v1",
        createTransactionRouter(
          db,
          () => express.Router(),
          (_req, _res, next) => next(),
        ),
      );

      server = app.listen(0, "127.0.0.1"); // port 0 = pick any free port
      await once(server, "listening");
      baseUrl = `http://127.0.0.1:${server.address().port}`;
    });

    after(() => {
      server?.close();
    });

    it("GET /users/me/transactions: 401 without login, 200 for a student, 403 for an admin", async () => {
      assert.equal((await get("/users/me/transactions")).status, 401);
      assert.equal((await get("/users/me/transactions", { role: "admin" })).status, 403);

      const response = await get("/users/me/transactions", { role: "student" });
      assert.equal(response.status, 200);
      const body = await response.json();
      assert.equal(body.data[0].phone_number, "+254***45678");
      assert.deepEqual(body.meta, { page: 1, page_size: 20, total: 1 });
    });

    it("ignores ?user_id= and always uses the logged-in student", async () => {
      db.calls.length = 0;
      await get("/users/me/transactions?user_id=someone-else", { role: "student" });
      assert.equal(db.calls[0].values[0], STUDENT_ID);
      assert.ok(!db.calls[0].values.includes("someone-else"));
    });

    it("GET /admin/transactions: 403 for a student, 200 for an admin, 400 for bad input", async () => {
      assert.equal((await get("/admin/transactions", { role: "student" })).status, 403);
      assert.equal((await get("/admin/transactions", { role: "admin" })).status, 200);

      const bad = await get("/admin/transactions?status=bogus", { role: "admin" });
      assert.equal(bad.status, 400);
      assert.equal((await bad.json()).error.code, "VALIDATION_ERROR");
    });

    it("GET /admin/reports/transactions/summary: admin only", async () => {
      assert.equal((await get("/admin/reports/transactions/summary")).status, 401);
      assert.equal((await get("/admin/reports/transactions/summary", { role: "student" })).status, 403);

      const response = await get("/admin/reports/transactions/summary", { role: "admin" });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).data.amounts.succeeded, "3750.00");
    });
  },
);
