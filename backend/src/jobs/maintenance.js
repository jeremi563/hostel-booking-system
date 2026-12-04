import { createRequire } from "node:module";
import { withTransaction } from "../utils/transaction.js";
import { createDarajaClient } from "../../../members/member-06-mpesa-payments/src/providers/daraja.client.js";
import { syncOpenAttempts } from "../../../members/member-06-mpesa-payments/src/services/callback.service.js";

const require = createRequire(import.meta.url);
const bookingService = require("../../../members/member-04-booking/src/services/booking.service.js");
const { readPaymentWindowMinutes } = require("../../../members/member-04-booking/src/validation.js");

const INTERVAL_MS = 30_000;

// Periodically refreshes open M-Pesa attempts and releases unpaid rooms.
export function startMaintenanceJobs(db, env = process.env) {
  const provider = createDarajaClient({ env });
  const windowMinutes = readPaymentWindowMinutes(env.BOOKING_PAYMENT_WINDOW_MINUTES);
  let running = false;

  async function run() {
    if (running) return;
    running = true;
    try {
      let configured = true;
      try {
        provider.assertConfigured();
      } catch {
        configured = false;
      }
      if (configured) await syncOpenAttempts(db, withTransaction, provider);
      await bookingService.expireDueBookings(db, windowMinutes, withTransaction);
    } catch (error) {
      console.error("Maintenance job failed:", error.message);
    } finally {
      running = false;
    }
  }

  const timer = setInterval(run, INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
