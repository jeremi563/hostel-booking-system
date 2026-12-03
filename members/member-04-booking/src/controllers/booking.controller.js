const bookingService = require('../services/booking.service');
const { randomUUID } = require('node:crypto');

function sendError(req, res, status, code, message) {
    return res.status(status).json({
        error: {
            code,
            message,
            details: [],
            request_id: req.id || `req_${randomUUID()}`
        }
    });
}

/**
 * The Manager.
 * Handles the HTTP request and response.
 */
const createBooking = async (req, res) => {
    try {
        if (!req.auth || typeof req.auth.userId !== 'string' || !req.auth.userId) {
            return sendError(req, res, 401, 'UNAUTHENTICATED', 'Authentication is required.');
        }

        if (req.auth.role !== 'student') {
            return sendError(req, res, 403, 'FORBIDDEN', 'You do not have permission to create a booking.');
        }

        const userId = req.auth.userId;
        const bookingData = req.body;
        
        // 3. Start a database transaction (so if something fails, it rolls back)
        // Note: We will need Member 5's actual DB client here. For now, we mock it.
        // const client = await db.pool.connect(); 
        const mockClient = { query: async () => {} }; // Fake client for structure

        // 4. Call the Brain (Service)
        const newBooking = await bookingService.createBooking(mockClient, userId, bookingData);

        // 5. Send success back to the frontend
        res.status(201).json({
            data: newBooking
        });

    } catch (error) {
        console.error(error);

        // Catch PostgreSQL's double-booking exclusion constraint error!
        // Error code 23P01 means exclusion_violation
        if (error.code === '23P01') {
            return res.status(409).json({
                error: {
                    code: "CONFLICT",
                    message: "This room is already booked for the selected dates. Please choose different dates."
                }
            });
        }

        // Catch our custom validation errors from the Service
        if (error.message.includes('VALIDATION_ERROR')) {
            return res.status(400).json({
                error: {
                    code: "VALIDATION_ERROR",
                    message: error.message.replace('VALIDATION_ERROR: ', '')
                }
            });
        }

        // Catch everything else (500 Internal Server Error)
        res.status(500).json({
            error: {
                code: "INTERNAL_ERROR",
                message: "Something went wrong while creating the booking."
            }
        });
    }
};

module.exports = {
    createBooking
};