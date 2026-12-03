import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import RoomCard from "../components/RoomCard.jsx";
import { getRooms } from "../services/hostelApi.js";

const PAGE_SIZE = 20;

function isValidDate(value) {
  const parsedDate = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(parsedDate.getTime()) &&
    parsedDate.toISOString().slice(0, 10) === value
  );
}

export default function RoomListPage({ hostelId }) {
  const [checkIn, setCheckIn] = useState("");
  const [checkOut, setCheckOut] = useState("");
  const [guestCount, setGuestCount] = useState("");
  const [filters, setFilters] = useState({});
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [validationError, setValidationError] = useState("");
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRooms() {
      if (!hostelId) {
        setRequest({ hostelId, filters, page, reloadKey, status: "error" });
        return;
      }

      try {
        const result = await getRooms(hostelId, {
          ...filters,
          page,
          pageSize: PAGE_SIZE,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setRequest({
            hostelId,
            filters,
            page,
            reloadKey,
            status: "success",
            listing: result,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRequest({ hostelId, filters, page, reloadKey, status: "error" });
        }
      }
    }

    loadRooms();

    return () => {
      controller.abort();
    };
  }, [hostelId, filters, page, reloadKey]);

  const currentRequest =
    request?.hostelId === hostelId &&
    request?.filters === filters &&
    request?.page === page &&
    request?.reloadKey === reloadKey
      ? request
      : { status: "loading" };

  function submitFilters(event) {
    event.preventDefault();

    const hasCheckIn = Boolean(checkIn);
    const hasCheckOut = Boolean(checkOut);

    if (hasCheckIn !== hasCheckOut) {
      setValidationError("Enter both check-in and check-out dates.");
      return;
    }

    if (
      hasCheckIn &&
      (!isValidDate(checkIn) ||
        !isValidDate(checkOut) ||
        checkOut <= checkIn)
    ) {
      setValidationError("Check-out must be a valid date after check-in.");
      return;
    }

    const trimmedGuestCount = guestCount.trim();
    if (
      trimmedGuestCount &&
      (!/^\d+$/.test(trimmedGuestCount) ||
        !Number.isSafeInteger(Number(trimmedGuestCount)) ||
        Number(trimmedGuestCount) <= 0)
    ) {
      setValidationError("Guest count must be a positive whole number.");
      return;
    }

    setValidationError("");
    setPage(1);
    setFilters({
      ...(hasCheckIn && { checkIn, checkOut }),
      ...(trimmedGuestCount && { guestCount: Number(trimmedGuestCount) }),
    });
  }

  const hasDateRange = Boolean(filters.checkIn && filters.checkOut);
  const filtersForm = (
    <form className="room-filters" onSubmit={submitFilters} noValidate>
      <div className="room-filters__field">
        <label htmlFor="room-check-in">Check-in</label>
        <input
          id="room-check-in"
          name="check_in"
          type="date"
          value={checkIn}
          onChange={(event) => setCheckIn(event.target.value)}
        />
      </div>
      <div className="room-filters__field">
        <label htmlFor="room-check-out">Check-out</label>
        <input
          id="room-check-out"
          name="check_out"
          type="date"
          value={checkOut}
          onChange={(event) => setCheckOut(event.target.value)}
        />
      </div>
      <div className="room-filters__field">
        <label htmlFor="room-guest-count">Guests</label>
        <input
          id="room-guest-count"
          name="guest_count"
          type="number"
          min="1"
          step="1"
          inputMode="numeric"
          value={guestCount}
          onChange={(event) => setGuestCount(event.target.value)}
        />
      </div>
      <div className="room-filters__actions">
        <button className="hostels-button" type="submit">
          Check availability
        </button>
        <button
          className="hostels-button hostels-button--secondary"
          type="button"
          onClick={() => {
            setCheckIn("");
            setCheckOut("");
            setGuestCount("");
            setValidationError("");
            setPage(1);
            setFilters({});
          }}
        >
          Clear
        </button>
      </div>
      {validationError && (
        <p className="room-filters__error" role="alert">
          {validationError}
        </p>
      )}
    </form>
  );

  if (currentRequest.status === "loading") {
    return (
      <main className="hostels-page">
        <section className="hostels-page__intro">
          <p className="hostels-page__eyebrow">Hostel rooms</p>
          <h1>Rooms at this hostel</h1>
          <p>Review room details and check availability for your dates.</p>
        </section>
        {filtersForm}
        <p className="hostels-state" role="status" aria-live="polite">
          <span className="hostels-state__spinner" aria-hidden="true" />
          Loading rooms…
        </p>
      </main>
    );
  }

  if (currentRequest.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-page__intro">
          <p className="hostels-page__eyebrow">Hostel rooms</p>
          <h1>Rooms at this hostel</h1>
          <p>Review room details and check availability for your dates.</p>
        </section>
        {filtersForm}
        <div className="hostels-state hostels-state--error" role="alert">
          <p>
            We couldn’t load rooms for this hostel. Please try again in a
            moment.
          </p>
          <button
            className="hostels-button"
            type="button"
            onClick={() => setReloadKey((currentKey) => currentKey + 1)}
          >
            Try again
          </button>
        </div>
      </main>
    );
  }

  const { rooms, meta } = currentRequest.listing;
  const totalPages = Math.ceil(meta.total / meta.page_size);

  return (
    <main className="hostels-page">
      <Link
        className="hostel-detail__back"
        to={`/hostels/${encodeURIComponent(hostelId)}`}
      >
        ← Back to hostel
      </Link>
      <section className="hostels-page__intro room-list__intro">
        <p className="hostels-page__eyebrow">Hostel rooms</p>
        <h1>Rooms at this hostel</h1>
        <p>Review room details and check availability for your dates.</p>
      </section>

      {filtersForm}

      {rooms.length === 0 ? (
        <section className="hostels-state hostels-state--empty">
          <h2>No rooms available</h2>
          <p>
            {hasDateRange
              ? "No rooms matched the selected dates and guest count."
              : "There are no active rooms listed for this hostel."}
          </p>
        </section>
      ) : (
        <>
          <section className="rooms-grid" aria-label="Rooms at this hostel">
            {rooms.map((room) => (
              <RoomCard
                key={room.id}
                room={room}
                hasDateRange={hasDateRange}
                bookingDates={filters}
              />
            ))}
          </section>

          {totalPages > 1 && (
            <nav className="hostels-pagination" aria-label="Room pages">
              <button
                className="hostels-button hostels-button--secondary"
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setPage((currentPage) => currentPage - 1)}
              >
                Previous
              </button>
              <span>
                Page {meta.page} of {totalPages}
              </span>
              <button
                className="hostels-button hostels-button--secondary"
                type="button"
                disabled={meta.page >= totalPages}
                onClick={() => setPage((currentPage) => currentPage + 1)}
              >
                Next
              </button>
            </nav>
          )}
        </>
      )}
    </main>
  );
}
