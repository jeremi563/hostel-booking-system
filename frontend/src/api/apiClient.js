const configuredBaseUrl = import.meta.env?.VITE_API_BASE_URL?.replace(/\/+$/, "");
const API_BASE_URL = configuredBaseUrl
  ? configuredBaseUrl.endsWith("/api/v1")
    ? configuredBaseUrl
    : `${configuredBaseUrl}/api/v1`
  : "/api/v1";

export function apiUrl(path) {
  return `${API_BASE_URL}${path}`;
}

export class ApiError extends Error {
  constructor({ status = 0, code = "NETWORK_ERROR", message, details = [], requestId }) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export async function requestJson(
  path,
  { method = "GET", body, headers: extraHeaders = {}, signal } = {},
) {
  const headers = {
    Accept: "application/json",
    ...extraHeaders,
  };
  const request = {
    method,
    headers,
    signal,
    credentials: "include",
  };

  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    request.body = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, request);
  } catch (error) {
    if (error?.name === "AbortError") {
      throw error;
    }
    throw new ApiError({
      message: "CampusStay is temporarily unavailable. Check your connection and try again.",
    });
  }

  let payload = null;
  if (response.status !== 204) {
    try {
      payload = await response.json();
    } catch {
      if (response.ok) {
        throw new ApiError({
          status: response.status,
          code: "INVALID_RESPONSE",
          message: "The server returned an invalid response.",
        });
      }
    }
  }

  if (!response.ok) {
    const apiError = payload?.error;
    const statusMessages = {
      401: "Please sign in to continue.",
      403: "You do not have permission to perform this action.",
      404: "The requested information could not be found.",
      409: "This action conflicts with the latest availability or account state.",
    };
    throw new ApiError({
      status: response.status,
      code: apiError?.code || "HTTP_ERROR",
      message:
        apiError?.message ||
        statusMessages[response.status] ||
        (response.status >= 500
          ? "The server could not complete your request. Please try again."
          : `Request failed with status ${response.status}.`),
      details: Array.isArray(apiError?.details) ? apiError.details : [],
      requestId: apiError?.request_id,
    });
  }

  return payload;
}

export function collectionFrom(payload, resource) {
  const { page, page_size: pageSize, total } = payload?.meta ?? {};
  if (
    !Array.isArray(payload?.data) ||
    !Number.isInteger(page) ||
    page < 1 ||
    !Number.isInteger(pageSize) ||
    pageSize < 1 ||
    !Number.isInteger(total) ||
    total < 0
  ) {
    throw new ApiError({
      code: "INVALID_RESPONSE",
      message: `The ${resource} response did not match the API contract.`,
    });
  }
  return { data: payload.data, meta: payload.meta };
}
