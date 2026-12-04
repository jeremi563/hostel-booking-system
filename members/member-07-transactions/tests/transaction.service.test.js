// Unit tests for transaction.service.js (validation, masking, receipts,
// pagination maths, revenue). Run with: node --test
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  formatMoney,
  getTransactionSummary,
  listAdminTransactions,
  listStudentTransactions,
  maskPhoneNumber,
  parseListQuery,
  TransactionValidationError,
} from "../src/services/transaction.service.js";
import { createFakeDb, makeRow } from "./fake-db.js";

// Helper: expect a validation error mentioning a given field.
function assertValidationError(fn, field) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof TransactionValidationError);
    assert.ok(
      error.details.some((detail) => detail.field === field),
      `expected a validation detail for "${field}"`,
    );
    return true;
  });
}

describe("maskPhoneNumber", () => {
  it("masks international numbers like the API contract example", () => {
    assert.equal(maskPhoneNumber("254712345678"), "+254***45678");
    assert.equal(maskPhoneNumber("+254712345678"), "+254***45678");
  });

  it("masks local 07... numbers", () => {
    assert.equal(maskPhoneNumber("0712345678"), "+254***45678");
  });

  it("masks unknown formats heavily and never returns the full number", () => {
    assert.equal(maskPhoneNumber("+1 415 555 0132"), "***0132");
    assert.equal(maskPhoneNumber("123"), "***");
    assert.equal(maskPhoneNumber(null), "***");
    assert.ok(!maskPhoneNumber("254712345678").includes("712345"));
  });
});

describe("formatMoney", () => {
  it("always returns two decimals as text", () => {
    assert.equal(formatMoney("3750.00"), "3750.00");
    assert.equal(formatMoney("3750"), "3750.00");
    assert.equal(formatMoney("3750.5"), "3750.50");
    assert.equal(formatMoney("0"), "0.00");
  });
});

describe("parseListQuery (validation)", () => {
  it("uses defaults when nothing is supplied", () => {
    const filters = parseListQuery({});
    assert.equal(filters.page, 1);
    assert.equal(filters.pageSize, 20);
    assert.equal(filters.status, undefined);
  });

  it("accepts every contract status", () => {
    for (const status of ["pending", "succeeded", "failed", "cancelled", "unknown"]) {
      assert.equal(parseListQuery({ status }).status, status);
    }
  });

  it("rejects an unknown status", () => {
    assertValidationError(() => parseListQuery({ status: "paid" }), "status");
  });

  it("rejects a status sent twice", () => {
    assertValidationError(() => parseListQuery({ status: ["pending", "failed"] }), "status");
  });

  it("rejects badly formatted and impossible dates", () => {
    assertValidationError(() => parseListQuery({ from: "01-08-2026" }), "from");
    assertValidationError(() => parseListQuery({ from: "2026-02-31" }), "from");
    assertValidationError(() => parseListQuery({ to: "2026-13-45" }), "to");
    assertValidationError(() => parseListQuery({ to: "yesterday" }), "to");
  });

  it("rejects from after to, but allows the same day", () => {
    assertValidationError(
      () => parseListQuery({ from: "2026-08-10", to: "2026-08-01" }),
      "to",
    );
    assert.doesNotThrow(() => parseListQuery({ from: "2026-08-10", to: "2026-08-10" }));
  });

  it("converts dates to UTC timestamps, including the whole 'to' day", () => {
    const filters = parseListQuery({ from: "2026-08-01", to: "2026-08-31" });
    assert.equal(filters.fromTimestamp, "2026-08-01T00:00:00.000Z");
    // exclusive bound = start of the NEXT day, so Aug 31 is fully included
    assert.equal(filters.toExclusiveTimestamp, "2026-09-01T00:00:00.000Z");
  });

  it("rejects invalid pagination", () => {
    assertValidationError(() => parseListQuery({ page: "0" }), "page");
    assertValidationError(() => parseListQuery({ page: "-1" }), "page");
    assertValidationError(() => parseListQuery({ page: "1.5" }), "page");
    assertValidationError(() => parseListQuery({ page: "abc" }), "page");
    assertValidationError(() => parseListQuery({ page_size: "0" }), "page_size");
    assertValidationError(() => parseListQuery({ page_size: "101" }), "page_size");
  });

  it("accepts page_size 100 (the maximum)", () => {
    assert.equal(parseListQuery({ page_size: "100" }).pageSize, 100);
  });

  it("reports several problems at once", () => {
    assert.throws(
      () => parseListQuery({ status: "x", from: "nope" }),
      (error) => error.details.length === 2,
    );
  });
});

describe("listStudentTransactions", () => {
  it("returns the contract shape with masked phone and visible receipt", async () => {
    const db = createFakeDb({ rows: [makeRow()] });
    const result = await listStudentTransactions(db, "user-1", {});

    assert.deepEqual(result, {
      data: [
        {
          id: "f12e4567-e89b-12d3-a456-426614174000",
          payment_id: "e12e4567-e89b-12d3-a456-426614174000",
          booking_id: "d12e4567-e89b-12d3-a456-426614174000",
          mpesa_receipt_number: "QAB123XYZ",
          phone_number: "+254***45678",
          amount: "3750.00",
          status: "succeeded",
          result_code: null,
          reconciliation_required: false,
          room_label: null,
          created_at: "2026-08-01T10:00:00.000Z",
        },
      ],
      meta: { page: 1, page_size: 20, total: 1 },
    });
  });

  it("hides the receipt unless the transaction succeeded", async () => {
    // Even if the database somehow holds a receipt, non-succeeded rows hide it.
    for (const status of ["pending", "failed", "cancelled", "unknown"]) {
      const db = createFakeDb({
        rows: [makeRow({ status, mpesa_receipt_number: "SHOULDNOTSHOW" })],
      });
      const result = await listStudentTransactions(db, "user-1", {});
      assert.equal(result.data[0].mpesa_receipt_number, null, `status ${status}`);
    }
  });

  it("returns null receipt for a succeeded row that has none stored", async () => {
    const db = createFakeDb({ rows: [makeRow({ mpesa_receipt_number: null })] });
    const result = await listStudentTransactions(db, "user-1", {});
    assert.equal(result.data[0].mpesa_receipt_number, null);
  });

  it("never returns callback payloads or other extra fields", async () => {
    const db = createFakeDb({
      rows: [makeRow({ callback_payload: { secret: "x" }, result_description: "x" })],
    });
    const result = await listStudentTransactions(db, "user-1", {});
    assert.deepEqual(Object.keys(result.data[0]).sort(), [
      "amount",
      "booking_id",
      "created_at",
      "id",
      "mpesa_receipt_number",
      "payment_id",
      "phone_number",
      "reconciliation_required",
      "result_code",
      "room_label",
      "status",
    ]);
  });

  it("returns an empty list (not an error) when there are no transactions", async () => {
    const db = createFakeDb({ rows: [] });
    const result = await listStudentTransactions(db, "user-1", {});
    assert.deepEqual(result, { data: [], meta: { page: 1, page_size: 20, total: 0 } });
  });

  it("calculates LIMIT and OFFSET from page and page_size", async () => {
    const db = createFakeDb({ rows: [], total: 45 });
    const result = await listStudentTransactions(db, "user-1", { page: "3", page_size: "10" });

    const pageQuery = db.calls[1];
    const values = pageQuery.values;
    assert.equal(values[values.length - 2], 10); // LIMIT
    assert.equal(values[values.length - 1], 20); // OFFSET = (3 - 1) * 10
    assert.deepEqual(result.meta, { page: 3, page_size: 10, total: 45 });
  });

  it("passes status and date filters to the database", async () => {
    const db = createFakeDb({ rows: [] });
    await listStudentTransactions(db, "user-1", {
      status: "failed",
      from: "2026-08-01",
      to: "2026-08-31",
    });

    const { values } = db.calls[0];
    assert.deepEqual(values, [
      "user-1",
      "failed",
      "2026-08-01T00:00:00.000Z",
      "2026-09-01T00:00:00.000Z",
    ]);
  });

  it("does not touch the database when validation fails", async () => {
    const db = createFakeDb();
    await assert.rejects(
      () => listStudentTransactions(db, "user-1", { status: "bogus" }),
      TransactionValidationError,
    );
    assert.equal(db.calls.length, 0);
  });
});

describe("listAdminTransactions", () => {
  it("does not filter by user and returns the same safe shape", async () => {
    const db = createFakeDb({ rows: [makeRow(), makeRow({ id: "second", status: "pending" })] });
    const result = await listAdminTransactions(db, {});

    assert.equal(result.data.length, 2);
    assert.deepEqual(db.calls[0].values, []); // no user filter, no other filters
    assert.ok(!db.calls[0].sql.includes("b.user_id"));
    assert.equal(result.data[1].mpesa_receipt_number, null); // pending: hidden
    assert.equal(result.data[0].phone_number, "+254***45678"); // masked
  });
});

describe("getTransactionSummary (revenue)", () => {
  it("counts every status and counts revenue from succeeded only", async () => {
    const db = createFakeDb({
      statusTotals: [
        { status: "pending", count: 2, total_amount: "9000.00" },
        { status: "succeeded", count: 18, total_amount: "67500.00" },
        { status: "failed", count: 1, total_amount: "3750.00" },
        { status: "cancelled", count: 3, total_amount: "1200.00" },
      ],
    });

    const result = await getTransactionSummary(db, { from: "2026-08-01", to: "2026-08-31" });

    assert.deepEqual(result, {
      data: {
        from: "2026-08-01",
        to: "2026-08-31",
        currency: "KES",
        counts: { pending: 2, succeeded: 18, failed: 1, cancelled: 3, unknown: 0 },
        // pending (9000), failed (3750) and cancelled (1200) are NOT revenue
        amounts: { succeeded: "67500.00" },
      },
    });
  });

  it("reports zero revenue when nothing succeeded", async () => {
    const db = createFakeDb({
      statusTotals: [{ status: "pending", count: 5, total_amount: "25000.00" }],
    });
    const result = await getTransactionSummary(db, {});

    assert.equal(result.data.amounts.succeeded, "0.00");
    assert.equal(result.data.counts.pending, 5);
    assert.equal(result.data.from, null);
    assert.equal(result.data.to, null);
  });

  it("handles an empty period", async () => {
    const db = createFakeDb({ statusTotals: [] });
    const result = await getTransactionSummary(db, {});
    assert.deepEqual(result.data.counts, {
      pending: 0,
      succeeded: 0,
      failed: 0,
      cancelled: 0,
      unknown: 0,
    });
    assert.equal(result.data.amounts.succeeded, "0.00");
  });

  it("sends the date range to the database and validates it", async () => {
    const db = createFakeDb({ statusTotals: [] });
    await getTransactionSummary(db, { from: "2026-08-01", to: "2026-08-31" });
    assert.deepEqual(db.calls[0].values, [
      "2026-08-01T00:00:00.000Z",
      "2026-09-01T00:00:00.000Z",
    ]);

    await assert.rejects(
      () => getTransactionSummary(db, { from: "2026-09-01", to: "2026-08-01" }),
      TransactionValidationError,
    );
  });
});
