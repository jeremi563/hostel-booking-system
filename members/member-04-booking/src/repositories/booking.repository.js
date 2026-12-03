const BOOKING_PROJECTION = `
  b.id::text AS id,
  b.user_id::text AS user_id,
  b.room_id::text AS room_id,
  r.hostel_id::text AS hostel_id,
  b.check_in::text AS check_in,
  b.check_out::text AS check_out,
  b.guest_count,
  b.total_amount::text AS total_amount,
  b.currency,
  b.status,
  b.created_at,
  b.updated_at,
  p.id::text AS payment_id,
  p.amount::text AS payment_amount,
  p.currency AS payment_currency,
  p.status AS payment_status,
  p.paid_at AS payment_paid_at`;

const BOOKING_FROM = `
  FROM bookings b
  INNER JOIN rooms r ON r.id = b.room_id
  LEFT JOIN payments p ON p.booking_id = b.id`;

async function lockBookableRoom(client, roomId, hostelId) {
  const values = [roomId];
  const hostelCondition =
    hostelId === undefined ? "" : `AND h.id = $${values.push(hostelId)}`;
  const result = await client.query(
    `SELECT r.id::text AS id, r.hostel_id::text AS hostel_id,
            r.nightly_rate::text AS nightly_rate, r.capacity, r.is_active,
            h.is_active AS hostel_is_active
       FROM rooms r
       INNER JOIN hostels h ON h.id = r.hostel_id
      WHERE r.id = $1 ${hostelCondition}
      FOR UPDATE OF r, h`,
    values,
  );
  return result.rows[0] ?? null;
}

async function findActiveOverlap(client, roomId, checkIn, checkOut) {
  const result = await client.query(
    `SELECT id
       FROM bookings
      WHERE room_id = $1
        AND status IN ('awaiting_payment', 'confirmed')
        AND check_in < $3::date
        AND check_out > $2::date
      LIMIT 1`,
    [roomId, checkIn, checkOut],
  );
  return result.rowCount > 0;
}

async function insertBooking(client, booking) {
  const result = await client.query(
    `INSERT INTO bookings
       (user_id, room_id, check_in, check_out, guest_count, total_amount,
        currency, status)
     VALUES ($1, $2, $3, $4, $5, $6, 'KES', 'awaiting_payment')
     RETURNING id::text AS id, user_id::text AS user_id,
               room_id::text AS room_id, check_in::text AS check_in,
               check_out::text AS check_out, guest_count,
               total_amount::text AS total_amount, currency, status,
               created_at, updated_at`,
    [
      booking.user_id,
      booking.room_id,
      booking.check_in,
      booking.check_out,
      booking.guest_count,
      booking.total_amount,
    ],
  );
  return result.rows[0];
}

async function insertPayment(client, bookingId, amount) {
  const result = await client.query(
    `INSERT INTO payments (booking_id, amount, currency, status)
     VALUES ($1, $2, 'KES', 'pending')
     RETURNING id::text AS id, booking_id::text AS booking_id,
               amount::text AS amount, currency, status, paid_at`,
    [bookingId, amount],
  );
  return result.rows[0];
}

function buildBookingFilters(filters, ownerUserId) {
  const values = [];
  const conditions = [];
  const add = (value) => {
    values.push(value);
    return `$${values.length}`;
  };

  if (ownerUserId) {
    conditions.push(`b.user_id = ${add(ownerUserId)}`);
  }
  if (filters.status) {
    conditions.push(`b.status = ${add(filters.status)}`);
  }
  if (filters.hostelId) {
    conditions.push(`r.hostel_id = ${add(filters.hostelId)}`);
  }
  if (filters.checkInFrom) {
    conditions.push(`b.check_in >= ${add(filters.checkInFrom)}::date`);
  }
  if (filters.checkInTo) {
    conditions.push(`b.check_in <= ${add(filters.checkInTo)}::date`);
  }

  return {
    values,
    where: conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "",
  };
}

async function findBookings(db, filters, ownerUserId) {
  const { values, where } = buildBookingFilters(filters, ownerUserId);
  const count = await db.query(
    `SELECT count(*)::int AS total ${BOOKING_FROM} ${where}`,
    values,
  );
  const result = await db.query(
    `SELECT ${BOOKING_PROJECTION}
       ${BOOKING_FROM}
       ${where}
      ORDER BY b.created_at DESC, b.id DESC
      LIMIT $${values.length + 1}
     OFFSET $${values.length + 2}`,
    [...values, filters.pageSize, (filters.page - 1) * filters.pageSize],
  );
  return { rows: result.rows, total: count.rows[0].total };
}

async function findBooking(db, bookingId, ownerUserId) {
  const ownerFilter = ownerUserId === undefined ? "" : "AND b.user_id = $2";
  const result = await db.query(
    `SELECT ${BOOKING_PROJECTION}
       ${BOOKING_FROM}
      WHERE b.id = $1 ${ownerFilter}
      LIMIT 1`,
    ownerUserId === undefined ? [bookingId] : [bookingId, ownerUserId],
  );
  return result.rows[0] ?? null;
}

async function findExpiryCandidates(db, windowMinutes, batchSize) {
  const result = await db.query(
    `SELECT b.id::text AS id
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
      WHERE b.status = 'awaiting_payment'
        AND b.created_at <= now() - ($1::int * interval '1 minute')
        AND (p.id IS NULL OR p.status IN ('pending', 'failed', 'cancelled'))
        AND NOT EXISTS (
          SELECT 1
            FROM mpesa_transactions mt
           WHERE mt.payment_id = p.id
             AND mt.status IN ('pending', 'unknown', 'succeeded')
        )
      ORDER BY b.created_at, b.id
      LIMIT $2`,
    [windowMinutes, batchSize],
  );
  return result.rows.map((row) => row.id);
}

async function countExpiryCandidates(db, windowMinutes) {
  const result = await db.query(
    `SELECT count(*)::int AS total
       FROM bookings b
       LEFT JOIN payments p ON p.booking_id = b.id
      WHERE b.status = 'awaiting_payment'
        AND b.created_at <= now() - ($1::int * interval '1 minute')
        AND (p.id IS NULL OR p.status IN ('pending', 'failed', 'cancelled'))
        AND NOT EXISTS (
          SELECT 1
            FROM mpesa_transactions mt
           WHERE mt.payment_id = p.id
             AND mt.status IN ('pending', 'unknown', 'succeeded')
        )`,
    [windowMinutes],
  );
  return result.rows[0].total;
}

async function lockRoomForBooking(client, bookingId) {
  const result = await client.query(
    `SELECT r.id
       FROM rooms r
       INNER JOIN bookings b ON b.room_id = r.id
      WHERE b.id = $1
      FOR UPDATE OF r`,
    [bookingId],
  );
  return result.rowCount > 0;
}

async function lockPaymentAttempts(client, bookingId) {
  const result = await client.query(
    `SELECT mt.id::text AS id, mt.status
       FROM mpesa_transactions mt
       INNER JOIN payments p ON p.id = mt.payment_id
      WHERE p.booking_id = $1
      ORDER BY mt.id
      FOR UPDATE OF mt`,
    [bookingId],
  );
  return result.rows;
}

async function lockPayment(client, bookingId) {
  const result = await client.query(
    `SELECT id::text AS id, status
       FROM payments
      WHERE booking_id = $1
      FOR UPDATE`,
    [bookingId],
  );
  return result.rows[0] ?? null;
}

async function lockBookingForExpiry(client, bookingId, windowMinutes) {
  const result = await client.query(
    `SELECT id::text AS id, user_id::text AS user_id,
            status, created_at,
            created_at <= now() - ($2::int * interval '1 minute') AS is_due
       FROM bookings
      WHERE id = $1
      FOR UPDATE`,
    [bookingId, windowMinutes],
  );
  return result.rows[0] ?? null;
}

async function cancelPaymentObligation(client, paymentId) {
  if (!paymentId) {
    return;
  }
  await client.query(
    `UPDATE payments
        SET status = 'cancelled', updated_at = now()
      WHERE id = $1 AND status IN ('pending', 'failed', 'cancelled')`,
    [paymentId],
  );
}

async function markBookingExpired(client, bookingId) {
  const result = await client.query(
    `UPDATE bookings
        SET status = 'expired', updated_at = now()
      WHERE id = $1 AND status = 'awaiting_payment'
      RETURNING id::text AS id`,
    [bookingId],
  );
  return result.rowCount > 0;
}

module.exports = {
  cancelPaymentObligation,
  countExpiryCandidates,
  findActiveOverlap,
  findBooking,
  findBookings,
  findExpiryCandidates,
  insertBooking,
  insertPayment,
  lockBookableRoom,
  lockBookingForExpiry,
  lockPayment,
  lockPaymentAttempts,
  lockRoomForBooking,
  markBookingExpired,
};
