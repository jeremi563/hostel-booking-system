import { createRequire } from "node:module";
import pool from "../src/config/database.js";
import { withTransaction } from "../src/utils/transaction.js";

const require = createRequire(import.meta.url);
const bookingService = require("../../members/member-04-booking/src/services/booking.service.js");
const { readPaymentWindowMinutes } = require("../../members/member-04-booking/src/validation.js");

try {
  const result = await bookingService.expireDueBookings(
    pool,
    readPaymentWindowMinutes(),
    withTransaction,
  );
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(`Booking expiry failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await pool.end();
}
