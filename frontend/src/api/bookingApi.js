import { collectionFrom, requestJson } from "./apiClient.js";

export async function createBooking({ room_id, check_in, check_out, guest_count }) {
  const payload = await requestJson("/bookings", {
    method: "POST",
    body: { room_id, check_in, check_out, guest_count },
  });
  return payload?.data;
}

export async function getBookings({ status, page = 1, pageSize = 20, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (status) params.set("status", status);
  const payload = await requestJson(`/bookings?${params}`, { signal });
  return collectionFrom(payload, "booking list");
}

export async function getBooking(bookingId, { signal } = {}) {
  const payload = await requestJson(
    `/bookings/${encodeURIComponent(bookingId)}`,
    { signal },
  );
  return payload?.data;
}

export async function getAdminBookings({
  status,
  hostelId,
  checkInFrom,
  checkInTo,
  page = 1,
  pageSize = 20,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  if (status) params.set("status", status);
  if (hostelId) params.set("hostel_id", hostelId);
  if (checkInFrom) params.set("check_in_from", checkInFrom);
  if (checkInTo) params.set("check_in_to", checkInTo);
  const payload = await requestJson(`/admin/bookings?${params}`, { signal });
  return collectionFrom(payload, "admin booking list");
}

export async function expireBooking(bookingId) {
  const payload = await requestJson(
    `/admin/bookings/${encodeURIComponent(bookingId)}/expire`,
    { method: "POST" },
  );
  return payload?.data;
}
