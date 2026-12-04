import { useState } from "react";
import { imageSrc } from "../../../api/imageUrl.js";

export default function HostelGallery({ images, name }) {
  const [selected, setSelected] = useState(0);
  if (!images?.length) return null;

  return (
    <div className="gallery">
      <img className="hostel-detail__image" src={imageSrc(images[selected])} alt={`${name}, photo ${selected + 1}`} />
      {images.length > 1 && (
        <div className="gallery__thumbs">
          {images.map((url, index) => (
            <button key={url} type="button" aria-pressed={index === selected} aria-label={`Show photo ${index + 1}`} onClick={() => setSelected(index)}>
              <img src={imageSrc(url)} alt="" loading="lazy" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
