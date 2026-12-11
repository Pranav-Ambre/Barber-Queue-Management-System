import { useState } from "react";
import { Link } from "react-router-dom";
import { Clock, MapPin, Phone, Store } from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import {
  PageHead,
  StatusBadge,
  Rating,
  Empty,
  Modal,
} from "../../components/common/ui";
import PhotoUploader from "../../components/owner/PhotoUploader";
import LocationPicker from "../../components/owner/LocationPicker";
import EmergencyClosure from "../../components/owner/EmergencyClosure";
import { activeOf } from "../../utils/ownerEta";
import {
  scheduleOf,
  withSchedule,
  hoursFromSchedule,
  scheduleError,
  getTemporaryClosure,
  toLocalDateString,
} from "../../utils/closedDays";
import WeeklyHours from "../../components/owner/WeeklyHours";
import AnnualSchedule from "../../components/owner/AnnualSchedule";
import { to12Hour, from12Hour } from "../../utils/time";
import { notifyError } from "../../utils/toast";
import { isValidShopName, isValidPhone } from "../../utils/validators";
const SaveBar = ({ dirty, onSave, onCancel, saved }) => (
  <div className="flex flex-wrap items-center gap-3 mt-4">
    <button className="btn" disabled={!dirty} onClick={onSave}>
      Save changes
    </button>
    <button className="btn-ghost" disabled={!dirty} onClick={onCancel}>
      Cancel
    </button>
    {saved && !dirty && <span className="text-sm text-olive">Saved</span>}
  </div>
);
export function Overview() {
  const { shop, services, barbers, queues, up, updateShop, sessionRole } =
    useOwner();
  const base = sessionRole === "shop" ? "/shop" : "/owner";
  const prim = shop.photos.find((p) => p.primary) || shop.photos[0];
  const closure = getTemporaryClosure(shop);
  const toggleShop = () => {
    if (closure.isClosed) {
      notifyError("Use Reopen Shop Now to end the emergency closure.");
      return;
    }
    const today = toLocalDateString(new Date());
    updateShop(shop.id, (p) => {
      const nextAvailability = {
        ...(p.availability || {}),
        isOpen: !p.isOpen,
      };
      const annualSchedules = {
        ...(nextAvailability.annualSchedules || {}),
      };
      if (!p.isOpen && annualSchedules[today]?.type === "closed") {
        delete annualSchedules[today];
        nextAvailability.annualSchedules = annualSchedules;
      }
      return {
        ...p,
        isOpen: !p.isOpen,
        availability: nextAvailability,
      };
    });
  };
  return (
    <>
      <PageHead
        title="Shop overview"
        action={
          <div className="flex gap-2">
            <StatusBadge
              s={
                {
                  pending: "Pending",
                  approved: "Approved",
                  rejected: "Rejected",
                  suspended: "Suspended",
                }[shop.status]
              }
            />
            <StatusBadge
              s={
                closure.isClosed
                  ? "Emergency Closed"
                  : shop.isOpen
                    ? "Open"
                    : "Closed"
              }
            />
          </div>
        }
      />
      {prim && (
        <img
          src={prim.url}
          alt=""
          className="w-full aspect-[21/7] object-cover rounded-md border border-khaki"
        />
      )}
      <div className="flex flex-wrap items-start justify-between gap-3 mt-5">
        <div>
          <h2 className="text-4xl">{shop.name}</h2>
          <p className="text-sm text-coffee/70 mt-1 flex flex-wrap gap-x-4">
            <span className="flex items-center gap-1">
              <MapPin size={14} />
              {shop.address}
            </span>
            <span className="flex items-center gap-1">
              <Clock size={14} />
              {shop.hours.open} - {shop.hours.close}
            </span>
            {shop.rating > 0 && <Rating v={shop.rating} />}
          </p>
        </div>
        {shop.status === "approved" && (
          <div className="flex flex-wrap gap-2">
            <button
              className={shop.isOpen ? "btn-ghost" : "btn"}
              onClick={toggleShop}
            >
              {shop.isOpen ? "Close shop" : "Open shop"}
            </button>
          </div>
        )}
      </div>
      <p className="text-xs text-coffee/60 mt-2">
        Regular hours are {shop.hours.open} - {shop.hours.close}; you can
        manually open or close the shop when needed. Shop status is separate
        from each barber's availability and each service's enabled state.
      </p>

      {shop.status === "approved" && (
        <EmergencyClosure
          shop={shop}
          onUpdate={(nextAvail) =>
            updateShop(shop.id, (p) => ({
              ...p,
              availability: nextAvail,
              isOpen: nextAvail.temporaryClosure?.active ? false : true,
            }))
          }
        />
      )}

      <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-3 mt-4 items-stretch">
        <div className="ov-card">
          <div className="label mb-3">Barbers</div>
          <div className="font-serif text-5xl">{barbers.length}</div>
        </div>
        <div className="ov-card">
          <div className="label mb-3">Services</div>
          {services.length ? (
            services.map((s) => (
              <div
                key={s.id}
                className="flex justify-between items-center text-sm py-2 border-b border-khaki last:border-0"
              >
                {s.name}
                <StatusBadge s={s.enabled ? "Enabled" : "Disabled"} />
              </div>
            ))
          ) : (
            <p className="text-sm text-coffee/60">No services yet.</p>
          )}
        </div>
        <div className="ov-card">
          <div className="label mb-3">Current queues</div>
          {barbers.length ? (
            barbers.map((b) => (
              <div
                key={b.id}
                className="flex justify-between items-center text-sm py-2 border-b border-khaki last:border-0"
              >
                {b.name}
                <span>{activeOf(queues[b.id]).length} waiting</span>
              </div>
            ))
          ) : (
            <p className="text-sm text-coffee/60">No barbers yet.</p>
          )}
        </div>
        <div className="ov-card flex flex-col justify-between">
          <div>
            <div className="label mb-3">Co-Owners</div>
            <div className="font-serif text-5xl">{(shop.coOwners || []).length}</div>
            <p className="text-xs text-coffee/60 mt-2">
              {(shop.coOwners || []).filter((c) => c.status === "active").length} active managers
            </p>
          </div>
          {sessionRole === "owner" && (
            <Link
              to="/owner/shop/co-owners"
              className="text-xs font-semibold text-brass hover:underline mt-4 block"
            >
              Manage Co-Owners &rarr;
            </Link>
          )}
        </div>
      </div>
      <Link
        to={`${base}/shop/details`}
        className="underline text-sm inline-block mt-8"
      >
        Edit shop details
      </Link>
    </>
  );
}
function useDraft(keys) {
  const { shop, up } = useOwner();
  const pick = () => Object.fromEntries(keys.map((k) => [k, shop[k]]));
  const [d, setD] = useState(pick);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(pick());
  const save = () => {
    up("shop", (p) => ({
      ...p,
      ...d,
      ...(p.status === "rejected" ? { status: "pending", rejection: "" } : {}),
    }));
    setSaved(true);
  };
  return {
    d,
    set: (k, v) => {
      setSaved(false);
      setD((p) => ({ ...p, [k]: v }));
    },
    dirty,
    save,
    cancel: () => setD(pick()),
    saved,
    shop,
  };
}
export function Details() {
  const x = useDraft(["name", "description", "contact", "address"]);
  return (
    <>
      <PageHead title="Shop details" sub="Changes only apply when you save." />
      <div className="owner-details-layout">
        <div className="owner-details-form">
          <div className="owner-details-fields">
            {[
              ["name", "Shop name"],
              ["contact", "Contact number"],
              ["address", "Address"],
            ].map(([k, l]) => (
              <label
                key={k}
                className={`owner-detail-field ${k === "address" ? "owner-detail-field-wide" : ""}`}
              >
                {l}
                <input
                  className="input"
                  value={x.d[k]}
                  onChange={(e) => x.set(k, e.target.value)}
                />
              </label>
            ))}
            <label className="owner-detail-field owner-detail-field-wide">
              Description
              <textarea
                rows={3}
                className="input"
                value={x.d.description}
                onChange={(e) => x.set("description", e.target.value)}
              />
            </label>
          </div>
          <SaveBar
            dirty={x.dirty}
            onSave={() => {
              if (!x.d.name?.trim() || !isValidShopName(x.d.name)) {
                notifyError("Enter a valid shop name (2 to 100 characters).");
                return;
              }
              if (!x.d.contact?.trim() || !isValidPhone(x.d.contact)) {
                notifyError("Enter a valid 10-digit Indian contact number.");
                return;
              }
              if (!x.d.address?.trim()) {
                notifyError("Address is required.");
                return;
              }
              x.save();
            }}
            onCancel={x.cancel}
            saved={x.saved}
          />
        </div>
        <aside className="owner-shop-preview">
          <div className="owner-panel-heading">
            <Store size={17} />
            Shop preview
          </div>
          <h2>{x.d.name || "Your shop name"}</h2>
          <p className="owner-preview-description">
            {x.d.description || "Your shop description will appear here."}
          </p>
          <div className="owner-preview-detail">
            <Phone size={15} />
            <span>{x.d.contact || "Contact number"}</span>
          </div>
          <div className="owner-preview-detail">
            <MapPin size={15} />
            <span>{x.d.address || "Shop address"}</span>
          </div>
          <span className="owner-preview-caption">
            This information helps customers recognize and contact your shop.
          </span>
        </aside>
      </div>
    </>
  );
}
export function Photos() {
  const x = useDraft(["photos"]);
  const [showRejection, setShowRejection] = useState(false);
  return (
    <>
      <PageHead
        title="Photos"
        sub="At least one photo is required. The primary photo is shown first to customers."
      />
      {x.shop.status === "rejected" && (
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <button
            type="button"
            className="btn-ghost"
            onClick={() => setShowRejection(true)}
          >
            View rejection reason
          </button>
          <span className="text-sm text-coffee/60">
            Saving changes will resubmit the shop for approval.
          </span>
        </div>
      )}
      <div className="owner-photos-page">
        <div className="owner-photos-gallery">
          <PhotoUploader
            photos={x.d.photos}
            onChange={(v) => x.set("photos", v)}
            error={x.d.photos.length ? "" : "At least one shop photo is required."}
          />
        </div>
        <SaveBar
          dirty={x.dirty && x.d.photos.length > 0}
          onSave={x.save}
          onCancel={x.cancel}
          saved={x.saved}
        />
      </div>
      {showRejection && (
        <Modal
          title="Admin rejection reason"
          subtitle="Feedback from the admin review."
          size="compact"
          onClose={() => setShowRejection(false)}
        >
          <div className="border border-rose/30 bg-rose/10 p-4 rounded-md text-rose whitespace-pre-wrap">
            {x.shop.rejection || "Admin requested changes before approval."}
          </div>
        </Modal>
      )}
    </>
  );
}
export function Location() {
  const x = useDraft(["address", "location"]);
  return (
    <>
      <PageHead
        title="Location"
        sub="The exact location customers use for directions."
      />
      <div className="owner-location-layout">
        <div className="owner-location-main">
          <LocationPicker
            address={x.d.address}
            onAddress={(v) => x.set("address", v)}
            location={x.d.location}
            onLocation={(v) => x.set("location", v)}
          />
          <SaveBar
            dirty={x.dirty && x.d.location?.confirmed}
            onSave={x.save}
            onCancel={x.cancel}
            saved={x.saved}
          />
        </div>
        <aside className="owner-location-summary">
          <div className="owner-panel-heading">
            <MapPin size={17} />
            Location summary
          </div>
          <div className="owner-location-summary-block">
            <span className="owner-summary-label">Shop address</span>
            <p>{x.d.address || "No address entered yet."}</p>
          </div>
          <div className="owner-location-summary-block">
            <span className="owner-summary-label">Map coordinates</span>
            <p>
              {x.d.location?.lat != null && x.d.location?.lng != null
                ? `${x.d.location.lat}, ${x.d.location.lng}`
                : "Set a pin to add coordinates."}
            </p>
          </div>
          <div
            className={`owner-location-confirmation ${x.d.location?.confirmed ? "is-confirmed" : ""}`}
          >
            <span className="owner-confirmation-dot" />
            {x.d.location?.confirmed
              ? "Location confirmed"
              : "Confirmation required"}
          </div>
          <p className="owner-location-note">
            Confirm the map pin before saving so customers can find the correct
            entrance.
          </p>
        </aside>
      </div>
    </>
  );
}
export function Hours() {
  const { shop, shops, updateShop } = useOwner();
  const [hoursTab, setHoursTab] = useState("weekly");
  const x = useDraft(["hours", "availability"]);
  const schedule = scheduleOf({
    availability: x.d.availability,
    hours: x.d.hours,
  });
  const bad = scheduleError(schedule);
  const change = (next) => {
    x.set("availability", withSchedule(x.d.availability || {}, next));
    x.set("hours", hoursFromSchedule(next));
  };
  const saveAnnual = (shopId, dates, entry) => {
    updateShop(shopId, (current) => {
      const annualSchedules = {
        ...(current.availability?.annualSchedules || {}),
      };
      dates.forEach((date) => {
        if (entry) annualSchedules[date] = entry;
        else delete annualSchedules[date];
      });
      return {
        ...current,
        availability: {
          ...(current.availability || {}),
          annualSchedules,
        },
      };
    }).then(() => {
      if (shopId !== shop.id) return;
      const nextAnnualSchedules = {
        ...(shop.availability?.annualSchedules || {}),
      };
      dates.forEach((date) => {
        if (entry) nextAnnualSchedules[date] = entry;
        else delete nextAnnualSchedules[date];
      });
      x.set("availability", {
        ...(shop.availability || {}),
        annualSchedules: nextAnnualSchedules,
      });
    }).catch(() => {
      notifyError("Could not save the annual schedule change.");
    });
  };
  return (
    <>
      <PageHead
        title="Opening hours"
        sub="Manage your regular weekly hours and dates with special schedules or closures."
      />
      <div className="owner-hours-page">
        <div className="owner-hours-tabs" role="tablist" aria-label="Opening hours sections">
          <button
            id="owner-hours-weekly-tab"
            type="button"
            role="tab"
            aria-selected={hoursTab === "weekly"}
            aria-controls="owner-hours-weekly-panel"
            className={hoursTab === "weekly" ? "is-active" : ""}
            onClick={() => setHoursTab("weekly")}
          >
            Weekly Schedule
          </button>
          <button
            id="owner-hours-annual-tab"
            type="button"
            role="tab"
            aria-selected={hoursTab === "annual"}
            aria-controls="owner-hours-annual-panel"
            className={hoursTab === "annual" ? "is-active" : ""}
            onClick={() => setHoursTab("annual")}
          >
            Annual Calendar &amp; Special Closures
          </button>
        </div>
        <section
          id="owner-hours-weekly-panel"
          className="owner-hours-tab-panel"
          role="tabpanel"
          aria-labelledby="owner-hours-weekly-tab"
          hidden={hoursTab !== "weekly"}
        >
          <WeeklyHours schedule={schedule} onChange={change} error={bad} />
          <SaveBar
            dirty={x.dirty && !bad}
            onSave={x.save}
            onCancel={x.cancel}
            saved={x.saved}
          />
        </section>
        <section
          id="owner-hours-annual-panel"
          className="owner-hours-tab-panel"
          role="tabpanel"
          aria-labelledby="owner-hours-annual-tab"
          hidden={hoursTab !== "annual"}
        >
          <AnnualSchedule shop={shop} shops={shops} onSave={saveAnnual} />
          <div className="owner-emergency-closure">
          <EmergencyClosure
            shop={shop}
            onUpdate={(nextAvail) =>
              updateShop(shop.id, (p) => ({
                ...p,
                availability: nextAvail,
                isOpen: nextAvail.isOpen !== false,
              }))
            }
          />
          </div>
        </section>
      </div>
    </>
  );
}
export function Policies() {
  const x = useDraft(["policy"]);
  const { shops, owner, applyPolicyToAllShops, sessionRole } = useOwner();
  const empty = Object.values(x.d.policy).some((v) => !v.trim());
  const mine = shops.filter((s) => s.ownerId === owner?.id);
  const [busy, setBusy] = useState(false);
  const applyAll = async () => {
    setBusy(true);
    try {
      const n = await applyPolicyToAllShops(x.d.policy);
      notifySuccess(`These policies now apply to all ${n} of your shops.`);
    } catch (e) {
      notifyError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <PageHead
        title="Shop policies"
        sub="Customers must accept these before paying."
      />
      <div className="owner-policies-layout">
        <div className="owner-policies-grid">
          {Object.keys(x.d.policy).map((k) => (
            <label key={k} className="owner-policy-field">
              <span>{k} policy</span>
              <textarea
                rows={4}
                className="input"
                value={x.d.policy[k]}
                onChange={(e) =>
                  x.set("policy", { ...x.d.policy, [k]: e.target.value })
                }
              />
            </label>
          ))}
        </div>
        {empty && <p className="text-sm text-rose">All policies need text.</p>}
        <SaveBar
          dirty={x.dirty && !empty}
          onSave={x.save}
          onCancel={x.cancel}
          saved={x.saved}
        />
        {sessionRole === "owner" && mine.length > 1 && (
          <div className="md:col-span-2 pt-4 border-t border-khaki">
            <button
              type="button"
              className="btn-ghost"
              disabled={busy || empty}
              onClick={applyAll}
            >
              {busy
                ? "Applying..."
                : `Apply these policies to all my shops (${mine.length})`}
            </button>
          </div>
        )}
      </div>
    </>
  );
}
