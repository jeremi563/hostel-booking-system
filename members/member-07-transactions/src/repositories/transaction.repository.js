// =============================================================================
// transaction.repository.js  (Member 07)
//
// PURPOSE
//   This is the ONLY file in Member 07's module that talks to PostgreSQL.
//   It runs SQL and returns plain "rows". It does NOT decide who is allowed
//   to see what, and it does NOT format data for the API - the service and
//   controller do that.
//
// HOW `db` WORKS
//   Every function receives `db` as its first argument. `db` is anything with
//   a `query(sql, values)` method - normally Member 05's shared `pg` pool.
//   Passing it in (instead of importing it here) means this file works with
//   whatever Member 05 finally exports, and lets our tests pass a fake `db`.
//
// SAFETY RULES FOLLOWED HERE
//   1. Every value that comes from a user goes in the `values` array and is
//      referred to as $1, $2, ... in the SQL. We never paste user input into
//      the SQL text, so SQL injection is not possible.
//   2. We list the columns we want explicitly. We never use `SELECT *`, and
//      we never select `callback_payload`, so the raw Safaricom callback can
//      never leak by accident.
//   3. Everything here is read-only (SELECT only). Member 07 never changes
//      payments, bookings or transactions.
// =============================================================================

// The "path" from a transaction to the student who owns it:
//   mpesa_transactions -> payments -> bookings -> bookings.user_id
// mpesa_transactions has no user_id column of its own, so we JOIN through
// payments and bookings to find the owner.
const TRANSACTIONS_FROM_CLAUSE = `
  FROM mpesa_transactions mt
  JOIN payments p ON p.id = mt.payment_id
  JOIN bookings b ON b.id = p.booking_id`;

// Only these columns are ever returned (note: no callback_payload).
const TRANSACTION_COLUMNS = `
  mt.id,
  mt.payment_id,
  p.booking_id,
  mt.mpesa_receipt_number,
  mt.phone_number,
  mt.amount,
  mt.status,
  mt.result_code,
  mt.reconciliation_required,
  mt.created_at,
  (SELECT u.first_name || ' ' || u.last_name FROM users u WHERE u.id = b.user_id) AS student_name,
  (SELECT h.name || ' · Room ' || r.room_number
     FROM rooms r JOIN hostels h ON h.id = r.hostel_id
    WHERE r.id = b.room_id) AS room_label`;

// Builds the "WHERE ..." part of a query from the filters we were given.
//
// `values` is the array of query values. Each time we add a condition we push
// its value into `values`, and the condition refers to it by position
// ($1, $2, ...). `values.length` after the push is that position.
function buildWhereClause(filters, values) {
  const conditions = [];

  if (filters.userId) {
    values.push(filters.userId);
    conditions.push(`b.user_id = $${values.length}`);
  }

  if (filters.status) {
    values.push(filters.status);
    conditions.push(`mt.status = $${values.length}`);
  }

  // `from` is inclusive: created_at >= start of the "from" day (UTC).
  if (filters.fromTimestamp) {
    values.push(filters.fromTimestamp);
    conditions.push(`mt.created_at >= $${values.length}`);
  }

  // `to` is the START OF THE DAY AFTER the "to" date, and exclusive, so that
  // the whole "to" day is included.
  if (filters.toExclusiveTimestamp) {
    values.push(filters.toExclusiveTimestamp);
    conditions.push(`mt.created_at < $${values.length}`);
  }

  return conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
}

// Shared by the student and admin lists: runs one query to COUNT matching
// rows (for pagination `total`) and one query to fetch the requested page.
async function findTransactions(db, filters) {
  const values = [];
  const whereClause = buildWhereClause(filters, values);

  const countResult = await db.query(
    `SELECT COUNT(*)::int AS total ${TRANSACTIONS_FROM_CLAUSE} ${whereClause}`,
    values,
  );

  // LIMIT/OFFSET are also passed as values, after the filter values.
  const pageValues = [...values, filters.limit, filters.offset];
  const limitPosition = values.length + 1;
  const offsetPosition = values.length + 2;

  // Newest first. `mt.id` is a tie-breaker so the order never changes between
  // pages when two rows share the same created_at.
  const rowsResult = await db.query(
    `SELECT ${TRANSACTION_COLUMNS}
     ${TRANSACTIONS_FROM_CLAUSE}
     ${whereClause}
     ORDER BY mt.created_at DESC, mt.id DESC
     LIMIT $${limitPosition} OFFSET $${offsetPosition}`,
    pageValues,
  );

  return { rows: rowsResult.rows, total: countResult.rows[0].total };
}

// STUDENT: only transactions whose booking belongs to `userId`.
// `userId` must come from the logged-in user (req.auth.userId), never from the
// request's query string or body.
export async function findStudentTransactions(db, userId, filters) {
  // Safety net: if a bug ever passes an empty userId, the WHERE clause would
  // silently disappear and return EVERYONE's data. So we refuse instead.
  if (typeof userId !== "string" || userId.length === 0) {
    throw new Error("findStudentTransactions requires a userId.");
  }

  return findTransactions(db, { ...filters, userId });
}

// ADMIN: all transactions (optionally filtered). The controller is
// responsible for making sure only an admin can reach this.
export async function findAllTransactions(db, filters) {
  // Even if a caller accidentally put a userId in `filters`, ignore it:
  // this function is the "all users" list.
  return findTransactions(db, { ...filters, userId: undefined });
}

// ADMIN SUMMARY: one row per status that exists in the date range, with how
// many transactions have that status and the sum of their amounts.
// Statuses with no transactions simply do not appear (the service fills in 0).
export async function findStatusTotals(db, filters) {
  const values = [];
  const whereClause = buildWhereClause(
    {
      fromTimestamp: filters.fromTimestamp,
      toExclusiveTimestamp: filters.toExclusiveTimestamp,
    },
    values,
  );

  const result = await db.query(
    `SELECT
       mt.status,
       COUNT(*)::int AS count,
       COALESCE(SUM(mt.amount), 0)::numeric(14, 2) AS total_amount
     FROM mpesa_transactions mt
     ${whereClause}
     GROUP BY mt.status`,
    values,
  );

  return result.rows;
}
