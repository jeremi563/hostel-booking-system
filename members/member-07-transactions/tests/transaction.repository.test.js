// Tests for the SQL that transaction.repository.js sends, using a fake `db`.
// These check the SHAPE of the SQL and the values (ownership filter, no
// callback_payload, parameters instead of pasted text). They do NOT prove the
// SQL runs in PostgreSQL - see transaction.integration.test.js for that.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  findAllTransactions,
  findStatusTotals,
  findStudentTransactions,
} from "../src/repositories/transaction.repository.js";
import { createFakeDb } from "./fake-db.js";

const PAGE = { limit: 20, offset: 0 };

describe("findStudentTransactions", () => {
  it("joins through payments and bookings and filters by the owner", async () => {
    const db = createFakeDb();
    await findStudentTransactions(db, "user-1", PAGE);

    for (const { sql, values } of db.calls) {
      assert.match(sql, /JOIN payments p ON p\.id = mt\.payment_id/);
      assert.match(sql, /JOIN bookings b ON b\.id = p\.booking_id/);
      assert.match(sql, /b\.user_id = \$1/);
      assert.equal(values[0], "user-1");
    }
  });

  it("refuses to run without a userId (would otherwise return everyone's data)", async () => {
    const db = createFakeDb();
    for (const bad of [undefined, null, "", 123]) {
      await assert.rejects(() => findStudentTransactions(db, bad, PAGE), /requires a userId/);
    }
    assert.equal(db.calls.length, 0);
  });

  it("numbers placeholders correctly when every filter is used", async () => {
    const db = createFakeDb();
    await findStudentTransactions(db, "user-1", {
      status: "pending",
      fromTimestamp: "2026-08-01T00:00:00.000Z",
      toExclusiveTimestamp: "2026-09-01T00:00:00.000Z",
      limit: 10,
      offset: 30,
    });

    const [countCall, pageCall] = db.calls;
    assert.match(
      countCall.sql,
      /b\.user_id = \$1 AND mt\.status = \$2 AND mt\.created_at >= \$3 AND mt\.created_at < \$4/,
    );
    assert.equal(countCall.values.length, 4);
    assert.match(pageCall.sql, /LIMIT \$5 OFFSET \$6/);
    assert.deepEqual(pageCall.values.slice(4), [10, 30]);
  });

  it("orders newest first with a stable tie-breaker", async () => {
    const db = createFakeDb();
    await findStudentTransactions(db, "user-1", PAGE);
    assert.match(db.calls[1].sql, /ORDER BY mt\.created_at DESC, mt\.id DESC/);
  });

  it("never pastes user input into the SQL text", async () => {
    const db = createFakeDb();
    const evil = "'; DROP TABLE payments; --";
    await findStudentTransactions(db, evil, { ...PAGE, status: evil });
    for (const { sql, values } of db.calls) {
      assert.ok(!sql.includes("DROP TABLE"));
      assert.ok(values.includes(evil)); // it travelled as a value instead
    }
  });
});

describe("findAllTransactions (admin)", () => {
  it("has no owner filter, and ignores a userId smuggled into the filters", async () => {
    const db = createFakeDb();
    await findAllTransactions(db, { ...PAGE, userId: "user-1" });
    assert.ok(!db.calls[0].sql.includes("b.user_id"));
    assert.equal(db.calls[0].sql.includes("WHERE"), false);
  });
});

describe("findStatusTotals (summary)", () => {
  it("groups by status and only filters on the date range", async () => {
    const db = createFakeDb({ statusTotals: [] });
    await findStatusTotals(db, {
      fromTimestamp: "2026-08-01T00:00:00.000Z",
      toExclusiveTimestamp: "2026-09-01T00:00:00.000Z",
      status: "succeeded", // must be ignored: a summary covers all statuses
      userId: "user-1", // must be ignored
    });
    const { sql, values } = db.calls[0];
    assert.match(sql, /GROUP BY mt\.status/);
    assert.ok(!sql.includes("mt.status = $"));
    assert.ok(!sql.includes("b.user_id"));
    assert.deepEqual(values, ["2026-08-01T00:00:00.000Z", "2026-09-01T00:00:00.000Z"]);
  });
});

describe("all queries", () => {
  it("never select callback_payload, credentials or SELECT *", async () => {
    const db = createFakeDb();
    await findStudentTransactions(db, "user-1", PAGE);
    await findAllTransactions(db, PAGE);
    await findStatusTotals(db, {});

    for (const { sql } of db.calls) {
      assert.ok(!sql.includes("callback_payload"));
      assert.ok(!/select\s+\*/i.test(sql));
      assert.ok(!/\b(insert|update|delete|drop|alter)\b/i.test(sql), "must be read-only");
    }
  });
});
