import { createHostelController } from "./controller.js";

export function createHostelRouter(
  db,
  createRouter,
  authenticate,
  requireRole,
  protectStateChange,
) {
  if (
    !db ||
    typeof db.query !== "function" ||
    typeof db.connect !== "function" ||
    typeof createRouter !== "function" ||
    typeof authenticate !== "function" ||
    typeof requireRole !== "function" ||
    typeof protectStateChange !== "function"
  ) {
    throw new Error(
      "Hostel routes require the shared database, router, authentication, role, and origin middleware.",
    );
  }

  const router = createRouter();
  const controller = createHostelController(db);
  const adminOnly = [authenticate, requireRole("admin")];
  const adminMutation = [
    authenticate,
    protectStateChange,
    requireRole("admin"),
  ];

  router.get("/hostels", controller.listHostels);
  router.get("/hostels/:hostelId", controller.getHostel);
  router.get("/hostels/:hostelId/rooms", controller.listPublicRooms);
  router.get("/rooms/:roomId", controller.getPublicRoom);

  router.get("/admin/hostels", ...adminOnly, controller.listAdminHostels);
  router.post("/admin/hostels", ...adminMutation, controller.createHostel);
  router.patch(
    "/admin/hostels/:hostelId",
    ...adminMutation,
    controller.updateHostel,
  );
  router.delete(
    "/admin/hostels/:hostelId",
    ...adminMutation,
    controller.deactivateHostel,
  );

  router.get(
    "/admin/hostels/:hostelId/rooms",
    ...adminOnly,
    controller.listAdminRooms,
  );
  router.post(
    "/admin/hostels/:hostelId/rooms",
    ...adminMutation,
    controller.createRoom,
  );
  router.patch(
    "/admin/rooms/:roomId",
    ...adminMutation,
    controller.updateRoom,
  );
  router.delete(
    "/admin/rooms/:roomId",
    ...adminMutation,
    controller.deactivateRoom,
  );

  return router;
}
