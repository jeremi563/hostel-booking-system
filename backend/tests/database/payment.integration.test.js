import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { once } from "node:events";
import { after, before, beforeEach, describe, it } from "node:test";
import { createApp } from "../../src/app.js";
import pool from "../../src/config/database.js";

const origin = process.env.FRONTEND_ORIGIN;

describe("M-Pesa payment API", () => {
  let server;
  let baseUrl;
  let app;
  let initiatedRequest;
  let initiationBehavior;
  let verificationBehavior;
  let initiationCalls;
  let verificationCalls;
  let latestProviderIds;

  before(async () => {
    app = createApp({
      paymentProvider: {
        async initiateStkPush(input) {
          initiationCalls += 1;
          initiatedRequest = input;
          if (initiationBehavior) {
            return initiationBehavior(input);
          }
          latestProviderIds = {
            MerchantRequestID: `merchant-request-${randomUUID()}`,
            CheckoutRequestID: `checkout-request-${randomUUID()}`,
          };
          return {
            ...latestProviderIds,
            ResponseCode: "0",
            ResponseDescription: "Accepted",
          };
        },
        async queryStkPush(input) {
          verificationCalls += 1;
          if (verificationBehavior) {
            return verificationBehavior(input);
          }
          return {
            MerchantRequestID: input.merchantRequestId,
            CheckoutRequestID: input.checkoutRequestId,
            ResultCode: 1037,
            ResultDesc: "Request still processing",
          };
        },
      },
    });
    server = app.listen(0, "127.0.0.1");
    await once(server, "listening");
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  beforeEach(() => {
    initiatedRequest = undefined;
    initiationBehavior = undefined;
    verificationBehavior = undefined;
    initiationCalls = 0;
    verificationCalls = 0;
    latestProviderIds = undefined;
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await pool.end();
  });

  function request(path, { method = "GET", cookie, body, headers = {} } = {}) {
    const requestHeaders = { ...headers };
    if (cookie) {
      requestHeaders.Cookie = cookie;
    }
    if (body !== undefined) {
      requestHeaders["Content-Type"] = "application/json";
    }
    return fetch(`${baseUrl}${path}`, {
      method,
      headers: requestHeaders,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  }

  async function createStudentAndPayment(label) {
    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      headers: { Origin: origin },
      body: {
        email: `${label}-${randomUUID()}@example.test`,
        password: "A-long-test-password-2026",
        first_name: "Payment",
        last_name: "Tester",
      },
    });
    assert.equal(registration.status, 201);
    const user = (await registration.json()).data;
    const cookie = registration.headers.getSetCookie()[0].split(";", 1)[0];

    const hostel = await pool.query(
      `INSERT INTO hostels (name, description, address, created_by)
       VALUES ($1, 'Payment test hostel', 'Campus Road', $2)
       RETURNING id::text AS id`,
      [`${label}-${randomUUID()}`, user.id],
    );
    const room = await pool.query(
      `INSERT INTO rooms (hostel_id, room_number, nightly_rate, capacity)
       VALUES ($1, $2, 1000, 2)
       RETURNING id::text AS id`,
      [hostel.rows[0].id, `P-${randomUUID()}`],
    );
    const bookingResponse = await request("/api/v1/bookings", {
      method: "POST",
      cookie,
      headers: { Origin: origin },
      body: {
        room_id: room.rows[0].id,
        check_in: "2027-03-10",
        check_out: "2027-03-11",
        guest_count: 1,
      },
    });
    assert.equal(bookingResponse.status, 201);
    const booking = (await bookingResponse.json()).data;
    return { cookie, booking, user };
  }

  async function createAdmin(label) {
    const registration = await request("/api/v1/auth/register", {
      method: "POST",
      headers: { Origin: origin },
      body: {
        email: `${label}-${randomUUID()}@example.test`,
        password: "A-long-test-password-2026",
        first_name: "Payment",
        last_name: "Admin",
      },
    });
    assert.equal(registration.status, 201);
    const user = (await registration.json()).data;
    await pool.query("UPDATE users SET role = 'admin' WHERE id = $1", [user.id]);
    return {
      cookie: registration.headers.getSetCookie()[0].split(";", 1)[0],
      user,
    };
  }

  async function initiate(cookie, paymentId, key = `idempotency-${randomUUID()}`, body = {}) {
    return request(`/api/v1/payments/${paymentId}/mpesa-stk-push`, {
      method: "POST",
      cookie,
      headers: {
        Origin: origin,
        "Idempotency-Key": key,
      },
      body: { phone_number: "0712345678", ...body },
    });
  }

  function callbackBody({
    checkoutRequestId = "checkout-request-test-1",
    merchantRequestId = "merchant-request-test-1",
    resultCode = 0,
    amount = 1000,
    receipt = "QAB123XYZ",
    phone = 254712345678,
  } = {}) {
    return {
      Body: {
        stkCallback: {
          CheckoutRequestID: checkoutRequestId,
          MerchantRequestID: merchantRequestId,
          ResultCode: resultCode,
          ResultDesc: resultCode === 0 ? "Success" : "Failed",
          ...(resultCode === 0 && {
            CallbackMetadata: {
              Item: [
                { Name: "Amount", Value: amount },
                { Name: "MpesaReceiptNumber", Value: receipt },
                { Name: "PhoneNumber", Value: phone },
              ],
            },
          }),
        },
      },
    };
  }

  it("persists an owned payment attempt before returning a pending STK response", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-initiation");
    const anotherStudent = await createStudentAndPayment("stk-attempt-owner");

    const response = await request(
      `/api/v1/payments/${booking.payment.id}/mpesa-stk-push`,
      {
        method: "POST",
        cookie,
        headers: {
          Origin: origin,
          "Idempotency-Key": "payment-attempt-1",
        },
        body: { phone_number: "0712345678" },
      },
    );

    assert.equal(response.status, 202, await response.clone().text());
    const body = await response.json();
    assert.equal(body.data.status, "pending");
    assert.equal(body.data.payment_id, booking.payment.id);
    assert.equal(initiatedRequest.amount, 1000);
    assert.equal(initiatedRequest.phone, "254712345678");

    const persisted = await pool.query(
      `SELECT mt.payment_id::text AS payment_id, mt.amount::text AS amount,
              mt.phone_number, mt.status, mt.merchant_request_id,
              mt.checkout_request_id, mt.idempotency_key, p.status AS payment_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
        WHERE mt.idempotency_key = $1`,
      ["payment-attempt-1"],
    );
    assert.equal(persisted.rowCount, 1);
    assert.equal(persisted.rows[0].payment_id, booking.payment.id);
    assert.equal(persisted.rows[0].amount, "1000.00");
    assert.equal(persisted.rows[0].phone_number, "254712345678");
    assert.equal(persisted.rows[0].status, "pending");
    assert.equal(persisted.rows[0].payment_status, "processing");
    assert.equal(
      persisted.rows[0].merchant_request_id,
      latestProviderIds.MerchantRequestID,
    );
    assert.equal(
      persisted.rows[0].checkout_request_id,
      latestProviderIds.CheckoutRequestID,
    );

    const paymentStatus = await request(
      `/api/v1/payments/${booking.payment.id}`,
      { cookie },
    );
    assert.equal(paymentStatus.status, 200);
    assert.equal((await paymentStatus.json()).data.status, "processing");
    const attemptStatus = await request(
      `/api/v1/payments/${booking.payment.id}/attempts/${body.data.attempt_id}`,
      { cookie },
    );
    assert.equal(attemptStatus.status, 200);
    assert.equal((await attemptStatus.json()).data.status, "pending");
    const privateAttempt = await request(
      `/api/v1/payments/${booking.payment.id}/attempts/${body.data.attempt_id}`,
      { cookie: anotherStudent.cookie },
    );
    assert.equal(privateAttempt.status, 404);

    const history = await request("/api/v1/users/me/transactions", { cookie });
    assert.equal(history.status, 200);
    assert.equal((await history.json()).data[0].status, "pending");
  });

  it("requires authentication and hides another student's payment", async () => {
    const owner = await createStudentAndPayment("stk-owner");
    const otherStudent = await createStudentAndPayment("stk-other");

    const anonymous = await initiate(undefined, owner.booking.payment.id);
    assert.equal(anonymous.status, 401);

    const forbidden = await initiate(
      otherStudent.cookie,
      owner.booking.payment.id,
    );
    assert.equal(forbidden.status, 404);
    assert.equal(initiationCalls, 0);
  });

  it("rejects malformed phones, supplied amounts, and fractional KES without contacting Daraja", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-validation");
    const invalidPhone = await initiate(cookie, booking.payment.id, `phone-${randomUUID()}`, {
      phone_number: "not-a-phone",
    });
    assert.equal(invalidPhone.status, 400);

    const suppliedAmount = await initiate(
      cookie,
      booking.payment.id,
      `amount-${randomUUID()}`,
      { amount: 1 },
    );
    assert.equal(suppliedAmount.status, 400);

    await pool.query("UPDATE payments SET amount = 1000.50 WHERE id = $1", [
      booking.payment.id,
    ]);
    const fractional = await initiate(
      cookie,
      booking.payment.id,
      `fractional-${randomUUID()}`,
    );
    assert.equal(fractional.status, 409);
    assert.equal(initiationCalls, 0);
    const attempts = await pool.query(
      "SELECT count(*)::int AS total FROM mpesa_transactions WHERE payment_id = $1",
      [booking.payment.id],
    );
    assert.equal(attempts.rows[0].total, 0);
  });

  it("reuses the same idempotency key and rejects another active attempt", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-idempotency");
    const key = `retry-${randomUUID()}`;
    const first = await initiate(cookie, booking.payment.id, key);
    assert.equal(first.status, 202);
    const firstBody = (await first.json()).data;

    const repeated = await initiate(cookie, booking.payment.id, key);
    assert.equal(repeated.status, 202);
    assert.equal((await repeated.json()).data.attempt_id, firstBody.attempt_id);
    assert.equal(initiationCalls, 1);

    const duplicate = await initiate(cookie, booking.payment.id, `other-${randomUUID()}`);
    assert.equal(duplicate.status, 409);
    assert.equal(initiationCalls, 1);
  });

  it("serializes concurrent initiation requests for one payment obligation", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-concurrent");
    const [first, second] = await Promise.all([
      initiate(cookie, booking.payment.id, `concurrent-a-${randomUUID()}`),
      initiate(cookie, booking.payment.id, `concurrent-b-${randomUUID()}`),
    ]);
    assert.deepEqual(
      [first.status, second.status].sort(),
      [202, 409].sort(),
    );
    assert.equal(initiationCalls, 1);
    const persisted = await pool.query(
      "SELECT count(*)::int AS total FROM mpesa_transactions WHERE payment_id = $1",
      [booking.payment.id],
    );
    assert.equal(persisted.rows[0].total, 1);
  });

  it("allows another attempt only after a definite provider rejection", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-retry");
    initiationBehavior = async () => {
      const error = new Error("definitive rejection");
      error.outcome = "definite";
      throw error;
    };
    const rejected = await initiate(cookie, booking.payment.id);
    assert.equal(rejected.status, 502);
    let state = await pool.query(
      `SELECT mt.status AS attempt_status, p.status AS payment_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
        WHERE mt.payment_id = $1`,
      [booking.payment.id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "failed",
      payment_status: "failed",
    });

    initiationBehavior = undefined;
    const retry = await initiate(cookie, booking.payment.id);
    assert.equal(retry.status, 202);
    state = await pool.query(
      "SELECT count(*)::int AS total FROM mpesa_transactions WHERE payment_id = $1",
      [booking.payment.id],
    );
    assert.equal(state.rows[0].total, 2);
  });

  it("keeps an uncertain provider request reserved against retries and expiry", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-timeout");
    initiationBehavior = async () => {
      const error = new Error("transport timeout");
      error.outcome = "uncertain";
      throw error;
    };

    const response = await initiate(cookie, booking.payment.id);
    assert.equal(response.status, 202);
    const attempt = (await response.json()).data;
    assert.equal(attempt.status, "unknown");
    assert.equal(attempt.reconciliation_required, true);

    await pool.query(
      "UPDATE bookings SET created_at = now() - interval '16 minutes' WHERE id = $1",
      [booking.id],
    );
    const duplicate = await initiate(cookie, booking.payment.id);
    assert.equal(duplicate.status, 409);

    const admin = await createAdmin("stk-timeout-reviewer");
    const reconcile = await request(
      `/api/v1/admin/payment-attempts/${attempt.attempt_id}/reconcile`,
      {
        method: "POST",
        cookie: admin.cookie,
        headers: { Origin: origin },
      },
    );
    assert.equal(reconcile.status, 409);
    assert.equal(verificationCalls, 0);

    const expiry = spawnSync(process.execPath, ["scripts/expire-bookings.js"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        BOOKING_PAYMENT_WINDOW_MINUTES: "15",
      },
      encoding: "utf8",
    });
    assert.equal(expiry.status, 0, expiry.stderr || expiry.stdout);
    const state = await pool.query(
      `SELECT b.status AS booking_status, p.status AS payment_status,
              mt.status AS attempt_status
         FROM bookings b
         JOIN payments p ON p.booking_id = b.id
         JOIN mpesa_transactions mt ON mt.payment_id = p.id
        WHERE b.id = $1`,
      [booking.id],
    );
    assert.deepEqual(state.rows[0], {
      booking_status: "awaiting_payment",
      payment_status: "processing",
      attempt_status: "unknown",
    });
  });

  it("only confirms a booking after a correlated Daraja-verified success", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-callback");
    const initiated = await initiate(cookie, booking.payment.id);
    assert.equal(initiated.status, 202);
    const attempt = (await initiated.json()).data;
    verificationBehavior = async (input) => ({
        MerchantRequestID: input.merchantRequestId,
        CheckoutRequestID: input.checkoutRequestId,
        ResponseCode: "0",
        ResultCode: 0,
        ResultDesc: "Success",
        Amount: 1000,
        MpesaReceiptNumber: "QAB123XYZ",
        PhoneNumber: "254712345678",
      });

    const successCallback = callbackBody({
      checkoutRequestId: latestProviderIds.CheckoutRequestID,
      merchantRequestId: latestProviderIds.MerchantRequestID,
    });
    const responses = await Promise.all([
      request("/api/v1/payments/mpesa/callback", {
        method: "POST",
        body: successCallback,
      }),
      request("/api/v1/payments/mpesa/callback", {
        method: "POST",
        body: successCallback,
      }),
    ]);
    for (const response of responses) {
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), {
        ResultCode: 0,
        ResultDesc: "Accepted",
      });
    }
    assert.ok(verificationCalls >= 1 && verificationCalls <= 2);

    const persisted = await pool.query(
      `SELECT mt.status AS attempt_status, mt.mpesa_receipt_number,
              p.status AS payment_status, b.status AS booking_status,
              mt.reconciliation_required
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(persisted.rows[0], {
      attempt_status: "succeeded",
      mpesa_receipt_number: "QAB123XYZ",
      payment_status: "succeeded",
      booking_status: "confirmed",
      reconciliation_required: false,
    });

    const queriesAfterSuccess = verificationCalls;
    assert.ok(queriesAfterSuccess >= 1 && queriesAfterSuccess <= 2);
    const duplicate = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: successCallback,
    });
    assert.equal(duplicate.status, 200);
    assert.equal(verificationCalls, queriesAfterSuccess);
  });

  it("records verified provider failures without confirming the booking", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-failed");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    verificationBehavior = async (input) => ({
      MerchantRequestID: input.merchantRequestId,
      CheckoutRequestID: input.checkoutRequestId,
      ResponseCode: "0",
      ResultCode: 1032,
      ResultDesc: "Request cancelled by user",
    });
    const failed = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
        resultCode: 1032,
      }),
    });
    assert.equal(failed.status, 200);
    const state = await pool.query(
      `SELECT mt.status AS attempt_status, p.status AS payment_status,
              b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "cancelled",
      payment_status: "failed",
      booking_status: "awaiting_payment",
    });
  });

  it("does not mutate payment state for unknown or mismatched callbacks", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-mismatch");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    const unknown = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: `unknown-${randomUUID()}`,
        merchantRequestId: "unknown-merchant",
      }),
    });
    assert.equal(unknown.status, 200);
    assert.equal(verificationCalls, 0);

    const mismatch = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: "different-merchant-request",
      }),
    });
    assert.equal(mismatch.status, 200);
    assert.equal(verificationCalls, 0);

    const state = await pool.query(
      `SELECT mt.status AS attempt_status, p.status AS payment_status,
              b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "pending",
      payment_status: "processing",
      booking_status: "awaiting_payment",
    });
  });

  it("marks provider mismatches and callback amount mismatches for reconciliation", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-reconcile");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    verificationBehavior = async (input) => ({
      MerchantRequestID: input.merchantRequestId,
      CheckoutRequestID: input.checkoutRequestId,
      ResponseCode: "0",
      ResultCode: 0,
      ResultDesc: "Success",
      Amount: 1000,
    });
    const invalidAmount = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
        amount: 999,
      }),
    });
    assert.equal(invalidAmount.status, 200);
    let state = await pool.query(
      `SELECT mt.status AS attempt_status, mt.reconciliation_required,
              p.status AS payment_status, b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "unknown",
      reconciliation_required: true,
      payment_status: "processing",
      booking_status: "awaiting_payment",
    });
  });

  it("keeps a callback unresolved when the independent Daraja query is unavailable", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-query-timeout");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    verificationBehavior = async () => {
      throw new Error("provider query timed out");
    };
    const callback = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
      }),
    });
    assert.equal(callback.status, 200);
    const state = await pool.query(
      `SELECT mt.status AS attempt_status, mt.reconciliation_required,
              p.status AS payment_status, b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "unknown",
      reconciliation_required: true,
      payment_status: "processing",
      booking_status: "awaiting_payment",
    });
  });

  it("keeps Daraja timeout result codes unresolved instead of treating them as payment failure", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-result-timeout");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    verificationBehavior = async (input) => ({
      MerchantRequestID: input.merchantRequestId,
      CheckoutRequestID: input.checkoutRequestId,
      ResponseCode: "0",
      ResultCode: 1037,
      ResultDesc: "Request timed out",
    });
    const callback = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
        resultCode: 1037,
      }),
    });
    assert.equal(callback.status, 200);
    const state = await pool.query(
      `SELECT mt.status AS attempt_status, mt.reconciliation_required,
              p.status AS payment_status, b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "unknown",
      reconciliation_required: true,
      payment_status: "processing",
      booking_status: "awaiting_payment",
    });
  });

  it("does not apply a receipt already recorded for another payment", async () => {
    const first = await createStudentAndPayment("stk-receipt-first");
    const firstInitiation = await initiate(first.cookie, first.booking.payment.id);
    const firstAttempt = (await firstInitiation.json()).data;
    verificationBehavior = async (input) => ({
      MerchantRequestID: input.merchantRequestId,
      CheckoutRequestID: input.checkoutRequestId,
      ResponseCode: "0",
      ResultCode: 0,
    });
    const receipt = `X${randomUUID().replaceAll("-", "").slice(0, 9)}`;
    const firstCallback = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
        receipt,
      }),
    });
    assert.equal(firstCallback.status, 200);

    const second = await createStudentAndPayment("stk-receipt-second");
    const secondInitiation = await initiate(second.cookie, second.booking.payment.id);
    const secondAttempt = (await secondInitiation.json()).data;
    const secondCallback = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
        receipt,
      }),
    });
    assert.equal(secondCallback.status, 200);
    const states = await pool.query(
      `SELECT mt.id::text AS attempt_id, mt.status AS attempt_status,
              mt.reconciliation_required, p.status AS payment_status,
              b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = ANY($1::uuid[])
        ORDER BY mt.created_at, mt.id`,
      [[firstAttempt.attempt_id, secondAttempt.attempt_id]],
    );
    assert.deepEqual(states.rows.map((row) => row.attempt_status), [
      "succeeded",
      "unknown",
    ]);
    assert.equal(states.rows[1].reconciliation_required, true);
    assert.equal(states.rows[1].payment_status, "processing");
    assert.equal(states.rows[1].booking_status, "awaiting_payment");
  });

  it("records a verified late payment without reviving an expired booking", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-late");
    const admin = await createAdmin("stk-late-reviewer");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    await pool.query("UPDATE bookings SET status = 'expired' WHERE id = $1", [
      booking.id,
    ]);
    await pool.query("UPDATE payments SET status = 'cancelled' WHERE id = $1", [
      booking.payment.id,
    ]);
    verificationBehavior = async (input) => ({
      MerchantRequestID: input.merchantRequestId,
      CheckoutRequestID: input.checkoutRequestId,
      ResponseCode: "0",
      ResultCode: 0,
      ResultDesc: "Success",
    });

    const response = await request("/api/v1/payments/mpesa/callback", {
      method: "POST",
      body: callbackBody({
        checkoutRequestId: latestProviderIds.CheckoutRequestID,
        merchantRequestId: latestProviderIds.MerchantRequestID,
        receipt: `L${randomUUID().replaceAll("-", "").slice(0, 9)}`,
      }),
    });
    assert.equal(response.status, 200);
    const state = await pool.query(
      `SELECT mt.status AS attempt_status, mt.reconciliation_required,
              p.status AS payment_status, b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "succeeded",
      reconciliation_required: true,
      payment_status: "succeeded",
      booking_status: "expired",
    });
    const queue = await request("/api/v1/admin/payment-reconciliation", {
      cookie: admin.cookie,
    });
    assert.equal(queue.status, 200);
    const reviewQueue = await queue.json();
    assert.ok(reviewQueue.meta.total >= 1);
    assert.ok(
      reviewQueue.data.some((row) => row.attempt_id === attempt.attempt_id),
    );
  });

  it("limits reconciliation to admins and confirms only provider-verified outcomes", async () => {
    const { cookie, booking } = await createStudentAndPayment("stk-admin-reconcile");
    const admin = await createAdmin("stk-reconciler");
    const initiated = await initiate(cookie, booking.payment.id);
    const attempt = (await initiated.json()).data;
    verificationBehavior = async (input) => ({
      MerchantRequestID: input.merchantRequestId,
      CheckoutRequestID: input.checkoutRequestId,
      ResponseCode: "0",
      ResultCode: 0,
      ResultDesc: "Success",
      Amount: 1000,
      MpesaReceiptNumber: `R${randomUUID().replaceAll("-", "").slice(0, 9)}`,
      PhoneNumber: "254712345678",
    });
    const path = `/api/v1/admin/payment-attempts/${attempt.attempt_id}/reconcile`;

    const denied = await request(path, {
      method: "POST",
      cookie,
      headers: { Origin: origin },
    });
    assert.equal(denied.status, 403);

    const reconciled = await request(path, {
      method: "POST",
      cookie: admin.cookie,
      headers: { Origin: origin },
    });
    assert.equal(reconciled.status, 200);
    const state = await pool.query(
      `SELECT mt.status AS attempt_status, p.status AS payment_status,
              b.status AS booking_status
         FROM mpesa_transactions mt
         JOIN payments p ON p.id = mt.payment_id
         JOIN bookings b ON b.id = p.booking_id
        WHERE mt.id = $1`,
      [attempt.attempt_id],
    );
    assert.deepEqual(state.rows[0], {
      attempt_status: "succeeded",
      payment_status: "succeeded",
      booking_status: "confirmed",
    });
  });
});
