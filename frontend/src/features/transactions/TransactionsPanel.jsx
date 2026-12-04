import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAdminTransactions, getMyTransactions } from "../../api/paymentApi.js";
import { describeTransaction, STATUS_FILTERS } from "../../api/transactionStatus.js";

const PAGE_SIZE = 10;
const REFRESH_MS = 15_000;

export default function TransactionsPanel({ admin = false, onChange }) {
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [tick, setTick] = useState(0);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const fetcher = admin ? getAdminTransactions : getMyTransactions;
    fetcher({ status, page, pageSize: PAGE_SIZE, signal: controller.signal })
      .then((listing) => {
        if (controller.signal.aborted) return;
        setResult({ ...listing, status, page });
        setError("");
      })
      .catch((requestError) => {
        if (!controller.signal.aborted) setError(requestError.message);
      });
    return () => controller.abort();
  }, [admin, status, page, tick]);

  // Keep states current while the dashboard stays open.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      setTick((value) => value + 1);
      onChange?.();
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [onChange]);

  const current = result?.status === status && result.page === page ? result : null;
  const totalPages = current ? Math.max(1, Math.ceil(current.meta.total / PAGE_SIZE)) : 1;

  return (
    <section className="dashboard-section">
      <div className="dashboard-section__heading">
        <h2>{admin ? "M-Pesa transactions" : "Payment history"}</h2>
        <button
          className="hostels-button hostels-button--secondary"
          type="button"
          onClick={() => { setTick((value) => value + 1); onChange?.(); }}
        >
          Refresh
        </button>
      </div>

      <div className="filter-chips" role="group" aria-label="Filter by payment state">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.label}
            type="button"
            className="filter-chip"
            aria-pressed={status === filter.value}
            onClick={() => { setStatus(filter.value); setPage(1); }}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {error && <p className="form-message form-message--error" role="alert">{error}</p>}
      {!current ? (
        !error && <p className="dashboard-empty" role="status">Loading transactions…</p>
      ) : current.data.length === 0 ? (
        <p className="dashboard-empty">No transactions to show.</p>
      ) : (
        <table className="tx-table">
          <thead>
            <tr>
              <th>Date</th>
              {admin && <th>Student</th>}
              <th>Room</th>
              <th>Phone</th>
              <th>Amount</th>
              <th>Receipt</th>
              <th>State</th>
              <th><span className="visually-hidden">Booking</span></th>
            </tr>
          </thead>
          <tbody>
            {current.data.map((transaction) => {
              const state = describeTransaction(transaction);
              return (
                <tr key={transaction.id}>
                  <td data-label="Date">{new Date(transaction.created_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" })}</td>
                  {admin && <td data-label="Student">{transaction.student_name || "—"}</td>}
                  <td data-label="Room">{transaction.room_label || "—"}</td>
                  <td data-label="Phone">{transaction.phone_number}</td>
                  <td data-label="Amount">KES {transaction.amount}</td>
                  <td data-label="Receipt">{transaction.mpesa_receipt_number || "—"}</td>
                  <td data-label="State"><span className={`badge badge--${state.tone}`}>{state.label}</span></td>
                  <td data-label="Booking"><Link to={`/bookings/${encodeURIComponent(transaction.booking_id)}`}>View</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {current && totalPages > 1 && (
        <nav className="hostels-pagination" aria-label="Transaction pages">
          <button className="hostels-button hostels-button--secondary" type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {totalPages}</span>
          <button className="hostels-button hostels-button--secondary" type="button" disabled={page >= totalPages} onClick={() => setPage(page + 1)}>Next</button>
        </nav>
      )}
    </section>
  );
}
