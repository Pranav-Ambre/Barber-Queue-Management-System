import { useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  Eye,
  Gift,
  ImagePlus,
  Pause,
  Pencil,
  Play,
  Plus,
  Search,
  Scissors,
  Sparkles,
  Tag,
  Users,
  X,
} from "lucide-react";
import { Modal, PageHead } from "../../components/common/ui";
import SearchableServiceSelector from "../../components/common/SearchableServiceSelector";
import useConfirmDialog from "../../components/common/useConfirmDialog";
import { useOwner } from "../../hooks/useOwnerStore";
import { api } from "../../services/api";
import { ACCEPTED, MAX_MB, uploadImage } from "../../services/upload";
import { notifyError, notifySuccess } from "../../utils/toast";

const emptyForm = () => ({
  title: "", description: "", imageUrl: "", terms: "", offerType: "discount", newCustomerOnly: false, happyHourEnabled: false, happyHourStartTime: "", happyHourEndTime: "", happyHourDays: [], freeQuantity: 1, maxRewardCount: 1, rewardSelectionEnabled: true, requiredQuantities: {}, rewardServiceId: "", rewardServiceIds: [], discountType: "percentage", discountValue: "",
  startsAt: "", endsAt: "", allServices: true, serviceIds: [], allBarbers: true, barberIds: [],
  minimumAmount: "0", maximumDiscount: "", usageLimit: "", perCustomerLimit: "", promoCode: "", status: "draft",
});
const localInput = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};
const minimumEndDateTime = (start, fallback) => {
  const minimum = start ? new Date(start) : new Date(fallback);
  if (Number.isNaN(minimum.getTime())) return localInput(new Date());
  if (start) minimum.setMinutes(minimum.getMinutes() + 1);
  return localInput(minimum);
};
const toApiDate = (value) => value ? new Date(value).toISOString() : "";
const dateLabel = (value) => value ? new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "Not scheduled";
const WEEKDAYS = [{ id: "Mon", label: "Monday" }, { id: "Tue", label: "Tuesday" }, { id: "Wed", label: "Wednesday" }, { id: "Thu", label: "Thursday" }, { id: "Fri", label: "Friday" }, { id: "Sat", label: "Saturday" }, { id: "Sun", label: "Sunday" }];
const formatClockTime = (value) => {
  if (!value) return "";
  const [hour, minute] = String(value).slice(0, 5).split(":").map(Number);
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, "0")}` : ""} ${hour >= 12 ? "PM" : "AM"}`;
};
const happyHourLabel = (offer) => {
  if (!offer.happyHourEnabled) return "";
  const days = offer.happyHourDays?.length
    ? WEEKDAYS.filter((day) => offer.happyHourDays.includes(day.id)).map((day) => day.label).join(", ")
    : "Every day";
  return `Happy Hour ${formatClockTime(offer.happyHourStartTime)}–${formatClockTime(offer.happyHourEndTime)} · ${days}`;
};
const validateHappyHour = (values) => {
  if (!values.happyHourEnabled) return "";
  const pattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (!pattern.test(values.happyHourStartTime || "") || !pattern.test(values.happyHourEndTime || "")) return "Enter a valid Happy-Hour start and end time.";
  if (values.happyHourStartTime === values.happyHourEndTime) return "Happy-Hour end time must differ from its start time.";
  return "";
};
const fromScheme = (scheme) => {
  const serviceIds = (scheme.serviceIds || []).map(String);
  const configuredRewards = scheme.rewardServiceIds?.length ? scheme.rewardServiceIds : scheme.rewardServiceId ? [String(scheme.rewardServiceId)] : [];
  const rewardServiceIds = scheme.offerType === "bogo" ? configuredRewards.map(String).filter((id) => !serviceIds.includes(id)) : configuredRewards.map(String);
  return { ...scheme, serviceIds, newCustomerOnly: Boolean(scheme.newCustomerOnly), happyHourEnabled: Boolean(scheme.happyHourEnabled), happyHourStartTime: String(scheme.happyHourStartTime || "").slice(0, 5), happyHourEndTime: String(scheme.happyHourEndTime || "").slice(0, 5), happyHourDays: (scheme.happyHourDays || []).map(String), freeQuantity: scheme.freeQuantity || 1, rewardSelectionEnabled: scheme.offerType === "bogo" ? Boolean(scheme.rewardSelectionEnabled) : true, allServices: scheme.offerType === "bogo" ? false : scheme.allServices, requiredQuantities: Object.fromEntries(serviceIds.map((id) => [id, scheme.requiredQuantities?.[id] || 1])), rewardServiceIds, rewardServiceId: rewardServiceIds[0] || "", maxRewardCount: scheme.maxRewardCount || scheme.freeQuantity || 1, status: scheme.storedStatus || scheme.status, startsAt: localInput(scheme.startsAt), endsAt: localInput(scheme.endsAt) };
};
const validateOfferDates = (values, isNewOffer) => {
  const start = values.startsAt ? new Date(values.startsAt) : null;
  const end = values.endsAt ? new Date(values.endsAt) : null;
  const now = new Date();
  now.setSeconds(0, 0);
  if ((start && Number.isNaN(start.getTime())) || (end && Number.isNaN(end.getTime()))) return "Enter valid start and end dates.";
  if (start && end && end <= start) return "End date must be later than start date.";
  if (isNewOffer && start && start < now) return "Start date cannot be in the past for a new offer.";
  if (isNewOffer && end && end < now) return "End date cannot be in the past for a new offer.";
  return "";
};

const offerStatusLabel = (status) => ({
  active: "Active",
  scheduled: "Scheduled",
  draft: "Draft",
  expired: "Expired",
  paused: "Paused",
}[status] || "Draft");
const offerStatusClass = (status) => ({
  active: "is-active",
  scheduled: "is-scheduled",
  draft: "is-draft",
  expired: "is-expired",
  paused: "is-paused",
}[status] || "is-draft");
const offerDiscountLabel = (offer) => {
  if (offer.offerType === "bogo") return "Buy services, get a free service";
  const value = Number(offer.discountValue);
  return offer.discountType === "percentage"
    ? `${value || "—"}% off`
    : `₹${Number.isFinite(value) ? value.toFixed(2) : "—"} off`;
};
const OFFER_FILTERS = [
  ["all", "All"],
  ["active", "Active"],
  ["scheduled", "Scheduled"],
  ["draft", "Draft"],
  ["expired", "Expired"],
];

export default function Schemes() {
  const { currentShopId, shop, services, barbers, shopsLoading } = useOwner();
  const [rows, setRows] = useState([]);
  const [form, setForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [dateError, setDateError] = useState("");
  const [happyHourError, setHappyHourError] = useState("");
  const [minimumStartDateTime, setMinimumStartDateTime] = useState(() =>
    localInput(new Date()),
  );
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();

  useEffect(() => {
    let cancelled = false;
    if (!currentShopId) { setRows([]); return undefined; }
    setLoading(true);
    api.get(`/schemes/manage/${currentShopId}`, { toastOnError: false })
      .then(({ data }) => { if (!cancelled) { setRows(data || []); setError(""); } })
      .catch((e) => { if (!cancelled) setError(e.response?.data?.message || "Could not load offers."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [currentShopId]);

  const beginEdit = (scheme = null) => {
    setMinimumStartDateTime(localInput(new Date()));
    setError(""); setMessage(""); setDateError(""); setHappyHourError(""); setEditingId(scheme?.id || null);
    setForm(scheme ? fromScheme(scheme) : emptyForm());
  };
  const set = (key, value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setDate = (key, value) => {
    const next = { ...form, [key]: value };
    setForm(next);
    setDateError(validateOfferDates(next, !editingId));
  };
  const toggleId = (key, id) => setForm((prev) => {
    const removing = prev[key].includes(id);
    const next = { ...prev, [key]: removing ? prev[key].filter((item) => item !== id) : [...prev[key], id] };
    if (key === "serviceIds" && removing) {
      const requiredQuantities = { ...prev.requiredQuantities };
      delete requiredQuantities[id];
      next.requiredQuantities = requiredQuantities;
    } else if (key === "serviceIds" && prev.offerType === "bogo") {
      next.requiredQuantities = { ...prev.requiredQuantities, [id]: prev.requiredQuantities?.[id] || 1 };
      next.rewardServiceIds = prev.rewardServiceIds.filter((rewardId) => rewardId !== id);
      next.rewardServiceId = next.rewardServiceIds[0] || "";
    }
    return next;
  });

  const chooseImage = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!ACCEPTED.includes(file.type)) return setError("Choose a JPG, PNG, or WebP image.");
    if (file.size > MAX_MB * 1024 * 1024) return setError(`Choose an image smaller than ${MAX_MB} MB.`);
    setUploading(true); setError("");
    try {
      const image = await uploadImage(file, `barber-queue/shops/${currentShopId}/schemes`);
      set("imageUrl", image.url);
    } catch (e) {
      setError(e.response?.data?.message || e.message || "Image upload failed. Try again.");
    } finally { setUploading(false); }
  };

  const save = async (event) => {
    event.preventDefault();
    if (saving || uploading) return;
    const invalidDates = validateOfferDates(form, !editingId);
    setDateError(invalidDates);
    const invalidHappyHour = validateHappyHour(form);
    setHappyHourError(invalidHappyHour);
    if (invalidDates || invalidHappyHour) return;
    setSaving(true); setError(""); setMessage("");
    const body = {
      ...form, startsAt: toApiDate(form.startsAt), endsAt: toApiDate(form.endsAt),
      discountValue: Number(form.discountValue), minimumAmount: Number(form.minimumAmount || 0),
      maximumDiscount: form.maximumDiscount, usageLimit: form.usageLimit, perCustomerLimit: form.perCustomerLimit,
    };
    try {
      const { data } = editingId
        ? await api.patch(`/schemes/manage/${currentShopId}/${editingId}`, body, { toastOnError: false })
        : await api.post(`/schemes/manage/${currentShopId}`, body, { toastOnError: false });
      setRows((items) => [data.scheme, ...items.filter((item) => item.id !== data.scheme.id)]);
      setForm(null); setEditingId(null); setMessage("Offer saved.");
      notifySuccess("Offer saved.");
    } catch (e) {
      setError(e.response?.data?.message || "Could not save this offer.");
      notifyError(e.response?.data?.message || "Could not save this offer.");
    } finally { setSaving(false); }
  };

  const changeStatus = async (scheme) => {
    const status = scheme.storedStatus === "paused" ? "active" : "paused";
    if (status === "paused") {
      const confirmed = await confirm(
        `Deactivate “${scheme.title}”? Customers will no longer be able to use this offer.`,
        { title: "Deactivate this offer?", confirmLabel: "Deactivate offer" },
      );
      if (!confirmed) return;
    }
    try {
      const { data } = await api.patch(`/schemes/manage/${currentShopId}/${scheme.id}`, {
        ...scheme,
        startsAt: toApiDate(localInput(scheme.startsAt)),
        endsAt: toApiDate(localInput(scheme.endsAt)),
        status,
      }, { toastOnError: false });
      setRows((items) => items.map((item) => item.id === scheme.id ? data.scheme : item));
      notifySuccess(status === "paused" ? "Offer deactivated." : "Offer activated.");
    } catch (e) {
      const message = e.response?.data?.message || "Could not update offer status.";
      setError(message);
      notifyError(message);
    }
  };

  const offerCounts = {
    all: rows.length,
    active: rows.filter((offer) => offer.status === "active").length,
    scheduled: rows.filter((offer) => offer.status === "scheduled").length,
    draft: rows.filter((offer) => offer.storedStatus === "draft").length,
    expired: rows.filter((offer) => offer.status === "expired").length,
  };
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const visibleRows = rows.filter((offer) => {
    const status = offer.status || offer.storedStatus || "draft";
    if (statusFilter !== "all" && status !== statusFilter) return false;
    if (typeFilter !== "all" && offer.offerType !== typeFilter) return false;
    if (!normalizedQuery) return true;
    const applicableServices = offer.allServices
      ? "all shop services"
      : (offer.serviceIds || []).map((id) => services.find((service) => String(service.id) === String(id))?.name || "").join(" ");
    return [offer.title, offer.description, offer.promoCode, applicableServices]
      .some((value) => String(value || "").toLocaleLowerCase().includes(normalizedQuery));
  });

  if (shopsLoading) return <p className="text-soft">Loading shop…</p>;
  if (!currentShopId || !shop) return <p className="text-soft">Select a shop to manage its offers.</p>;

  const statisticCards = [
    { label: "Total offers", value: rows.length, icon: Tag },
    { label: "Active offers", value: offerCounts.active, icon: Check },
    { label: "Draft offers", value: offerCounts.draft, icon: Pencil },
    { label: "Expired offers", value: offerCounts.expired, icon: Clock3 },
  ];

  const clearForm = () => {
    setForm(null);
    setEditingId(null);
    setError("");
    setDateError("");
    setHappyHourError("");
  };

  return (
    <div className="owner-schemes-page">
      {confirmationDialog}
      <PageHead
        title="Schemes & Offers"
        sub={`Create and manage customer offers for ${shop.name}.`}
        action={!form && (
          <button type="button" className="owner-schemes-create" onClick={() => beginEdit()}>
            <Plus size={17} />
            Create Offer
          </button>
        )}
      />

      {message && !form && <p className="owner-schemes-notice" role="status">{message}</p>}
      {error && !form && <p className="owner-schemes-error" role="alert">{error}</p>}

      {form ? (
        <form className="owner-schemes-editor" onSubmit={save}>
          <div className="owner-schemes-editor-heading">
            <div>
              <p className="owner-schemes-eyebrow">{editingId ? "Offer workspace" : "New campaign"}</p>
              <h2>{editingId ? "Edit offer" : "Create an offer"}</h2>
              <p>Set the offer details, audience and timing. Your changes stay in this form until saved.</p>
            </div>
            <button type="button" className="owner-schemes-close" onClick={clearForm} aria-label="Close editor">
              <X size={19} />
            </button>
          </div>

          {error && <p className="owner-schemes-error" role="alert">{error}</p>}

          <div className="owner-schemes-editor-grid">
            <div className="owner-schemes-sections">
              <details className="owner-schemes-section" open>
                <summary>
                  <span className="owner-schemes-section-number">01</span>
                  <span><strong>Basic information</strong><small>Give your offer a name and a clear identity.</small></span>
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="owner-schemes-section-content">
                  <div className="owner-schemes-field-grid">
                    <label className="owner-schemes-field">
                      <span>Offer title</span>
                      <input className="input" maxLength={120} required value={form.title} onChange={(event) => set("title", event.target.value)} placeholder="e.g. The Weekend Refresh" />
                    </label>
                    <label className="owner-schemes-field">
                      <span>Offer type</span>
                      <select className="input" value={form.offerType || "discount"} onChange={(event) => setForm((previous) => ({ ...previous, offerType: event.target.value, allServices: event.target.value === "bogo" ? false : previous.allServices }))}>
                        <option value="discount">Discount</option>
                        <option value="bogo">Buy services, get a free service</option>
                      </select>
                    </label>
                    <label className="owner-schemes-field">
                      <span>Status</span>
                      <select className="input" value={form.status} onChange={(event) => set("status", event.target.value)}>
                        <option value="draft">Draft</option>
                        <option value="active">Active / Scheduled</option>
                        <option value="paused">Inactive (paused)</option>
                      </select>
                    </label>
                  </div>
                  <label className="owner-schemes-field">
                    <span>Description</span>
                    <textarea className="input min-h-24" maxLength={2000} required value={form.description} onChange={(event) => set("description", event.target.value)} placeholder="Describe what customers get and what makes this offer special." />
                  </label>
                  <div className="owner-schemes-image-field">
                    <div>
                      <p className="owner-schemes-field-label">Offer image</p>
                      <p className="owner-schemes-help">Use a JPG, PNG or WebP image up to {MAX_MB} MB.</p>
                    </div>
                    <label className="owner-schemes-upload">
                      <ImagePlus size={16} />
                      {uploading ? "Uploading…" : form.imageUrl ? "Replace image" : "Upload image"}
                      <input type="file" className="sr-only" accept={ACCEPTED.join(",")} onChange={chooseImage} disabled={uploading} />
                    </label>
                    {form.imageUrl && (
                      <div className="owner-schemes-image-thumb">
                        <img src={form.imageUrl} alt="Selected offer artwork" />
                        <button type="button" onClick={() => set("imageUrl", "")} aria-label="Remove offer image"><X size={15} /></button>
                      </div>
                    )}
                  </div>
                </div>
              </details>

              <details className="owner-schemes-section">
                <summary>
                  <span className="owner-schemes-section-number">02</span>
                  <span><strong>Discount & eligibility</strong><small>Choose the benefit and who can use it.</small></span>
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="owner-schemes-section-content">
                  {form.offerType === "bogo" ? (
                    <div className="owner-schemes-field-grid">
                      <label className="owner-schemes-field">
                        <span>Maximum free rewards</span>
                        <input className="input" type="number" min="1" max="100" step="1" required value={form.maxRewardCount ?? 1} onChange={(event) => setForm((previous) => ({ ...previous, maxRewardCount: event.target.value, rewardSelectionEnabled: true }))} />
                        <small className="owner-schemes-help">Maximum rewards a customer may select.</small>
                      </label>
                      <label className="owner-schemes-check">
                        <input type="checkbox" checked={form.rewardSelectionEnabled} onChange={(event) => set("rewardSelectionEnabled", event.target.checked)} />
                        <span><strong>Let customers choose their free rewards</strong><small>Otherwise the reward is applied automatically.</small></span>
                      </label>
                    </div>
                  ) : (
                    <div className="owner-schemes-field-grid">
                      <label className="owner-schemes-field">
                        <span>Discount type</span>
                        <select className="input" value={form.discountType} onChange={(event) => set("discountType", event.target.value)}>
                          <option value="percentage">Percentage (%)</option>
                          <option value="fixed">Fixed amount (₹)</option>
                        </select>
                      </label>
                      <label className="owner-schemes-field">
                        <span>Discount value</span>
                        <input className="input" type="number" min="0.01" max={form.discountType === "percentage" ? "100" : undefined} step="0.01" required value={form.discountValue} onChange={(event) => set("discountValue", event.target.value)} placeholder={form.discountType === "percentage" ? "e.g. 15" : "e.g. 100"} />
                      </label>
                    </div>
                  )}

                  <div className="owner-schemes-field-grid">
                    <label className="owner-schemes-field">
                      <span>Minimum booking amount (₹)</span>
                      <input className="input" type="number" min="0" step="0.01" value={form.minimumAmount} onChange={(event) => set("minimumAmount", event.target.value)} placeholder="0" />
                    </label>
                    <label className="owner-schemes-field">
                      <span>Maximum discount (₹, optional)</span>
                      <input className="input" type="number" min="0" step="0.01" value={form.maximumDiscount} onChange={(event) => set("maximumDiscount", event.target.value)} placeholder="No maximum" />
                    </label>
                  </div>

                  <fieldset className="owner-schemes-option-group">
                    <legend>{form.offerType === "bogo" ? "Required paid services" : "Applicable services"}</legend>
                    {form.offerType !== "bogo" && (
                      <label className="owner-schemes-check owner-schemes-check-inline">
                        <input type="checkbox" checked={form.allServices} onChange={(event) => set("allServices", event.target.checked)} />
                        <span><strong>All shop services</strong><small>Apply this offer to every service.</small></span>
                      </label>
                    )}
                    {(form.offerType === "bogo" || !form.allServices) && (
                      <SearchableServiceSelector
                        services={services}
                        selectedIds={form.serviceIds}
                        label={form.offerType === "bogo" ? "Required paid services" : "Select services"}
                        placeholder="Search services by name…"
                        onSelect={(service) => toggleId("serviceIds", String(service.id))}
                        onRemove={(service) => toggleId("serviceIds", String(service.id))}
                        selectedContent={(service) => (
                          <>
                            <b>{service.name}</b> · ₹{Number(service.price).toFixed(2)}
                            {form.offerType === "bogo" && (
                              <label className="ml-2">Required qty <input
                                aria-label={`Required quantity for ${service.name}`}
                                className="input inline-block w-20 !py-1"
                                type="number"
                                min="1"
                                max="20"
                                step="1"
                                value={form.requiredQuantities?.[String(service.id)] ?? 1}
                                onChange={(event) => set("requiredQuantities", { ...form.requiredQuantities, [String(service.id)]: event.target.value })}
                                onClick={(event) => event.stopPropagation()}
                              /></label>
                            )}
                          </>
                        )}
                      />
                    )}
                  </fieldset>

                  {form.offerType === "bogo" && (
                    <div className="owner-schemes-option-group">
                      <p className="owner-schemes-field-label">Free reward choices</p>
                      <SearchableServiceSelector
                        services={services.filter((service) => !form.serviceIds.includes(String(service.id)))}
                        selectedIds={form.rewardServiceIds}
                        label="Select reward services"
                        placeholder="Search free reward services…"
                        onSelect={(service) => setForm((previous) => {
                          const id = String(service.id);
                          if (previous.serviceIds.includes(id)) return previous;
                          const rewardServiceIds = [...previous.rewardServiceIds, id];
                          return { ...previous, rewardServiceIds, rewardServiceId: rewardServiceIds[0] || "", rewardSelectionEnabled: true };
                        })}
                        onRemove={(service) => setForm((previous) => {
                          const rewardServiceIds = previous.rewardServiceIds.filter((id) => id !== String(service.id));
                          return { ...previous, rewardServiceIds, rewardServiceId: rewardServiceIds[0] || "", rewardSelectionEnabled: true };
                        })}
                      />
                    </div>
                  )}

                  <fieldset className="owner-schemes-option-group">
                    <legend>Barber restrictions</legend>
                    <label className="owner-schemes-check owner-schemes-check-inline">
                      <input type="checkbox" checked={form.allBarbers} onChange={(event) => set("allBarbers", event.target.checked)} />
                      <span><strong>All barbers</strong><small>Allow any barber at this shop.</small></span>
                    </label>
                    {!form.allBarbers && (
                      <div className="owner-schemes-choice-grid">
                        {barbers.map((barber) => (
                          <label key={barber.id} className="owner-schemes-choice">
                            <input type="checkbox" checked={form.barberIds.includes(String(barber.id))} onChange={() => toggleId("barberIds", String(barber.id))} />
                            <span>{barber.name}</span>
                          </label>
                        ))}
                      </div>
                    )}
                  </fieldset>

                  <label className="owner-schemes-check">
                    <input type="checkbox" checked={Boolean(form.newCustomerOnly)} onChange={(event) => set("newCustomerOnly", event.target.checked)} />
                    <span><strong>New customers only</strong><small>Only before a customer’s first completed booking. A pending payment temporarily reserves this offer.</small></span>
                  </label>
                </div>
              </details>

              <details className="owner-schemes-section">
                <summary>
                  <span className="owner-schemes-section-number">03</span>
                  <span><strong>Schedule & validity</strong><small>Set the offer window and optional happy hours.</small></span>
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="owner-schemes-section-content">
                  <div className="owner-schemes-field-grid">
                    <label className="owner-schemes-field">
                      <span>Starts at</span>
                      <input className="input" type="datetime-local" value={form.startsAt} onChange={(event) => setDate("startsAt", event.target.value)} />
                    </label>
                    <label className="owner-schemes-field">
                      <span>Ends at</span>
                      <input className="input" type="datetime-local" value={form.endsAt} onChange={(event) => setDate("endsAt", event.target.value)} />
                    </label>
                  </div>
                  {dateError && <p className="owner-schemes-error" role="alert">{dateError}</p>}
                  <fieldset className="owner-schemes-option-group">
                    <legend>Happy-hour schedule</legend>
                    <label className="owner-schemes-check owner-schemes-check-inline">
                      <input type="checkbox" checked={Boolean(form.happyHourEnabled)} onChange={(event) => { set("happyHourEnabled", event.target.checked); setHappyHourError(""); }} />
                      <span><strong>Limit this offer to a time window</strong><small>Uses the shop's local time (Asia/Kolkata).</small></span>
                    </label>
                    {form.happyHourEnabled && (
                      <>
                        <div className="owner-schemes-field-grid">
                          <label className="owner-schemes-field">
                            <span>Start time</span>
                            <input className="input" type="time" required value={form.happyHourStartTime} onChange={(event) => { set("happyHourStartTime", event.target.value); setHappyHourError(""); }} />
                          </label>
                          <label className="owner-schemes-field">
                            <span>End time (exclusive)</span>
                            <input className="input" type="time" required value={form.happyHourEndTime} onChange={(event) => { set("happyHourEndTime", event.target.value); setHappyHourError(""); }} />
                          </label>
                        </div>
                        <fieldset className="owner-schemes-days">
                          <legend>Applicable days <small>Leave all unchecked for every day.</small></legend>
                          <div>
                            {WEEKDAYS.map((day) => (
                              <label key={day.id}>
                                <input type="checkbox" checked={(form.happyHourDays || []).includes(day.id)} onChange={() => setForm((previous) => ({ ...previous, happyHourDays: previous.happyHourDays.includes(day.id) ? previous.happyHourDays.filter((item) => item !== day.id) : [...previous.happyHourDays, day.id] }))} />
                                {day.label.slice(0, 3)}
                              </label>
                            ))}
                          </div>
                        </fieldset>
                        <p className="owner-schemes-help">For overnight windows, selected days apply to the day the window starts; the end time is not included.</p>
                      </>
                    )}
                    {happyHourError && <p className="owner-schemes-error" role="alert">{happyHourError}</p>}
                  </fieldset>
                </div>
              </details>

              <details className="owner-schemes-section">
                <summary>
                  <span className="owner-schemes-section-number">04</span>
                  <span><strong>Usage limits & terms</strong><small>Keep usage controlled and expectations clear.</small></span>
                  <ChevronDown size={18} aria-hidden="true" />
                </summary>
                <div className="owner-schemes-section-content">
                  <div className="owner-schemes-field-grid">
                    <label className="owner-schemes-field">
                      <span>Total usage limit <small>Optional</small></span>
                      <input className="input" type="number" min="1" step="1" value={form.usageLimit} onChange={(event) => set("usageLimit", event.target.value)} placeholder="Unlimited" />
                    </label>
                    <label className="owner-schemes-field">
                      <span>Uses per customer <small>Optional</small></span>
                      <input className="input" type="number" min="1" step="1" value={form.perCustomerLimit} onChange={(event) => set("perCustomerLimit", event.target.value)} placeholder="Unlimited" />
                    </label>
                  </div>
                  <label className="owner-schemes-field">
                    <span>Promo code <small>Optional</small></span>
                    <input className="input uppercase" maxLength={32} value={form.promoCode} onChange={(event) => set("promoCode", event.target.value.toUpperCase())} placeholder="Leave blank to apply automatically when eligible" />
                  </label>
                  <label className="owner-schemes-field">
                    <span>Terms and conditions <small>Optional</small></span>
                    <textarea className="input min-h-24" maxLength={4000} value={form.terms} onChange={(event) => set("terms", event.target.value)} placeholder="Add any conditions customers should know about." />
                  </label>
                </div>
              </details>

              <div className="owner-schemes-form-actions">
                <button className="owner-schemes-create" disabled={saving || uploading}>
                  {saving ? "Saving…" : editingId ? "Save changes" : "Save offer"}
                </button>
                <button type="button" className="owner-schemes-cancel" disabled={saving} onClick={clearForm}>Cancel</button>
              </div>
            </div>

            <aside className="owner-schemes-preview">
              <div className="owner-schemes-preview-heading">
                <span>Live preview</span>
                <span>Customer view</span>
              </div>
              <article className="owner-schemes-preview-card">
                {form.imageUrl ? (
                  <img className="owner-schemes-preview-image" src={form.imageUrl} alt="" />
                ) : (
                  <div className="owner-schemes-preview-placeholder"><Gift size={27} /><span>BARBER QUEUE · OFFER</span></div>
                )}
                <div className="owner-schemes-preview-body">
                  <div className="owner-schemes-preview-badges">
                    <span className={`owner-schemes-status ${offerStatusClass(form.status)}`}>{offerStatusLabel(form.status)}</span>
                    <span className="owner-schemes-discount">{offerDiscountLabel(form)}</span>
                  </div>
                  <h3>{form.title || "Your offer title"}</h3>
                  <p>{form.description || "Your offer description will appear here for customers."}</p>
                  <div className="owner-schemes-preview-meta">
                    <span><CalendarDays size={14} />{form.startsAt ? dateLabel(form.startsAt) : "Start date not set"}</span>
                    <span><Tag size={14} />{form.promoCode || "Automatic when eligible"}</span>
                  </div>
                  {form.happyHourEnabled && <p className="owner-schemes-preview-happy"><Clock3 size={14} />{happyHourLabel(form)}</p>}
                </div>
              </article>
              <p className="owner-schemes-preview-note">Preview updates as you edit. Final availability follows your offer rules.</p>
            </aside>
          </div>
        </form>
      ) : (
        <>
          <section className="owner-schemes-stats" aria-label="Offer statistics">
            {statisticCards.map(({ label, value, icon: Icon }) => (
              <article key={label}>
                <span className="owner-schemes-stat-icon"><Icon size={17} /></span>
                <div><p>{label}</p><strong>{value.toLocaleString("en-IN")}</strong></div>
              </article>
            ))}
          </section>

          <section className="owner-schemes-toolbar" aria-label="Filter offers">
            <div className="owner-schemes-filter-tabs" role="group" aria-label="Offer status">
              {OFFER_FILTERS.map(([value, label]) => (
                <button type="button" key={value} className={statusFilter === value ? "is-selected" : ""} aria-pressed={statusFilter === value} onClick={() => setStatusFilter(value)}>
                  {label}<span>{offerCounts[value]}</span>
                </button>
              ))}
            </div>
            <div className="owner-schemes-filter-controls">
              <label className="owner-schemes-search">
                <Search size={17} aria-hidden="true" />
                <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search offers…" aria-label="Search offers" />
              </label>
              <label className="owner-schemes-type-filter">
                <span className="sr-only">Filter by offer type</span>
                <select className="input" value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
                  <option value="all">All offer types</option>
                  <option value="discount">Discounts</option>
                  <option value="bogo">Buy one, get one</option>
                </select>
              </label>
            </div>
          </section>

          {loading ? (
            <div className="owner-schemes-loading">Loading your offers…</div>
          ) : rows.length === 0 ? (
            <div className="owner-schemes-empty">
              <span><Sparkles size={24} /></span>
              <h2>Your offer collection starts here</h2>
              <p>Create a campaign to give customers another reason to visit.</p>
              <button type="button" className="owner-schemes-create" onClick={() => beginEdit()}><Plus size={16} />Create your first offer</button>
            </div>
          ) : visibleRows.length === 0 ? (
            <div className="owner-schemes-empty">
              <span><Search size={22} /></span>
              <h2>No offers match these filters</h2>
              <p>Try a different search or clear the selected filters.</p>
              <button type="button" className="owner-schemes-cancel" onClick={() => { setQuery(""); setStatusFilter("all"); setTypeFilter("all"); }}>Clear filters</button>
            </div>
          ) : (
            <section className="owner-schemes-list" aria-label="Offers">
              {visibleRows.map((scheme) => {
                const status = scheme.status || scheme.storedStatus || "draft";
                const applicableServices = scheme.allServices
                  ? "All shop services"
                  : (scheme.serviceIds || []).map((id) => services.find((service) => String(service.id) === String(id))?.name || "Unavailable service").join(", ");
                const applicableBarbers = scheme.allBarbers
                  ? "All barbers"
                  : (scheme.barberIds || []).map((id) => barbers.find((barber) => String(barber.id) === String(id))?.name || "Unavailable barber").join(", ");
                return (
                  <article key={scheme.id} className="owner-schemes-offer-card">
                    <div className="owner-schemes-offer-art">
                      {scheme.imageUrl ? <img src={scheme.imageUrl} alt="" /> : <div><Gift size={25} /><span>BARBER QUEUE</span></div>}
                      <span className="owner-schemes-discount">{offerDiscountLabel(scheme)}</span>
                    </div>
                    <div className="owner-schemes-offer-content">
                      <div className="owner-schemes-offer-heading">
                        <div>
                          <p className="owner-schemes-eyebrow">{scheme.offerType === "bogo" ? "Service reward" : "Shop offer"}</p>
                          <h2>{scheme.title}</h2>
                        </div>
                        <span className={`owner-schemes-status ${offerStatusClass(status)}`}>{offerStatusLabel(status)}</span>
                      </div>
                      <p className="owner-schemes-offer-description">{scheme.description}</p>
                      <div className="owner-schemes-offer-meta">
                        <span><CalendarDays size={14} />{dateLabel(scheme.startsAt)} – {dateLabel(scheme.endsAt)}</span>
                        <span><Scissors size={14} />{applicableServices}</span>
                        <span><Users size={14} />{applicableBarbers}</span>
                        {scheme.promoCode && <span><Tag size={14} />Code: {scheme.promoCode}</span>}
                        {scheme.happyHourEnabled && <span><Clock3 size={14} />{happyHourLabel(scheme)}</span>}
                        {scheme.newCustomerOnly && <span><Sparkles size={14} />New customers only</span>}
                      </div>
                      <div className="owner-schemes-offer-actions">
                        <button type="button" className="owner-schemes-action-primary" onClick={() => beginEdit(scheme)}><Pencil size={15} />Edit</button>
                        <button type="button" className="owner-schemes-action" onClick={() => setViewing(scheme)}><Eye size={15} />View</button>
                        {scheme.storedStatus !== "draft" && (
                          <button type="button" className="owner-schemes-action" onClick={() => changeStatus(scheme)}>
                            {scheme.storedStatus === "paused" ? <Play size={15} /> : <Pause size={15} />}
                            {scheme.storedStatus === "paused" ? "Activate" : "Deactivate"}
                          </button>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </section>
          )}
        </>
      )}

      {viewing && (
        <Modal title={viewing.title} subtitle="Offer details and eligibility" size="large" onClose={() => setViewing(null)}>
          <div className="owner-schemes-view">
            {viewing.imageUrl && <img src={viewing.imageUrl} alt={`${viewing.title} offer`} />}
            <div className="owner-schemes-preview-badges">
              <span className={`owner-schemes-status ${offerStatusClass(viewing.status || viewing.storedStatus)}`}>{offerStatusLabel(viewing.status || viewing.storedStatus)}</span>
              <span className="owner-schemes-discount">{offerDiscountLabel(viewing)}</span>
            </div>
            <p>{viewing.description}</p>
            <dl>
              <div><dt>Validity</dt><dd>{dateLabel(viewing.startsAt)} – {dateLabel(viewing.endsAt)}</dd></div>
              <div><dt>Services</dt><dd>{viewing.allServices ? "All shop services" : (viewing.serviceIds || []).map((id) => services.find((service) => String(service.id) === String(id))?.name || "Unavailable service").join(", ")}</dd></div>
              {viewing.offerType === "bogo" && (
                <>
                  <div><dt>Required quantities</dt><dd>{(viewing.serviceIds || []).map((id) => `${viewing.requiredQuantities?.[id] || 1} × ${services.find((service) => String(service.id) === String(id))?.name || "Unavailable service"}`).join(", ")}</dd></div>
                  <div><dt>Free reward choices</dt><dd>{(viewing.rewardServiceIds?.length ? viewing.rewardServiceIds : viewing.rewardServiceId ? [viewing.rewardServiceId] : []).map((id) => services.find((service) => String(service.id) === String(id))?.name || "Unavailable service").join(", ") || "No reward services selected"}{viewing.rewardSelectionEnabled ? ` · Up to ${viewing.maxRewardCount || 1}` : " · Automatic reward"}</dd></div>
                </>
              )}
              <div><dt>Barbers</dt><dd>{viewing.allBarbers ? "All barbers" : (viewing.barberIds || []).map((id) => barbers.find((barber) => String(barber.id) === String(id))?.name || "Unavailable barber").join(", ")}</dd></div>
              <div><dt>Promo code</dt><dd>{viewing.promoCode || "Automatic when eligible"}</dd></div>
              {viewing.happyHourEnabled && <div><dt>Happy hour</dt><dd>{happyHourLabel(viewing)}</dd></div>}
              {viewing.newCustomerOnly && <div><dt>Eligibility</dt><dd>New customers only</dd></div>}
              {viewing.minimumAmount > 0 && <div><dt>Minimum booking</dt><dd>₹{Number(viewing.minimumAmount).toFixed(2)}</dd></div>}
              {viewing.maximumDiscount != null && <div><dt>Maximum discount</dt><dd>₹{Number(viewing.maximumDiscount).toFixed(2)}</dd></div>}
              {viewing.usageLimit != null && <div><dt>Total uses</dt><dd>{viewing.usageLimit}</dd></div>}
              {viewing.perCustomerLimit != null && <div><dt>Uses per customer</dt><dd>{viewing.perCustomerLimit}</dd></div>}
              {viewing.terms && <div><dt>Terms & conditions</dt><dd>{viewing.terms}</dd></div>}
            </dl>
          </div>
        </Modal>
      )}
    </div>
  );
}
