import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { getCurrentUser, loginAccount, logoutAccount, registerAccount } from "../../src/api/authApi.js";
import {
  createBooking,
  getBooking,
  getBookings,
  validateBookingDatesAndGuests,
} from "../../src/api/bookingApi.js";
import { ApiError, requestJson } from "../../src/api/apiClient.js";
import { getAdminHostels, getRooms } from "../../src/features/hostel-management/services/hostelApi.js";
import {
  getMyTransactions,
  getPayment,
  getPaymentAttempt,
  initiateStkPush,
} from "../../src/api/paymentApi.js";
import { getRoom } from "../../src/features/hostel-management/services/hostelApi.js";

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("registration, login, session restore, and logout use the HttpOnly-cookie API contract", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.endsWith("/auth/logout")) return new Response(null, { status: 204 });
    return jsonResponse({
      data: {
        id: "student-1",
        email: "student@example.test",
        first_name: "Amina",
        last_name: "Student",
        role: "student",
      },
    }, url.endsWith("/auth/register") ? 201 : 200);
  };

  const values = {
    first_name: "Amina",
    last_name: "Student",
    email: "student@example.test",
    password: "correct-horse-battery",
  };
  await registerAccount(values);
  await loginAccount({ email: values.email, password: values.password });
  assert.equal((await getCurrentUser()).role, "student");
  await logoutAccount();

  assert.deepEqual(calls.map(({ url }) => url), [
    "/api/v1/auth/register",
    "/api/v1/auth/login",
    "/api/v1/auth/me",
    "/api/v1/auth/logout",
  ]);
  for (const { options } of calls) {
    assert.equal(options.credentials, "include");
  }
  assert.equal(calls[0].options.body, JSON.stringify(values));
});

test("admin hostel and date-filtered room requests use documented endpoints and collection shapes", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("/admin/hostels")) {
      return jsonResponse({
        data: [{ id: "hostel-1", name: "North", description: "", address: "", image_urls: [], is_active: false }],
        meta: { page: 1, page_size: 20, total: 1 },
      });
    }
    return jsonResponse({
      data: [{
        id: "room-1",
        hostel_id: "hostel-1",
        room_number: "A1",
        description: "Single room",
        nightly_rate: "1250.00",
        capacity: 1,
        is_active: true,
        available: true,
      }],
      meta: { page: 1, page_size: 20, total: 1 },
    });
  };

  const hostels = await getAdminHostels({ page: 1, pageSize: 20 });
  const rooms = await getRooms("hostel-1", {
    checkIn: "2026-12-10",
    checkOut: "2026-12-12",
    guestCount: 1,
  });

  assert.equal(hostels.hostels[0].is_active, false);
  assert.equal(rooms.rooms[0].available, true);
  assert.match(calls[0].url, /^\/api\/v1\/admin\/hostels\?/);
  const roomUrl = new URL(calls[1].url, "https://frontend.test");
  assert.equal(roomUrl.pathname, "/api/v1/hostels/hostel-1/rooms");
  assert.equal(roomUrl.searchParams.get("check_in"), "2026-12-10");
  assert.equal(roomUrl.searchParams.get("check_out"), "2026-12-12");
  assert.equal(roomUrl.searchParams.get("guest_count"), "1");
});

test("booking creation sends no client-calculated amount and exposes 409 conflicts", async () => {
  let request;
  globalThis.fetch = async () => jsonResponse({
    data: {
      id: "booking-1",
      total_amount: "2500.00",
      status: "awaiting_payment",
      payment: { id: "payment-1", status: "pending" },
    },
  }, 201);
  const created = await createBooking({
    room_id: "room-1",
    check_in: "2026-12-10",
    check_out: "2026-12-12",
    guest_count: 1,
  });
  assert.equal(created.total_amount, "2500.00");
  assert.equal(created.payment.id, "payment-1");

  globalThis.fetch = async (_url, options) => {
    request = options;
    return jsonResponse({ error: { code: "CONFLICT", message: "Room is booked." } }, 409);
  };

  await assert.rejects(
    createBooking({
      room_id: "room-1",
      check_in: "2026-12-10",
      check_out: "2026-12-12",
      guest_count: 1,
    }),
    (error) => error instanceof ApiError && error.status === 409,
  );
  assert.deepEqual(JSON.parse(request.body), {
    room_id: "room-1",
    check_in: "2026-12-10",
    check_out: "2026-12-12",
    guest_count: 1,
  });
  assert.equal(request.credentials, "include");
});

test("room and booking details call the documented resource endpoints", async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    if (url.includes("/rooms/")) {
      return jsonResponse({
        data: {
          id: "room-1",
          hostel_id: "hostel-1",
          room_number: "A1",
          description: "Single room",
          nightly_rate: "1250.00",
          capacity: 1,
          is_active: true,
        },
      });
    }
    return jsonResponse({
      data: { id: "booking-1", status: "awaiting_payment" },
    });
  };
  assert.equal((await getRoom("room-1")).room_number, "A1");
  assert.equal((await getBooking("booking-1")).status, "awaiting_payment");
  assert.equal(calls[0], "/api/v1/rooms/room-1");
  assert.equal(calls[1], "/api/v1/bookings/booking-1");
});

test("payment initiation sends only phone and idempotency key; history remains user-scoped", async () => {
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    if (url.includes("/mpesa-stk-push")) {
      return jsonResponse({
        data: {
          payment_id: "payment-1",
          attempt_id: "attempt-1",
          status: "pending",
          amount: "2500.00",
          reconciliation_required: false,
        },
      }, 202);
    }
    return jsonResponse({
      data: [],
      meta: { page: 1, page_size: 20, total: 0 },
    });
  };

  const started = await initiateStkPush("payment-1", "0712345678", "key-12345678");
  const history = await getMyTransactions();

  assert.equal(started.status, "pending");
  assert.equal(history.data.length, 0);
  assert.equal(calls[0].options.headers["Idempotency-Key"], "key-12345678");
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    phone_number: "0712345678",
  });
  assert.match(calls[1].url, /\/users\/me\/transactions\?/);
  assert.equal(calls[0].options.credentials, "include");
});

test("payment and attempt status are retrieved from the authoritative API", async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(url);
    return jsonResponse({
      data: url.includes("/attempts/")
        ? { id: "attempt-1", status: "unknown", reconciliation_required: true }
        : { id: "payment-1", status: "processing", booking_status: "awaiting_payment" },
    });
  };
  assert.equal((await getPayment("payment-1")).status, "processing");
  assert.equal((await getPaymentAttempt("payment-1", "attempt-1")).status, "unknown");
  assert.deepEqual(calls, [
    "/api/v1/payments/payment-1",
    "/api/v1/payments/payment-1/attempts/attempt-1",
  ]);
});

test("network failures become actionable API errors without exposing session storage", async () => {
  globalThis.fetch = async () => {
    throw new TypeError("fetch failed");
  };
  await assert.rejects(
    requestJson("/auth/me"),
    (error) =>
      error instanceof ApiError &&
      error.status === 0 &&
      error.code === "NETWORK_ERROR" &&
      /temporarily unavailable/.test(error.message),
  );
});

test("booking history is owner-scoped by the server and maps authentication errors", async () => {
  let url;
  globalThis.fetch = async (requestedUrl) => {
    url = requestedUrl;
    return jsonResponse({
      error: { code: "UNAUTHENTICATED", message: "Authentication is required." },
    }, 401);
  };
  await assert.rejects(
    getBookings(),
    (error) => error instanceof ApiError && error.status === 401,
  );
  assert.match(url, /^\/api\/v1\/bookings\?/);
  assert.doesNotMatch(url, /user_id/);
});

test("API client preserves authorization, not-found, conflict, and server error status codes", async () => {
  for (const status of [403, 404, 409, 500]) {
    globalThis.fetch = async () => jsonResponse({
      error: { code: `E${status}`, message: `Failure ${status}` },
    }, status);
    await assert.rejects(
      requestJson("/test"),
      (error) => error instanceof ApiError && error.status === status,
    );
  }
});

test("booking form validation rejects invalid dates and over-capacity guests", () => {
  assert.throws(
    () =>
      validateBookingDatesAndGuests({
        checkIn: "2026-12-12",
        checkOut: "2026-12-10",
        guestCount: 2,
        capacity: 2,
      }),
    /Check-out must be after check-in/,
  );
  assert.throws(
    () =>
      validateBookingDatesAndGuests({
        checkIn: "2026-12-10",
        checkOut: "2026-12-12",
        guestCount: 3,
        capacity: 2,
      }),
    /capacity/,
  );
  assert.doesNotThrow(() =>
    validateBookingDatesAndGuests({
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      guestCount: 2,
      capacity: 2,
    }),
  );
});
