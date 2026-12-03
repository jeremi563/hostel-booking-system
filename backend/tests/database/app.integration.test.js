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
        "Access-Control-Request-Headers": "content-type",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), origin);
    assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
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
