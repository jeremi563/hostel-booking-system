import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getBookings } from "../api/bookingApi.js";
import { getMyTransactions } from "../api/paymentApi.js";
import { useAuth } from "../auth/AuthContext.jsx";

function formatAmount(amount, currency = "KES") {
  return `${currency} ${amount}`;
}

export default function DashboardPage() {
  const { user } = useAuth();
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    async function loadDashboard() {
      try {
        const [bookings, transactions] = await Promise.all([
          getBookings({ pageSize: 50, signal: controller.signal }),
          getMyTransactions({ pageSize: 50, signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) {
          setState({
            status: "success",
            bookings: bookings.data,
            transactions: transactions.data,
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
                  <p>{formatAmount(booking.total_amount, booking.currency)} · {booking.status.replaceAll("_", " ")}</p>
                </div>
                <Link to={`/bookings/${encodeURIComponent(booking.id)}`}>View details →</Link>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-section">
        <h2>Payment history</h2>
        {state.transactions.length === 0 ? (
          <p className="dashboard-empty">No payment attempts yet.</p>
        ) : (
          <div className="dashboard-list">
            {state.transactions.map((transaction) => (
              <article className="dashboard-row" key={transaction.id}>
                <div>
                  <h3>{formatAmount(transaction.amount)} · {transaction.status.replaceAll("_", " ")}</h3>
                  <p>{transaction.created_at ? new Date(transaction.created_at).toLocaleString() : "Date unavailable"}</p>
                  <p>{transaction.mpesa_receipt_number || "No confirmed receipt"} · {transaction.phone_number}</p>
                </div>
                <Link to={`/bookings/${encodeURIComponent(transaction.booking_id)}`}>View booking →</Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
