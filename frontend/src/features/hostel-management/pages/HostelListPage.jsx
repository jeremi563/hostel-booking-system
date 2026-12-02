import { useEffect, useState } from "react";
import HostelCard from "../components/HostelCard.jsx";
import { getHostels } from "../services/hostelApi.js";

const PAGE_SIZE = 20;

export default function HostelListPage() {
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHostels() {
      try {
        const result = await getHostels({
          page,
          pageSize: PAGE_SIZE,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setRequest({ page, reloadKey, status: "success", listing: result });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRequest({ page, reloadKey, status: "error" });
        }
      }
    }

    loadHostels();

    return () => {
      controller.abort();
    };
  }, [page, reloadKey]);

  const currentRequest =
    request?.page === page && request?.reloadKey === reloadKey
      ? request
      : { status: "loading" };

  if (currentRequest.status === "loading") {
    return (
      <main className="hostels-page">
        <section className="hostels-page__intro">
          <p className="hostels-page__eyebrow">Find your place on campus</p>
          <h1>Explore hostels</h1>
          <p>Browse available hostel listings and find the right place to stay.</p>
        </section>
        <p className="hostels-state" role="status" aria-live="polite">
          <span className="hostels-state__spinner" aria-hidden="true" />
          Loading hostels…
        </p>
      </main>
    );
  }

  if (currentRequest.status === "error") {
    return (
      <main className="hostels-page">
        <section className="hostels-page__intro">
          <p className="hostels-page__eyebrow">Find your place on campus</p>
          <h1>Explore hostels</h1>
          <p>Browse available hostel listings and find the right place to stay.</p>
        </section>
        <div className="hostels-state hostels-state--error" role="alert">
          <p>
            We couldn’t load hostel information. Please try again in a moment.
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

  const { hostels, meta, rateLoadFailed } = currentRequest.listing;
  const totalPages = Math.ceil(meta.total / meta.page_size);

  return (
    <main className="hostels-page">
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Find your place on campus</p>
        <h1>Explore hostels</h1>
        <p>Browse available hostel listings and find the right place to stay.</p>
      </section>

      {rateLoadFailed && (
        <p className="hostels-notice" role="status">
          Some room prices couldn’t be loaded. Those prices are marked on their
          listings.
        </p>
      )}

      {hostels.length === 0 ? (
        <section className="hostels-state hostels-state--empty">
          <h2>No hostels available yet</h2>
          <p>Please check back later for new listings.</p>
        </section>
      ) : (
        <>
          <section className="hostels-grid" aria-label="Hostel listings">
            {hostels.map((hostel) => (
              <HostelCard key={hostel.id} hostel={hostel} />
            ))}
          </section>

          {totalPages > 1 && (
            <nav className="hostels-pagination" aria-label="Hostel pages">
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