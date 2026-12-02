const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

export class HostelApiError extends Error {
  constructor({ status, code, message, details, requestId }) {
    super(message);
    this.name = "HostelApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

async function requestJson(path, { method = "GET", body, signal } = {}) {
  const headers = {};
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

  const response = await fetch(`${API_BASE_URL}${path}`, request);
  let payload = null;

  if (response.status !== 204) {
    try {
      payload = await response.json();
    } catch (error) {
      if (response.ok) {
        throw new Error("The server returned an invalid JSON response.", {
          cause: error,
        });
      }
    }
  }

  if (!response.ok) {
    const apiError = payload?.error;
    throw new HostelApiError({
      status: response.status,
      code: apiError?.code || "HTTP_ERROR",
      message:
        apiError?.message || `Request failed with status ${response.status}.`,
      details: Array.isArray(apiError?.details) ? apiError.details : [],
      requestId: apiError?.request_id,
    });
  }

  return payload;
}

async function getJson(path, signal) {
  return requestJson(path, { signal });
}

function assertCollection(payload, resource) {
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
    throw new Error(`The ${resource} response did not match the API contract.`);
  }
}

function assertHostel(hostel) {
  if (
    typeof hostel?.id !== "string" ||
    typeof hostel.name !== "string" ||
    typeof hostel.description !== "string" ||
    typeof hostel.address !== "string" ||
    !Array.isArray(hostel.image_urls) ||
    typeof hostel.is_active !== "boolean"
  ) {
    throw new Error("The hostel response did not match the API contract.");
  }
}

function assertRoom(room) {
  if (
    typeof room?.id !== "string" ||
    typeof room.hostel_id !== "string" ||
    typeof room.room_number !== "string" ||
    typeof room.description !== "string" ||
    typeof room.nightly_rate !== "string" ||
    !Number.isFinite(Number(room.nightly_rate)) ||
    Number(room.nightly_rate) <= 0 ||
    !Number.isInteger(room.capacity) ||
    room.capacity <= 0 ||
    typeof room.is_active !== "boolean" ||
    (room.available !== undefined && typeof room.available !== "boolean")
  ) {
    throw new Error("The room response did not match the API contract.");
  }
}

async function getStartingRate(hostelId, signal) {
  const payload = await getJson(
    `/hostels/${encodeURIComponent(hostelId)}/rooms?page=1&page_size=100`,
    signal,
  );
  assertCollection(payload, "room list");

  const rates = payload.data.map((room) => {
    const rate = Number(room.nightly_rate);

    if (
      typeof room.nightly_rate !== "string" ||
      !Number.isFinite(rate) ||
      rate <= 0
    ) {
      throw new Error("The room list contained an invalid nightly rate.");
    }

    return rate;
  });

  return rates.length > 0 ? Math.min(...rates) : null;
}

export async function getRooms(
  hostelId,
  {
    checkIn,
    checkOut,
    guestCount,
    page = 1,
    pageSize = 20,
    signal,
  } = {},
) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });

  if (checkIn) {
    params.set("check_in", checkIn);
  }

  if (checkOut) {
    params.set("check_out", checkOut);
  }

  if (guestCount !== undefined && guestCount !== null && guestCount !== "") {
    params.set("guest_count", String(guestCount));
  }

  const payload = await getJson(
    `/hostels/${encodeURIComponent(hostelId)}/rooms?${params}`,
    signal,
  );
  assertCollection(payload, "room list");
  payload.data.forEach(assertRoom);

  return {
    rooms: payload.data,
    meta: payload.meta,
  };
}

export async function getHostels({
  page = 1,
  pageSize = 20,
  q = "",
  includeRoomRates = true,
  signal,
} = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const searchTerm = q.trim();

  if (searchTerm) {
    params.set("q", searchTerm);
  }

  const payload = await getJson(`/hostels?${params}`, signal);
  assertCollection(payload, "hostel list");
  payload.data.forEach(assertHostel);

  if (!includeRoomRates) {
    return {
      hostels: payload.data,
      meta: payload.meta,
      rateLoadFailed: false,
    };
  }

  const hostels = await Promise.all(
    payload.data.map(async (hostel) => {
      try {
        return {
          ...hostel,
          startingRate: await getStartingRate(hostel.id, signal),
          rateLoadFailed: false,
        };
      } catch (error) {
        if (error.name === "AbortError") {
          throw error;
        }

        return {
          ...hostel,
          startingRate: null,
          rateLoadFailed: true,
        };
      }
    }),
  );

  return {
    hostels,
    meta: payload.meta,
    rateLoadFailed: hostels.some((hostel) => hostel.rateLoadFailed),
  };
}

export async function createHostel({ name, description, address, image_urls }) {
  const payload = await requestJson("/admin/hostels", {
    method: "POST",
    body: { name, description, address, image_urls },
  });

  assertHostel(payload?.data);
  return payload.data;
}

export async function updateHostel(hostelId, updates) {
  const payload = await requestJson(
    `/admin/hostels/${encodeURIComponent(hostelId)}`,
    {
      method: "PATCH",
      body: updates,
    },
  );

  assertHostel(payload?.data);
  return payload.data;
}

export async function deactivateHostel(hostelId) {
  await requestJson(`/admin/hostels/${encodeURIComponent(hostelId)}`, {
    method: "DELETE",
  });
}

export async function createRoom(
  hostelId,
  { room_number, description, nightly_rate, capacity },
) {
  const payload = await requestJson(
    `/admin/hostels/${encodeURIComponent(hostelId)}/rooms`,
    {
      method: "POST",
      body: { room_number, description, nightly_rate, capacity },
    },
  );

  assertRoom(payload?.data);
  return payload.data;
}

export async function updateRoom(roomId, updates) {
  const payload = await requestJson(
    `/admin/rooms/${encodeURIComponent(roomId)}`,
    {
      method: "PATCH",
      body: updates,
    },
  );

  assertRoom(payload?.data);
  return payload.data;
}

export async function deactivateRoom(roomId) {
  await requestJson(`/admin/rooms/${encodeURIComponent(roomId)}`, {
    method: "DELETE",
  });
}

export async function getHostel(hostelId, { signal } = {}) {
  const payload = await getJson(
    `/hostels/${encodeURIComponent(hostelId)}`,
    signal,
  );

  assertHostel(payload?.data);
  return payload.data;
}