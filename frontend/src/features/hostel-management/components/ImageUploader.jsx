import { useState } from "react";
import { ACCEPTED_IMAGE_TYPES, uploadHostelImage } from "../../../api/uploadApi.js";
import { imageSrc } from "../../../api/imageUrl.js";

const MAX_IMAGES = 20;

export default function ImageUploader({ images, onChange, onBusyChange }) {
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);

  async function addFiles(fileList) {
    if (uploading) return;
    const files = Array.from(fileList);
    if (files.length === 0) return;
    if (images.length + files.length > MAX_IMAGES) {
      setError(`A hostel can have at most ${MAX_IMAGES} photos.`);
      return;
    }
    setError("");
    setUploading(files.length);
    onBusyChange(true);
    const added = [];
    const failures = [];
    for (const file of files) {
      try {
        added.push(await uploadHostelImage(file));
      } catch (uploadError) {
        failures.push(uploadError.message);
      }
      setUploading((count) => count - 1);
    }
    if (added.length) onChange((current) => [...current, ...added]);
    setError(failures.join(" "));
    setUploading(0);
    onBusyChange(false);
  }

  return (
    <div className="image-uploader">
      <span className="image-uploader__title">Hostel photos</span>
      <label
        className={`image-uploader__drop${dragging ? " is-dragging" : ""}`}
        onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => { event.preventDefault(); setDragging(false); addFiles(event.dataTransfer.files); }}
      >
        <input
          type="file"
          accept={ACCEPTED_IMAGE_TYPES.join(",")}
          multiple
          disabled={uploading > 0}
          onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }}
        />
        <strong>{uploading ? `Uploading ${uploading} photo(s)…` : "Choose photos or drag them here"}</strong>
        <small>JPG, PNG or WebP, up to 5 MB each. The first photo is the cover.</small>
      </label>
      {error && <p className="admin-hostels__error" role="alert">{error}</p>}
      {images.length > 0 && (
        <ul className="image-uploader__grid">
          {images.map((url, index) => (
            <li key={url}>
              <img src={imageSrc(url)} alt={`Hostel photo ${index + 1}`} />
              <div>
                {index === 0 ? (
                  <span>Cover</span>
                ) : (
                  <button type="button" onClick={() => onChange((current) => [url, ...current.filter((item) => item !== url)])}>Make cover</button>
                )}
                <button type="button" onClick={() => onChange((current) => current.filter((item) => item !== url))}>Remove</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
