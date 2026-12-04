import { apiUrl } from "./apiClient.js";

// Uploaded images are stored as API paths; older listings may hold full URLs.
export function imageSrc(url) {
  if (!url?.startsWith("/api/v1/")) return url;
  return apiUrl(url.slice("/api/v1".length));
}
