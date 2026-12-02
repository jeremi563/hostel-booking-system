import { useState } from "react";

function formatRate(rate) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 2,
  }).format(rate);
}

export default function HostelCard({ hostel }) {
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = hostel.image_urls?.[0];

  return (
    <article className="hostel-card">
      <a
        className="hostel-card__image-link"
        href={`/hostels/${encodeURIComponent(hostel.id)}`}
        aria-label={`View ${hostel.name} details`}
      >
        {imageUrl && !imageFailed ? (
          <img
            className="hostel-card__image"
            src={imageUrl}
            alt={hostel.name}
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="hostel-card__image-placeholder" aria-hidden="true">
            <span>Image unavailable</span>
          </div>
        )}
      </a>

      <div className="hostel-card__content">
        <p className="hostel-card__location">{hostel.address}</p>
        <h2 className="hostel-card__title">{hostel.name}</h2>
        <p className="hostel-card__description">{hostel.description}</p>

        <div className="hostel-card__footer">
          <p className="hostel-card__rate">
            {hostel.rateLoadFailed ? (
              <span>Price unavailable</span>
            ) : hostel.startingRate === null ? (
              <span>No room rates listed</span>
            ) : (
              <>
                <span className="hostel-card__rate-label">From</span>{" "}
                {formatRate(hostel.startingRate)}
                <span className="hostel-card__rate-period"> / night</span>
              </>
            )}
          </p>
          <a
            className="hostel-card__details-link"
            href={`/hostels/${encodeURIComponent(hostel.id)}`}
          >
            View details
            <span aria-hidden="true"> →</span>
          </a>
        </div>
      </div>
    </article>
  );
}