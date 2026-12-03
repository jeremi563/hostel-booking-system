const {
  validationError,
} = require("./errors");

const BOOKING_STATUSES = [
  "awaiting_payment",
  "confirmed",
  "cancelled",
  "expired",
];
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_INTEGER = 2_147_483_647;

function assertRecord(value, field = "body") {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw validationError(field, "must be a JSON object");
  }
}

function assertAllowedKeys(value, allowed, required = []) {
  assertRecord(value);
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw validationError(key, "is not allowed");
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(value, key)) {
      throw validationError(key, "is required");
    }
  }
}

function validateUuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw validationError(field, "must be a valid UUID");
  }
  return value;
}

function validateDate(value, field) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    value.startsWith("0000") ||
    Number.isNaN(Date.parse(`${value}T00:00:00.000Z`)) ||
    new Date(`${value}T00:00:00.000Z`).toISOString().slice(0, 10) !== value
  ) {
    throw validationError(field, "must be a valid date in YYYY-MM-DD format");
  }
  return value;
}

function parsePositiveInteger(value, field, fallback, maximum) {
  if (value === undefined) {
    return fallback;
  }
  if (
    typeof value !== "string" ||
    !/^[1-9]\d*$/.test(value) ||
    !Number.isSafeInteger(Number(value)) ||
    Number(value) > maximum
  ) {
    throw validationError(field, `must be an integer from 1 to ${maximum}`);
  }
  return Number(value);
}

function parsePagination(query) {
  const page = parsePositiveInteger(query.page, "page", 1, 999_999_999);
  const pageSize = parsePositiveInteger(query.page_size, "page_size", 20, 100);
  return { page, pageSize };
}

function validateStatus(value) {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || !BOOKING_STATUSES.includes(value)) {
    throw validationError(
      "status",
      `must be one of: ${BOOKING_STATUSES.join(", ")}`,
    );
  }
  return value;
}

function validateCreateBooking(body) {
  assertAllowedKeys(
    body,
    ["room_id", "hostel_id", "check_in", "check_out", "guest_count", "user_id"],
    ["room_id", "check_in", "check_out", "guest_count"],
  );
  const checkIn = validateDate(body.check_in, "check_in");
  const checkOut = validateDate(body.check_out, "check_out");
  if (checkOut <= checkIn) {
    throw validationError("check_out", "must be after check_in");
  }
  if (
    !Number.isInteger(body.guest_count) ||
    body.guest_count < 1 ||
    body.guest_count > MAX_INTEGER
  ) {
    throw validationError("guest_count", "must be a positive integer");
  }

  return {
    room_id: validateUuid(body.room_id, "room_id"),
    ...(body.hostel_id !== undefined && {
      hostel_id: validateUuid(body.hostel_id, "hostel_id"),
    }),
    check_in: checkIn,
    check_out: checkOut,
    guest_count: body.guest_count,
  };
}

function assertKnownQuery(query, allowed) {
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) {
      throw validationError(key, "is not allowed");
    }
  }
}

function parseStudentListQuery(query) {
  assertKnownQuery(query, ["status", "page", "page_size"]);
  const { page, pageSize } = parsePagination(query);
  return { page, pageSize, status: validateStatus(query.status) };
}

function parseAdminListQuery(query) {
  assertKnownQuery(query, [
    "status",
    "hostel_id",
    "check_in_from",
    "check_in_to",
    "page",
    "page_size",
  ]);
  const { page, pageSize } = parsePagination(query);
  const checkInFrom =
    query.check_in_from === undefined
      ? undefined
      : validateDate(query.check_in_from, "check_in_from");
  const checkInTo =
    query.check_in_to === undefined
      ? undefined
      : validateDate(query.check_in_to, "check_in_to");
  if (checkInFrom && checkInTo && checkInTo < checkInFrom) {
    throw validationError("check_in_to", "must not be before check_in_from");
  }

  return {
    page,
    pageSize,
    status: validateStatus(query.status),
    hostelId:
      query.hostel_id === undefined
        ? undefined
        : validateUuid(query.hostel_id, "hostel_id"),
    checkInFrom,
    checkInTo,
  };
}

function readPaymentWindowMinutes(value = process.env.BOOKING_PAYMENT_WINDOW_MINUTES) {
  if (value === undefined || value === "") {
    return 15;
  }
  if (
    typeof value !== "string" ||
    !/^\d+$/.test(value) ||
    Number(value) < 1 ||
    Number(value) > 10_080
  ) {
    throw new Error(
      "BOOKING_PAYMENT_WINDOW_MINUTES must be an integer from 1 to 10080.",
    );
  }
  return Number(value);
}

module.exports = {
  BOOKING_STATUSES,
  parseAdminListQuery,
  parseStudentListQuery,
  readPaymentWindowMinutes,
  validateCreateBooking,
  validateDate,
  validateUuid,
};
