const { createBookingController } = require("../controllers/booking.controller");

function createBookingRouter({
  createRouter,
  db,
  withTransaction,
  authenticate,
  requireRole,
  protectStateChange,
  windowMinutes,
}) {
  if (
    typeof createRouter !== "function" ||
    !db ||
    typeof db.query !== "function" ||
    typeof db.connect !== "function" ||
    typeof withTransaction !== "function" ||
    typeof authenticate !== "function" ||
    typeof requireRole !== "function" ||
    typeof protectStateChange !== "function" ||
    !Number.isInteger(windowMinutes) ||
    windowMinutes < 1
  ) {
    throw new Error(
      "Booking routes require the shared database, transaction, auth, role, and Origin dependencies.",
    );
  }

  const router = createRouter();
  const controller = createBookingController({
    db,
    withTransaction,
    windowMinutes,
  });
  const studentOnly = [authenticate, requireRole("student")];
  const studentMutation = [
    authenticate,
    protectStateChange,
    requireRole("student"),
  ];
  const adminOnly = [authenticate, requireRole("admin")];
  const adminMutation = [
    authenticate,
    protectStateChange,
    requireRole("admin"),
  ];

  router.post("/bookings", ...studentMutation, controller.createBooking);
  router.get("/bookings", ...studentOnly, controller.listStudentBookings);
  router.get("/bookings/:bookingId", authenticate, controller.getBooking);
  router.get("/admin/bookings", ...adminOnly, controller.listAdminBookings);
  router.post(
    "/admin/bookings/:bookingId/expire",
    ...adminMutation,
    controller.expireBooking,
  );

  return router;
}

module.exports = { createBookingRouter };
