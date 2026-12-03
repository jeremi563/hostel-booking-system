import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, before, describe, it } from "node:test";
import app, { checkSchemaReadiness } from "../../src/app.js";
import pool from "../../src/config/database.js";

const origin = process.env.FRONTEND_ORIGIN;

describe("integrated application", () => {
  let server;
  let baseUrl;
  let sessionCookie;
  let userId;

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

  it("preserves health and checks migrated schema readiness", async () => {
    const health = await request("/api/v1/health", { requestOrigin: origin });
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), {
      status: "ok",
      database: "connected",
    });
    assert.equal(health.headers.get("access-control-allow-credentials"), "true");

    const ready = await request("/api/v1/ready");
    assert.equal(ready.status, 200);
    assert.deepEqual(await ready.json(), {
      status: "ready",
      database: "connected",
      schema: "ready",
    });
  });

  it("does not treat a reachable database with missing schema as ready", async () => {
    await assert.rejects(
      checkSchemaReadiness({
        async query() {
          return { rows: [] };
        },
      }),
      /schema is incomplete/,
    );
  });

  it("handles credentialed CORS preflight and rejects an unconfigured origin", async () => {
    const preflight = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type,idempotency-key",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
    assert.equal(
      preflight.headers.get("access-control-allow-headers"),
      "content-type, idempotency-key",
    );
    assert.match(
      preflight.headers.get("access-control-allow-methods"),
      /\bPOST\b/,
    );

    const denied = await request("/api/v1/health", {
      requestOrigin: "https://untrusted.example",
    });
    assert.equal(denied.status, 403);
    assert.equal((await denied.json()).error.code, "FORBIDDEN");
  });

  it("registers a student, authenticates the opaque session cookie, and revokes it on logout", async () => {
    const email = `integration-${randomUUID()}@example.test`;
    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email,
        password: "A-long-test-password-2026",
        first_name: "Test",
        last_name: "Student",
      },
    });
    assert.equal(registration.status, 201);

    const registrationBody = await registration.json();
    assert.equal(registrationBody.data.role, "student");
    assert.equal(Object.hasOwn(registrationBody.data, "password_hash"), false);
    userId = registrationBody.data.id;

    const setCookie = registration.headers.getSetCookie()[0];
    assert.match(setCookie, /^campusstay\.sid=[A-Za-z0-9_-]{43};/);
    assert.match(setCookie, /HttpOnly/);
    assert.match(setCookie, /SameSite=Lax/);
    sessionCookie = setCookie.split(";", 1)[0];

    const sessionId = sessionCookie.slice("campusstay.sid=".length);
    const storedSession = await pool.query(
      "SELECT token_hash FROM auth_sessions WHERE user_id = $1",
      [userId],
    );
    assert.equal(storedSession.rowCount, 1);
    assert.notEqual(storedSession.rows[0].token_hash, sessionId);

    const login = await request("/api/v1/auth/login", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email,
        password: "A-long-test-password-2026",
      },
    });
    assert.equal(login.status, 200);
    assert.equal((await login.json()).data.id, userId);

    const invalidLogin = await request("/api/v1/auth/login", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email,
        password: "incorrect-password",
      },
    });
    assert.equal(invalidLogin.status, 401);

    const currentUser = await request("/api/v1/auth/me", {
      cookie: sessionCookie,
    });
    assert.equal(currentUser.status, 200);
    assert.equal((await currentUser.json()).data.id, userId);

    const anonymousHistory = await request("/api/v1/users/me/transactions");
    assert.equal(anonymousHistory.status, 401);

    const studentHistory = await request(
      "/api/v1/users/me/transactions?user_id=another-user",
      { cookie: sessionCookie },
    );
    assert.equal(studentHistory.status, 200, await studentHistory.clone().text());
    assert.deepEqual((await studentHistory.json()).data, []);

    const forbiddenAdminHistory = await request("/api/v1/admin/transactions", {
      cookie: sessionCookie,
    });
    assert.equal(forbiddenAdminHistory.status, 403);

    const logout = await request("/api/v1/auth/logout", {
      method: "POST",
      cookie: sessionCookie,
      requestOrigin: origin,
    });
    assert.equal(logout.status, 204);
    assert.match(logout.headers.getSetCookie()[0], /Max-Age=0/);

    const revokedSession = await request("/api/v1/auth/me", {
      cookie: sessionCookie,
    });
    assert.equal(revokedSession.status, 401);

    const missingOrigin = await request("/api/v1/auth/login", {
      method: "POST",
      body: {
        email,
        password: "A-long-test-password-2026",
      },
    });
    assert.equal(missingOrigin.status, 403);
  });

  it("restricts hostel administration to admins and supports deactivation and reactivation", async () => {
    const email = `hostel-admin-${randomUUID()}@example.test`;
    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email,
        password: "A-long-test-password-2026",
        first_name: "Hostel",
        last_name: "Admin",
      },
    });
    assert.equal(registration.status, 201);
    const user = (await registration.json()).data;
    const cookie = registration.headers.getSetCookie()[0].split(";", 1)[0];

    const anonymousListing = await request("/api/v1/admin/hostels");
    assert.equal(anonymousListing.status, 401);
    const forbiddenListing = await request("/api/v1/admin/hostels", { cookie });
    assert.equal(forbiddenListing.status, 403);
    const forbiddenCreate = await request("/api/v1/admin/hostels", {
      method: "POST",
      cookie,
      requestOrigin: origin,
      body: {
        name: "North Campus Hostel",
        description: "Near the main campus.",
        address: "University Road",
        image_urls: [],
      },
    });
    assert.equal(forbiddenCreate.status, 403);

    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);

    const missingOrigin = await request("/api/v1/admin/hostels", {
      method: "POST",
      cookie,
      body: {
        name: "Origin Test Hostel",
        description: "Origin validation.",
        address: "University Road",
        image_urls: [],
      },
    });
    assert.equal(missingOrigin.status, 403);

    const invalidCreate = await request("/api/v1/admin/hostels", {
      method: "POST",
      cookie,
      requestOrigin: origin,
      body: {
        name: "",
        description: "Near the main campus.",
        address: "University Road",
        image_urls: [],
      },
    });
    assert.equal(invalidCreate.status, 400);

    const created = await request("/api/v1/admin/hostels", {
      method: "POST",
      cookie,
      requestOrigin: origin,
      body: {
        name: "North Campus Hostel",
        description: "Near the main campus.",
        address: "University Road",
        image_urls: [],
      },
    });
    assert.equal(created.status, 201, await created.clone().text());
    const hostel = (await created.json()).data;
    assert.equal(hostel.is_active, true);

    const updated = await request(`/api/v1/admin/hostels/${hostel.id}`, {
      method: "PATCH",
      cookie,
      requestOrigin: origin,
      body: { name: "North Campus Hostel Annex" },
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).data.name, "North Campus Hostel Annex");

    const publicListing = await request("/api/v1/hostels");
    assert.equal(publicListing.status, 200);
    assert(publicListing && (await publicListing.clone().json()).data.some(
      (item) => item.id === hostel.id,
    ));

    const deactivated = await request(`/api/v1/admin/hostels/${hostel.id}`, {
      method: "DELETE",
      cookie,
      requestOrigin: origin,
    });
    assert.equal(deactivated.status, 204);

    const publicListingAfterDeactivation = await request("/api/v1/hostels");
    assert(
      !(await publicListingAfterDeactivation.json()).data.some(
        (item) => item.id === hostel.id,
      ),
    );
    const hiddenDetails = await request(`/api/v1/hostels/${hostel.id}`);
    assert.equal(hiddenDetails.status, 404);
    const adminListing = await request("/api/v1/admin/hostels", { cookie });
    assert.equal(adminListing.status, 200);
    assert(
      (await adminListing.json()).data.some(
        (item) => item.id === hostel.id && item.is_active === false,
      ),
    );

    const reactivated = await request(`/api/v1/admin/hostels/${hostel.id}`, {
      method: "PATCH",
      cookie,
      requestOrigin: origin,
      body: { is_active: true },
    });
    assert.equal(reactivated.status, 200);
    assert.equal((await reactivated.json()).data.is_active, true);
    const visibleDetails = await request(`/api/v1/hostels/${hostel.id}`);
    assert.equal(visibleDetails.status, 200);
  });

  it("persists room administration and hides inactive rooms from public routes", async () => {
    const email = `room-admin-${randomUUID()}@example.test`;
    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email,
        password: "A-long-test-password-2026",
        first_name: "Room",
        last_name: "Admin",
      },
    });
    assert.equal(registration.status, 201);
    const user = (await registration.json()).data;
    const cookie = registration.headers.getSetCookie()[0].split(";", 1)[0];
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);

    const hostelResponse = await request("/api/v1/admin/hostels", {
      method: "POST",
      cookie,
      requestOrigin: origin,
      body: {
        name: "Room Test Hostel",
        description: "Room management test.",
        address: "University Road",
        image_urls: [],
      },
    });
    assert.equal(hostelResponse.status, 201);
    const hostel = (await hostelResponse.json()).data;

    const invalidCapacity = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "A-12",
          description: "Two-person room",
          nightly_rate: "1250.00",
          capacity: 0,
        },
      },
    );
    assert.equal(invalidCapacity.status, 400);

    const invalidRate = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "A-12",
          description: "Two-person room",
          nightly_rate: "0",
          capacity: 2,
        },
      },
    );
    assert.equal(invalidRate.status, 400);

    const clientAvailability = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "A-12",
          description: "Two-person room",
          nightly_rate: "1250.00",
          capacity: 2,
          available: true,
        },
      },
    );
    assert.equal(clientAvailability.status, 400);

    const missingHostel = await request(
      `/api/v1/admin/hostels/${randomUUID()}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "A-12",
          description: "Two-person room",
          nightly_rate: "1250.00",
          capacity: 2,
        },
      },
    );
    assert.equal(missingHostel.status, 404);

    const created = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "A-12",
          description: "Two-person room",
          nightly_rate: "1250.00",
          capacity: 2,
        },
      },
    );
    assert.equal(created.status, 201, await created.clone().text());
    const room = (await created.json()).data;
    assert.equal(room.nightly_rate, "1250.00");
    assert.equal(room.capacity, 2);

    const updated = await request(`/api/v1/admin/rooms/${room.id}`, {
      method: "PATCH",
      cookie,
      requestOrigin: origin,
      body: {
        room_number: "A-12B",
        nightly_rate: "1350.50",
        capacity: 3,
      },
    });
    assert.equal(updated.status, 200);
    assert.equal((await updated.json()).data.nightly_rate, "1350.50");

    const duplicate = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "A-12B",
          description: "Duplicate room.",
          nightly_rate: "900.00",
          capacity: 1,
        },
      },
    );
    assert.equal(duplicate.status, 409);

    const publicListing = await request(
      `/api/v1/hostels/${hostel.id}/rooms`,
    );
    assert.equal(publicListing.status, 200);
    assert.deepEqual((await publicListing.json()).data.map((item) => item.id), [
      room.id,
    ]);

    const deactivated = await request(`/api/v1/admin/rooms/${room.id}`, {
      method: "DELETE",
      cookie,
      requestOrigin: origin,
    });
    assert.equal(deactivated.status, 204);
    const hiddenRoom = await request(`/api/v1/rooms/${room.id}`);
    assert.equal(hiddenRoom.status, 404);

    const adminListing = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      { cookie },
    );
    assert.equal(adminListing.status, 200);
    assert(
      (await adminListing.json()).data.some(
        (item) => item.id === room.id && item.is_active === false,
      ),
    );

    const reactivated = await request(`/api/v1/admin/rooms/${room.id}`, {
      method: "PATCH",
      cookie,
      requestOrigin: origin,
      body: { is_active: true },
    });
    assert.equal(reactivated.status, 200);
    const visibleRoom = await request(`/api/v1/rooms/${room.id}`);
    assert.equal(visibleRoom.status, 200);
  });

  it("filters public room search by capacity and overlapping active bookings", async () => {
    const adminRegistration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email: `availability-admin-${randomUUID()}@example.test`,
        password: "A-long-test-password-2026",
        first_name: "Availability",
        last_name: "Admin",
      },
    });
    assert.equal(adminRegistration.status, 201);
    const admin = (await adminRegistration.json()).data;
    const cookie = adminRegistration.headers.getSetCookie()[0].split(";", 1)[0];
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [admin.id]);

    const studentRegistration = await request("/api/v1/auth/register", {
      method: "POST",
      requestOrigin: origin,
      body: {
        email: `availability-student-${randomUUID()}@example.test`,
        password: "A-long-test-password-2026",
        first_name: "Availability",
        last_name: "Student",
      },
    });
    assert.equal(studentRegistration.status, 201);
    const student = (await studentRegistration.json()).data;

    const hostelResponse = await request("/api/v1/admin/hostels", {
      method: "POST",
      cookie,
      requestOrigin: origin,
      body: {
        name: "Availability Test Hostel",
        description: "Availability test.",
        address: "University Road",
        image_urls: [],
      },
    });
    assert.equal(hostelResponse.status, 201);
    const hostel = (await hostelResponse.json()).data;

    const roomResponse = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      {
        method: "POST",
        cookie,
        requestOrigin: origin,
        body: {
          room_number: "B-04",
          description: "Available room test.",
          nightly_rate: "800.00",
          capacity: 2,
        },
      },
    );
    assert.equal(roomResponse.status, 201);
    const room = (await roomResponse.json()).data;
    await pool.query(
      `INSERT INTO bookings
         (user_id, room_id, check_in, check_out, guest_count, total_amount)
       VALUES ($1, $2, '2027-01-10', '2027-01-12', 2, '1600.00')`,
      [student.id, room.id],
    );

    const overlap = await request(
      `/api/v1/hostels/${hostel.id}/rooms?check_in=2027-01-11&check_out=2027-01-13&guest_count=2`,
    );
    assert.equal(overlap.status, 200);
    assert.deepEqual((await overlap.json()).data, []);

    const adjacent = await request(
      `/api/v1/hostels/${hostel.id}/rooms?check_in=2027-01-12&check_out=2027-01-14&guest_count=2`,
    );
    assert.equal(adjacent.status, 200);
    const adjacentBody = await adjacent.json();
    assert.equal(adjacentBody.data.length, 1);
    assert.equal(adjacentBody.data[0].available, true);

    const overCapacity = await request(
      `/api/v1/hostels/${hostel.id}/rooms?guest_count=3`,
    );
    assert.equal(overCapacity.status, 200);
    assert.deepEqual((await overCapacity.json()).data, []);

    const invalidDates = await request(
      `/api/v1/hostels/${hostel.id}/rooms?check_in=2027-02-31&check_out=2027-03-02`,
    );
    assert.equal(invalidDates.status, 400);

    const capacityConflict = await request(`/api/v1/admin/rooms/${room.id}`, {
      method: "PATCH",
      cookie,
      requestOrigin: origin,
      body: { capacity: 1 },
    });
    assert.equal(capacityConflict.status, 409);

    const unchanged = await request(
      `/api/v1/admin/hostels/${hostel.id}/rooms`,
      { cookie },
    );
    assert.equal((await unchanged.json()).data[0].capacity, 2);
  });

  it("returns standardized errors for unknown paths and malformed JSON", async () => {
    const missing = await request("/api/v1/not-a-route");
    assert.equal(missing.status, 404);
    assert.equal((await missing.json()).error.code, "NOT_FOUND");

    const malformed = await fetch(`${baseUrl}/api/v1/auth/login`, {
      method: "POST",
      headers: {
        Origin: origin,
        "Content-Type": "application/json",
      },
      body: "{",
    });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error.code, "VALIDATION_ERROR");
  });
});
