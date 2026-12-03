import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  createRoom,
  deactivateRoom,
  getAdminHostels,
  getAdminRooms,
  updateRoom,
} from "../services/hostelApi.js";

const PAGE_SIZE = 20;
const EMPTY_DRAFT = {
  room_number: "",
  description: "",
  nightly_rate: "",
  capacity: "",
  is_active: true,
};

function getErrorMessage(error) {
  let guidance = "";
  if (error.status === 401) {
    guidance =
      "Your session has expired or you are not signed in. Sign in, then try again.";
  } else if (error.status === 403) {
    guidance =
      "Your account does not have administrator permission for this action.";
  } else if (error.status === 404) {
    guidance =
      "The hostel or room could not be found. Refresh the list and try again.";
  } else if (error.status === 409) {
    guidance =
      "This action conflicts with the current room or booking records.";
  }

  const serverMessage = error.code
    ? `${error.code}: ${error.message}`
    : error.message;
  const details = (error.details || [])
    .map(({ field, issue }) =>
      field && issue ? `${field}: ${issue}` : issue || field,
    )
    .filter(Boolean)
    .join("; ");
  const requestId = error.requestId ? `Request ID: ${error.requestId}` : "";

  return [
    guidance,
    serverMessage || "The request could not be completed. Please try again.",
    details,
    requestId,
  ]
    .filter(Boolean)
    .join(" ");
}

function mapServerField(field) {
  return field === "room_number" ||
    field === "description" ||
    field === "nightly_rate" ||
    field === "capacity"
    ? field
    : null;
}

function getServerFieldErrors(error) {
  return (error.details || []).reduce((fieldErrors, detail) => {
    const field = mapServerField(detail.field);
    if (field && detail.issue) {
      fieldErrors[field] = detail.issue;
    }
    return fieldErrors;
  }, {});
}

function validateDraft(draft) {
  const errors = {};
  const roomNumber = draft.room_number.trim();
  const description = draft.description.trim();
  const nightlyRate = draft.nightly_rate.trim();
  const capacityText = draft.capacity.trim();

  if (!roomNumber) {
    errors.room_number = "Room number is required.";
  }
  if (
    !/^\d+(?:\.\d+)?$/.test(nightlyRate) ||
    !Number.isFinite(Number(nightlyRate)) ||
    Number(nightlyRate) <= 0
  ) {
    errors.nightly_rate = "Enter a positive decimal rate.";
  }
  if (
    !/^\d+$/.test(capacityText) ||
    !Number.isSafeInteger(Number(capacityText)) ||
    Number(capacityText) <= 0
  ) {
    errors.capacity = "Enter a positive whole-number capacity.";
  }

  return {
    errors,
    values: {
      room_number: roomNumber,
      description,
      nightly_rate: nightlyRate,
      capacity: Number(capacityText),
    },
  };
}

export default function AdminRoomsPage() {
  const [hostelReloadKey, setHostelReloadKey] = useState(0);
  const [hostelRequest, setHostelRequest] = useState(null);
  const [selectedHostelId, setSelectedHostelId] = useState("");
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [roomRequest, setRoomRequest] = useState(null);
  const [draft, setDraft] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [deactivatingId, setDeactivatingId] = useState(null);

  useEffect(() => {
    const controller = new AbortController();

    async function loadHostels() {
      try {
        const allHostels = [];
        let currentPage = 1;
        let total = 0;

        do {
          const listing = await getAdminHostels({
            page: currentPage,
            pageSize: 100,
            signal: controller.signal,
          });
          allHostels.push(...listing.hostels);
          total = listing.meta.total;
          if (listing.hostels.length === 0 && allHostels.length < total) {
            throw new Error(
              "The hostel list did not return results for the reported total.",
            );
          }
          currentPage += 1;
        } while (!controller.signal.aborted && allHostels.length < total);

        if (!controller.signal.aborted) {
          setHostelRequest({
            hostelReloadKey,
            status: "success",
            hostels: allHostels,
          });
          setSelectedHostelId((currentHostelId) => {
            if (
              currentHostelId &&
              allHostels.some((hostel) => hostel.id === currentHostelId)
            ) {
              return currentHostelId;
            }
            return allHostels[0]?.id || "";
          });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setHostelRequest({ hostelReloadKey, status: "error", error });
        }
      }
    }

    loadHostels();
    return () => controller.abort();
  }, [hostelReloadKey]);

  useEffect(() => {
    const controller = new AbortController();

    async function loadRooms() {
      if (!selectedHostelId) {
        setRoomRequest({
          hostelId: selectedHostelId,
          page,
          reloadKey,
          status: "empty",
        });
        return;
      }

      try {
        const listing = await getAdminRooms(selectedHostelId, {
          page,
          pageSize: PAGE_SIZE,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setRoomRequest({
            hostelId: selectedHostelId,
            page,
            reloadKey,
            status: "success",
            listing,
          });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRoomRequest({
            hostelId: selectedHostelId,
            page,
            reloadKey,
            status: "error",
            error,
          });
        }
      }
    }

    loadRooms();
    return () => controller.abort();
  }, [selectedHostelId, page, reloadKey]);

  const currentHostelRequest =
    hostelRequest?.hostelReloadKey === hostelReloadKey
      ? hostelRequest
      : { status: "loading" };
  const currentRoomRequest =
    roomRequest?.hostelId === selectedHostelId &&
    roomRequest?.page === page &&
    roomRequest?.reloadKey === reloadKey
      ? roomRequest
      : { status: "loading" };
  const hostels =
    currentHostelRequest.status === "success"
      ? currentHostelRequest.hostels
      : [];
  const selectedHostel = hostels.find((hostel) => hostel.id === selectedHostelId);
  const rooms =
    currentRoomRequest.status === "success"
      ? currentRoomRequest.listing.rooms
      : [];
  const meta =
    currentRoomRequest.status === "success"
      ? currentRoomRequest.listing.meta
      : null;
  const totalPages = meta ? Math.ceil(meta.total / meta.page_size) : 0;

  function startCreate() {
    if (!selectedHostelId) {
      return;
    }
    setDraft({ ...EMPTY_DRAFT });
    setFieldErrors({});
    setFormError("");
    setNotice("");
  }

  function startEdit(room) {
    setDraft({
      id: room.id,
      room_number: room.room_number,
      description: room.description,
      nightly_rate: room.nightly_rate,
      capacity: String(room.capacity),
      is_active: room.is_active,
    });
    setFieldErrors({});
    setFormError("");
    setNotice("");
  }

  function updateDraft(field, value) {
    setDraft((currentDraft) => ({ ...currentDraft, [field]: value }));
    setFieldErrors((currentErrors) => {
      const nextErrors = { ...currentErrors };
      delete nextErrors[field];
      return nextErrors;
    });
    setFormError("");
  }

  function closeForm() {
    setDraft(null);
    setFieldErrors({});
    setFormError("");
  }

  async function submitForm(event) {
    event.preventDefault();
    const { errors, values } = validateDraft(draft);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      return;
    }

    if (draft.id && draft.is_active === false) {
      const confirmed = window.confirm(
        "Save this room as inactive? It will no longer appear in public room listings.",
      );
      if (!confirmed) {
        return;
      }
    }

    setSaving(true);
    setFieldErrors({});
    setFormError("");

    try {
      if (draft.id) {
        await updateRoom(draft.id, {
          ...values,
          is_active: draft.is_active,
        });
        setNotice("Room changes saved.");
      } else {
        await createRoom(selectedHostelId, values);
        setNotice("Room created.");
        setPage(1);
      }
      setDraft(null);
      setReloadKey((currentKey) => currentKey + 1);
    } catch (error) {
      setFieldErrors(getServerFieldErrors(error));
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(room) {
    const confirmed = window.confirm(
      `Deactivate room ${room.room_number}? It will be removed from public room listings. Existing history will be retained.`,
    );
    if (!confirmed) {
      return;
    }

    setDeactivatingId(room.id);
    setFormError("");
    setNotice("");
    try {
      await deactivateRoom(room.id);
      setNotice(`Room ${room.room_number} was deactivated.`);
      setReloadKey((currentKey) => currentKey + 1);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setDeactivatingId(null);
    }
  }

  async function handleReactivate(room) {
    setDeactivatingId(room.id);
    setFormError("");
    setNotice("");
    try {
      await updateRoom(room.id, { is_active: true });
      setNotice(`Room ${room.room_number} was reactivated.`);
      setReloadKey((currentKey) => currentKey + 1);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setDeactivatingId(null);
    }
  }

  return (
    <main className="hostels-page admin-rooms">
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Administrator</p>
        <h1>Manage rooms</h1>
        <p>Create, update, and deactivate rooms for an active hostel.</p>
      </section>

      <nav className="admin-management-nav" aria-label="Administrator pages">
        <Link to="/admin/hostels">Manage hostels</Link>
        <Link to="/admin/rooms" aria-current="page">
          Manage rooms
        </Link>
      </nav>

      {notice && (
        <p className="admin-hostels__notice" role="status">
          {notice}
        </p>
      )}
      {formError && !draft && (
        <p className="admin-hostels__error" role="alert">
          {formError}
        </p>
      )}

      {currentHostelRequest.status === "loading" ? (
        <p className="hostels-state" role="status" aria-live="polite">
          <span className="hostels-state__spinner" aria-hidden="true" />
          Loading hostels…
        </p>
      ) : currentHostelRequest.status === "error" ? (
        <section className="hostels-state hostels-state--error" role="alert">
          <h2>Hostel choices unavailable</h2>
          <p>{getErrorMessage(currentHostelRequest.error)}</p>
          <button
            className="hostels-button"
            type="button"
            onClick={() => setHostelReloadKey((key) => key + 1)}
          >
            Try again
          </button>
        </section>
      ) : hostels.length === 0 ? (
        <section className="hostels-state hostels-state--empty">
          <h2>No active hostels found</h2>
          <p>Create or activate a hostel before managing its rooms.</p>
          <Link className="hostels-button" to="/admin/hostels">
            Manage hostels
          </Link>
        </section>
      ) : (
        <>
          <div className="admin-rooms__hostel-select">
            <label htmlFor="admin-room-hostel">Parent hostel</label>
            <select
              id="admin-room-hostel"
              value={selectedHostelId}
              onChange={(event) => {
                setSelectedHostelId(event.target.value);
                setPage(1);
                setDraft(null);
                setFormError("");
                setNotice("");
              }}
            >
              {hostels.map((hostel) => (
                <option key={hostel.id} value={hostel.id}>
                  {hostel.name}
                </option>
              ))}
            </select>
          </div>

          <div className="admin-hostels__toolbar">
            <h2>Rooms</h2>
            <button
              className="hostels-button"
              type="button"
              onClick={startCreate}
              disabled={
                currentRoomRequest.status === "loading" ||
                selectedHostel?.is_active !== true
              }
            >
              Create room
            </button>
          </div>

          {draft && (
            <form className="admin-hostel-form" onSubmit={submitForm} noValidate>
              <h2>{draft.id ? "Edit room" : "Create room"}</h2>
              {formError && (
                <p className="admin-hostels__error" role="alert">
                  {formError}
                </p>
              )}
              <div className="admin-hostel-form__field">
                <label htmlFor="admin-room-number">Room number</label>
                <input
                  id="admin-room-number"
                  name="room_number"
                  value={draft.room_number}
                  onChange={(event) =>
                    updateDraft("room_number", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.room_number)}
                  aria-describedby={
                    fieldErrors.room_number
                      ? "admin-room-number-error"
                      : undefined
                  }
                />
                {fieldErrors.room_number && (
                  <span
                    id="admin-room-number-error"
                    className="admin-hostel-form__field-error"
                  >
                    {fieldErrors.room_number}
                  </span>
                )}
              </div>
              <div className="admin-hostel-form__field">
                <label htmlFor="admin-room-description">Description</label>
                <textarea
                  id="admin-room-description"
                  name="description"
                  value={draft.description}
                  onChange={(event) =>
                    updateDraft("description", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={
                    fieldErrors.description
                      ? "admin-room-description-error"
                      : undefined
                  }
                />
                {fieldErrors.description && (
                  <span
                    id="admin-room-description-error"
                    className="admin-hostel-form__field-error"
                  >
                    {fieldErrors.description}
                  </span>
                )}
              </div>
              <div className="admin-hostel-form__field">
                <label htmlFor="admin-room-rate">Nightly rate (KES)</label>
                <input
                  id="admin-room-rate"
                  name="nightly_rate"
                  inputMode="decimal"
                  value={draft.nightly_rate}
                  onChange={(event) =>
                    updateDraft("nightly_rate", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.nightly_rate)}
                  aria-describedby={
                    fieldErrors.nightly_rate ? "admin-room-rate-error" : undefined
                  }
                />
                {fieldErrors.nightly_rate && (
                  <span
                    id="admin-room-rate-error"
                    className="admin-hostel-form__field-error"
                  >
                    {fieldErrors.nightly_rate}
                  </span>
                )}
              </div>
              <div className="admin-hostel-form__field">
                <label htmlFor="admin-room-capacity">Capacity</label>
                <input
                  id="admin-room-capacity"
                  name="capacity"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={draft.capacity}
                  onChange={(event) =>
                    updateDraft("capacity", event.target.value)
                  }
                  aria-invalid={Boolean(fieldErrors.capacity)}
                  aria-describedby={
                    fieldErrors.capacity
                      ? "admin-room-capacity-error"
                      : undefined
                  }
                />
                {fieldErrors.capacity && (
                  <span
                    id="admin-room-capacity-error"
                    className="admin-hostel-form__field-error"
                  >
                    {fieldErrors.capacity}
                  </span>
                )}
              </div>
              {draft.id && (
                <label className="admin-hostel-form__active">
                  <input
                    type="checkbox"
                    checked={draft.is_active}
                    onChange={(event) =>
                      updateDraft("is_active", event.target.checked)
                    }
                  />
                  Active listing
                </label>
              )}
              <div className="admin-hostel-form__actions">
                <button
                  className="hostels-button"
                  type="submit"
                  disabled={saving}
                >
                  {saving
                    ? "Saving…"
                    : draft.id
                      ? "Save changes"
                      : "Create room"}
                </button>
                <button
                  className="hostels-button hostels-button--secondary"
                  type="button"
                  onClick={closeForm}
                  disabled={saving}
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {currentRoomRequest.status === "loading" ? (
            <p className="hostels-state" role="status" aria-live="polite">
              <span className="hostels-state__spinner" aria-hidden="true" />
              Loading rooms…
            </p>
          ) : currentRoomRequest.status === "error" ? (
            <section className="hostels-state hostels-state--error" role="alert">
              <h2>Room listings unavailable</h2>
              <p>{getErrorMessage(currentRoomRequest.error)}</p>
              <button
                className="hostels-button"
                type="button"
                onClick={() => setReloadKey((key) => key + 1)}
              >
                Try again
              </button>
            </section>
          ) : rooms.length === 0 ? (
            <section className="hostels-state hostels-state--empty">
              <h2>No active rooms found</h2>
              <p>Create a room for the selected hostel to add it to the catalog.</p>
            </section>
          ) : (
            <>
              <section className="admin-hostels__list" aria-label="Room listings">
                {rooms.map((room) => (
                  <article className="admin-hostel-row" key={room.id}>
                    <div className="admin-hostel-row__details">
                      <h3>Room {room.room_number}</h3>
                      <p>{room.description}</p>
                      <p>
                        KES {room.nightly_rate} per night · Capacity {room.capacity}
                      </p>
                      <span className="admin-hostel-row__status">
                        {room.is_active ? "Active" : "Inactive"}
                      </span>
                    </div>
                    <div className="admin-hostel-row__actions">
                      <button
                        className="hostels-button hostels-button--secondary"
                        type="button"
                        onClick={() => startEdit(room)}
                        disabled={Boolean(deactivatingId)}
                      >
                        Edit
                      </button>
                      {room.is_active ? (
                        <button
                          className="hostels-button admin-hostel-row__deactivate"
                          type="button"
                          onClick={() => handleDeactivate(room)}
                          disabled={Boolean(deactivatingId)}
                        >
                          {deactivatingId === room.id ? "Deactivating…" : "Deactivate"}
                        </button>
                      ) : (
                        <button
                          className="hostels-button"
                          type="button"
                          onClick={() => handleReactivate(room)}
                          disabled={Boolean(deactivatingId)}
                        >
                          {deactivatingId === room.id ? "Reactivating…" : "Reactivate"}
                        </button>
                      )}
                    </div>
                  </article>
                ))}
              </section>
              {totalPages > 1 && (
                <nav className="hostels-pagination" aria-label="Room admin pages">
                  <button
                    className="hostels-button hostels-button--secondary"
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((currentPage) => currentPage - 1)}
                  >
                    Previous
                  </button>
                  <span>
                    Page {page} of {totalPages}
                  </span>
                  <button
                    className="hostels-button hostels-button--secondary"
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((currentPage) => currentPage + 1)}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
