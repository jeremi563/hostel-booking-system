import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { after, before, describe, it } from "node:test";

import {
  createAuthenticationMiddleware,
} from "../../../members/member-03-authentication/src/middleware/authentication.js";
import {
  createTransactionController,
} from "../../../members/member-07-transactions/src/controllers/transaction.controller.js";
import {
  createFakeDb,
  makeRow,
} from "../../../members/member-07-transactions/tests/fake-db.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const requireFromBackend = createRequire(new URL("../../package.json", import.meta.url));
const bookingController = requireFromBackend(
  resolve(repoRoot, "members/member-04-booking/src/controllers/booking.controller.js"),
).createBooking;
const bookingService = requireFromBackend(
  resolve(repoRoot, "members/member-04-booking/src/services/booking.service.js"),
);

const studentA = {
  id: "11111111-1111-4111-8111-111111111111",
  role: "student",
};
const studentB = {
  id: "22222222-2222-4222-8222-222222222222",
  role: "student",
};
const admin = {
  id: "99999999-9999-4999-8999-999999999999",
  role: "admin",
};

describe("authentication context integration", () => {
  let server;
  let baseUrl;
  let db;

  const sessions = new Map([
    ["student-a-session", { id: "student-a-session", userId: studentA.id, role: studentA.role }],
    ["student-b-session", { id: "student-b-session", userId: studentB.id, role: studentB.role }],
    ["admin-session", { id: "admin-session", userId: admin.id, role: admin.role }],
  ]);

  before(async () => {
    db = createFakeDb({ rows: [makeRow()] });
    const auth = createAuthenticationMiddleware({
      sessionService: {
        async resolve(sessionId) {
          return sessions.get(sessionId) ?? null;
        },
      },
      getSessionId(req) {
        return req.get("x-test-session");
      },
    });
    const transactionController = createTransactionController(db);
    const app = express();
    app.use(express.json());

    app.get(
      "/transactions",
      auth.authenticate,
      transactionController.listMyTransactions,
    );
    app.get(
      "/admin/transactions",
      auth.authenticate,
      auth.requireRole("admin"),
      transactionController.listAllTransactions,
    );
    app.post("/bookings", auth.authenticate, bookingController);
    app.post("/booking-controller", bookingController);

    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(() => {
    server?.close();
  });

  function request(path, { session, method = "GET", body } = {}) {
    const headers = {};
    if (session) {
      headers["x-test-session"] = session;
    }
    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  }

  it("returns 401 for requests without a valid session", async () => {
    const anonymous = await request("/transactions");
    assert.equal(anonymous.status, 401);
    assert.equal((await anonymous.json()).error.code, "UNAUTHENTICATED");

    const invalid = await request("/transactions", { session: "unknown-session" });
    assert.equal(invalid.status, 401);
  });

  it("enforces role access with 403 and permits the authorized admin", async () => {
    assert.equal(
      (await request("/admin/transactions", { session: "student-a-session" })).status,
      403,
    );

    const response = await request("/admin/transactions", { session: "admin-session" });
    assert.equal(response.status, 200);
  });

  it("uses only the authenticated student id for transaction ownership", async () => {
    db.calls.length = 0;
    const response = await request(
      `/transactions?user_id=${encodeURIComponent(studentB.id)}`,
      { session: "student-a-session" },
    );

    assert.equal(response.status, 200);
    assert.equal(db.calls.length, 2);
    for (const call of db.calls) {
      assert.equal(call.values[0], studentA.id);
      assert.ok(!call.values.includes(studentB.id));
    }
  });

  it("protects booking creation and binds ownership to req.auth", async () => {
    const originalCreateBooking = bookingService.createBooking;
    bookingService.createBooking = async (_client, userId, data) => ({
      user_id: userId,
      room_id: data.room_id,
    });

    try {
      const body = {
        user_id: studentB.id,
        room_id: "33333333-3333-4333-8333-333333333333",
        check_in: "2027-01-01",
        check_out: "2027-01-02",
        guest_count: 1,
      };

      assert.equal(
        (await request("/booking-controller", { method: "POST", body })).status,
        401,
      );
      assert.equal(
        (await request("/bookings", { method: "POST", session: "admin-session", body })).status,
        403,
      );

      const response = await request("/bookings", {
        method: "POST",
        session: "student-a-session",
        body,
      });
      assert.equal(response.status, 201);
      assert.equal((await response.json()).data.user_id, studentA.id);
    } finally {
      bookingService.createBooking = originalCreateBooking;
    }
  });
});
