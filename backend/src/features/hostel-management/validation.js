import { validationError } from "./errors.js";

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_INTEGER = 2_147_483_647;
const UPLOADED_IMAGE_PATTERN =
  /^\/api\/v1\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(?:jpg|png|webp)$/;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function validateKeys(value, allowed, required = []) {
  if (!isRecord(value)) {
    throw validationError("body", "must be a JSON object");
  }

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

  if (Object.keys(value).length === 0) {
    throw validationError("body", "must contain at least one allowed field");
  }
}

function validateText(value, field, { required = true, maxLength }) {
  if (typeof value !== "string") {
    throw validationError(field, "must be a string");
  }
  const normalized = value.trim();
  if (required && normalized.length === 0) {
    throw validationError(field, "must not be empty");
  }
  if (normalized.length > maxLength) {
    throw validationError(field, `must be at most ${maxLength} characters`);
  }
  return normalized;
}

function validateImageUrls(value) {
  if (!Array.isArray(value) || value.length > 20) {
    throw validationError("image_urls", "must be an array of at most 20 URLs");
  }

  return value.map((entry, index) => {
    const urlText = validateText(entry, `image_urls.${index}`, {
      maxLength: 2048,
    });
    if (UPLOADED_IMAGE_PATTERN.test(urlText)) {
      return urlText;
    }
    let url;
    try {
      url = new URL(urlText);
    } catch {
      throw validationError(`image_urls.${index}`, "must be an absolute URL");
    }
    if (
      !["http:", "https:"].includes(url.protocol) ||
      !url.hostname ||
      url.username ||
      url.password
    ) {
      throw validationError(
        `image_urls.${index}`,
        "must be an HTTP or HTTPS URL without credentials",
      );
    }
    return url.toString();
  });
}

function validateActive(value) {
  if (typeof value !== "boolean") {
    throw validationError("is_active", "must be a boolean");
  }
  return value;
}

function validateNightlyRate(value) {
  if (
    typeof value !== "string" ||
    !/^\d{1,10}(?:\.\d{1,2})?$/.test(value) ||
    Number(value) <= 0
  ) {
    throw validationError(
      "nightly_rate",
      "must be a positive decimal with at most 10 integer and 2 fractional digits",
    );
  }
  return value;
}

function validateCapacity(value) {
  if (
    !Number.isInteger(value) ||
    value < 1 ||
    value > MAX_INTEGER
  ) {
    throw validationError("capacity", "must be a positive 32-bit integer");
  }
  return value;
}

export function validateUuid(value, field) {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw validationError(field, "must be a valid UUID");
  }
  return value;
}

function validatePageValue(value, field, fallback, maximum) {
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

export function validatePagination(query) {
  const page = validatePageValue(query.page, "page", 1, 1_000_000_000);
  const pageSize = validatePageValue(query.page_size, "page_size", 20, 100);
  return { page, pageSize };
}

export function validateHostelSearch(query) {
  const { page, pageSize } = validatePagination(query);
  const q = query.q === undefined ? "" : validateText(query.q, "q", {
    required: false,
    maxLength: 200,
  });
  return { page, pageSize, q };
}

export function validateCreateHostel(body) {
  validateKeys(
    body,
    ["name", "description", "address", "image_urls"],
    ["name", "description", "address", "image_urls"],
  );
  return {
    name: validateText(body.name, "name", { maxLength: 120 }),
    description: validateText(body.description, "description", {
      maxLength: 2000,
    }),
    address: validateText(body.address, "address", { maxLength: 300 }),
    image_urls: validateImageUrls(body.image_urls),
  };
}

export function validateHostelUpdates(body) {
  validateKeys(body, [
    "name",
    "description",
    "address",
    "image_urls",
    "is_active",
  ]);
  return Object.fromEntries(
    Object.entries(body).map(([field, value]) => {
      switch (field) {
        case "name":
          return [field, validateText(value, field, { maxLength: 120 })];
        case "description":
          return [
            field,
            validateText(value, field, { maxLength: 2000 }),
          ];
        case "address":
          return [field, validateText(value, field, { maxLength: 300 })];
        case "image_urls":
          return [field, validateImageUrls(value)];
        case "is_active":
          return [field, validateActive(value)];
        default:
          return [field, value];
      }
    }),
  );
}

export function validateCreateRoom(body) {
  validateKeys(
    body,
    ["room_number", "description", "nightly_rate", "capacity"],
    ["room_number", "description", "nightly_rate", "capacity"],
  );
  return {
    room_number: validateText(body.room_number, "room_number", {
      maxLength: 50,
    }),
    description: validateText(body.description, "description", {
      required: false,
      maxLength: 2000,
    }),
    nightly_rate: validateNightlyRate(body.nightly_rate),
    capacity: validateCapacity(body.capacity),
  };
}

export function validateRoomUpdates(body) {
  validateKeys(body, [
    "room_number",
    "description",
    "nightly_rate",
    "capacity",
    "is_active",
  ]);
  return Object.fromEntries(
    Object.entries(body).map(([field, value]) => {
      switch (field) {
        case "room_number":
          return [
            field,
            validateText(value, field, { maxLength: 50 }),
          ];
        case "description":
          return [
            field,
            validateText(value, field, {
              required: false,
              maxLength: 2000,
            }),
          ];
        case "nightly_rate":
          return [field, validateNightlyRate(value)];
        case "capacity":
          return [field, validateCapacity(value)];
        case "is_active":
          return [field, validateActive(value)];
        default:
          return [field, value];
      }
    }),
  );
}

function validateDate(value, field) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) {
    throw validationError(field, "must be a valid date in YYYY-MM-DD format");
  }
  return value;
}

export function validateRoomSearch(query) {
  const allowed = new Set([
    "check_in",
    "check_out",
    "guest_count",
    "page",
    "page_size",
  ]);
  for (const key of Object.keys(query)) {
    if (!allowed.has(key)) {
      throw validationError(key, "is not allowed");
    }
  }

  const { page, pageSize } = validatePagination(query);
  const hasCheckIn = query.check_in !== undefined;
  const hasCheckOut = query.check_out !== undefined;
  if (hasCheckIn !== hasCheckOut) {
    throw validationError("check_in", "check_in and check_out must be provided together");
  }

  let checkIn;
  let checkOut;
  if (hasCheckIn) {
    checkIn = validateDate(query.check_in, "check_in");
    checkOut = validateDate(query.check_out, "check_out");
    if (checkOut <= checkIn) {
      throw validationError("check_out", "must be after check_in");
    }
  }

  let guestCount;
  if (query.guest_count !== undefined) {
    if (
      typeof query.guest_count !== "string" ||
      !/^[1-9]\d*$/.test(query.guest_count) ||
      !Number.isSafeInteger(Number(query.guest_count)) ||
      Number(query.guest_count) > MAX_INTEGER
    ) {
      throw validationError("guest_count", "must be a positive integer");
    }
    guestCount = Number(query.guest_count);
  }

  return { page, pageSize, checkIn, checkOut, guestCount };
}
