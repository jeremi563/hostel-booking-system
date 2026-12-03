const {
  conflictError,
  notFoundError,
  validationError,
} = require("../errors");
const repository = require("../repositories/booking.repository");

const MAX_TOTAL_CENTS = 999_999_999_999n;
const UNRESOLVED_PAYMENT_ATTEMPTS = new Set(["pending", "unknown", "succeeded"]);

function calculateNights(checkIn, checkOut) {
  const start = Date.parse(`${checkIn}T00:00:00.000Z`);
  const end = Date.parse(`${checkOut}T00:00:00.000Z`);
  return (end - start) / 86_400_000;
}

function calculateTotalAmount(nightlyRate, nights) {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(nightlyRate);
  if (!match) {
    throw new Error("Stored room rate is not a valid KES decimal.");
  }
  const fractional = (match[2] ?? "").padEnd(2, "0");
  const nightlyCents = BigInt(match[1]) * 100n + BigInt(fractional || "0");
  const totalCents = nightlyCents * BigInt(nights);
  if (totalCents <= 0n || totalCents > MAX_TOTAL_CENTS) {
    throw validationError(
      "check_out",
      "the stay total is outside the supported booking amount range",
    );
  }
  const units = totalCents / 100n;
  const cents = String(totalCents % 100n).padStart(2, "0");
  return `${units}.${cents}`;
}

function asIsoTimestamp(value) {
  return value == null ? null : new Date(value).toISOString();
}

function toBookingResponse(row, { includeUserId = false } = {}) {
  const booking = {
    id: row.id,
    room_id: row.room_id,
    hostel_id: row.hostel_id,
    check_in: row.check_in,
    check_out: row.check_out,
    guest_count: row.guest_count,
    total_amount: row.total_amount,
    currency: row.currency,
    status: row.status,
    created_at: asIsoTimestamp(row.created_at),
    updated_at: asIsoTimestamp(row.updated_at),
    payment: row.payment_id
      ? {
          id: row.payment_id,
          amount: row.payment_amount,
          currency: row.payment_currency,
          status: row.payment_status,
          paid_at: asIsoTimestamp(row.payment_paid_at),
        }
      : null,
  };
  if (includeUserId) {
    booking.user_id = row.user_id;
  }
  return booking;
}

function toCollection(result, filters, includeUserId = false) {
  return {
    data: result.rows.map((row) =>
      toBookingResponse(row, { includeUserId }),
    ),
    meta: {
      page: filters.page,
      page_size: filters.pageSize,
      total: result.total,
    },
  };
}

function isOverlapConflict(error) {
  return (
    error.code === "23P01" ||
    (error.code === "23505" &&
      error.constraint === "payments_booking_id_key")
  );
}

async function createBooking(db, userId, bookingData, withTransaction) {
  if (typeof userId !== "string" || userId.length === 0) {
    throw new TypeError("Booking creation requires an authenticated user id.");
  }
  if (typeof withTransaction !== "function") {
    throw new TypeError("Booking creation requires the shared transaction utility.");
  }

  try {
    return await withTransaction(async (client) => {
      const room = await repository.lockBookableRoom(
        client,
        bookingData.room_id,
        bookingData.hostel_id,
      );
      if (!room) {
        throw notFoundError("Active hostel or room not found.");
      }
      if (!room.is_active || !room.hostel_is_active) {
        throw conflictError("This hostel or room is no longer available.");
      }
      if (bookingData.hostel_id && bookingData.hostel_id !== room.hostel_id) {
        throw notFoundError("Active hostel or room not found.");
      }
      if (bookingData.guest_count > room.capacity) {
        throw validationError(
          "guest_count",
          `must not exceed this room's capacity of ${room.capacity}`,
        );
      }

      const nights = calculateNights(
        bookingData.check_in,
        bookingData.check_out,
      );
      const totalAmount = calculateTotalAmount(room.nightly_rate, nights);

      if (
        await repository.findActiveOverlap(
          client,
          room.id,
          bookingData.check_in,
          bookingData.check_out,
        )
      ) {
        throw conflictError(
          "This room is already booked for the selected dates.",
        );
      }

      const booking = await repository.insertBooking(client, {
        user_id: userId,
        room_id: room.id,
        check_in: bookingData.check_in,
        check_out: bookingData.check_out,
        guest_count: bookingData.guest_count,
        total_amount: totalAmount,
      });
      const payment = await repository.insertPayment(
        client,
        booking.id,
        totalAmount,
      );
      return toBookingResponse({
        ...booking,
        hostel_id: room.hostel_id,
        payment_id: payment.id,
        payment_amount: payment.amount,
        payment_currency: payment.currency,
        payment_status: payment.status,
        payment_paid_at: payment.paid_at,
      });
    }, db);
  } catch (error) {
    if (isOverlapConflict(error)) {
      throw conflictError(
        "This room is already booked for the selected dates.",
      );
    }
    throw error;
  }
}

async function listStudentBookings(db, userId, filters) {
  const result = await repository.findBookings(db, filters, userId);
  return toCollection(result, filters);
}

async function listAdminBookings(db, filters) {
  const result = await repository.findBookings(db, filters);
  return toCollection(result, filters, true);
}

async function getBooking(db, bookingId, userId) {
  const booking = await repository.findBooking(db, bookingId, userId);
  if (!booking) {
    throw notFoundError("Booking");
  }
  return { data: toBookingResponse(booking) };
}

async function getAdminBooking(db, bookingId) {
  const booking = await repository.findBooking(db, bookingId);
  if (!booking) {
    throw notFoundError("Booking");
  }
  return { data: toBookingResponse(booking, { includeUserId: true }) };
}

async function expireOneBooking(
  db,
  bookingId,
  windowMinutes,
  withTransaction,
) {
  return withTransaction(async (client) => {
    const roomLocked = await repository.lockRoomForBooking(client, bookingId);
    if (!roomLocked) {
      return { outcome: "not_found" };
    }

    const attempts = await repository.lockPaymentAttempts(client, bookingId);
    const payment = await repository.lockPayment(client, bookingId);
    const booking = await repository.lockBookingForExpiry(
      client,
      bookingId,
      windowMinutes,
    );
    if (!booking) {
      return { outcome: "not_found" };
    }
    if (booking.status === "expired") {
      return {
        outcome: "already_expired",
        booking: await repository.findBooking(client, bookingId),
      };
    }
    if (booking.status !== "awaiting_payment") {
      return { outcome: "not_eligible" };
    }
    if (!booking.is_due) {
      return { outcome: "not_due" };
    }
    if (
      (payment &&
        !["pending", "failed", "cancelled"].includes(payment.status)) ||
      attempts.some((attempt) =>
        UNRESOLVED_PAYMENT_ATTEMPTS.has(attempt.status),
      )
    ) {
      return { outcome: "payment_unresolved" };
    }

    await repository.cancelPaymentObligation(client, payment?.id);
    const expired = await repository.markBookingExpired(client, bookingId);
    if (!expired) {
      throw conflictError("Booking status changed while expiry was running.");
    }
    return {
      outcome: "expired",
      booking: await repository.findBooking(client, bookingId),
    };
  }, db);
}

async function expireBooking(
  db,
  bookingId,
  windowMinutes,
  withTransaction,
) {
  const result = await expireOneBooking(
    db,
    bookingId,
    windowMinutes,
    withTransaction,
  );
  if (result.outcome === "not_found") {
    throw notFoundError("Booking");
  }
  if (result.outcome === "not_due" || result.outcome === "payment_unresolved") {
    throw conflictError(
      "Booking is not eligible for expiry while its payment window or provider attempt is unresolved.",
    );
  }
  if (result.outcome === "not_eligible") {
    throw conflictError("Only awaiting-payment bookings can expire.");
  }
  return { data: toBookingResponse(result.booking) };
}

async function expireDueBookings(
  db,
  windowMinutes,
  withTransaction,
  { batchSize = 100 } = {},
) {
  const candidates = await repository.findExpiryCandidates(
    db,
    windowMinutes,
    batchSize,
  );
  let expired = 0;
  let skipped = 0;
  for (const bookingId of candidates) {
    const result = await expireOneBooking(
      db,
      bookingId,
      windowMinutes,
      withTransaction,
    );
    if (result.outcome === "expired") {
      expired += 1;
    } else {
      skipped += 1;
    }
  }
  return {
    expired,
    skipped,
    remaining: await repository.countExpiryCandidates(db, windowMinutes),
  };
}

module.exports = {
  createBooking,
  expireBooking,
  expireDueBookings,
  getAdminBooking,
  getBooking,
  listAdminBookings,
  listStudentBookings,
};
