// Import your Brain (the service)
const bookingService = require('./src/services/booking.service');

// A smarter fake database client
const fakeClient = {
    query: async (queryString, values) => {
        // If the code is looking for a room, return the room data
        if (queryString.includes('SELECT')) {
            return {
                rows: [{
                    id: 'room-123',
                    nightly_rate: 2500.00,
                    capacity: 2,
                    is_active: true
                }]
            };
        }
        // If the code is saving a booking, return the saved booking data
        if (queryString.includes('INSERT')) {
            return {
                rows: [{
                    id: 'booking-999',
                    user_id: values[0],
                    room_id: values[1],
                    check_in: values[2],
                    check_out: values[3],
                    guest_count: values[4],
                    total_amount: values[5], // This will now be the calculated price!
                    status: 'awaiting_payment'
                }]
            };
        }
    }
};

async function runTest() {
    console.log("--- STARTING BOOKING TESTS ---");

    // TEST 1: The Happy Path (2 nights, 1 guest)
    try {
        console.log("\nTest 1: Valid Booking (2 nights)");
        const validData = {
            room_id: 'room-123',
            check_in: '2026-12-10',
            check_out: '2026-12-12', // 2 nights
            guest_count: 1
        };
        const booking = await bookingService.createBooking(fakeClient, 'user-123', validData);
        console.log("✅ Success! Price calculated:", booking.total_amount, "KES");
    } catch (error) {
        console.error("❌ Failed:", error.message);
    }

    // TEST 2: Bad Dates
    try {
        console.log("\nTest 2: Invalid Dates");
        const badDateData = { room_id: 'room-123', check_in: '2026-12-15', check_out: '2026-12-14', guest_count: 1 };
        await bookingService.createBooking(fakeClient, 'user-123', badDateData);
    } catch (error) {
        console.log("✅ Caught expected error:", error.message);
    }

    // TEST 3: Too many guests
    try {
        console.log("\nTest 3: Guest Capacity Exceeded");
        const tooManyGuestsData = { room_id: 'room-123', check_in: '2026-12-10', check_out: '2026-12-12', guest_count: 5 };
        await bookingService.createBooking(fakeClient, 'user-123', tooManyGuestsData);
    } catch (error) {
        console.log("✅ Caught expected error:", error.message);
    }
}

runTest();