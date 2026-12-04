import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import pool from "../../src/config/database.js";
import { withTransaction } from "../../src/utils/transaction.js";
import { syncOpenAttempts } from "../../../members/member-06-mpesa-payments/src/services/callback.service.js";

const origin = "http://localhost:5173";
const ids = {};
let queryResult;
let sentCallbackIds;
const provider = {
  assertConfigured() {},
  async initiateStkPush() {
    sentCallbackIds = { MerchantRequestID: `m-${randomUUID()}`, CheckoutRequestID: `c-${randomUUID()}` };
    return { ...sentCallbackIds, ResponseCode: "0" };
  },
  async queryStkPush() {
    if (!queryResult) throw new Error("unavailable");
    return { ...sentCallbackIds, ResponseCode: "0", ...queryResult };
  },
};

describe("image uploads and payment status sync", () => {
  let server;
  let base;
  let uploadDir;

  async function call(path, { cookie, method = "GET", body, headers = {}, from = origin } = {}) {
    const raw = Buffer.isBuffer(body);
    const response = await fetch(`${base}/api/v1${path}`, {
      method,
      headers: {
        Origin: from,
        ...(cookie && { Cookie: cookie }),
        ...(body && !raw && { "Content-Type": "application/json" }),
        ...headers,
      },
      body: raw ? body : body && JSON.stringify(body),
    });
    const text = await response.text();
    return {
      status: response.status,
      cookie: response.headers.get("set-cookie")?.split(";")[0],
      body: text.startsWith("{") ? JSON.parse(text) : text,
    };
  }

  async function register(role) {
    const email = `${role}-${randomUUID()}@example.com`;
    const result = await call("/auth/register", {
      method: "POST",
      body: { email, password: "Password123!", first_name: "Test", last_name: role },
    });
    assert.equal(result.status, 201);
    if (role === "admin") await pool.query("UPDATE users SET role = 'admin' WHERE email = $1", [email]);
    const login = await call("/auth/login", { method: "POST", body: { email, password: "Password123!" } });
    return login.cookie;
  }

  before(async () => {
    uploadDir = await mkdtemp(join(tmpdir(), "uploads-"));
    const app = createApp({
      paymentProvider: provider,
      env: { ...process.env, FRONTEND_ORIGIN: origin, UPLOAD_DIR: uploadDir },
    });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    base = `http://127.0.0.1:${server.address().port}`;
    ids.admin = await register("admin");
    ids.student = await register("student");
  });

  after(async () => {
    server.close();
    await rm(uploadDir, { recursive: true, force: true });
    await pool.end();
  });

  it("lets only an admin upload real images and attach them to a hostel", async () => {
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    const options = { method: "POST", body: png, headers: { "Content-Type": "image/png" } };
    assert.equal((await call("/admin/uploads/hostel-images", { ...options, cookie: ids.student })).status, 403);
    const fake = await call("/admin/uploads/hostel-images", { ...options, cookie: ids.admin, body: Buffer.from("<script>alert(1)</script>") });
    assert.equal(fake.status, 400);
    const big = await call("/admin/uploads/hostel-images", { ...options, cookie: ids.admin, body: Buffer.alloc(5 * 1024 * 1024 + 1) });
    assert.equal(big.status, 413);
    const saved = await call("/admin/uploads/hostel-images", { ...options, cookie: ids.admin, from: "http://127.0.0.1:5173" });
    assert.equal(saved.status, 201);
    assert.equal((await fetch(`${base}${saved.body.data.url}`)).status, 200);
    const hostel = await call("/admin/hostels", {
      method: "POST",
      cookie: ids.admin,
      body: { name: "Sync Hostel", description: "d", address: "a", image_urls: [saved.body.data.url] },
    });
    assert.equal(hostel.status, 201);
    ids.hostel = hostel.body.data.id;
  });

  async function startPayment(roomNumber) {
    const room = await call(`/admin/hostels/${ids.hostel}/rooms`, {
      method: "POST",
      cookie: ids.admin,
      body: { room_number: roomNumber, description: "", nightly_rate: "100", capacity: 1 },
    });
    const booking = await call("/bookings", {
      method: "POST",
      cookie: ids.student,
      body: { room_id: room.body.data.id, check_in: "2030-01-01", check_out: "2030-01-02", guest_count: 1 },
    });
    const paymentId = booking.body.data.payment.id;
    const push = await call(`/payments/${paymentId}/mpesa-stk-push`, {
      method: "POST",
      cookie: ids.student,
      headers: { "Idempotency-Key": randomUUID() },
      body: { phone_number: "0712345678" },
    });
    assert.equal(push.status, 202);
    return { paymentId, attemptId: push.body.data.attempt_id };
  }

  const check = ({ paymentId, attemptId }) =>
    call(`/payments/${paymentId}/attempts/${attemptId}/check`, { method: "POST", cookie: ids.student });

  it("keeps an attempt pending while M-Pesa is still processing, then records cancellation", async () => {
    const payment = await startPayment("1");
    queryResult = { ResultCode: "4999" };
    assert.equal((await check(payment)).body.data.status, "pending");
    queryResult = { ResultCode: "1032" };
    const done = await check(payment);
    assert.equal(done.body.data.status, "cancelled");
    assert.equal(done.body.data.payment_status, "failed");
    const history = await call("/admin/transactions?status=cancelled", { cookie: ids.admin });
    assert.equal(history.body.data[0].result_code, 1032);
    assert.equal(history.body.data[0].student_name, "Test student");
    assert.match(history.body.data[0].room_label, /Sync Hostel/);
  });

  it("confirms a stored success callback once the background sync can verify it", async () => {
    const payment = await startPayment("2");
    queryResult = null;
    const callback = await call("/payments/mpesa/callback", {
      method: "POST",
      body: { Body: { stkCallback: {
        ...sentCallbackIds, ResultCode: 0, ResultDesc: "ok",
        CallbackMetadata: { Item: [
          { Name: "Amount", Value: 100 },
          { Name: "MpesaReceiptNumber", Value: "QWE123RTY9" },
          { Name: "PhoneNumber", Value: 254712345678 },
        ] },
      } } },
      from: origin,
    });
    assert.equal(callback.status, 200);
    queryResult = { ResultCode: "0" };
    await pool.query("UPDATE mpesa_transactions SET updated_at = now() - interval '1 minute' WHERE id = $1", [payment.attemptId]);
    await syncOpenAttempts(pool, withTransaction, provider);
    const result = await call(`/payments/${payment.paymentId}`, { cookie: ids.student });
    assert.equal(result.body.data.status, "succeeded");
    assert.equal(result.body.data.booking_status, "confirmed");
  });
});
