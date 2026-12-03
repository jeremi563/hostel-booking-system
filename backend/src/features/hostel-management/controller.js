import { validationError } from "./errors.js";
import {
  validateCreateHostel,
  validateCreateRoom,
  validateHostelSearch,
  validateHostelUpdates,
  validatePagination,
  validateRoomSearch,
  validateRoomUpdates,
  validateUuid,
} from "./validation.js";
import { createHostelService } from "./service.js";

function assertNoQuery(query, allowed) {
  for (const key of Object.keys(query)) {
    if (!allowed.includes(key)) {
      throw validationError(key, "is not allowed");
    }
  }
}

function collectionResponse(res, result, page, pageSize) {
  return res.status(200).json({
    data: result.data,
    meta: { page, page_size: pageSize, total: result.total },
  });
}

export function createHostelController(db) {
  const service = createHostelService(db);

  return {
    listHostels: async (req, res) => {
      assertNoQuery(req.query, ["page", "page_size", "q"]);
      const filters = validateHostelSearch(req.query);
      const result = await service.listHostels(filters);
      return collectionResponse(res, result, filters.page, filters.pageSize);
    },

    getHostel: async (req, res) => {
      assertNoQuery(req.query, []);
      const hostelId = validateUuid(req.params.hostelId, "hostel_id");
      return res.status(200).json({
        data: await service.getHostel(hostelId),
      });
    },

    listAdminHostels: async (req, res) => {
      assertNoQuery(req.query, ["page", "page_size", "q"]);
      const filters = validateHostelSearch(req.query);
      const result = await service.listAdminHostels(filters);
      return collectionResponse(res, result, filters.page, filters.pageSize);
    },

    createHostel: async (req, res) => {
      assertNoQuery(req.query, []);
      const hostel = validateCreateHostel(req.body);
      const created = await service.createHostel(hostel, req.auth.userId);
      return res.status(201).json({ data: created });
    },

    updateHostel: async (req, res) => {
      assertNoQuery(req.query, []);
      const hostelId = validateUuid(req.params.hostelId, "hostel_id");
      const updates = validateHostelUpdates(req.body);
      return res.status(200).json({
        data: await service.updateHostel(hostelId, updates),
      });
    },

    deactivateHostel: async (req, res) => {
      assertNoQuery(req.query, []);
      const hostelId = validateUuid(req.params.hostelId, "hostel_id");
      await service.deactivateHostel(hostelId);
      return res.status(204).end();
    },

    listPublicRooms: async (req, res) => {
      const hostelId = validateUuid(req.params.hostelId, "hostel_id");
      const filters = validateRoomSearch(req.query);
      const result = await service.listPublicRooms(hostelId, filters);
      return collectionResponse(res, result, filters.page, filters.pageSize);
    },

    listAdminRooms: async (req, res) => {
      const hostelId = validateUuid(req.params.hostelId, "hostel_id");
      assertNoQuery(req.query, ["page", "page_size"]);
      const { page, pageSize } = validatePagination(req.query);
      const result = await service.listAdminRooms(hostelId, { page, pageSize });
      return collectionResponse(res, result, page, pageSize);
    },

    getPublicRoom: async (req, res) => {
      assertNoQuery(req.query, []);
      const roomId = validateUuid(req.params.roomId, "room_id");
      return res.status(200).json({
        data: await service.getPublicRoom(roomId),
      });
    },

    createRoom: async (req, res) => {
      assertNoQuery(req.query, []);
      const hostelId = validateUuid(req.params.hostelId, "hostel_id");
      const room = validateCreateRoom(req.body);
      const created = await service.createRoom(hostelId, room);
      return res.status(201).json({ data: created });
    },

    updateRoom: async (req, res) => {
      assertNoQuery(req.query, []);
      const roomId = validateUuid(req.params.roomId, "room_id");
      const updates = validateRoomUpdates(req.body);
      return res.status(200).json({
        data: await service.updateRoom(roomId, updates),
      });
    },

    deactivateRoom: async (req, res) => {
      assertNoQuery(req.query, []);
      const roomId = validateUuid(req.params.roomId, "room_id");
      await service.deactivateRoom(roomId);
      return res.status(204).end();
    },
  };
}
