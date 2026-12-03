class BookingError extends Error {
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.name = "BookingError";
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

function validationError(field, issue) {
  return new BookingError(400, "VALIDATION_ERROR", "Request validation failed.", [
    { field, issue },
  ]);
}

function notFoundError(message = "Booking resource not found.") {
  return new BookingError(404, "NOT_FOUND", message);
}

function conflictError(message) {
  return new BookingError(409, "CONFLICT", message);
}

function forbiddenError(message) {
  return new BookingError(403, "FORBIDDEN", message);
}

module.exports = {
  BookingError,
  conflictError,
  forbiddenError,
  notFoundError,
  validationError,
};
