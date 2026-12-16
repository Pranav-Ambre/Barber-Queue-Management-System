import { Link, useParams } from "react-router-dom";
import {
  ALL_DAYS,
  scheduleOf,
  isShopOpenNow,
  getTemporaryClosure,
  formatDateDisplay,
} from "../../utils/closedDays";
import { to12Hour } from "../../utils/time";
const fmt12 = (v) => {
  const t = to12Hour(v);
  return `${t.time} ${t.period}`;
};
import { Clock, MapPin, ExternalLink, AlertTriangle } from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { activeOf, etaFor } from "../../utils/ownerEta";
import { Badge, Rating, Empty } from "../../components/common/ui";
import { useEffect, useState } from "react";
import { distanceKm, getCurrentLocation } from "../../utils/location";
export default function ShopDetail() {
  const { id } = useParams();
  const { shops } = useOwner();
  const [distance, setDistance] = useState(null);
  const shop = shops.find(
    (s) => s.id === id && s.status === "approved" && s.active,
  );
  const closure = getTemporaryClosure(shop);
  useEffect(() => {
    if (!shop?.location) return;
    getCurrentLocation()
      .then((loc) => setDistance(distanceKm(loc, shop.location)))
      .catch(() => {});
  }, [shop?.id]);
  if (!shop)
    return <Empty title="Shop not found" text="It may not be available." />;
  const bs = shop.barbersList || [],
    list = shop.servicesList || [],
    reviews = shop.reviewsList || [],
    hours =
      typeof shop.hours === "string"
        ? shop.hours
        : `${shop.hours?.open || ""} - ${shop.hours?.close || ""}`;
  const photos = shop.photos || [];
  const heroPhoto = photos.find((photo) => photo.primary) || photos[0];
  const galleryPhotos = heroPhoto
    ? [heroPhoto, ...photos.filter((photo) => photo !== heroPhoto)]
    : [];
  const weeklySchedule = scheduleOf(shop);
  const openNow = isShopOpenNow(shop);
  const isAvailableNow = openNow && !closure.isClosed;
  return (
    <div className="fade shop-detail-page">
      <div
        className={`shop-detail-gallery ${galleryPhotos.length <= 1 ? "is-single" : galleryPhotos.length === 2 ? "is-double" : ""}`}
      >
        {galleryPhotos.length ? (
          galleryPhotos.map((p, index) => (
            <img
              key={p.id || `${shop.id}-photo-${index}`}
              src={p.url}
              alt={`${shop.name} ${index === 0 ? "main photo" : `photo ${index + 1}`}`}
              loading={index === 0 ? "eager" : "lazy"}
            />
          ))
        ) : (
          <img
            src={shop.image || "/img/shop-placeholder.svg"}
            alt={`${shop.name} shop`}
          />
        )}
      </div>
      <div className="shop-detail-profile">
        <div className="shop-detail-profile-heading">
          <div>
            <p className="label">BARBER SHOP PROFILE</p>
            <h1>{shop.name}</h1>
          </div>
          <Badge
            tone={closure.isClosed ? "alert" : openNow ? "ok" : "alert"}
          >
            {closure.isClosed
              ? "Temporarily Closed"
              : openNow
                ? "Open now"
                : "Closed"}
          </Badge>
        </div>
        <div className="shop-detail-profile-facts">
          <span>
            <MapPin size={15} />
            {shop.address}
          </span>
          <span>
            <Clock size={15} />
            {hours}
          </span>
          <Rating
            v={`${shop.rating || "New"}${shop.reviews ? ` (${shop.reviews})` : ""}`}
          />
          {distance != null && <span>{distance} km away</span>}
        </div>
        {shop.description && (
          <p className="shop-detail-description">{shop.description}</p>
        )}
      </div>
      {closure.isClosed && (
        <div className="shop-detail-closure mt-4 p-4 border border-rose/30 bg-rose/10 rounded-md">
          <div className="flex items-start gap-3">
            <AlertTriangle className="text-rose shrink-0 mt-0.5" size={20} />
            <div>
              <div className="font-semibold text-rose text-base">
                Temporarily Closed for Emergency
              </div>
              <p className="text-sm text-coffee/90 mt-1">
                This shop is closed from {formatDateDisplay(closure.startDate)}{" "}
                until{" "}
                <span className="font-semibold">
                  {formatDateDisplay(closure.endDate) || "further notice"}
                </span>
                .
              </p>
              {closure.reason ? (
                <p className="text-sm text-coffee/80 mt-1 italic">
                  Reason: &ldquo;{closure.reason}&rdquo;
                </p>
              ) : null}
              <p className="text-xs text-coffee/60 mt-2">
                Queue bookings are currently disabled. Regular service will
                resume after this closure period.
              </p>
            </div>
          </div>
        </div>
      )}
      <div className="shop-detail-information-grid">
        <section className="shop-detail-info-card shop-detail-map-section">
          <div className="shop-detail-section-heading">
            <div>
              <p className="label">LOCATION</p>
              <h2>Find the shop</h2>
            </div>
            {shop.location?.confirmed && (
              <a
                className="shop-detail-directions"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${shop.location.lat},${shop.location.lng}`)}`}
                target="_blank"
                rel="noreferrer"
              >
                <ExternalLink size={14} />
                Directions
              </a>
            )}
          </div>
          {shop.location?.confirmed && (
            <p className="shop-detail-map-distance">
              {distance != null
                ? `Distance: ${distance} km`
                : "Exact location available"}
            </p>
          )}
          <iframe
            title={`Map location for ${shop.name}`}
            className="shop-detail-map"
            src={`https://maps.google.com/maps?q=${encodeURIComponent(`${shop.location?.lat || ""},${shop.location?.lng || ""} ${shop.address}`)}&output=embed`}
          />
        </section>

        <section className="shop-detail-info-card shop-detail-hours-section">
          <div className="shop-detail-section-heading">
            <div>
              <p className="label">VISIT PLANNING</p>
              <h2>Opening hours</h2>
            </div>
            <span
              className={`shop-detail-today-status ${isAvailableNow ? "is-open" : "is-closed"}`}
            >
              {closure.isClosed
                ? "Temporarily closed"
                : openNow
                  ? "Open now"
                  : "Closed now"}
            </span>
          </div>
          <div className="shop-detail-hours-list">
            {ALL_DAYS.map((d) => {
              const e = weeklySchedule[d];
              const shifts =
                e.shifts && e.shifts.length
                  ? e.shifts
                  : [{ open: e.open, close: e.close }];
              return (
                <div key={d} className="shop-detail-hours-row">
                  <b>{d}</b>
                  <div>
                    {e.closed ? (
                      <span className="is-closed">Closed</span>
                    ) : (
                      shifts.map((s, idx) => (
                        <div key={idx}>
                          {fmt12(s.open)} - {fmt12(s.close)}
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          {shop.availability?.note && (
            <p className="shop-detail-availability-note">
              {shop.availability.note}
            </p>
          )}
        </section>
      </div>
      <h2 className="shop-detail-content-title">Services</h2>
      <div className="shop-detail-services">
        {list.map((s) => (
          <div key={s.id} className="shop-detail-service-card">
            <span className="shop-detail-service-name">{s.name}</span>
            <span className="shop-detail-service-meta">
              <span className="shop-detail-service-price">₹{s.price}</span>
              <span>{s.duration} min</span>
              <Badge tone={s.enabled === false ? "alert" : "ok"}>
                {s.enabled === false ? "Unavailable" : "Available"}
              </Badge>
            </span>
          </div>
        ))}
      </div>
      <h2 className="shop-detail-content-title">Meet the barbers</h2>
      <div className="shop-detail-barbers">
        {bs.map((b) => {
          const q = activeOf(shop.queues?.[b.id] || []);
          const wait = etaFor(list, shop.queues?.[b.id] || [], q.length);
          return (
            <div key={b.id} className="shop-detail-barber-card">
              <img
                src={b.photo || ""}
                alt={b.name}
                className="shop-detail-barber-photo"
              />
              <div className="shop-detail-barber-info">
                <div className="flex justify-between">
                  <b className="text-base">{b.name}</b>
                  <Badge
                    tone={
                      b.status === "Available"
                        ? "ok"
                        : b.status === "On Break"
                          ? "warn"
                          : "alert"
                    }
                  >
                    {b.status}
                  </Badge>
                </div>
                <p>
                  {b.gender} {b.experience ? `· ${b.experience} yrs` : ""}{" "}
                  {b.rating ? (
                    <>
                      · <Rating v={b.rating} />
                    </>
                  ) : (
                    ""
                  )}
                </p>
                <p className="text-coffee/70">{b.specialization}</p>
                <p className="text-coffee/70">
                  {b.services
                    .map((x) => list.find((s) => s.id === x)?.name)
                    .filter(Boolean)
                    .join(", ")}
                </p>
                <div className="mt-3 border-t border-khaki pt-3">
                  <p className="text-xs uppercase tracking-wide text-coffee/60">
                    Live queue estimate
                  </p>
                  <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1 mt-1">
                    <p className="font-serif text-2xl text-coffee">
                      {q.length}{" "}
                      <span className="font-sans text-sm font-medium">
                        customer{q.length === 1 ? "" : "s"} in queue
                      </span>
                    </p>
                    <p className="font-serif text-2xl text-coffee">
                      ~{wait}{" "}
                      <span className="font-sans text-sm font-medium">min wait</span>
                    </p>
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <h2 className="shop-detail-content-title">Shop policies</h2>
      <div className="shop-detail-policies">
        {Object.entries(shop.policy || {}).map(([k, v]) => (
          <div key={k} className="shop-detail-policy-card">
            <b>{k}</b>
            <p className="text-sm text-coffee/75">{v}</p>
          </div>
        ))}
      </div>
      <h2 className="shop-detail-content-title">Customer reviews</h2>
      {!reviews.length ? (
        <p className="shop-detail-no-reviews">
          No reviews yet.
        </p>
      ) : (
        reviews.map((r) => (
          <div key={r.id} className="shop-detail-review-card">
            <b>{r.customer}</b> <Rating v={r.rating} />
            <p className="text-sm text-coffee/80">{r.text}</p>
            <p className="text-xs text-coffee/60 mt-1">
              {r.service} with {r.barber} · {r.date}
            </p>
          </div>
        ))
      )}
      <div className="shop-detail-booking-bar sticky bottom-20 md:bottom-4 mt-10 flex justify-end">
        {closure.isClosed ? (
          <button className="btn opacity-60 cursor-not-allowed" disabled>
            Temporarily closed{" "}
            {closure.endDate ? `until ${formatDateDisplay(closure.endDate)}` : ""}
          </button>
        ) : isShopOpenNow(shop) ? (
          <Link to={`/app/book/${shop.id}`} className="btn shadow-lg">
            Join the queue
          </Link>
        ) : (
          <button className="btn" disabled>
            Shop closed
          </button>
        )}
      </div>
    </div>
  );
}
