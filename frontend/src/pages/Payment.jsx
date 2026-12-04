import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ApiError } from "../api/apiClient.js";
import { useAuth } from "../auth/AuthContext.jsx";
import { describeTransaction } from "../api/transactionStatus.js";
import {
  checkPaymentAttempt,
  getMyTransactions,
  getPayment,
  getPaymentAttempt,
  initiateStkPush,
} from "../api/paymentApi.js";
import {
  getOutcomeMessage,
  isKenyanPhone,
  paymentIsTerminal,
} from "../api/paymentState.js";

const MAX_STATUS_POLLS = 12;
const POLL_DELAY_MS = 5_000;

async function fetchPaymentStatus(paymentId, attemptId, signal) {
  const payment = await getPayment(paymentId, { signal });
  let resolvedAttemptId = attemptId;
  if (!resolvedAttemptId && payment.status === "processing") {
    const transactions = await getMyTransactions({ pageSize: 50, signal });
    resolvedAttemptId = transactions.data.find(
      (transaction) => transaction.payment_id === paymentId,
    )?.id;
  }
  const attempt = resolvedAttemptId
    ? await getPaymentAttempt(paymentId, resolvedAttemptId, { signal })
    : null;
  return { payment, attempt };
}

export default function Payment() {
  const { paymentId } = useParams();
  const [payment, setPayment] = useState(null);
  const [attempt, setAttempt] = useState(null);
  const { user } = useAuth();
  const [phone, setPhone] = useState(user?.phone_number || "");
  const [requestState, setRequestState] = useState("loading");
  const [requestError, setRequestError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [polling, setPolling] = useState(false);
  const [pollCount, setPollCount] = useState(0);

  const refreshStatus = useCallback(async (signal) => {
    const current = await fetchPaymentStatus(paymentId, attempt?.id, signal);
    setPayment(current.payment);
    setAttempt(current.attempt);
    setRequestState("ready");
    setRequestError("");
    return current;
  }, [paymentId, attempt?.id]);

  useEffect(() => {
    const controller = new AbortController();
    async function loadStatus() {
      try {
        const current = await fetchPaymentStatus(paymentId, null, controller.signal);
        if (!controller.signal.aborted) {
          setPayment(current.payment);
          setAttempt(current.attempt);
          setRequestState("ready");
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          setRequestError(error.message);
          setRequestState("error");
        }
      }
    }
    loadStatus();
    return () => controller.abort();
  }, [paymentId]);

  useEffect(() => {
    if (!polling || pollCount >= MAX_STATUS_POLLS || paymentIsTerminal(payment, attempt)) {
      return undefined;
    }

    const timer = setTimeout(async () => {
      try {
        const latest = await fetchPaymentStatus(paymentId, attempt?.id);
        setPayment(latest.payment);
        setAttempt(latest.attempt);
        setRequestError("");
        if (paymentIsTerminal(latest.payment, latest.attempt)) {
          setPolling(false);
        } else {
          const nextCount = pollCount + 1;
          setPollCount(nextCount);
          if (nextCount >= MAX_STATUS_POLLS) setPolling(false);
        }
      } catch (error) {
        setRequestError(error.message);
        const nextCount = pollCount + 1;
        setPollCount(nextCount);
        if (nextCount >= MAX_STATUS_POLLS) setPolling(false);
      }
    }, POLL_DELAY_MS);

    return () => clearTimeout(timer);
  }, [polling, pollCount, payment, attempt, paymentId]);

  async function handleInitiate(event) {
    event.preventDefault();
    setRequestError("");
    if (!isKenyanPhone(phone)) {
      setRequestError("Enter a valid Kenyan mobile number, such as 0712345678 or +254712345678.");
      return;
    }
    setSubmitting(true);
    try {
      const result = await initiateStkPush(
        paymentId,
        phone,
        // randomUUID is missing on plain-http LAN addresses.
        globalThis.crypto.randomUUID?.() ??
          `pay-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`,
      );
      const currentAttempt = {
        id: result.attempt_id,
        status: result.status,
        reconciliation_required: result.reconciliation_required,
      };
      setAttempt(currentAttempt);
      setPayment((current) => ({ ...current, status: "processing" }));
      setRequestError("");
      setPolling(true);
      setPollCount(0);
      try {
        const latest = await fetchPaymentStatus(paymentId, result.attempt_id);
        setPayment(latest.payment);
        setAttempt(latest.attempt || currentAttempt);
        if (paymentIsTerminal(latest.payment, latest.attempt || currentAttempt)) {
          setPolling(false);
        }
      } catch {
        setRequestError(
          "The STK Push request was recorded, but its latest status could not be loaded. Do not initiate another payment; refresh status later.",
        );
      }
    } catch (error) {
      const message =
        error instanceof ApiError && error.status === 409
          ? `${error.message} Refresh the booking/payment status before trying again.`
          : error.message;
      if (!(error instanceof ApiError) || ![400, 401, 403, 404].includes(error.status)) {
        setPayment((current) => ({ ...current, status: "processing" }));
        setAttempt({
          status: "unknown",
          reconciliation_required: true,
        });
      }
      try {
        await refreshStatus();
      } catch {
        // Keep the initiation error visible; status can be refreshed manually.
      }
      setRequestError(message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRefresh() {
    setRequestError("");
    try {
      if (attempt?.id && ["pending", "unknown"].includes(attempt.status)) {
        // Ask M-Pesa directly in case the callback has not arrived.
        await checkPaymentAttempt(paymentId, attempt.id).catch(() => {
          setRequestError("M-Pesa could not confirm the status yet. Try again shortly.");
        });
      }
      const latest = await fetchPaymentStatus(paymentId, attempt?.id);
      setPayment(latest.payment);
      setAttempt(latest.attempt);
      if (!paymentIsTerminal(latest.payment, latest.attempt)) {
        setPolling(true);
        setPollCount(0);
      } else {
        setPolling(false);
      }
    } catch (error) {
      setRequestError(error.message);
    }
  }

  if (requestState === "loading") {
    return <main className="hostels-page"><p className="hostels-state" role="status">Loading payment details…</p></main>;
  }
  if (requestState === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Payment details unavailable</h1>
          <p>{requestError}</p>
          <Link className="hostels-button" to="/dashboard">Back to dashboard</Link>
        </section>
      </main>
    );
  }

  const canInitiate =
    payment &&
    payment.booking_status === "awaiting_payment" &&
    ["pending", "failed"].includes(payment.status) &&
    !["pending", "unknown"].includes(attempt?.status);

  return (
    <main className="hostels-page payment-page">
      <Link className="hostel-detail__back" to={`/bookings/${encodeURIComponent(payment.booking_id)}`}>
        ← Booking details
      </Link>
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Secure M-Pesa payment</p>
        <h1>Complete your reservation</h1>
        <p>Pay the amount calculated by CampusStay. An STK prompt is not payment confirmation.</p>
      </section>

      <section className="payment-integration-card">
        <dl className="booking-detail__facts">
          <div><dt>Amount due</dt><dd>{payment.currency} {payment.amount}</dd></div>
          <div><dt>Booking</dt><dd>{payment.booking_id.slice(0, 8)}</dd></div>
          <div><dt>Payment status</dt><dd>{payment.status.replaceAll("_", " ")}</dd></div>
          <div><dt>Booking status</dt><dd>{payment.booking_status.replaceAll("_", " ")}</dd></div>
          {attempt && (
            <div><dt>Latest attempt</dt><dd><span className={`badge badge--${describeTransaction(attempt).tone}`}>{describeTransaction(attempt).label}</span></dd></div>
          )}
        </dl>

        {getOutcomeMessage(payment, attempt) && (
          <p
            className={`form-message${payment.status === "succeeded" && payment.booking_status === "confirmed" ? " form-message--success" : ""}`}
            role="status"
          >
            {getOutcomeMessage(payment, attempt)}
          </p>
        )}
        {requestError && <p className="form-message form-message--error" role="alert">{requestError}</p>}

        {canInitiate && (
          <form onSubmit={handleInitiate} className="payment-form">
            <label htmlFor="mpesa-phone">Kenyan M-Pesa phone number</label>
            <input
              id="mpesa-phone"
              type="tel"
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="0712345678 or +254712345678"
              required
            />
            <button type="submit" className="hostels-button" disabled={submitting}>
              {submitting ? "Requesting STK Push…" : attempt?.status === "failed" ? "Start another payment attempt" : "Send M-Pesa prompt"}
            </button>
          </form>
        )}

        <div className="payment-status-actions">
          <button type="button" className="hostels-button hostels-button--secondary" onClick={handleRefresh}>
            Refresh payment status
          </button>
          {polling && pollCount < MAX_STATUS_POLLS && !paymentIsTerminal(payment, attempt) && <span role="status">Checking status ({pollCount + 1}/{MAX_STATUS_POLLS})…</span>}
          {!polling && attempt && !paymentIsTerminal(payment, attempt) && pollCount >= MAX_STATUS_POLLS && (
            <span role="status">Automatic checks stopped. Refresh later; do not initiate another uncertain payment.</span>
          )}
        </div>
      </section>
    </main>
  );
}
