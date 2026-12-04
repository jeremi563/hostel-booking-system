import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  createBooking,
  validateBookingDatesAndGuests,
} from "../../../api/bookingApi.js";
import { useAuth } from "../../../auth/AuthContext.jsx";

export default function BookingForm({ room, initialValues = {}, onBookingSuccess }) {
    const { status, user } = useAuth();
    const navigate = useNavigate();
    const [checkIn, setCheckIn] = useState(initialValues.checkIn || "");
    const [checkOut, setCheckOut] = useState(initialValues.checkOut || "");
    const [guestCount, setGuestCount] = useState(initialValues.guestCount || 1);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const today = new Date().toLocaleDateString("en-CA");

    const handleSubmit = async (event) => {
        event.preventDefault();
        setError("");
        try {
            validateBookingDatesAndGuests({
                checkIn,
                checkOut,
                guestCount,
                capacity: room.capacity,
            });
        } catch (validationError) {
            setError(validationError.message);
            return;
        }
        setLoading(true);

        try {
            const booking = await createBooking({
                room_id: room.id,
                check_in: checkIn,
                check_out: checkOut,
                guest_count: Number(guestCount),
            });
            if (onBookingSuccess) {
                onBookingSuccess(booking);
            } else {
                navigate(`/bookings/${encodeURIComponent(booking.id)}`);
            }
        } catch (requestError) {
            setError(
                requestError.status === 409
                    ? "This room is no longer available for those dates. Choose different dates and check again."
                    : requestError.message,
            );
        } finally {
            setLoading(false);
        }
    };

    if (status === "loading") {
        return <p className="booking-signin" role="status">Checking your session…</p>;
    }

    if (status !== "authenticated") {
        return (
            <p className="booking-signin">
                <Link to="/login" state={{ from: { pathname: `/rooms/${room.id}` } }}>
                    Sign in
                </Link>{" "}
                to reserve this room.
            </p>
        );
    }

    if (user.role !== "student") {
        return <p className="booking-signin">Only student accounts can create bookings.</p>;
    }

    return (
        <section className="booking-form">
            <h2>Reserve this room</h2>
            <p>Final price is calculated by CampusStay when you book.</p>
            {error && <p className="form-message form-message--error" role="alert">{error}</p>}

            <form onSubmit={handleSubmit}>
                <label htmlFor="booking-check-in">Check-in date</label>
                <input id="booking-check-in" type="date" min={today} value={checkIn} onChange={(event) => setCheckIn(event.target.value)} required />
                <label htmlFor="booking-check-out">Check-out date</label>
                <input id="booking-check-out" type="date" min={checkIn || today} value={checkOut} onChange={(event) => setCheckOut(event.target.value)} required />
                <label htmlFor="booking-guest-count">Guests</label>
                <input id="booking-guest-count" type="number" min="1" max={room.capacity} step="1" value={guestCount} onChange={(event) => setGuestCount(event.target.value)} required />
                <button type="submit" className="hostels-button" disabled={loading || room.available === false}>
                    {loading ? "Creating reservation…" : "Reserve room"}
                </button>
                {room.available === false && (
                    <p className="form-message form-message--error" role="status">
                        This room is unavailable for the selected dates.
                    </p>
                )}
            </form>
        </section>
    );
}