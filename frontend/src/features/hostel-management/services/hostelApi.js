const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000/api/v1";

async function getJson(path, signal) {
  const response = await fetch(`${API_BASE_URL}${path}`, { signal });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(
      payload?.error?.message || `Request failed with status ${response.status}.`,
    );
  }

  return payload;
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

export async function getHostels({ page = 1, pageSize = 20, signal } = {}) {
  const params = new URLSearchParams({
    page: String(page),
    page_size: String(pageSize),
  });
  const payload = await getJson(`/hostels?${params}`, signal);
  assertCollection(payload, "hostel list");
  payload.data.forEach(assertHostel);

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

export async function getHostel(hostelId, { signal } = {}) {
  const payload = await getJson(
    `/hostels/${encodeURIComponent(hostelId)}`,
    signal,
  );

  assertHostel(payload?.data);
  return payload.data;
}