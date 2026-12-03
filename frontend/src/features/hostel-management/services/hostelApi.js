import { collectionFrom, requestJson } from "../../../api/apiClient.js";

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
  const payload = await requestJson(
    `/hostels/${encodeURIComponent(hostelId)}/rooms?page=1&page_size=100`,
    { signal },
  );
  const { data } = collectionFrom(payload, "room list");

  const rates = data.map((room) => {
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

  const payload = await requestJson(
    `/hostels/${encodeURIComponent(hostelId)}/rooms?${params}`,
    { signal },
  );
  const { data, meta } = collectionFrom(payload, "room list");
  data.forEach(assertRoom);

  return {
    rooms: data,
    meta,
  };
}

async function listHostels(path, {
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

  const payload = await requestJson(`${path}?${params}`, { signal });
  const { data, meta } = collectionFrom(payload, "hostel list");
  data.forEach(assertHostel);

  if (!includeRoomRates) {
    return {
      hostels: data,
      meta,
      rateLoadFailed: false,
    };
  }

  const hostels = await Promise.all(
    data.map(async (hostel) => {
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
    meta,
    rateLoadFailed: hostels.some((hostel) => hostel.rateLoadFailed),
  };
}

export function getHostels(options) {
  return listHostels("/hostels", options);
}

export function getAdminHostels(options) {
  return listHostels("/admin/hostels", {
    ...options,
    includeRoomRates: false,
  });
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

export async function getAdminRooms(hostelId, { page = 1, pageSize = 20, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const payload = await requestJson(
    `/admin/hostels/${encodeURIComponent(hostelId)}/rooms?${params}`,
    { signal },
  );
  const { data, meta } = collectionFrom(payload, "admin room list");
  data.forEach(assertRoom);
  return { rooms: data, meta };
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
  const payload = await requestJson(
    `/hostels/${encodeURIComponent(hostelId)}`,
    { signal },
  );

  assertHostel(payload?.data);
  return payload.data;
}

export async function getRoom(roomId, { signal } = {}) {
  const payload = await requestJson(`/rooms/${encodeURIComponent(roomId)}`, {
    signal,
  });
  assertRoom(payload?.data);
  return payload.data;
}