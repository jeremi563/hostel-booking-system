// A pretend database for unit tests. It records every query it receives and
// answers with whatever rows the test gave it - no PostgreSQL needed.
//
// IMPORTANT: because it is fake, tests using it prove our LOGIC and the SHAPE
// of the SQL we send. They cannot prove the SQL really runs in PostgreSQL;
// that is what transaction.integration.test.js is for.

export function createFakeDb({ rows = [], total, statusTotals = [], failWith } = {}) {
  const calls = []; // every { sql, values } the code sent us

  return {
    calls,
    async query(sql, values) {
      calls.push({ sql, values });

      if (failWith) {
        throw failWith;
      }
      // Summary query (has GROUP BY) - check first because its column name
      // "total_amount" also contains the text "AS total".
      if (sql.includes("GROUP BY")) {
        return { rows: statusTotals };
      }
      // The COUNT query used for pagination.
      if (sql.includes("COUNT(*)::int AS total")) {
        return { rows: [{ total: total ?? rows.length }] };
      }
      // The page of transactions.
      return { rows };
    },
  };
}

// Builds a database-style transaction row; override any field per test.
export function makeRow(overrides = {}) {
  return {
    id: "f12e4567-e89b-12d3-a456-426614174000",
    payment_id: "e12e4567-e89b-12d3-a456-426614174000",
    booking_id: "d12e4567-e89b-12d3-a456-426614174000",
    mpesa_receipt_number: "QAB123XYZ",
    phone_number: "254712345678",
    amount: "3750.00",
    status: "succeeded",
    created_at: new Date("2026-08-01T10:00:00Z"),
    ...overrides,
  };
}
