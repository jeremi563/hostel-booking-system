import assert from "node:assert/strict";
import test from "node:test";
import {
  getOutcomeMessage,
  isKenyanPhone,
  paymentIsTerminal,
} from "../../src/api/paymentState.js";

test("validates the Kenyan phone formats accepted by the booking payment API", () => {
  assert.equal(isKenyanPhone("0712345678"), true);
  assert.equal(isKenyanPhone("+254 712 345 678"), true);
  assert.equal(isKenyanPhone("254112345678"), true);
  assert.equal(isKenyanPhone("1234"), false);
  assert.equal(isKenyanPhone("+254912345678"), false);
});

test("payment UI distinguishes pending, verified, failed, and uncertain provider outcomes", () => {
  assert.match(
    getOutcomeMessage({ status: "processing" }, { status: "pending" }),
    /does not confirm payment/,
  );
  assert.match(
    getOutcomeMessage({ status: "succeeded", booking_status: "confirmed" }),
    /booking is confirmed/,
  );
  assert.match(
    getOutcomeMessage({ status: "failed" }, { status: "failed" }),
    /did not complete/,
  );
  assert.match(
    getOutcomeMessage({ status: "processing" }, { status: "unknown" }),
    /Do not retry/,
  );
  assert.equal(
    paymentIsTerminal({ status: "processing", booking_status: "awaiting_payment" }, { status: "unknown" }),
    false,
  );
  assert.equal(
    paymentIsTerminal({ status: "succeeded", booking_status: "confirmed" }, { status: "succeeded" }),
    true,
  );
});
