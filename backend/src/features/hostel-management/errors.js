export class ApiError extends Error {
  constructor(statusCode, code, message, details = []) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function validationError(field, issue) {
  return new ApiError(400, "VALIDATION_ERROR", "Request validation failed.", [
    { field, issue },
  ]);
}

export function notFoundError(resource) {
  return new ApiError(404, "NOT_FOUND", `${resource} not found.`);
}

export function conflictError(message) {
  return new ApiError(409, "CONFLICT", message);
}
