

/**
 * Creates a new booking in the database.
 * Using parameterized queries ($1, $2) to prevent SQL injection!
 */
const createBooking = async (client, bookingData) => {
    const { user_id, room_id, check_in, check_out, guest_count, total_amount } = bookingData;

    const query = `
        INSERT INTO bookings 
        (user_id, room_id, check_in, check_out, guest_count, total_amount, currency, status)
        VALUES ($1, $2, $3, $4, $5, $6, 'KES', 'awaiting_payment')
        RETURNING *;
    `;

    const values = [user_id, room_id, check_in, check_out, guest_count, total_amount];

    // We use the 'client' passed in, so it can be part of a transaction
    const result = await client.query(query, values);
    return result.rows[0];
};
const getRoomById = async (client, roomId) => {
    const query = 'SELECT id, hostel_id, nightly_rate, capacity, is_active FROM rooms WHERE id = $1';
    const result = await client.query(query, [roomId]);
    return result.rows[0];
};
module.exports = {
    createBooking,
    getRoomById
};