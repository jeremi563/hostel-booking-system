function hostelProjection(alias = "hostels") {
  return `${alias}.id::text AS id,
          ${alias}.name,
          ${alias}.description,
          ${alias}.address,
          ${alias}.image_urls,
          ${alias}.is_active,
          ${alias}.created_at,
          ${alias}.updated_at`;
}

function roomProjection(alias = "rooms", includeAvailability = false) {
  const availability = includeAvailability ? ", true AS available" : "";
  return `${alias}.id::text AS id,
          ${alias}.hostel_id::text AS hostel_id,
          ${alias}.room_number,
          ${alias}.description,
          ${alias}.nightly_rate::text AS nightly_rate,
          ${alias}.capacity,
          ${alias}.is_active,
          ${alias}.created_at,
          ${alias}.updated_at${availability}`;
}

function buildConditions(filters, { publicOnly = false } = {}) {
  const values = [filters.hostelId];
  const conditions = ["rooms.hostel_id = $1"];

  if (publicOnly) {
    conditions.push("rooms.is_active = true", "hostels.is_active = true");
  }
  if (filters.guestCount !== undefined) {
    values.push(filters.guestCount);
    conditions.push(`rooms.capacity >= $${values.length}`);
  }
  if (filters.checkIn !== undefined) {
    values.push(filters.checkIn, filters.checkOut);
    conditions.push(
      `NOT EXISTS (
         SELECT 1
           FROM bookings
          WHERE bookings.room_id = rooms.id
            AND bookings.status IN ('awaiting_payment', 'confirmed')
            AND bookings.check_in < $${values.length}::date
            AND bookings.check_out > $${values.length - 1}::date
       )`,
    );
  }

  return { values, where: conditions.join(" AND ") };
}

export function createHostelRepository(db) {
  return {
    async listHostels({ page, pageSize, q, activeOnly }) {
      const conditions = [];
      const values = [];
      if (activeOnly) {
        conditions.push("is_active = true");
      }
      if (q) {
        values.push(`%${q}%`);
        conditions.push(`name ILIKE $${values.length}`);
      }
      const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
      const count = await db.query(
        `SELECT count(*)::int AS total FROM hostels ${where}`,
        values,
      );
      const rows = await db.query(
        `SELECT ${hostelProjection()}
           FROM hostels
           ${where}
          ORDER BY name, id
          LIMIT $${values.length + 1}
         OFFSET $${values.length + 2}`,
        [...values, pageSize, (page - 1) * pageSize],
      );
      return { data: rows.rows, total: count.rows[0].total };
    },

    async findHostel(hostelId, { activeOnly = false } = {}) {
      const result = await db.query(
        `SELECT ${hostelProjection()}
           FROM hostels
          WHERE id = $1
            ${activeOnly ? "AND is_active = true" : ""}
          LIMIT 1`,
        [hostelId],
      );
      return result.rows[0] ?? null;
    },

    async createHostel(hostel, createdBy) {
      const result = await db.query(
        `INSERT INTO hostels (name, description, address, image_urls, created_by)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING ${hostelProjection()}`,
        [
          hostel.name,
          hostel.description,
          hostel.address,
          hostel.image_urls,
          createdBy,
        ],
      );
      return result.rows[0];
    },

    async updateHostel(hostelId, updates) {
      const fields = Object.keys(updates);
      const assignments = fields
        .map((field, index) => `${field} = $${index + 1}`)
        .join(", ");
      const result = await db.query(
        `UPDATE hostels
            SET ${assignments}, updated_at = now()
          WHERE id = $${fields.length + 1}
          RETURNING ${hostelProjection()}`,
        [...fields.map((field) => updates[field]), hostelId],
      );
      return result.rows[0] ?? null;
    },

    async deactivateHostel(hostelId) {
      const result = await db.query(
        `UPDATE hostels
            SET is_active = false, updated_at = now()
          WHERE id = $1
          RETURNING id`,
        [hostelId],
      );
      return result.rowCount > 0;
    },

    async listRooms(filters, { publicOnly = false } = {}) {
      const { values, where } = buildConditions(filters, { publicOnly });
      const from = `FROM rooms
                    INNER JOIN hostels ON hostels.id = rooms.hostel_id`;
      const count = await db.query(
        `SELECT count(*)::int AS total ${from} WHERE ${where}`,
        values,
      );
      const includeAvailability = filters.checkIn !== undefined;
      const rows = await db.query(
        `SELECT ${roomProjection("rooms", includeAvailability)}
           ${from}
          WHERE ${where}
          ORDER BY rooms.room_number, rooms.id
          LIMIT $${values.length + 1}
         OFFSET $${values.length + 2}`,
        [...values, filters.pageSize, (filters.page - 1) * filters.pageSize],
      );
      return { data: rows.rows, total: count.rows[0].total };
    },

    async findRoom(roomId, { publicOnly = false } = {}) {
      const result = await db.query(
        `SELECT ${roomProjection("rooms")}
           FROM rooms
           INNER JOIN hostels ON hostels.id = rooms.hostel_id
          WHERE rooms.id = $1
            ${publicOnly ? "AND rooms.is_active = true AND hostels.is_active = true" : ""}
          LIMIT 1`,
        [roomId],
      );
      return result.rows[0] ?? null;
    },

    async createRoom(hostelId, room) {
      const result = await db.query(
        `INSERT INTO rooms
           (hostel_id, room_number, description, nightly_rate, capacity)
         SELECT hostels.id, $2, $3, $4, $5
           FROM hostels
          WHERE hostels.id = $1 AND hostels.is_active = true
         RETURNING ${roomProjection()}`,
        [
          hostelId,
          room.room_number,
          room.description,
          room.nightly_rate,
          room.capacity,
        ],
      );
      return result.rows[0] ?? null;
    },

    async updateRoom(roomId, updates) {
      const client = await db.connect();
      let transactionStarted = false;
      try {
        await client.query("BEGIN");
        transactionStarted = true;
        const existing = await client.query(
          "SELECT id FROM rooms WHERE id = $1 FOR UPDATE",
          [roomId],
        );
        if (existing.rowCount === 0) {
          await client.query("COMMIT");
          transactionStarted = false;
          return { room: null };
        }

        if (updates.capacity !== undefined) {
          const bookings = await client.query(
            `SELECT 1
               FROM bookings
              WHERE room_id = $1
                AND status IN ('awaiting_payment', 'confirmed')
                AND guest_count > $2
              LIMIT 1`,
            [roomId, updates.capacity],
          );
          if (bookings.rowCount > 0) {
            await client.query("ROLLBACK");
            transactionStarted = false;
            return { room: null, capacityConflict: true };
          }
        }

        const fields = Object.keys(updates);
        const assignments = fields
          .map((field, index) => `${field} = $${index + 1}`)
          .join(", ");
        const result = await client.query(
          `UPDATE rooms
              SET ${assignments}, updated_at = now()
            WHERE id = $${fields.length + 1}
            RETURNING ${roomProjection()}`,
          [...fields.map((field) => updates[field]), roomId],
        );
        await client.query("COMMIT");
        transactionStarted = false;
        return { room: result.rows[0] ?? null };
      } catch (error) {
        if (transactionStarted) {
          try {
            await client.query("ROLLBACK");
          } catch (rollbackError) {
            error.rollbackError = rollbackError;
          }
        }
        throw error;
      } finally {
        client.release();
      }
    },

    async deactivateRoom(roomId) {
      const result = await db.query(
        `UPDATE rooms
            SET is_active = false, updated_at = now()
          WHERE id = $1
          RETURNING id`,
        [roomId],
      );
      return result.rowCount > 0;
    },
  };
}
