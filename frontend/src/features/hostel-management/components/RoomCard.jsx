function formatRate(rate) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  }).format(Number(rate));
}

export default function RoomCard({ room, hasDateRange }) {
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
      </div>
    </article>
  );
}