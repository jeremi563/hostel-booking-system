import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getBookings } from "../api/bookingApi.js";
import TransactionsPanel from "../features/transactions/TransactionsPanel.jsx";
import { useAuth } from "../auth/AuthContext.jsx";

const BOOKING_TONES = { confirmed: "success", awaiting_payment: "pending", cancelled: "muted", expired: "muted" };

function formatAmount(amount, currency = "KES") {
  return `${currency} ${amount}`;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: "loading" });
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    async function loadDashboard() {
      try {
        const [bookings] = await Promise.all([
          getBookings({ pageSize: 50, signal: controller.signal }),
          
        ]);
        if (!controller.signal.aborted) {
          setState({
            status: "success",
            bookings: bookings.data,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: "error", error });
      }
    }
    loadDashboard();
    return () => controller.abort();
  }, [reloadKey]);

  if (state.status === "loading") {
    return <main className="hostels-page"><p className="hostels-state" role="status">Loading your dashboard…</p></main>;
  }
  if (state.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Dashboard unavailable</h1>
          <p>{state.error.message}</p>
          <button className="hostels-button" type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </section>
      </main>
    );
  }

  return (
    <main className="hostels-page dashboard-page">
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Student dashboard</p>
        <h1>Welcome, {user.first_name}</h1>
        <p>Manage your reservations and review payment activity.</p>
      </section>

      <section className="dashboard-section">
        <div className="dashboard-section__heading">
          <h2>Your bookings</h2>
          <Link className="hostels-button" to="/hostels">Find a room</Link>
        </div>
        {state.bookings.length === 0 ? (
          <p className="dashboard-empty">You haven’t made a booking yet.</p>
        ) : (
          <div className="dashboard-list">
            {state.bookings.map((booking) => (
              <article className="dashboard-row" key={booking.id}>
                <div>
                  <h3>Reservation {booking.id.slice(0, 8)}</h3>
                  <p>{booking.check_in} → {booking.check_out} · {booking.guest_count} guests</p>
                  <p>
                    {formatAmount(booking.total_amount, booking.currency)}{" "}
                    <span className={`badge badge--${BOOKING_TONES[booking.status] || "muted"}`}>{booking.status.replaceAll("_", " ")}</span>
                  </p>
                </div>
                <div className="dashboard-actions">
                  <Link to={`/bookings/${encodeURIComponent(booking.id)}`}>View details</Link>
                  {booking.status === "awaiting_payment" && booking.payment && (
                    <Link className="hostels-button" to={`/payments/${encodeURIComponent(booking.payment.id)}`}>Pay with M-Pesa</Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <TransactionsPanel onChange={reload} />
    </main>
  );
}
