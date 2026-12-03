// =============================================================================
// REAL-DATABASE test (opt-in). Run through `npm run test:transactions`, or set
// a local TEST_DATABASE_URL explicitly.
//
// Why it exists: the other tests use a fake database, so they cannot prove
// that our SQL actually works in PostgreSQL or that a student really cannot
// see another student's rows. This test runs the real service + repository
// against a real PostgreSQL database with the existing migrations applied.
//
// REQUIREMENTS
//   - A DISPOSABLE, freshly migrated, EMPTY database (never production data).
//   - `npm install` already run in backend/ (we borrow its `pg` package).
//
// SAFETY: everything happens inside one transaction that is ROLLED BACK at the
// end, so no test data is left behind.
//
// Direct URL use is validated as a local `_test` database by test-db.js.
// =============================================================================
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { after, before, describe, it } from "node:test";
import { resolveTestDatabaseConfig } from "../../../backend/scripts/test-db.js";
import {
  getTransactionSummary,
  listAdminTransactions,
  listStudentTransactions,
} from "../src/services/transaction.service.js";

const testMode =
  process.env.CAMPUSSTAY_TEST_MODE === "1" &&
  process.env.PGDATABASE === process.env.CAMPUSSTAY_TEST_DATABASE;
const hasTestDatabase = Boolean(process.env.TEST_DATABASE_URL || testMode);
const databaseConfig = hasTestDatabase
  ? resolveTestDatabaseConfig()
  : null;

describe(
  "Member 07 against a real PostgreSQL database",
  {
    skip: databaseConfig
      ? false
      : "run through npm run test:transactions or set TEST_DATABASE_URL",
  },
  () => {
    let client;
    const ids = {}; // ids of the rows we create
    const suffix = Date.now().toString(36); // keeps unique columns unique

    // Small helper: run an INSERT ... RETURNING id and give back the id.
    async function insert(sql, values) {
      const result = await client.query(sql, values);
      return result.rows[0].id;
    }

    async function insertTransaction(paymentId, name, receipt, phone, amount, status, createdAt) {
      return insert(
        `INSERT INTO mpesa_transactions
           (payment_id, checkout_request_id, mpesa_receipt_number, phone_number,
            amount, status, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
        [paymentId, `ws_CO_${name}_${suffix}`, receipt, phone, amount, status, createdAt],
      );
    }

    before(async () => {
      // `pg` is installed in backend/, but this file lives in members/, so Node
      // cannot find it by itself. createRequire points Node at backend/.
      const requireFromBackend = createRequire(
        new URL("../../../backend/package.json", import.meta.url),
      );
      const pg = requireFromBackend("pg");

      client = new pg.Client({
        host: databaseConfig.host,
        port: databaseConfig.port,
        database: databaseConfig.database,
        user: databaseConfig.user,
        password: databaseConfig.password,
        ssl:
          databaseConfig.sslMode === "require"
            ? { rejectUnauthorized: true }
            : false,
      });
      await client.connect();
      await client.query("BEGIN"); // rolled back in after()

      const userSql = `INSERT INTO users (email, password_hash, first_name, last_name, role)
                       VALUES ($1, 'not-a-real-hash', 'Test', 'User', $2) RETURNING id`;
      ids.studentA = await insert(userSql, [`a-${suffix}@example.test`, "student"]);
      ids.studentB = await insert(userSql, [`b-${suffix}@example.test`, "student"]);
      ids.admin = await insert(userSql, [`admin-${suffix}@example.test`, "admin"]);

      const hostelId = await insert(
        `INSERT INTO hostels (name, description, address, created_by)
         VALUES ('Test Hostel', 'test', 'test', $1) RETURNING id`,
        [ids.admin],
      );
      const roomId = await insert(
        `INSERT INTO rooms (hostel_id, room_number, nightly_rate, capacity)
         VALUES ($1, 'T1', 1250.00, 2) RETURNING id`,
        [hostelId],
      );

      const bookingSql = `INSERT INTO bookings
                            (user_id, room_id, check_in, check_out, guest_count, total_amount)
                          VALUES ($1, $2, $3, $4, 1, $5) RETURNING id`;
      const bookingA1 = await insert(bookingSql, [ids.studentA, roomId, "2026-09-01", "2026-09-04", "3750.00"]);
      const bookingA2 = await insert(bookingSql, [ids.studentA, roomId, "2026-10-01", "2026-10-05", "5000.00"]);
      const bookingB = await insert(bookingSql, [ids.studentB, roomId, "2026-11-01", "2026-11-03", "2500.50"]);

      const paymentSql = "INSERT INTO payments (booking_id, amount) VALUES ($1, $2) RETURNING id";
      const paymentA1 = await insert(paymentSql, [bookingA1, "3750.00"]);
      const paymentA2 = await insert(paymentSql, [bookingA2, "5000.00"]);
      const paymentB = await insert(paymentSql, [bookingB, "2500.50"]);

      // Student A: a failed attempt, then a successful retry, plus a pending
      // attempt on a second booking. The pending row deliberately has a
      // receipt stored, to prove the API hides it.
      ids.aFailed = await insertTransaction(paymentA1, "a_failed", null, "254712345678", "3750.00", "failed", "2026-08-01T10:00:00Z");
      ids.aSucceeded = await insertTransaction(paymentA1, "a_ok", `RCPTA${suffix}`, "254712345678", "3750.00", "succeeded", "2026-08-02T10:00:00Z");
      ids.aPending = await insertTransaction(paymentA2, "a_pending", `PENDING${suffix}`, "254712345678", "5000.00", "pending", "2026-08-03T10:00:00Z");
      // Student B: one successful payment (same day as A's success, later).
      ids.bSucceeded = await insertTransaction(paymentB, "b_ok", `RCPTB${suffix}`, "254799999999", "2500.50", "succeeded", "2026-08-02T12:00:00Z");
    });

    after(async () => {
      if (client) {
        await client.query("ROLLBACK"); // remove all test data
        await client.end();
      }
    });

    it("student A sees only their own transactions, newest first", async () => {
      const result = await listStudentTransactions(client, ids.studentA, {});
      assert.deepEqual(
        result.data.map((row) => row.id),
        [ids.aPending, ids.aSucceeded, ids.aFailed],
      );
      assert.equal(result.meta.total, 3);
      assert.ok(!result.data.some((row) => row.id === ids.bSucceeded));
    });

    it("student B sees only their own transaction", async () => {
      const result = await listStudentTransactions(client, ids.studentB, {});
      assert.deepEqual(result.data.map((row) => row.id), [ids.bSucceeded]);
      assert.equal(result.data[0].phone_number, "+254***99999");
    });

    it("a student with no transactions gets an empty list", async () => {
      const result = await listStudentTransactions(client, ids.admin, {});
      assert.deepEqual(result, { data: [], meta: { page: 1, page_size: 20, total: 0 } });
    });

    it("shows the receipt only for succeeded transactions", async () => {
      const result = await listStudentTransactions(client, ids.studentA, {});
      const byId = Object.fromEntries(result.data.map((row) => [row.id, row]));
      assert.equal(byId[ids.aSucceeded].mpesa_receipt_number, `RCPTA${suffix}`);
      assert.equal(byId[ids.aPending].mpesa_receipt_number, null);
      assert.equal(byId[ids.aFailed].mpesa_receipt_number, null);
    });

    it("filters by status", async () => {
      const result = await listStudentTransactions(client, ids.studentA, { status: "failed" });
      assert.deepEqual(result.data.map((row) => row.id), [ids.aFailed]);
    });

    it("filters by date, with the 'to' day fully included", async () => {
      const result = await listStudentTransactions(client, ids.studentA, {
        from: "2026-08-02",
        to: "2026-08-02",
      });
      assert.deepEqual(result.data.map((row) => row.id), [ids.aSucceeded]);

      const admin = await listAdminTransactions(client, { from: "2026-08-02", to: "2026-08-02" });
      assert.deepEqual(
        admin.data.map((row) => row.id),
        [ids.bSucceeded, ids.aSucceeded], // 12:00 then 10:00 (newest first)
      );
    });

    it("paginates", async () => {
      const page1 = await listStudentTransactions(client, ids.studentA, { page_size: "2", page: "1" });
      const page2 = await listStudentTransactions(client, ids.studentA, { page_size: "2", page: "2" });
      assert.deepEqual(page1.data.map((row) => row.id), [ids.aPending, ids.aSucceeded]);
      assert.deepEqual(page2.data.map((row) => row.id), [ids.aFailed]);
      assert.equal(page2.meta.total, 3);
    });

    it("admin sees every student's transactions (needs an empty test database)", async () => {
      const result = await listAdminTransactions(client, { from: "2026-08-01", to: "2026-08-03" });
      assert.equal(result.meta.total, 4);
    });

    it("summary counts by status and counts only succeeded as revenue", async () => {
      const result = await getTransactionSummary(client, { from: "2026-08-01", to: "2026-08-03" });
      assert.deepEqual(result.data.counts, {
        pending: 1,
        succeeded: 2,
        failed: 1,
        cancelled: 0,
        unknown: 0,
      });
      // 3750.00 + 2500.50. The pending 5000.00 and failed 3750.00 are excluded.
      assert.equal(result.data.amounts.succeeded, "6250.50");
    });
  },
);
