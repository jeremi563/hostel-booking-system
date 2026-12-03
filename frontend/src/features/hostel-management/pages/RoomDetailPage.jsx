import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import BookingForm from "../../booking/components/BookingForm.jsx";
import { getRooms, getRoom } from "../services/hostelApi.js";

export default function RoomDetailPage({ roomId }) {
  const [searchParams] = useSearchParams();
  const checkIn = searchParams.get("check_in") || "";
  const checkOut = searchParams.get("check_out") || "";
  const requestedGuests = searchParams.get("guest_count") || "";
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadRoom() {
      try {
        const room = await getRoom(roomId, { signal: controller.signal });
        let availability;
        if (checkIn && checkOut) {
          let page = 1;
          let total = 0;
          availability = false;
          do {
            const result = await getRooms(room.hostel_id, {
              checkIn,
              checkOut,
              guestCount: requestedGuests || undefined,
              page,
              pageSize: 100,
              signal: controller.signal,
            });
            availability ||= result.rooms.some((candidate) => candidate.id === room.id);
            total = result.meta.total;
            page += 1;
          } while (
            !availability &&
            !controller.signal.aborted &&
            (page - 1) * 100 < total
          );
        }
        if (!controller.signal.aborted) {
          setRequest({
            roomId,
            status: "success",
            room: {
              ...room,
              ...(availability !== undefined && { available: availability }),
            },
          });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRequest({ roomId, status: "error", error });
        }
      }
    }

    loadRoom();
    return () => controller.abort();
  }, [roomId, checkIn, checkOut, requestedGuests]);

  const currentRequest =
    request?.roomId === roomId ? request : { status: "loading" };

  if (currentRequest.status === "loading") {
    return (
      <main className="hostels-page">
        <p className="hostels-state" role="status">Loading room details…</p>
      </main>
    );
  }

  if (currentRequest.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Room details unavailable</h1>
          <p>
            {currentRequest.error.status === 404
              ? "This room is no longer available."
              : currentRequest.error.message}
          </p>
          <Link className="hostels-button" to="/hostels">Browse hostels</Link>
        </section>
      </main>
    );
  }

  const { room } = currentRequest;
  return (
    <main className="hostels-page room-detail">
      <Link className="hostel-detail__back" to={`/hostels/${encodeURIComponent(room.hostel_id)}/rooms`}>
        ← Back to rooms
      </Link>
      <section className="room-detail__content">
        <div>
          <p className="hostels-page__eyebrow">Room {room.room_number}</p>
          <h1>{room.description || `Room ${room.room_number}`}</h1>
          <dl className="room-card__details">
            <div><dt>Nightly rate</dt><dd>KES {room.nightly_rate}</dd></div>
            <div><dt>Capacity</dt><dd>{room.capacity} {room.capacity === 1 ? "guest" : "guests"}</dd></div>
          </dl>
          {room.available === false && (
            <p className="form-message form-message--error" role="status">
              This room is not available for your selected dates and guest count.
            </p>
          )}
        </div>
        <BookingForm
          room={room}
          initialValues={{
            checkIn,
            checkOut,
            guestCount: requestedGuests,
          }}
        />
      </section>
    </main>
  );
}
