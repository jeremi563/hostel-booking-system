const { randomUUID } = require("node:crypto");
const bookingService = require("../services/booking.service");
const {
  forbiddenError,
  validationError,
} = require("../errors");
const {
  parseAdminListQuery,
  parseStudentListQuery,
  validateCreateBooking,
  validateUuid,
} = require("../validation");

function sendAuthError(req, res, statusCode, code, message) {
  res.status(statusCode).json({
    error: {
      code,
      message,
      details: [],
      request_id: req.id ?? `req_${randomUUID()}`,
    },
  });
}

function assertAuthenticated(req, res) {
  if (
    !req.auth ||
    typeof req.auth.userId !== "string" ||
    req.auth.userId.length === 0
  ) {
    sendAuthError(req, res, 401, "UNAUTHENTICATED", "Authentication is required.");
    return false;
  }
  return true;
}

function assertRole(req, res, role) {
  if (!assertAuthenticated(req, res)) {
    return false;
  }
  if (req.auth.role !== role) {
    sendAuthError(
      req,
      res,
      403,
      "FORBIDDEN",
      "You do not have permission to perform this action.",
    );
    return false;
  }
  return true;
}

function assertEmptyQuery(query) {
  if (Object.keys(query).length > 0) {
    throw validationError(Object.keys(query)[0], "is not allowed");
  }
}

function assertNoBody(body) {
  if (
    body !== undefined &&
    (body === null ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      Object.keys(body).length > 0)
  ) {
    throw validationError("body", "must be empty");
  }
}

function createBookingController({
  db,
  withTransaction,
  windowMinutes,
}) {
  return {
    createBooking: async (req, res) => {
      if (!assertRole(req, res, "student")) {
        return;
      }
      assertEmptyQuery(req.query);
      const bookingData = validateCreateBooking(req.body);
      const result = await bookingService.createBooking(
        db,
        req.auth.userId,
        bookingData,
        withTransaction,
      );
      return res.status(201).json({ data: result });
    },

    listStudentBookings: async (req, res) => {
      if (!assertRole(req, res, "student")) {
        return;
      }
      const filters = parseStudentListQuery(req.query);
      const result = await bookingService.listStudentBookings(
        db,
        req.auth.userId,
        filters,
      );
      return res.status(200).json(result);
    },

    getBooking: async (req, res) => {
      if (!assertAuthenticated(req, res)) {
        return;
      }
      assertEmptyQuery(req.query);
      const bookingId = validateUuid(req.params.bookingId, "booking_id");
      if (req.auth.role === "admin") {
        return res
          .status(200)
          .json(await bookingService.getAdminBooking(db, bookingId));
      }
      if (req.auth.role !== "student") {
        throw forbiddenError("You do not have access to this booking.");
      }
      return res
        .status(200)
        .json(
          await bookingService.getBooking(db, bookingId, req.auth.userId),
        );
    },

    listAdminBookings: async (req, res) => {
      if (!assertRole(req, res, "admin")) {
        return;
      }
      const filters = parseAdminListQuery(req.query);
      const result = await bookingService.listAdminBookings(db, filters);
      return res.status(200).json(result);
    },

    expireBooking: async (req, res) => {
      if (!assertRole(req, res, "admin")) {
        return;
      }
      assertEmptyQuery(req.query);
      assertNoBody(req.body);
      const bookingId = validateUuid(req.params.bookingId, "booking_id");
      const result = await bookingService.expireBooking(
        db,
        bookingId,
        windowMinutes,
        withTransaction,
      );
      return res.status(200).json(result);
    },
  };
}

async function createBooking(req, res) {
  const controller = createBookingController({
    db: req.app?.locals?.db,
    withTransaction: req.app?.locals?.withTransaction,
    windowMinutes: 15,
  });
  return controller.createBooking(req, res);
}

module.exports = {
  createBooking,
  createBookingController,
};
