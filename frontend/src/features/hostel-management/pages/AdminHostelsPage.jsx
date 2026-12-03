import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  createHostel,
  deactivateHostel,
  getAdminHostels,
  updateHostel,
} from "../services/hostelApi.js";

const PAGE_SIZE = 20;
const EMPTY_DRAFT = {
  name: "",
  description: "",
  address: "",
  imageUrlsText: "",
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
    guidance = "The hostel could not be found. Refresh the list and try again.";
  } else if (error.status === 409) {
    guidance =
      "This action conflicts with current hostel records. Existing reservations may be affected.";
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

function parseImageUrls(value) {
  return value
    .split(/\r?\n/)
    .map((url) => url.trim())
    .filter(Boolean);
}

function validateDraft(draft) {
  const errors = {};

  for (const field of ["name", "description", "address"]) {
    if (!draft[field].trim()) {
      errors[field] = "This field is required.";
    }
  }

  const imageUrls = parseImageUrls(draft.imageUrlsText);
  if (
    imageUrls.some((url) => {
      try {
        new URL(url);
        return false;
      } catch {
        return true;
      }
    })
  ) {
    errors.image_urls = "Enter one valid URL per line.";
  }

  return { errors, imageUrls };
}

function getServerFieldErrors(error) {
  return (error.details || []).reduce((fieldErrors, detail) => {
    if (detail.field && detail.issue) {
      fieldErrors[detail.field] = detail.issue;
    }
    return fieldErrors;
  }, {});
}

export default function AdminHostelsPage() {
  const [page, setPage] = useState(1);
  const [reloadKey, setReloadKey] = useState(0);
  const [request, setRequest] = useState(null);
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
        const listing = await getAdminHostels({
          page,
          pageSize: PAGE_SIZE,
          signal: controller.signal,
        });

        if (!controller.signal.aborted) {
          setRequest({ page, reloadKey, status: "success", listing });
        }
      } catch (error) {
        if (!controller.signal.aborted && error.name !== "AbortError") {
          setRequest({ page, reloadKey, status: "error", error });
        }
      }
    }

    loadHostels();

    return () => controller.abort();
  }, [page, reloadKey]);

  const currentRequest =
    request?.page === page && request?.reloadKey === reloadKey
      ? request
      : { status: "loading" };

  function startCreate() {
    setDraft({ ...EMPTY_DRAFT });
    setFieldErrors({});
    setFormError("");
    setNotice("");
  }

  function startEdit(hostel) {
    setDraft({
      id: hostel.id,
      name: hostel.name,
      description: hostel.description,
      address: hostel.address,
      imageUrlsText: hostel.image_urls.join("\n"),
      is_active: hostel.is_active,
    });
    setFieldErrors({});
    setFormError("");
    setNotice("");
  }

  function updateDraft(field, value) {
    setDraft((currentDraft) => ({ ...currentDraft, [field]: value }));
    setFieldErrors((currentErrors) => {
      const nextErrors = { ...currentErrors };
      delete nextErrors[field === "imageUrlsText" ? "image_urls" : field];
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
    const { errors, imageUrls } = validateDraft(draft);

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setFormError("Please correct the highlighted fields.");
      return;
    }

    if (draft.id && draft.is_active === false) {
      const confirmed = window.confirm(
        `Save this hostel as inactive? It will no longer appear in public listings.`,
      );
      if (!confirmed) {
        return;
      }
    }

    setSaving(true);
    setFieldErrors({});
    setFormError("");

    const values = {
      name: draft.name.trim(),
      description: draft.description.trim(),
      address: draft.address.trim(),
      image_urls: imageUrls,
    };

    try {
      if (draft.id) {
        await updateHostel(draft.id, {
          ...values,
          is_active: draft.is_active,
        });
        setNotice("Hostel changes saved.");
      } else {
        await createHostel(values);
        setNotice("Hostel created.");
        setPage(1);
      }
      setDraft(null);
      setReloadKey((currentKey) => currentKey + 1);
    } catch (error) {
      const serverFieldErrors = getServerFieldErrors(error);
      setFieldErrors(serverFieldErrors);
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  }

  async function handleDeactivate(hostel) {
    const confirmed = window.confirm(
      `Deactivate "${hostel.name}"? It will be removed from public hostel listings. Existing history will be retained.`,
    );
    if (!confirmed) {
      return;
    }

    setDeactivatingId(hostel.id);
    setFormError("");
    setNotice("");
    try {
      await deactivateHostel(hostel.id);
      setNotice(`"${hostel.name}" was deactivated.`);
      setReloadKey((currentKey) => currentKey + 1);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setDeactivatingId(null);
    }
  }

  async function handleReactivate(hostel) {
    setDeactivatingId(hostel.id);
    setFormError("");
    setNotice("");
    try {
      await updateHostel(hostel.id, { is_active: true });
      setNotice(`"${hostel.name}" was reactivated.`);
      setReloadKey((currentKey) => currentKey + 1);
    } catch (error) {
      setFormError(getErrorMessage(error));
    } finally {
      setDeactivatingId(null);
    }
  }

  const { hostels = [], meta } =
    currentRequest.status === "success" ? currentRequest.listing : {};
  const totalPages = meta ? Math.ceil(meta.total / meta.page_size) : 0;

  return (
    <main className="hostels-page admin-hostels">
      <section className="hostels-page__intro">
        <p className="hostels-page__eyebrow">Administrator</p>
        <h1>Manage hostels</h1>
        <p>Create, update, and deactivate hostel listings.</p>
      </section>

      <nav className="admin-management-nav" aria-label="Administrator pages">
        <Link to="/admin/hostels" aria-current="page">
          Manage hostels
        </Link>
        <Link to="/admin/rooms">Manage rooms</Link>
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

      <div className="admin-hostels__toolbar">
        <h2>Hostel listings</h2>
        <button className="hostels-button" type="button" onClick={startCreate}>
          Create hostel
        </button>
      </div>

      {draft && (
        <form className="admin-hostel-form" onSubmit={submitForm} noValidate>
          <h2>{draft.id ? "Edit hostel" : "Create hostel"}</h2>
          {formError && (
            <p className="admin-hostels__error" role="alert">
              {formError}
            </p>
          )}
          <div className="admin-hostel-form__field">
            <label htmlFor="admin-hostel-name">Name</label>
            <input
              id="admin-hostel-name"
              name="name"
              value={draft.name}
              onChange={(event) => updateDraft("name", event.target.value)}
              aria-invalid={Boolean(fieldErrors.name)}
              aria-describedby={
                fieldErrors.name ? "admin-hostel-name-error" : undefined
              }
            />
            {fieldErrors.name && (
              <span id="admin-hostel-name-error" className="admin-hostel-form__field-error">
                {fieldErrors.name}
              </span>
            )}
          </div>
          <div className="admin-hostel-form__field">
            <label htmlFor="admin-hostel-description">Description</label>
            <textarea
              id="admin-hostel-description"
              name="description"
              value={draft.description}
              onChange={(event) =>
                updateDraft("description", event.target.value)
              }
              aria-invalid={Boolean(fieldErrors.description)}
              aria-describedby={
                fieldErrors.description
                  ? "admin-hostel-description-error"
                  : undefined
              }
            />
            {fieldErrors.description && (
              <span
                id="admin-hostel-description-error"
                className="admin-hostel-form__field-error"
              >
                {fieldErrors.description}
              </span>
            )}
          </div>
          <div className="admin-hostel-form__field">
            <label htmlFor="admin-hostel-address">Address</label>
            <input
              id="admin-hostel-address"
              name="address"
              value={draft.address}
              onChange={(event) => updateDraft("address", event.target.value)}
              aria-invalid={Boolean(fieldErrors.address)}
              aria-describedby={
                fieldErrors.address ? "admin-hostel-address-error" : undefined
              }
            />
            {fieldErrors.address && (
              <span
                id="admin-hostel-address-error"
                className="admin-hostel-form__field-error"
              >
                {fieldErrors.address}
              </span>
            )}
          </div>
          <div className="admin-hostel-form__field">
            <label htmlFor="admin-hostel-image-urls">
              Image URLs (one URL per line)
            </label>
            <textarea
              id="admin-hostel-image-urls"
              name="image_urls"
              value={draft.imageUrlsText}
              onChange={(event) =>
                updateDraft("imageUrlsText", event.target.value)
              }
              aria-invalid={Boolean(fieldErrors.image_urls)}
              aria-describedby={
                fieldErrors.image_urls
                  ? "admin-hostel-image-urls-error"
                  : undefined
              }
            />
            {fieldErrors.image_urls && (
              <span
                id="admin-hostel-image-urls-error"
                className="admin-hostel-form__field-error"
              >
                {fieldErrors.image_urls}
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
            <button className="hostels-button" type="submit" disabled={saving}>
              {saving ? "Saving…" : draft.id ? "Save changes" : "Create hostel"}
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

      {currentRequest.status === "loading" ? (
        <p className="hostels-state" role="status" aria-live="polite">
          <span className="hostels-state__spinner" aria-hidden="true" />
          Loading hostel listings…
        </p>
      ) : currentRequest.status === "error" ? (
        <section className="hostels-state hostels-state--error" role="alert">
          <h2>Hostel listings unavailable</h2>
          <p>{getErrorMessage(currentRequest.error)}</p>
          <button
            className="hostels-button"
            type="button"
            onClick={() => setReloadKey((currentKey) => currentKey + 1)}
          >
            Try again
          </button>
        </section>
      ) : hostels.length === 0 ? (
        <section className="hostels-state hostels-state--empty">
          <h2>No active hostels found</h2>
          <p>Create a hostel listing to add it to the public catalog.</p>
        </section>
      ) : (
        <>
          <section className="admin-hostels__list" aria-label="Hostel listings">
            {hostels.map((hostel) => (
              <article className="admin-hostel-row" key={hostel.id}>
                <div className="admin-hostel-row__details">
                  <h3>{hostel.name}</h3>
                  <p>{hostel.address}</p>
                  <p>{hostel.description}</p>
                  <span className="admin-hostel-row__status">
                    {hostel.is_active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="admin-hostel-row__actions">
                  <button
                    className="hostels-button hostels-button--secondary"
                    type="button"
                    onClick={() => startEdit(hostel)}
                    disabled={Boolean(deactivatingId)}
                  >
                    Edit
                  </button>
                  {hostel.is_active ? (
                    <button
                      className="hostels-button admin-hostel-row__deactivate"
                      type="button"
                      onClick={() => handleDeactivate(hostel)}
                      disabled={Boolean(deactivatingId)}
                    >
                      {deactivatingId === hostel.id ? "Deactivating…" : "Deactivate"}
                    </button>
                  ) : (
                    <button
                      className="hostels-button"
                      type="button"
                      onClick={() => handleReactivate(hostel)}
                      disabled={Boolean(deactivatingId)}
                    >
                      {deactivatingId === hostel.id ? "Reactivating…" : "Reactivate"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </section>
          {totalPages > 1 && (
            <nav className="hostels-pagination" aria-label="Hostel admin pages">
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
    </main>
  );
}
