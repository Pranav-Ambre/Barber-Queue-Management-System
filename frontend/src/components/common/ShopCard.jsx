import { useState } from "react";
import { Link } from "react-router-dom";
import {
  isShopOpenNow,
  getTemporaryClosure,
  formatDateDisplay,
} from "../../utils/closedDays";
import { MapPin, AlertCircle, Sparkles } from "lucide-react";
import { Rating, Badge, Empty, Modal } from "./ui";
import { fmtMin } from "../../utils/eta";
import { queueStatsFor } from "../../utils/ownerEta";
import { api } from "../../services/api";

const offerDate = (value) =>
  value
    ? new Date(value).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : "—";
const offerStatus = (status) =>
  ({
    active: "Active",
    scheduled: "Upcoming",
    paused: "Paused",
    expired: "Expired",
  })[status] || status;
const weekdayNames = {
  Mon: "Monday",
  Tue: "Tuesday",
  Wed: "Wednesday",
  Thu: "Thursday",
  Fri: "Friday",
  Sat: "Saturday",
  Sun: "Sunday",
};
const offerTime = (value) => {
  const [hour, minute] = String(value || "")
    .slice(0, 5)
    .split(":")
    .map(Number);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) return value || "";
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"}`;
};

export default function ShopCard({ shop }) {
  const [showOffers, setShowOffers] = useState(false);
  const [offers, setOffers] = useState([]);
  const [loadingOffers, setLoadingOffers] = useState(false);
  const [offersError, setOffersError] = useState("");
  const closure = getTemporaryClosure(shop);
  const list = (shop.servicesList || shop.services || [])
    .filter(Boolean)
    .map((x) => (typeof x === "object" ? x : null))
    .filter(Boolean);
  const min = list.length ? Math.min(...list.map((s) => s.price)) : 0;
  const bs = shop.barbersList || [];
  const stats = bs.map((b) => queueStatsFor(list, shop, b));
  const wait = stats.length ? Math.min(...stats.map((x) => x.wait)) : 0;
  const n = stats.reduce((t, x) => t + x.count, 0);
  const openOffers = async () => {
    setShowOffers(true);
    setLoadingOffers(true);
    setOffers([]);
    setOffersError("");
    try {
      const { data } = await api.get(`/schemes/shop/${shop.id}`, {
        toastOnError: false,
      });
      if (!Array.isArray(data)) throw new Error("Offer response was invalid.");
      setOffers(data);
    } catch (error) {
      setOffersError(
        error.response?.data?.message || "Could not load this shop's offers.",
      );
    } finally {
      setLoadingOffers(false);
    }
  };
  const serviceNames = new Map(
    list.map((service) => [String(service.id), service.name]),
  );
  const barberNames = new Map(
    bs.map((barber) => [String(barber.id), barber.name]),
  );

  return (
    <>
      <article className="group h-full border border-khaki rounded-md overflow-hidden hover:border-coffee flex flex-col">
        <Link to={`/app/shops/${shop.id}`} className="block">
          <div className="aspect-[16/10] overflow-hidden bg-khaki">
            <img
              src={
                shop.image ||
                shop.photos?.[0]?.url ||
                "/img/shop-placeholder.svg"
              }
              alt={shop.name}
              loading="lazy"
              className={`w-full h-full object-cover ${isShopOpenNow(shop) ? "" : "grayscale"}`}
            />
          </div>
          <div className="p-5 pb-3">
            <div className="flex justify-between items-start gap-2">
              <h3 className="text-2xl leading-tight">{shop.name}</h3>
              <Rating v={shop.rating || "New"} />
            </div>
            <p className="text-sm text-coffee/70 mt-1 flex items-center gap-1">
              <MapPin size={14} />
              {shop.address} · {shop.distanceKm ?? "-"} km
            </p>
            {closure.isClosed && (
              <div className="mt-2 text-xs bg-rose/10 text-rose border border-rose/25 px-2.5 py-1.5 rounded flex items-start gap-1.5">
                <AlertCircle size={14} className="shrink-0 mt-0.5" />
                <span className="line-clamp-2">
                  {closure.endDate
                    ? `Closed until ${formatDateDisplay(closure.endDate)}`
                    : "Temporarily closed"}
                  {closure.reason ? ` · ${closure.reason}` : ""}
                </span>
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 mt-3">
              {list.map((service) => (
                <span
                  key={service.id}
                  className="text-xs border border-khaki rounded-md px-2 py-0.5"
                >
                  {service.name}
                </span>
              ))}
            </div>
            <div className="flex justify-between items-center mt-4 pt-4 border-t border-khaki text-sm">
              <span>From ₹{min || "-"}</span>
              <span className="text-coffee/70">
                {isShopOpenNow(shop) ? `${n} waiting · ~${fmtMin(wait)}` : ""}
              </span>
              <Badge tone={isShopOpenNow(shop) ? "ok" : "alert"}>
                {closure.isClosed
                  ? "Temporarily Closed"
                  : isShopOpenNow(shop)
                    ? "Open"
                    : "Closed"}
              </Badge>
            </div>
          </div>
        </Link>
        <div className="px-5 pb-5 mt-auto">
          <button
            type="button"
            className="btn-ghost w-full inline-flex justify-center items-center gap-2"
            onClick={openOffers}
            aria-expanded={showOffers}
            aria-haspopup="dialog"
          >
            <Sparkles size={15} />
            View offers
          </button>
        </div>
      </article>

      {showOffers && (
        <Modal
          title="Schemes & Offers"
          subtitle={shop.name}
          size="large"
          onClose={() => setShowOffers(false)}
        >
          {loadingOffers ? (
            <p className="py-10 text-center text-soft">Loading offers…</p>
          ) : offersError ? (
            <p
              className="border border-rose/30 bg-rose/10 text-rose p-3 text-sm"
              role="alert"
            >
              {offersError}
            </p>
          ) : offers.length === 0 ? (
            <Empty
              title="No offers available"
              text="This shop has no published schemes right now."
            />
          ) : (
            <div className="space-y-4">
              <p className="text-sm text-coffee/70">
                {offers.length} {offers.length === 1 ? "offer" : "offers"} from
                this shop
              </p>
              {offers.map((offer) => {
                const serviceIds = Array.isArray(offer.serviceIds)
                  ? offer.serviceIds
                  : [];
                const barberIds = Array.isArray(offer.barberIds)
                  ? offer.barberIds
                  : [];
                const rewardServiceIds = offer.rewardServiceIds?.length
                  ? offer.rewardServiceIds
                  : offer.rewardServiceId
                    ? [offer.rewardServiceId]
                    : [];
                const discountValue = Number(offer.discountValue) || 0;
                return (
                  <article
                    key={offer.id}
                    className="border border-khaki rounded-md overflow-hidden"
                  >
                    {offer.imageUrl && (
                      <img
                        src={offer.imageUrl}
                        alt={`${offer.title} offer banner`}
                        className="w-full max-h-56 object-cover"
                      />
                    )}
                    <div className="p-4 md:p-5">
                      <div className="flex flex-wrap justify-between gap-2 items-start">
                        <h3 className="font-serif text-2xl">{offer.title}</h3>
                        <Badge tone={offer.status === "active" ? "ok" : "warn"}>
                          {offerStatus(offer.status)}
                        </Badge>
                      </div>
                      {offer.description && (
                        <p className="mt-2 whitespace-pre-wrap">
                          {offer.description}
                        </p>
                      )}
                      {offer.newCustomerOnly && (
                        <p
                          className={`mt-2 text-sm ${offer.customerEligible === false ? "text-rose" : "text-olive"}`}
                        >
                          {offer.customerEligible === false
                            ? offer.eligibilityMessage ||
                              "This offer is not available for your account."
                            : "Available to new customers only."}
                        </p>
                      )}
                      {offer.offerType === "bogo" && (
                        <>
                          <p className="text-sm mt-2">
                            Buy{" "}
                            {serviceIds
                              .map(
                                (serviceId) =>
                                  `${offer.requiredQuantities?.[serviceId] || 1} required ${serviceNames.get(String(serviceId)) || "service"}`,
                              )
                              .join(" + ")}
                          </p>
                          <p className="text-sm">
                            {offer.rewardSelectionEnabled
                              ? `Choose up to ${offer.maxRewardCount || 1} free reward(s):`
                              : `Get ${offer.freeQuantity} free reward(s):`}{" "}
                            {rewardServiceIds
                              .map(
                                (rewardId) =>
                                  serviceNames.get(String(rewardId)) ||
                                  "reward service",
                              )
                              .join(", ")}
                            .
                          </p>
                        </>
                      )}
                      <p className="font-medium mt-3">
                        {offer.offerType === "bogo"
                          ? "Customer selects the free reward(s) at booking"
                          : offer.discountType === "percentage"
                            ? `${discountValue}% off`
                            : `₹${discountValue.toFixed(2)} off`}
                      </p>
                      <dl className="grid sm:grid-cols-2 gap-x-5 gap-y-2 text-sm mt-4">
                        <div>
                          <dt className="label">Valid</dt>
                          <dd>
                            {offerDate(offer.startsAt)} –{" "}
                            {offerDate(offer.endsAt)}
                          </dd>
                        </div>
                        <div>
                          <dt className="label">Promo code</dt>
                          <dd>
                            {offer.promoCode || "Automatic when eligible"}
                          </dd>
                        </div>
                        <div>
                          <dt className="label">Services</dt>
                          <dd>
                            {offer.allServices
                              ? "All shop services"
                              : serviceIds
                                  .map(
                                    (serviceId) =>
                                      serviceNames.get(String(serviceId)) ||
                                      "Unavailable service",
                                  )
                                  .join(", ")}
                          </dd>
                        </div>
                        <div>
                          <dt className="label">Barbers</dt>
                          <dd>
                            {offer.allBarbers
                              ? "All barbers"
                              : barberIds
                                  .map(
                                    (barberId) =>
                                      barberNames.get(String(barberId)) ||
                                      "Unavailable barber",
                                  )
                                  .join(", ")}
                          </dd>
                        </div>
                        {offer.minimumAmount > 0 && (
                          <div>
                            <dt className="label">Minimum booking</dt>
                            <dd>₹{Number(offer.minimumAmount).toFixed(2)}</dd>
                          </div>
                        )}
                        {offer.maximumDiscount != null && (
                          <div>
                            <dt className="label">Maximum discount</dt>
                            <dd>₹{Number(offer.maximumDiscount).toFixed(2)}</dd>
                          </div>
                        )}
                        {offer.usageLimit != null && (
                          <div>
                            <dt className="label">Total uses</dt>
                            <dd>Limited to {offer.usageLimit}</dd>
                          </div>
                        )}
                        {offer.perCustomerLimit != null && (
                          <div>
                            <dt className="label">Per customer</dt>
                            <dd>{offer.perCustomerLimit} use(s)</dd>
                          </div>
                        )}
                        {offer.happyHourEnabled && (
                          <div>
                            <dt className="label">Happy Hour</dt>
                            <dd>
                              {offerTime(offer.happyHourStartTime)}–
                              {offerTime(offer.happyHourEndTime)} ·{" "}
                              {offer.happyHourDays?.length
                                ? offer.happyHourDays
                                    .map((day) => weekdayNames[day] || day)
                                    .join(", ")
                                : "Every day"}
                            </dd>
                          </div>
                        )}
                      </dl>
                      {offer.terms && (
                        <div className="border-t border-khaki mt-4 pt-3">
                          <p className="label">Terms and conditions</p>
                          <p className="text-sm whitespace-pre-wrap">
                            {offer.terms}
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </Modal>
      )}
    </>
  );
}
