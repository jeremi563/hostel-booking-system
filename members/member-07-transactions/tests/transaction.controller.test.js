// Unit tests for transaction.controller.js: authentication, role checks,
// data isolation, status codes and the error format.
// We call the handlers directly with a fake request/response (no Express).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createTransactionController } from "../src/controllers/transaction.controller.js";
import { createFakeDb, makeRow } from "./fake-db.js";

const STUDENT_A = { userId: "11111111-1111-1111-1111-111111111111", role: "student" };
const STUDENT_B = { userId: "22222222-2222-2222-2222-222222222222", role: "student" };
const ADMIN = { userId: "99999999-9999-9999-9999-999999999999", role: "admin" };

// A pretend `res` that remembers the status code and JSON body it was given.
function createFakeRes() {
  return {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
}

// Calls one handler with the shared req.auth contract and returns { res, db }.
async function callHandler(handlerName, { user, query = {}, dbOptions } = {}) {
  const db = createFakeDb(dbOptions);
  const controller = createTransactionController(db);
  const req = { auth: user, query };
  const res = createFakeRes();
  await controller[handlerName](req, res);
  return { res, db };
}

function assertErrorEnvelope(res, status, code) {
  assert.equal(res.statusCode, status);
  assert.equal(res.body.error.code, code);
  assert.equal(typeof res.body.error.message, "string");
  assert.ok(Array.isArray(res.body.error.details));
  assert.match(res.body.error.request_id, /^req_/);
}

describe("GET /users/me/transactions (listMyTransactions)", () => {
  it("returns 401 when nobody is logged in, without touching the database", async () => {
    const { res, db } = await callHandler("listMyTransactions", { user: undefined });
    assertErrorEnvelope(res, 401, "UNAUTHENTICATED");
    assert.equal(db.calls.length, 0);
  });

  it("returns 401 when req.auth has no userId", async () => {
    const { res, db } = await callHandler("listMyTransactions", { user: { role: "student" } });
    assertErrorEnvelope(res, 401, "UNAUTHENTICATED");
    assert.equal(db.calls.length, 0);
  });

  it("returns 403 for an administrator (this endpoint is student-only)", async () => {
    const { res, db } = await callHandler("listMyTransactions", { user: ADMIN });
    assertErrorEnvelope(res, 403, "FORBIDDEN");
    assert.equal(db.calls.length, 0);
  });

  it("scopes the query to the logged-in student's own id", async () => {
    const { res, db } = await callHandler("listMyTransactions", {
      user: STUDENT_A,
      dbOptions: { rows: [makeRow()] },
    });

    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.length, 1);
    // Both queries (count + page) filter by the student's id as first value.
    assert.equal(db.calls.length, 2);
    for (const call of db.calls) {
      assert.ok(call.sql.includes("b.user_id = $1"));
      assert.equal(call.values[0], STUDENT_A.userId);
    }
  });

  it("ignores a user_id supplied in the query string (cannot read others' data)", async () => {
    const { res, db } = await callHandler("listMyTransactions", {
      user: STUDENT_A,
      query: { user_id: STUDENT_B.userId, userId: STUDENT_B.userId },
      dbOptions: { rows: [] },
    });

    assert.equal(res.statusCode, 200);
    for (const call of db.calls) {
      assert.equal(call.values[0], STUDENT_A.userId);
      assert.ok(!call.values.includes(STUDENT_B.userId));
    }
  });

  it("two different students produce two different, isolated queries", async () => {
    const a = await callHandler("listMyTransactions", { user: STUDENT_A });
    const b = await callHandler("listMyTransactions", { user: STUDENT_B });
    assert.equal(a.db.calls[0].values[0], STUDENT_A.userId);
    assert.equal(b.db.calls[0].values[0], STUDENT_B.userId);
  });

  it("returns 200 with an empty list when the student has no transactions", async () => {
    const { res } = await callHandler("listMyTransactions", {
      user: STUDENT_A,
      dbOptions: { rows: [] },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { data: [], meta: { page: 1, page_size: 20, total: 0 } });
  });

  it("returns 400 VALIDATION_ERROR with details for bad filters", async () => {
    const { res, db } = await callHandler("listMyTransactions", {
      user: STUDENT_A,
      query: { status: "bogus", page: "0" },
    });
    assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
    assert.deepEqual(res.body.error.details.map((d) => d.field).sort(), ["page", "status"]);
    assert.equal(db.calls.length, 0);
  });

  it("returns 500 INTERNAL_ERROR without leaking database details", async () => {
    const originalConsoleError = console.error;
    console.error = () => {}; // keep test output clean
    try {
      const { res } = await callHandler("listMyTransactions", {
        user: STUDENT_A,
        dbOptions: { failWith: new Error('relation "mpesa_transactions" does not exist') },
      });
      assertErrorEnvelope(res, 500, "INTERNAL_ERROR");
      assert.ok(!JSON.stringify(res.body).includes("mpesa_transactions"));
    } finally {
      console.error = originalConsoleError;
    }
  });
});

describe("GET /admin/transactions (listAllTransactions)", () => {
  it("returns 401 when nobody is logged in", async () => {
    const { res, db } = await callHandler("listAllTransactions", { user: undefined });
    assertErrorEnvelope(res, 401, "UNAUTHENTICATED");
    assert.equal(db.calls.length, 0);
  });

  it("returns 403 for a student", async () => {
    const { res, db } = await callHandler("listAllTransactions", { user: STUDENT_A });
    assertErrorEnvelope(res, 403, "FORBIDDEN");
    assert.equal(db.calls.length, 0);
  });

  it("lets an administrator list all transactions with filters", async () => {
    const { res, db } = await callHandler("listAllTransactions", {
      user: ADMIN,
      query: { status: "succeeded", page_size: "5" },
      dbOptions: { rows: [makeRow()], total: 12 },
    });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.meta, { page: 1, page_size: 5, total: 12 });
    assert.equal(db.calls[0].values[0], "succeeded");
  });

  it("returns 400 for an invalid date range", async () => {
    const { res } = await callHandler("listAllTransactions", {
      user: ADMIN,
      query: { from: "2026-09-01", to: "2026-08-01" },
    });
    assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
  });
});

describe("GET /admin/reports/transactions/summary (getSummary)", () => {
  it("returns 401 without login and 403 for a student", async () => {
    const anonymous = await callHandler("getSummary", { user: undefined });
    assertErrorEnvelope(anonymous.res, 401, "UNAUTHENTICATED");

    const student = await callHandler("getSummary", { user: STUDENT_A });
    assertErrorEnvelope(student.res, 403, "FORBIDDEN");
    assert.equal(student.db.calls.length, 0);
  });

  it("returns the summary for an administrator", async () => {
    const { res } = await callHandler("getSummary", {
      user: ADMIN,
      query: { from: "2026-08-01", to: "2026-08-31" },
      dbOptions: {
        statusTotals: [
          { status: "pending", count: 2, total_amount: "5000.00" },
          { status: "succeeded", count: 18, total_amount: "67500.00" },
          { status: "failed", count: 1, total_amount: "3750.00" },
        ],
      },
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.data.currency, "KES");
    assert.equal(res.body.data.amounts.succeeded, "67500.00");
    assert.equal(res.body.data.counts.pending, 2);
  });

  it("returns 400 for an invalid date", async () => {
    const { res } = await callHandler("getSummary", {
      user: ADMIN,
      query: { from: "not-a-date" },
    });
    assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
  });
});

describe("request_id", () => {
  it("uses req.id from the app's logging middleware when present", async () => {
    const controller = createTransactionController(createFakeDb());
    const res = createFakeRes();
    await controller.listMyTransactions({ id: "req_from_middleware", query: {} }, res);
    assert.equal(res.body.error.request_id, "req_from_middleware");
  });
});
