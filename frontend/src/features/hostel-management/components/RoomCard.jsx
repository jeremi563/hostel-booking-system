import { Link } from "react-router-dom";

function formatRate(rate) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  }).format(Number(rate));
}

export default function RoomCard({ room, hasDateRange, bookingDates = {} }) {
  const params = new URLSearchParams();
  if (bookingDates.checkIn) params.set("check_in", bookingDates.checkIn);
  if (bookingDates.checkOut) params.set("check_out", bookingDates.checkOut);
  if (bookingDates.guestCount) {
    params.set("guest_count", String(bookingDates.guestCount));
  }
  const query = params.size > 0 ? `?${params}` : "";

  return (
    <article className="room-card">
      <div className="room-card__content">
        <p className="room-card__number">Room {room.room_number}</p>
        <h2 className="room-card__title">{room.description}</h2>
        <dl className="room-card__details">
          <div>
            <dt>Rate</dt>
            <dd>{formatRate(room.nightly_rate)} / night</dd>
          </div>
          <div>
            <dt>Capacity</dt>
            <dd>
              {room.capacity} {room.capacity === 1 ? "guest" : "guests"}
            </dd>
          </div>
        </dl>
        <p
          className={`room-card__availability${
            room.available === false ? " room-card__availability--unavailable" : ""
          }`}
          role="status"
        >
          {typeof room.available === "boolean"
            ? hasDateRange
              ? room.available
                ? "Available for selected dates"
                : "Not available for selected dates"
              : room.available
                ? "Available"
                : "Not available"
            : hasDateRange
              ? "Availability was not provided"
              : "Select dates to check availability"}
        </p>
        <Link
          className="hostels-button room-card__book-link"
          to={`/rooms/${encodeURIComponent(room.id)}${query}`}
        >
          View details and reserve
        </Link>
      </div>
    </article>
  );
}