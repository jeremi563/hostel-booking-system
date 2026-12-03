import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { getDashboardPath, getRouteAccess } from "./access.js";
import { useAuth } from "./AuthContext.jsx";

export default function ProtectedRoute({ children, roles }) {
  const location = useLocation();
  const { status, user, error, refresh } = useAuth();
  const access = getRouteAccess(status, user, roles);
  const [refreshing, setRefreshing] = useState(false);

  if (access === "loading") {
    return (
      <main className="hostels-page">
        <p className="hostels-state" role="status" aria-live="polite">
          Checking your CampusStay session…
        </p>
      </main>
    );
  }

  if (access === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Session unavailable</h1>
          <p>{error?.message || "We could not verify your session."}</p>
          <button
            className="hostels-button"
            type="button"
            disabled={refreshing}
            onClick={async () => {
              setRefreshing(true);
              await refresh();
              setRefreshing(false);
            }}
          >
            {refreshing ? "Checking…" : "Try again"}
          </button>
        </section>
      </main>
    );
  }

  if (access === "anonymous") {
    return (
      <Navigate
        to="/login"
        replace
        state={{ from: location }}
      />
    );
  }

  if (access === "forbidden") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Access denied</h1>
          <p>Your account does not have permission to view this page.</p>
          <Link className="hostels-button" to={getDashboardPath(user)}>
            Return to your dashboard
          </Link>
        </section>
      </main>
    );
  }

  return children;
}
