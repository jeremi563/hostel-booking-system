import { ApiError, apiUrl } from "./apiClient.js";

export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export async function uploadHostelImage(file) {
  if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
    throw new Error(`${file.name}: only JPG, PNG or WebP images are allowed.`);
  }
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error(`${file.name}: the image must be 5 MB or smaller.`);
  }
  let response;
  try {
    response = await fetch(apiUrl("/admin/uploads/hostel-images"), {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": file.type },
      body: file,
    });
  } catch {
    throw new ApiError({ message: "The upload failed. Check your connection and try again." });
  }
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.data?.url) {
    throw new ApiError({
      status: response.status,
      message: payload?.error?.message || `${file.name}: the upload failed.`,
    });
  }
  return payload.data.url;
}
