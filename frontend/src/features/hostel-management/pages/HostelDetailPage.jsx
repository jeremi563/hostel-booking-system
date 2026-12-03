import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getHostel } from "../services/hostelApi.js";

export default function HostelDetailPage({ hostelId }) {
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHostel() {
      try {
        const result = await getHostel(hostelId, {
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setRequest({ hostelId, status: "success", hostel: result });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRequest({ hostelId, status: "error", hostel: null });
        }
      }
    }

    loadHostel();

    return () => {
      controller.abort();
    };
  }, [hostelId]);

  const currentRequest =
    request?.hostelId === hostelId ? request : { status: "loading" };

  if (currentRequest.status === "loading") {
    return (
      <main className="hostels-page">
        <p className="hostels-state" role="status" aria-live="polite">
          <span className="hostels-state__spinner" aria-hidden="true" />
          Loading hostel details…
        </p>
      </main>
    );
  }

  if (currentRequest.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-state hostels-state--error" role="alert">
          <h1>Hostel details unavailable</h1>
          <p>
            We couldn’t load this hostel. It may no longer be available, or
            there may be a temporary connection problem.
          </p>
          <Link className="hostels-button" to="/hostels">
            Back to hostels
          </Link>
        </section>
      </main>
    );
  }

  const { hostel } = currentRequest;
  const imageUrl = hostel.image_urls?.[0];

  return (
    <main className="hostels-page hostel-detail">
      <Link className="hostel-detail__back" to="/hostels">
        ← All hostels
      </Link>
      {imageUrl && (
        <img
          className="hostel-detail__image"
          src={imageUrl}
          alt={hostel.name}
        />
      )}
      <p className="hostels-page__eyebrow">{hostel.address}</p>
      <h1>{hostel.name}</h1>
      <p className="hostel-detail__description">{hostel.description}</p>
      <Link
        className="hostels-button"
        to={`/hostels/${encodeURIComponent(hostel.id)}/rooms`}
      >
        View rooms
      </Link>
    </main>
  );
}