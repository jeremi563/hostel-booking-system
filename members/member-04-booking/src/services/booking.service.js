const bookingRepository = require('../repositories/booking.repository');

/**
 * The Brain of the Booking Module.
 * Validates dates, calculates the price, and tells the repository to save it.
 */
const createBooking = async (client, userId, bookingData) => {
    const { room_id, check_in, check_out, guest_count } = bookingData;

    // 1. Date Validation
    const start = new Date(check_in);
    const end = new Date(check_out);
    
    // Check if check-out is after check-in
    if (start >= end) {
        throw new Error('VALIDATION_ERROR: Check-out date must be after check-in date.');
    }

    // 2. Fetch Room details from DB
    const room = await bookingRepository.getRoomById(client, room_id);
    if (!room) {
        throw new Error('NOT_FOUND: Room does not exist.');
    }
    if (!room.is_active) {
        throw new Error('VALIDATION_ERROR: This room is currently inactive and cannot be booked.');
    }

    // 3. Check Guest Capacity
    if (guest_count > room.capacity) {
        throw new Error(`VALIDATION_ERROR: Room capacity is ${room.capacity}, but you requested ${guest_count} guests.`);
    }

    // 4. Server-Side Price Calculation (Never trust the frontend!)
    // Calculate how many nights the stay is
    const oneDay = 1000 * 60 * 60 * 24; // milliseconds in a day
    const nights = Math.ceil((end - start) / oneDay);
    
    // Calculate total (Nightly rate * nights)
    const total_amount = (nights * parseFloat(room.nightly_rate)).toFixed(2);

    // 5. Save the booking
    const bookingPayload = {
        user_id: userId,
        room_id,
        check_in,
        check_out,
        guest_count,
        total_amount
    };

    // Let the database's GiST constraint handle "double booking" errors when we try to insert!
    return await bookingRepository.createBooking(client, bookingPayload);
};

module.exports = {
    createBooking
};