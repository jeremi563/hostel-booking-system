import assert from "node:assert/strict";
import test from "node:test";
import { createDarajaClient, DarajaError } from "../../../members/member-06-mpesa-payments/src/providers/daraja.client.js";

const sandboxEnv = {
  NODE_ENV: "test",
  DARAJA_ENVIRONMENT: "sandbox",
  DARAJA_BASE_URL: "https://sandbox.safaricom.co.ke",
  DARAJA_CONSUMER_KEY: "test-consumer-key",
  DARAJA_CONSUMER_SECRET: "test-consumer-secret",
  DARAJA_SHORTCODE: "174379",
  DARAJA_PASSKEY: "test-passkey",
  DARAJA_CALLBACK_URL: "https://api.example.test/api/v1/payments/mpesa/callback",
  DARAJA_TRANSACTION_TYPE: "CustomerPayBillOnline",
};

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return payload;
    },
  };
}

function expectedPassword(timestamp) {
  return Buffer.from(
    `${sandboxEnv.DARAJA_SHORTCODE}${sandboxEnv.DARAJA_PASSKEY}${timestamp}`,
  ).toString("base64");
}

test("validates environment, credentials, callback URL, and production selection", () => {
  const missingSecret = { ...sandboxEnv, DARAJA_CONSUMER_SECRET: "" };
  assert.throws(
    () => createDarajaClient({ env: missingSecret }).assertConfigured(),
    (error) => error instanceof DarajaError && error.outcome === "configuration",
  );
  assert.throws(
    () =>
      createDarajaClient({
        env: {
          ...sandboxEnv,
          NODE_ENV: "production",
        },
      }).assertConfigured(),
    /production environment/,
  );
  assert.throws(
      () =>
        createDarajaClient({
          env: {
            ...sandboxEnv,
            DARAJA_ENVIRONMENT: "production",
            DARAJA_BASE_URL: "https://api.safaricom.co.ke",
          },
        }).assertConfigured(),
      /require NODE_ENV=production/,
  );
  assert.throws(
    () =>
      createDarajaClient({
        env: {
          ...sandboxEnv,
          DARAJA_CALLBACK_URL: "http://insecure.example.test/callback",
        },
      }).assertConfigured(),
    /HTTPS URL/,
  );
});

test("builds sandbox STK and query requests with a Nairobi timestamp", async () => {
  const calls = [];
  const client = createDarajaClient({
    env: sandboxEnv,
    now: () => new Date("2026-12-03T12:00:00.000Z"),
    fetchImpl: async (url, options) => {
      calls.push({ url, options });
      if (url.includes("/oauth/")) {
        return jsonResponse({ access_token: "mock-token", expires_in: "3599" });
      }
      if (url.endsWith("/processrequest")) {
        return jsonResponse({
          ResponseCode: "0",
          MerchantRequestID: "merchant-1",
          CheckoutRequestID: "checkout-1",
        });
      }
      return jsonResponse({
        ResponseCode: "0",
        MerchantRequestID: "merchant-1",
        CheckoutRequestID: "checkout-1",
        ResultCode: 0,
      });
    },
  });

  const initiated = await client.initiateStkPush({
    phone: "254712345678",
    amount: 1250,
    accountReference: "payment-123",
    description: "CampusStay booking",
  });
  assert.equal(initiated.CheckoutRequestID, "checkout-1");

  const stkCall = calls[1];
  const stkBody = JSON.parse(stkCall.options.body);
  assert.equal(stkCall.url, "https://sandbox.safaricom.co.ke/mpesa/stkpush/v1/processrequest");
  assert.equal(stkBody.Timestamp, "20261203150000");
  assert.equal(
    stkBody.Password,
    expectedPassword("20261203150000"),
  );
  assert.equal(stkBody.Amount, 1250);
  assert.equal(stkBody.PartyA, "254712345678");
  assert.equal(stkBody.CallBackURL, sandboxEnv.DARAJA_CALLBACK_URL);
  assert.equal(stkCall.options.headers.Authorization, "Bearer mock-token");

  const query = await client.queryStkPush({
    checkoutRequestId: "checkout-1",
    merchantRequestId: "merchant-1",
  });
  assert.equal(query.ResultCode, 0);
  const queryCall = calls[2];
  assert.equal(
    queryCall.url,
    "https://sandbox.safaricom.co.ke/mpesa/stkpushquery/v1/query",
  );
  assert.equal(
    JSON.parse(queryCall.options.body).CheckoutRequestID,
    "checkout-1",
  );
});

test("classifies an STK network failure as uncertain and never leaks provider bodies", async () => {
  let callCount = 0;
  const client = createDarajaClient({
    env: sandboxEnv,
    fetchImpl: async () => {
      callCount += 1;
      if (callCount === 1) {
        return jsonResponse({ access_token: "mock-token", expires_in: "3599" });
      }
      throw new Error("transport details");
    },
  });

  await assert.rejects(
    client.initiateStkPush({
      phone: "254712345678",
      amount: 1250,
      accountReference: "payment-123",
      description: "CampusStay booking",
    }),
    (error) =>
      error instanceof DarajaError &&
      error.outcome === "uncertain" &&
      !error.message.includes("transport details"),
  );
});
