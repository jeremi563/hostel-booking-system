// =============================================================================
// transaction.service.js  (Member 07)
//
// PURPOSE
//   The "business rules" layer. It sits between the controller (HTTP) and the
//   repository (SQL):
//
//       controller  ->  service  ->  repository  ->  PostgreSQL
//
//   The service:
//     - checks the query parameters (?status=...&from=...&page=...)
//     - turns them into filters the repository understands
//     - asks the repository for rows
//     - converts raw database rows into the exact JSON the API contract
//       promises (masked phone, hidden receipt unless succeeded, money as text)
//     - calculates the summary report (counts per status, revenue)
//
//   It knows nothing about Express (no req/res), which keeps it easy to test.
// =============================================================================

import {
  findAllTransactions,
  findStatusTotals,
  findStudentTransactions,
} from "../repositories/transaction.repository.js";

// The M-Pesa transaction statuses from the central API contract.
export const TRANSACTION_STATUSES = [
  "pending",
  "succeeded",
  "failed",
  "cancelled",
  "unknown",
];

const DEFAULT_PAGE = 1;
const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

// Thrown when the client sent something invalid. The controller turns this
// into a 400 VALIDATION_ERROR response. `details` is a list like
// [{ field: "status", issue: "must be one of ..." }].
export class TransactionValidationError extends Error {
  constructor(details) {
    super("Request validation failed.");
    this.name = "TransactionValidationError";
    this.details = details;
  }
}

// -----------------------------------------------------------------------------
// Query-parameter validation
// -----------------------------------------------------------------------------

// Reads one query parameter. Returns undefined when it is missing or empty.
// If the same parameter was sent twice (?status=a&status=b) Express gives us
// an array - we reject that instead of guessing which one was meant.
function readParam(query, name, details) {
  const value = query[name];

  if (value === undefined || value === "") {
    return undefined;
  }

  if (typeof value !== "string") {
    details.push({ field: name, issue: "must be provided only once" });
    return undefined;
  }

  return value;
}

// Accepts only real calendar dates written as YYYY-MM-DD.
// "2026-02-31" looks valid but is not a real date, so we convert it to a Date
// and back: if we do not get the same text, the date was not real.
function readDate(query, name, details) {
  const value = readParam(query, name, details);

  if (value === undefined) {
    return undefined;
  }

  const parsed = new Date(`${value}T00:00:00.000Z`);
  const isRealDate =
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(parsed.getTime()) && // e.g. month 13 gives an invalid Date
    parsed.toISOString().slice(0, 10) === value; // e.g. Feb 31 rolls over

  if (!isRealDate) {
    details.push({ field: name, issue: "must be a valid date (YYYY-MM-DD)" });
    return undefined;
  }

  return value;
}

// Returns the ISO timestamp for the start of the day AFTER `dateText`.
// Example: "2026-08-31" -> "2026-09-01T00:00:00.000Z".
// We use it as an exclusive upper bound so the whole "to" day is included.
function startOfNextDay(dateText) {
  const next = new Date(`${dateText}T00:00:00.000Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString();
}

// Reads `from` and `to`, checks them, and converts them to the timestamps the
// repository filters on. Dates are interpreted as UTC days.
function readDateRange(query, details) {
  const from = readDate(query, "from", details);
  const to = readDate(query, "to", details);

  // ISO dates sort correctly as plain text, so we can compare them directly.
  if (from && to && from > to) {
    details.push({ field: "to", issue: "must not be before from" });
  }

  return {
    from,
    to,
    fromTimestamp: from ? `${from}T00:00:00.000Z` : undefined,
    toExclusiveTimestamp: to ? startOfNextDay(to) : undefined,
  };
}

function readPositiveInteger(query, name, defaultValue, maxValue, details) {
  const value = readParam(query, name, details);

  if (value === undefined) {
    return defaultValue;
  }

  // 1 to 9 digits only: no minus signs, decimals, or huge numbers.
  if (!/^\d{1,9}$/.test(value) || Number(value) < 1 || Number(value) > maxValue) {
    details.push({
      field: name,
      issue: `must be a whole number from 1 to ${maxValue}`,
    });
    return defaultValue;
  }

  return Number(value);
}

// Validates everything a list endpoint accepts. Throws
// TransactionValidationError if anything is wrong; otherwise returns clean,
// ready-to-use filters.
export function parseListQuery(query = {}) {
  const details = [];

  const status = readParam(query, "status", details);
  if (status !== undefined && !TRANSACTION_STATUSES.includes(status)) {
    details.push({
      field: "status",
      issue: `must be one of: ${TRANSACTION_STATUSES.join(", ")}`,
    });
  }

  const range = readDateRange(query, details);
  const page = readPositiveInteger(query, "page", DEFAULT_PAGE, 999999999, details);
  const pageSize = readPositiveInteger(
    query,
    "page_size",
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE,
    details,
  );

  if (details.length > 0) {
    throw new TransactionValidationError(details);
  }

  return {
    status,
    fromTimestamp: range.fromTimestamp,
    toExclusiveTimestamp: range.toExclusiveTimestamp,
    page,
    pageSize,
  };
}

// The summary endpoint only accepts `from` and `to`.
export function parseSummaryQuery(query = {}) {
  const details = [];
  const range = readDateRange(query, details);

  if (details.length > 0) {
    throw new TransactionValidationError(details);
  }

  return range;
}

// -----------------------------------------------------------------------------
// Turning database rows into API objects
// -----------------------------------------------------------------------------

// Hides most of a phone number so the API never returns the full number.
// Examples: "254712345678"  -> "+254***45678"
//           "+254712345678" -> "+254***45678"
//           "0712345678"    -> "+254***45678"
// Anything in an unexpected format is masked more heavily ("***5678") rather
// than risking showing too much.
export function maskPhoneNumber(phoneNumber) {
  if (typeof phoneNumber !== "string") {
    return "***";
  }

  const digits = phoneNumber.replace(/\D/g, ""); // keep digits only

  if (digits.length < 6) {
    return "***";
  }

  const isKenyaInternational = digits.startsWith("254") && digits.length === 12;
  const isKenyaLocal = digits.startsWith("0") && digits.length === 10;

  if (isKenyaInternational || isKenyaLocal) {
    return `+254***${digits.slice(-5)}`;
  }

  return `***${digits.slice(-4)}`;
}

// The API returns money as a text string with two decimals, e.g. "3750.00".
// PostgreSQL's `numeric` already arrives as text; we only make sure there are
// exactly two decimals. We avoid JavaScript numbers for money on purpose.
export function formatMoney(amount) {
  const [whole, fraction = ""] = String(amount).split(".");
  return `${whole}.${fraction.padEnd(2, "0").slice(0, 2)}`;
}

// Converts one database row into the JSON object promised by the contract.
// Only these fields are ever returned.
export function toTransactionResponse(row) {
  return {
    id: row.id,
    payment_id: row.payment_id,
    booking_id: row.booking_id,
    // The receipt is shown ONLY when the payment is confirmed (succeeded).
    mpesa_receipt_number:
      row.status === "succeeded" ? (row.mpesa_receipt_number ?? null) : null,
    phone_number: maskPhoneNumber(row.phone_number),
    amount: formatMoney(row.amount),
    status: row.status,
    result_code: row.result_code ?? null,
    reconciliation_required: Boolean(row.reconciliation_required),
    room_label: row.room_label ?? null,
    created_at: new Date(row.created_at).toISOString(),
  };
}

// Builds the `{ data, meta }` list response used by both list endpoints.
function toListResponse({ rows, total }, page, pageSize, toResponse = toTransactionResponse) {
  return {
    data: rows.map(toResponse),
    meta: { page, page_size: pageSize, total },
  };
}

// Turns "page 3, 20 per page" into SQL LIMIT/OFFSET numbers.
function toLimitAndOffset(page, pageSize) {
  return { limit: pageSize, offset: (page - 1) * pageSize };
}

// -----------------------------------------------------------------------------
// The three things the API can do
// -----------------------------------------------------------------------------

// STUDENT history. `userId` MUST be the logged-in user's id (req.auth.userId).
export async function listStudentTransactions(db, userId, query) {
  const filters = parseListQuery(query);
  const result = await findStudentTransactions(db, userId, {
    status: filters.status,
    fromTimestamp: filters.fromTimestamp,
    toExclusiveTimestamp: filters.toExclusiveTimestamp,
    ...toLimitAndOffset(filters.page, filters.pageSize),
  });

  return toListResponse(result, filters.page, filters.pageSize);
}

// ADMIN list of every transaction.
export async function listAdminTransactions(db, query) {
  const filters = parseListQuery(query);
  const result = await findAllTransactions(db, {
    status: filters.status,
    fromTimestamp: filters.fromTimestamp,
    toExclusiveTimestamp: filters.toExclusiveTimestamp,
    ...toLimitAndOffset(filters.page, filters.pageSize),
  });

  // Only administrators see which student made each payment.
  return toListResponse(result, filters.page, filters.pageSize, (row) => ({
    ...toTransactionResponse(row),
    student_name: row.student_name ?? null,
  }));
}

// ADMIN summary: count of transactions per status, plus revenue.
//
// REVENUE RULE: only `succeeded` transactions are money actually received.
// pending / failed / cancelled / unknown are counted but NEVER added to
// revenue.
export async function getTransactionSummary(db, query) {
  const range = parseSummaryQuery(query);
  const statusRows = await findStatusTotals(db, range);

  // Start every status at 0 so the report always has the same shape.
  const counts = {};
  for (const status of TRANSACTION_STATUSES) {
    counts[status] = 0;
  }

  let succeededAmount = "0.00";

  for (const row of statusRows) {
    if (!TRANSACTION_STATUSES.includes(row.status)) {
      continue; // ignore any status we do not know about
    }

    counts[row.status] = Number(row.count);

    if (row.status === "succeeded") {
      succeededAmount = formatMoney(row.total_amount);
    }
  }

  return {
    data: {
      from: range.from ?? null,
      to: range.to ?? null,
      currency: "KES",
      counts,
      amounts: { succeeded: succeededAmount },
    },
  };
}
