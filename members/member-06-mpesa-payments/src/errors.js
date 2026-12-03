export function paymentError(statusCode, code, message, details = []) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  error.details = details;
  return error;
}

export function paymentValidationError(field, issue) {
  return paymentError(400, "VALIDATION_ERROR", "Request validation failed.", [
    { field, issue },
  ]);
}
