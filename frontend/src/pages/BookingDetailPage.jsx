import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { getBooking } from "../api/bookingApi.js";
import { useAuth } from "../auth/AuthContext.jsx";

export default function BookingDetailPage() {
  const { bookingId } = useParams();
  const { user } = useAuth();
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const controller = new AbortController();
    getBooking(bookingId, { signal: controller.signal })
      .then((booking) => {
        if (!controller.signal.aborted) {
          setRequest({ bookingId, status: "success", booking });
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setRequest({ bookingId, status: "error", error });
        }
      });
    return () => controller.abort();
  }, [bookingId]);

  const current =
    request?.bookingId === bookingId ? request : { status: "loading" };
  if (current.status === "loading") {
    return <main className="hostels-page"><p className="hostels-state" role="status">Loading booking…</p></main>;
  }
  if (current.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Booking unavailable</h1>
          <p>{current.error.message}</p>
          <Link className="hostels-button" to="/dashboard">Back to dashboard</Link>
        </section>
      </main>
    );
  }

  const { booking } = current;
  const canViewPayment = user.role === "student" && booking.payment;

  return (
    <main className="hostels-page booking-detail">
      <Link className="hostel-detail__back" to={user.role === "admin" ? "/admin" : "/dashboard"}>
        ← {user.role === "admin" ? "Admin dashboard" : "Dashboard"}
      </Link>
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Reservation details</p>
        <h1>Booking {booking.id.slice(0, 8)}</h1>
      </section>
      <dl className="booking-detail__facts">
        <div><dt>Dates</dt><dd>{booking.check_in} → {booking.check_out}</dd></div>
        <div><dt>Guests</dt><dd>{booking.guest_count}</dd></div>
        <div><dt>Total</dt><dd>{booking.currency} {booking.total_amount}</dd></div>
        <div><dt>Booking status</dt><dd>{booking.status.replaceAll("_", " ")}</dd></div>
        <div><dt>Payment status</dt><dd>{booking.payment?.status || "Not available"}</dd></div>
      </dl>
      {canViewPayment && (
        <Link className="hostels-button" to={`/payments/${encodeURIComponent(booking.payment.id)}`}>
          {booking.payment.status === "processing"
            ? "Check payment status"
            : booking.status === "awaiting_payment" &&
                ["pending", "failed"].includes(booking.payment.status)
              ? "Continue to M-Pesa payment"
              : "View payment status"}
        </Link>
      )}
      {booking.status === "confirmed" && (
        <p className="form-message form-message--success" role="status">
          Payment is confirmed and this booking is secured.
        </p>
      )}
      {booking.status === "awaiting_payment" && booking.payment?.status === "processing" && (
        <p className="form-message" role="status">
          A payment attempt is still pending. Check payment status before trying again.
        </p>
      )}
    </main>
  );
}
