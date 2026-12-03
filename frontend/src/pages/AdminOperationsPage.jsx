import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { expireBooking, getAdminBookings } from "../api/bookingApi.js";
import {
  getAdminTransactionSummary,
  getAdminTransactions,
  getPaymentReconciliationQueue,
  reconcilePaymentAttempt,
} from "../api/paymentApi.js";

export default function AdminOperationsPage() {
  const [reloadKey, setReloadKey] = useState(0);
  const [state, setState] = useState({ status: "loading" });
  const [busyId, setBusyId] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    async function loadOperations() {
      try {
        const [bookings, transactions, reconciliation, summary] = await Promise.all([
          getAdminBookings({ pageSize: 50, signal: controller.signal }),
          getAdminTransactions({ pageSize: 50, signal: controller.signal }),
          getPaymentReconciliationQueue({ signal: controller.signal }),
          getAdminTransactionSummary({ signal: controller.signal }),
        ]);
        if (!controller.signal.aborted) {
          setState({
            status: "success",
            bookings: bookings.data,
            transactions: transactions.data,
            reconciliation,
            summary,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted) setState({ status: "error", error });
      }
    }
    loadOperations();
    return () => controller.abort();
  }, [reloadKey]);

  async function handleExpire(booking) {
    setBusyId(booking.id);
    setNotice("");
    try {
      await expireBooking(booking.id);
      setNotice(`Booking ${booking.id.slice(0, 8)} was expired.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setNotice(error.status === 409
        ? "This booking is not currently eligible for expiry."
        : error.message);
    } finally {
      setBusyId("");
    }
  }

  async function handleReconcile(attempt) {
    setBusyId(attempt.attempt_id);
    setNotice("");
    try {
      const result = await reconcilePaymentAttempt(attempt.attempt_id);
      setNotice(`Reconciliation result: ${result.outcome || "recorded"}.`);
      setReloadKey((key) => key + 1);
    } catch (error) {
      setNotice(error.message);
    } finally {
      setBusyId("");
    }
  }

  if (state.status === "loading") {
    return <main className="hostels-page"><p className="hostels-state" role="status">Loading administration data…</p></main>;
  }
  if (state.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Administration data unavailable</h1>
          <p>{state.error.message}</p>
          <button className="hostels-button" type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
        </section>
      </main>
    );
  }

  return (
    <main className="hostels-page admin-operations">
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Administrator</p>
        <h1>Operations dashboard</h1>
        <p>Review reservations, transactions, and payments requiring reconciliation.</p>
      </section>
      <nav className="admin-management-nav" aria-label="Administrator pages">
        <Link to="/admin">Operations</Link>
        <Link to="/admin/hostels">Manage hostels</Link>
        <Link to="/admin/rooms">Manage rooms</Link>
      </nav>
      {notice && <p className="form-message" role="status">{notice}</p>}

      <section className="dashboard-section">
        <h2>Transaction summary</h2>
        <p>
          {state.summary.currency || "KES"} · Succeeded: {state.summary.amounts?.succeeded || "0.00"} ·
          {` ${state.summary.counts?.succeeded || 0} successful transactions`}
        </p>
      </section>

      <section className="dashboard-section">
        <h2>Bookings</h2>
        {state.bookings.length === 0 ? (
          <p className="dashboard-empty">No bookings found.</p>
        ) : (
          <div className="dashboard-list">
            {state.bookings.map((booking) => (
              <article className="dashboard-row" key={booking.id}>
                <div>
                  <h3>{booking.check_in} → {booking.check_out} · {booking.status.replaceAll("_", " ")}</h3>
                  <p>{booking.currency} {booking.total_amount} · {booking.payment_status || "payment unknown"}</p>
                  <p>Student {booking.user_id?.slice(0, 8) || "—"} · Room {booking.room_id.slice(0, 8)}</p>
                </div>
                <div className="dashboard-actions">
                  <Link to={`/bookings/${encodeURIComponent(booking.id)}`}>Details</Link>
                  {booking.status === "awaiting_payment" && (
                    <button className="hostels-button hostels-button--secondary" type="button" disabled={busyId === booking.id} onClick={() => handleExpire(booking)}>
                      {busyId === booking.id ? "Checking…" : "Expire eligible"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-section">
        <h2>Payment reconciliation</h2>
        {state.reconciliation.length === 0 ? (
          <p className="dashboard-empty">No payments currently require reconciliation.</p>
        ) : (
          <div className="dashboard-list">
            {state.reconciliation.map((attempt) => (
              <article className="dashboard-row" key={attempt.attempt_id}>
                <div>
                  <h3>Attempt {attempt.attempt_id.slice(0, 8)} · {attempt.attempt_status}</h3>
                  <p>{attempt.amount} KES · payment {attempt.payment_status} · booking {attempt.booking_status}</p>
                  <p>Checkout: {attempt.checkout_request_id || "Unavailable; manual provider review required"}</p>
                </div>
                <button className="hostels-button" type="button" disabled={busyId === attempt.attempt_id || !attempt.checkout_request_id} onClick={() => handleReconcile(attempt)}>
                  {busyId === attempt.attempt_id ? "Reconciling…" : "Reconcile"}
                </button>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className="dashboard-section">
        <h2>Recent transactions</h2>
        {state.transactions.length === 0 ? (
          <p className="dashboard-empty">No transactions found.</p>
        ) : (
          <div className="dashboard-list">
            {state.transactions.map((transaction) => (
              <article className="dashboard-row" key={transaction.id}>
                <div>
                  <h3>{transaction.amount} KES · {transaction.status}</h3>
                  <p>{transaction.created_at ? new Date(transaction.created_at).toLocaleString() : "Date unavailable"} · {transaction.phone_number}</p>
                  <p>Receipt: {transaction.mpesa_receipt_number || "Not confirmed"}</p>
                </div>
                <Link to={`/bookings/${encodeURIComponent(transaction.booking_id)}`}>Booking →</Link>
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
