import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import HostelCard from "../components/HostelCard.jsx";
import HostelFilters from "../components/HostelFilters.jsx";
import { getHostels } from "../services/hostelApi.js";

const PAGE_SIZE = 20;

export default function HostelListPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialSearch = searchParams.get("q") || "";
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(initialSearch);
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [reloadKey, setReloadKey] = useState(0);
  const [request, setRequest] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHostels() {
      try {
        const result = await getHostels({
          page,
          pageSize: PAGE_SIZE,
          q: searchTerm,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setRequest({
            page,
            reloadKey,
            searchTerm,
            status: "success",
            listing: result,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRequest({ page, reloadKey, searchTerm, status: "error" });
        }
      }
    }

    loadHostels();

    return () => {
      controller.abort();
    };
  }, [page, reloadKey, searchTerm]);

  const currentRequest =
    request?.page === page &&
    request?.reloadKey === reloadKey &&
    request?.searchTerm === searchTerm
      ? request
      : { status: "loading" };

  function submitSearch() {
    setSearchTerm(searchInput.trim());
    setPage(1);
    const params = new URLSearchParams();
    if (searchInput.trim()) params.set("q", searchInput.trim());
    setSearchParams(params);
  }

  function clearSearch() {
    setSearchInput("");
    setSearchTerm("");
    setPage(1);
    setSearchParams({});
  }

  const intro = (
    <section className="hostels-page__intro">
      <p className="hostels-page__eyebrow">Find your place on campus</p>
      <h1>Explore hostels</h1>
      <p>Browse available hostel listings and find the right place to stay.</p>
    </section>
  );

  const filters = (
    <HostelFilters
      searchTerm={searchInput}
      onSearchTermChange={setSearchInput}
      onSubmit={submitSearch}
      onClear={clearSearch}
      isSearchActive={Boolean(searchTerm)}
    />
  );

  if (currentRequest.status === "loading") {
    return (
      <main className="hostels-page">
        {intro}
        {filters}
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
        {intro}
        {filters}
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
      {intro}
      {filters}

      {rateLoadFailed && (
        <p className="hostels-notice" role="status">
          Some room prices couldn’t be loaded. Those prices are marked on their
          listings.
        </p>
      )}

      {hostels.length === 0 ? (
        <section className="hostels-state hostels-state--empty">
          <h2>
            {searchTerm
              ? "No matching hostels found"
              : "No hostels available yet"}
          </h2>
          <p>
            {searchTerm
              ? "Try a different search term or clear your search."
              : "Please check back later for new listings."}
          </p>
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