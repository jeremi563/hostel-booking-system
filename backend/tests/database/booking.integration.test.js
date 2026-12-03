import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, describe, it } from "node:test";
import app from "../../src/app.js";
import pool from "../../src/config/database.js";

const origin = process.env.FRONTEND_ORIGIN;

describe("booking API", () => {
  let server;
  let baseUrl;

  before(async () => {
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end();
  });

  function request(path, { method = "GET", cookie, body, requestOrigin } = {}) {
    const headers = {};
    if (requestOrigin) {
      headers.Origin = requestOrigin;
    }
    if (cookie) {
      headers.Cookie = cookie;
    }
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  }

  async function registerUser(label) {
    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email: `${label}-${randomUUID()}@example.test`,
        password: "A-long-test-password-2026",
        first_name: "Booking",
        last_name: "Tester",
      },
    });
    assert.equal(registration.status, 201);
    return {
      user: (await registration.json()).data,
      cookie: registration.headers.getSetCookie()[0].split(";", 1)[0],
    };
  }

  async function seedRoom(
    createdBy,
    {
      hostelActive = true,
      roomActive = true,
      rate = "1500.25",
      capacity = 2,
    } = {},
  ) {
    const hostel = await pool.query(
      `INSERT INTO hostels
         (name, description, address, is_active, created_by)
       VALUES ($1, 'Booking test hostel', 'University Road', $2, $3)
       RETURNING id::text AS id`,
      [`Booking-${randomUUID()}`, hostelActive, createdBy],
    );
    const room = await pool.query(
      `INSERT INTO rooms
         (hostel_id, room_number, nightly_rate, capacity, is_active)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id::text AS id`,
      [
        hostel.rows[0].id,
        `R-${randomUUID()}`,
        rate,
        capacity,
        roomActive,
      ],
    );
    return { hostelId: hostel.rows[0].id, roomId: room.rows[0].id };
  }

  function bookingBody(roomId, changes = {}) {
    return {
      room_id: roomId,
      check_in: "2027-02-10",
      check_out: "2027-02-12",
      guest_count: 2,
      ...changes,
    };
  }

  it("requires a student session and validates the booking request", async () => {
    const anonymous = await request("/api/v1/bookings", {
      method: "POST",
      requestOrigin: origin,
      body: {},
    });
    assert.equal(anonymous.status, 401);

    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email: `booking-student-${randomUUID()}@example.test`,
        password: "A-long-test-password-2026",
        first_name: "Booking",
        last_name: "Student",
      },
    });
    assert.equal(registration.status, 201);
    const cookie = registration.headers.getSetCookie()[0].split(";", 1)[0];

    const invalid = await request("/api/v1/bookings", {
      method: "POST",
      cookie,
      requestOrigin: origin,
      body: {},
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, "VALIDATION_ERROR");
  });

  it("creates a persisted booking and one server-priced payment for its authenticated owner", async () => {
    const owner = await registerUser("booking-owner");
    const otherStudent = await registerUser("other-student");
    const admin = await registerUser("booking-admin");
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [
      admin.user.id,
    ]);
    const { hostelId, roomId } = await seedRoom(owner.user.id);

    const attemptedPrice = await request("/api/v1/bookings", {
      method: "POST",
      cookie: owner.cookie,
      requestOrigin: origin,
      body: bookingBody(roomId, { total_amount: "0.01" }),
    });
    assert.equal(attemptedPrice.status, 400);

    const created = await request("/api/v1/bookings", {
      method: "POST",
      cookie: owner.cookie,
      requestOrigin: origin,
      body: bookingBody(roomId, {
        hostel_id: hostelId,
        user_id: otherStudent.user.id,
      }),
    });
    assert.equal(created.status, 201, await created.clone().text());
    const booking = (await created.json()).data;
    assert.equal(booking.status, "awaiting_payment");
    assert.equal(booking.total_amount, "3000.50");
    assert.equal(booking.payment.status, "pending");
    assert.equal(booking.payment.amount, "3000.50");
    assert.equal(Object.hasOwn(booking, "user_id"), false);

    const ownerList = await request("/api/v1/bookings", {
      cookie: owner.cookie,
    });
    assert.equal(ownerList.status, 200);
    assert.equal((await ownerList.json()).meta.total, 1);

    const otherList = await request("/api/v1/bookings", {
      cookie: otherStudent.cookie,
    });
    assert.equal((await otherList.json()).data.length, 0);
    const otherDetail = await request(`/api/v1/bookings/${booking.id}`, {
      cookie: otherStudent.cookie,
    });
    assert.equal(otherDetail.status, 404);

    const ownDetail = await request(`/api/v1/bookings/${booking.id}`, {
      cookie: owner.cookie,
    });
    assert.equal(ownDetail.status, 200);
    assert.equal((await ownDetail.json()).data.payment.id, booking.payment.id);

    const deniedAdminList = await request("/api/v1/admin/bookings", {
      cookie: owner.cookie,
    });
    assert.equal(deniedAdminList.status, 403);
    const adminList = await request(
      `/api/v1/admin/bookings?status=awaiting_payment&hostel_id=${hostelId}&check_in_from=2027-02-10&check_in_to=2027-02-10`,
      { cookie: admin.cookie },
    );
    assert.equal(adminList.status, 200);
    const adminBody = await adminList.json();
    assert.equal(adminBody.meta.total, 1);
    assert.equal(adminBody.data[0].user_id, owner.user.id);

    const adminDetail = await request(`/api/v1/bookings/${booking.id}`, {
      cookie: admin.cookie,
    });
    assert.equal(adminDetail.status, 200);
    assert.equal((await adminDetail.json()).data.user_id, owner.user.id);
  });

  it("rejects malformed, mismatched, inactive, and over-capacity booking requests", async () => {
    const student = await registerUser("booking-validation");
    const active = await seedRoom(student.user.id);
    const inactiveHostel = await seedRoom(student.user.id, {
      hostelActive: false,
    });
    const inactiveRoom = await seedRoom(student.user.id, { roomActive: false });

    const cases = [
      {
        body: bookingBody(active.roomId, {
          check_in: "2027-02-31",
        }),
        status: 400,
      },
      {
        body: bookingBody(active.roomId, {
          check_in: "2027-02-12",
          check_out: "2027-02-12",
        }),
        status: 400,
      },
      {
        body: bookingBody(active.roomId, { guest_count: 0 }),
        status: 400,
      },
      {
        body: bookingBody(active.roomId, { guest_count: 3 }),
        status: 400,
      },
      {
        body: bookingBody(active.roomId, { hostel_id: inactiveHostel.hostelId }),
        status: 404,
      },
      {
        body: bookingBody(inactiveRoom.roomId),
        status: 409,
      },
      {
        body: bookingBody(inactiveHostel.roomId),
        status: 409,
      },
    ];

    for (const testCase of cases) {
      const response = await request("/api/v1/bookings", {
        method: "POST",
        cookie: student.cookie,
        requestOrigin: origin,
        body: testCase.body,
      });
      assert.equal(response.status, testCase.status, await response.clone().text());
    }

    const spoofedStatus = await request("/api/v1/bookings", {
      method: "POST",
      cookie: student.cookie,
      requestOrigin: origin,
      body: bookingBody(active.roomId, { status: "confirmed" }),
    });
    assert.equal(spoofedStatus.status, 400);
  });

  it("allows checkout boundaries and serializes concurrent overlapping requests", async () => {
    const student = await registerUser("booking-concurrency");
    const { roomId } = await seedRoom(student.user.id);

    const first = await request("/api/v1/bookings", {
      method: "POST",
      cookie: student.cookie,
      requestOrigin: origin,
      body: bookingBody(roomId, {
        check_in: "2027-01-10",
        check_out: "2027-01-12",
        guest_count: 1,
      }),
    });
    assert.equal(first.status, 201);

    const adjacent = await request("/api/v1/bookings", {
      method: "POST",
      cookie: student.cookie,
      requestOrigin: origin,
      body: bookingBody(roomId, {
        check_in: "2027-01-12",
        check_out: "2027-01-14",
        guest_count: 1,
      }),
    });
    assert.equal(adjacent.status, 201, await adjacent.clone().text());

    const overlapping = await request("/api/v1/bookings", {
      method: "POST",
      cookie: student.cookie,
      requestOrigin: origin,
      body: bookingBody(roomId, {
        check_in: "2027-01-11",
        check_out: "2027-01-13",
        guest_count: 1,
      }),
    });
    assert.equal(overlapping.status, 409);

    const simultaneousRequests = await Promise.all([
      request("/api/v1/bookings", {
        method: "POST",
        cookie: student.cookie,
        requestOrigin: origin,
        body: bookingBody(roomId, {
          check_in: "2027-03-01",
          check_out: "2027-03-04",
          guest_count: 2,
        }),
      }),
      request("/api/v1/bookings", {
        method: "POST",
        cookie: student.cookie,
        requestOrigin: origin,
        body: bookingBody(roomId, {
          check_in: "2027-03-02",
          check_out: "2027-03-05",
          guest_count: 2,
        }),
      }),
    ]);
    assert.deepEqual(
      simultaneousRequests.map((response) => response.status).sort(),
      [201, 409],
    );
    const bookings = await request("/api/v1/bookings", {
      cookie: student.cookie,
    });
    assert.equal((await bookings.json()).meta.total, 3);
  });

  it("expires only eligible unpaid bookings and keeps unresolved provider attempts reserved", async () => {
    const student = await registerUser("booking-expiry");
    const admin = await registerUser("booking-expiry-admin");
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [
      admin.user.id,
    ]);
    const firstRoom = await seedRoom(student.user.id);
    const secondRoom = await seedRoom(student.user.id);

    const firstResponse = await request("/api/v1/bookings", {
      method: "POST",
      cookie: student.cookie,
      requestOrigin: origin,
      body: bookingBody(firstRoom.roomId),
    });
    assert.equal(firstResponse.status, 201);
    const firstBooking = (await firstResponse.json()).data;

    const unresolvedResponse = await request("/api/v1/bookings", {
      method: "POST",
      cookie: student.cookie,
      requestOrigin: origin,
      body: bookingBody(secondRoom.roomId),
    });
    assert.equal(unresolvedResponse.status, 201);
    const unresolvedBooking = (await unresolvedResponse.json()).data;

    await pool.query(
      `UPDATE bookings
          SET created_at = now() - interval '16 minutes'
        WHERE id = ANY($1::uuid[])`,
      [[firstBooking.id, unresolvedBooking.id]],
    );
    await pool.query(
      `INSERT INTO mpesa_transactions
         (payment_id, checkout_request_id, phone_number, amount, status)
       VALUES ($1, $2, '254712345678', $3, 'pending')`,
      [
        unresolvedBooking.payment.id,
        `expiry-${randomUUID()}`,
        unresolvedBooking.payment.amount,
      ],
    );

    const cli = spawnSync(process.execPath, ["scripts/expire-bookings.js"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        BOOKING_PAYMENT_WINDOW_MINUTES: "15",
      },
      encoding: "utf8",
    });
    assert.equal(cli.status, 0, cli.stderr || cli.stdout);

    const expiredResponse = await request(
      `/api/v1/bookings/${firstBooking.id}`,
      { cookie: student.cookie },
    );
    const expired = (await expiredResponse.json()).data;
    assert.equal(expired.status, "expired");
    assert.equal(expired.payment.status, "cancelled");

    const unresolvedDetail = await request(
      `/api/v1/bookings/${unresolvedBooking.id}`,
      { cookie: student.cookie },
    );
    assert.equal((await unresolvedDetail.json()).data.status, "awaiting_payment");

    const deniedExpiry = await request(
      `/api/v1/admin/bookings/${firstBooking.id}/expire`,
      {
        method: "POST",
        cookie: student.cookie,
        requestOrigin: origin,
      },
    );
    assert.equal(deniedExpiry.status, 403);

    const repeatExpiry = await request(
      `/api/v1/admin/bookings/${firstBooking.id}/expire`,
      {
        method: "POST",
        cookie: admin.cookie,
        requestOrigin: origin,
      },
    );
    assert.equal(repeatExpiry.status, 200);
    assert.equal((await repeatExpiry.json()).data.status, "expired");

    const unresolvedExpiry = await request(
      `/api/v1/admin/bookings/${unresolvedBooking.id}/expire`,
      {
        method: "POST",
        cookie: admin.cookie,
        requestOrigin: origin,
      },
    );
    assert.equal(unresolvedExpiry.status, 409);
  });
});
