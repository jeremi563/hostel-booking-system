const express = require('express');
const router = express.Router();
const bookingController = require('../controllers/booking.controller');

// POST request to create a new booking
router.post('/', bookingController.createBooking);

module.exports = router;
