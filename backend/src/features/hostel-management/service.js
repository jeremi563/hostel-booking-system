import {
  conflictError,
  notFoundError,
} from "./errors.js";
import { createHostelRepository } from "./repository.js";

function isRoomNumberConflict(error) {
  return (
    error.code === "23505" &&
    error.constraint === "rooms_hostel_id_room_number_key"
  );
}

export function createHostelService(db) {
  const repository = createHostelRepository(db);

  return {
    async listHostels(filters) {
      return repository.listHostels({ ...filters, activeOnly: true });
    },

    async listAdminHostels(filters) {
      return repository.listHostels({ ...filters, activeOnly: false });
    },

    async getHostel(hostelId) {
      const hostel = await repository.findHostel(hostelId, { activeOnly: true });
      if (!hostel) {
        throw notFoundError("Hostel");
      }
      return hostel;
    },

    async createHostel(hostel, createdBy) {
      return repository.createHostel(hostel, createdBy);
    },

    async updateHostel(hostelId, updates) {
      const hostel = await repository.updateHostel(hostelId, updates);
      if (!hostel) {
        throw notFoundError("Hostel");
      }
      return hostel;
    },

    async deactivateHostel(hostelId) {
      const found = await repository.deactivateHostel(hostelId);
      if (!found) {
        throw notFoundError("Hostel");
      }
    },

    async listPublicRooms(hostelId, filters) {
      const hostel = await repository.findHostel(hostelId, { activeOnly: true });
      if (!hostel) {
        throw notFoundError("Hostel");
      }
      return repository.listRooms(
        { ...filters, hostelId },
        { publicOnly: true },
      );
    },

    async listAdminRooms(hostelId, filters) {
      const hostel = await repository.findHostel(hostelId);
      if (!hostel) {
        throw notFoundError("Hostel");
      }
      return repository.listRooms({ ...filters, hostelId });
    },

    async getPublicRoom(roomId) {
      const room = await repository.findRoom(roomId, { publicOnly: true });
      if (!room) {
        throw notFoundError("Room");
      }
      return room;
    },

    async createRoom(hostelId, room) {
      try {
        const created = await repository.createRoom(hostelId, room);
        if (created) {
          return created;
        }
        const hostel = await repository.findHostel(hostelId);
        if (!hostel) {
          throw notFoundError("Hostel");
        }
        throw conflictError("Rooms can only be added to active hostels.");
      } catch (error) {
        if (isRoomNumberConflict(error)) {
          throw conflictError("A room with this number already exists in the hostel.");
        }
        throw error;
      }
    },

    async updateRoom(roomId, updates) {
      try {
        const result = await repository.updateRoom(roomId, updates);
        if (result.capacityConflict) {
          throw conflictError(
            "Capacity cannot be lower than guests on an active booking.",
          );
        }
        if (!result.room) {
          throw notFoundError("Room");
        }
        return result.room;
      } catch (error) {
        if (isRoomNumberConflict(error)) {
          throw conflictError(
            "A room with this number already exists in the hostel.",
          );
        }
        throw error;
      }
    },

    async deactivateRoom(roomId) {
      const found = await repository.deactivateRoom(roomId);
      if (!found) {
        throw notFoundError("Room");
      }
    },
  };
}
