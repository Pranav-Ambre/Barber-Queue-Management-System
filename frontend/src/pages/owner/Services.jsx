  import { useState } from "react";
  import {
    CalendarDays,
    CheckCircle2,
    Clock3,
    Layers3,
    Pause,
    Pencil,
    Play,
    Plus,
    Search,
    Scissors,
    Trash2,
    Users,
    Wallet,
  } from "lucide-react";
import { Link } from "react-router-dom";
import { useOwner } from "../../hooks/useOwnerStore";
import {
  PageHead,
  StatusBadge,
  Modal,
  Empty,
} from "../../components/common/ui";
import { activeOf } from "../../utils/ownerEta";
import { api } from "../../services/api";
export default function Services() {
  const { services, queues, barbers, up, addServiceToShop, currentShopId } =
    useOwner();
  const [edit, setEdit] = useState(null);
  const [warn, setWarn] = useState(null);
  const [availability, setAvailability] = useState(null);
  const [availabilityDate, setAvailabilityDate] = useState("");
  const [availabilityReason, setAvailabilityReason] = useState("");
  const [availabilityRows, setAvailabilityRows] = useState([]);
  const [availabilityBusy, setAvailabilityBusy] = useState(false);
  const [availabilityMessage, setAvailabilityMessage] = useState("");
  const [availabilityError, setAvailabilityError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const openAvailability = async (service) => {
    setAvailability(service);
    setAvailabilityDate("");
    setAvailabilityReason("");
    setAvailabilityMessage("");
    setAvailabilityError("");
    setAvailabilityRows([]);
    setAvailabilityBusy(true);
    try {
      const { data } = await api.get(`/shops/${currentShopId}/services/${service.id}/unavailability`);
      setAvailabilityRows(data);
    } catch (error) {
      setAvailabilityError(error.response?.data?.message || "Could not load unavailable dates.");
      setAvailabilityRows([]);
    } finally {
      setAvailabilityBusy(false);
    }
  };
  const saveAvailability = async () => {
    if (!availabilityDate) return setAvailabilityError("Select a date.");
    setAvailabilityBusy(true);
    setAvailabilityError("");
    setAvailabilityMessage("");
    try {
      const { data } = await api.post(`/shops/${currentShopId}/services/${availability.id}/unavailability`, {
        date: availabilityDate,
        reason: availabilityReason,
      });
      setAvailabilityRows((rows) => [...rows.filter((row) => row.date !== data.restriction.date), data.restriction].sort((a, b) => a.date.localeCompare(b.date)));
      setAvailabilityMessage(data.message || "Availability restriction saved.");
      setAvailabilityDate("");
      setAvailabilityReason("");
    } catch (error) {
      setAvailabilityError(error.response?.data?.message || "Could not save this restriction.");
    } finally {
      setAvailabilityBusy(false);
    }
  };
  const removeAvailability = async (row) => {
    setAvailabilityBusy(true);
    setAvailabilityError("");
    setAvailabilityMessage("");
    try {
      const { data } = await api.delete(`/shops/${currentShopId}/services/${availability.id}/unavailability/${row.id}`);
      setAvailabilityRows((rows) => rows.filter((item) => item.id !== row.id));
      setAvailabilityMessage(data.message || "Availability restriction removed.");
    } catch (error) {
      setAvailabilityError(error.response?.data?.message || "Could not remove this restriction.");
    } finally {
      setAvailabilityBusy(false);
    }
  };
  const queued = (id) =>
    Object.values(queues)
      .flatMap(activeOf)
      .filter((e) => e.service === id).length;
  const enabledCount = services.filter((service) => service.enabled).length;
  const disabledCount = services.length - enabledCount;
  const visibleServices = services.filter((service) => {
    const matchesQuery = service.name.toLowerCase().includes(query.trim().toLowerCase());
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "enabled" && service.enabled) ||
      (statusFilter === "disabled" && !service.enabled);
    return matchesQuery && matchesStatus;
  });
  const toggle = (s) => {
    if (s.enabled && queued(s.id)) return setWarn({ s, kind: "disable" });
    up("services", (l) =>
      l.map((x) => (x.id === s.id ? { ...x, enabled: !x.enabled } : x)),
    );
  };
  const save = async () => {
    const s = edit;
    if (!s.name.trim() || !(+s.price > 0) || !(+s.duration > 0))
      return setEdit({
        ...s,
        err: "Enter a name, positive price and positive duration.",
      });
    try {
      if (s.id)
        up("services", (l) =>
          l.map((x) =>
            x.id === s.id
              ? { ...x, name: s.name, price: +s.price, duration: +s.duration }
              : x,
          ),
        );
      else
        await addServiceToShop(currentShopId, {
          name: s.name,
          price: +s.price,
          duration: +s.duration,
        });
      setEdit(null);
    } catch (e) {
      setEdit({ ...s, err: e.message });
    }
  };
  return (
    <div className="owner-services-page">
      <PageHead
        title="Services"
        sub="Disabling a service blocks new bookings only. Customers already in a queue stay."
        action={
          <div className="owner-services-page-actions">
            <Link className="btn-ghost" to="/owner/all-services">
              <Layers3 size={16} />
              All shop services
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => setEdit({ name: "", price: "", duration: "" })}
            >
              <Plus size={16} />
              Add service
            </button>
          </div>
        }
      />
      <section className="owner-services-summary" aria-label="Service summary">
        <article>
          <span><Scissors size={18} /></span>
          <div><p>Total services</p><strong>{services.length.toLocaleString("en-IN")}</strong></div>
        </article>
        <article>
          <span><CheckCircle2 size={18} /></span>
          <div><p>Enabled</p><strong>{enabledCount.toLocaleString("en-IN")}</strong></div>
        </article>
        <article>
          <span><Pause size={18} /></span>
          <div><p>Disabled</p><strong>{disabledCount.toLocaleString("en-IN")}</strong></div>
        </article>
      </section>
      <section className="owner-services-toolbar" aria-label="Filter services">
        <label className="owner-services-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search services..."
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search services"
          />
        </label>
        <div className="owner-services-status-filter" role="group" aria-label="Filter by status">
          {[
            ["all", "All", services.length],
            ["enabled", "Enabled", enabledCount],
            ["disabled", "Disabled", disabledCount],
          ].map(([value, label, count]) => (
            <button
              type="button"
              key={value}
              className={statusFilter === value ? "is-active" : ""}
              aria-pressed={statusFilter === value}
              onClick={() => setStatusFilter(value)}
            >
              {label}<span>{count}</span>
            </button>
          ))}
        </div>
      </section>
      {!services.length ? (
        <div className="owner-services-empty">
          <Empty title="No services yet" text="Add services customers can book." />
        </div>
      ) : !visibleServices.length ? (
        <div className="owner-services-empty">
          <Empty
            title="No matching services"
            text="Try another search or status filter."
            action={
              <button
                type="button"
                className="btn-ghost mt-4"
                onClick={() => {
                  setQuery("");
                  setStatusFilter("all");
                }}
              >
                Clear filters
              </button>
            }
          />
        </div>
      ) : (
        <section className="owner-services-list" aria-label="Shop services">
          {visibleServices.map((s) => {
            const assignedBarbers = barbers.filter((b) => b.services.includes(s.id)).length;
            const queueCount = queued(s.id);
            return (
              <article key={s.id} className="owner-service-card">
                <div className="owner-service-card-main">
                  <div className="owner-service-title">
                    <span className="owner-service-icon"><Scissors size={17} /></span>
                    <div>
                      <h2>{s.name}</h2>
                      <StatusBadge s={s.enabled ? "Enabled" : "Disabled"} />
                    </div>
                  </div>
                  <div className="owner-service-facts">
                    <div>
                      <span><Wallet size={14} /> Price</span>
                      <strong>₹{Number(s.price).toLocaleString("en-IN")}</strong>
                    </div>
                    <div>
                      <span><Clock3 size={14} /> Duration</span>
                      <strong>{s.duration} min</strong>
                    </div>
                    <div>
                      <span><Users size={14} /> Barbers</span>
                      <strong>{assignedBarbers}</strong>
                    </div>
                    <div>
                      <span><Layers3 size={14} /> In queue</span>
                      <strong>{queueCount}</strong>
                    </div>
                  </div>
                </div>
                <div className="owner-service-actions" aria-label={`${s.name} actions`}>
                  <button
                    type="button"
                    className={s.enabled ? "is-warning" : "is-positive"}
                    aria-label={`${s.enabled ? "Disable" : "Enable"} ${s.name}`}
                    title={s.enabled ? "Disable service" : "Enable service"}
                    onClick={() => toggle(s)}
                  >
                    {s.enabled ? <Pause size={16} /> : <Play size={16} />}
                  </button>
                  <button
                    type="button"
                    aria-label={`Manage availability for ${s.name}`}
                    title="Manage availability"
                    onClick={() => openAvailability(s)}
                  >
                    <CalendarDays size={16} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Edit ${s.name}`}
                    title="Edit service"
                    onClick={() => setEdit({ ...s })}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    type="button"
                    className="is-danger"
                    aria-label={`Delete ${s.name}`}
                    title="Delete service"
                    onClick={() => setWarn({ s, kind: "delete" })}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </article>
            );
          })}
        </section>
      )}
      {edit && (
        <Modal
          title={edit.id ? "Edit service" : "Add service"}
          subtitle="Set the service name, price and estimated duration."
          size="compact"
          closeLabel="Cancel"
          onClose={() => setEdit(null)}
          panelClassName="owner-service-modal"
          actions={
            <button type="button" className="btn" onClick={save}>
              Save
            </button>
          }
        >
          <div className="owner-service-form">
            <label>
              Service name
              <input
                className="input"
                placeholder="e.g. Classic haircut"
                value={edit.name}
                onChange={(e) => setEdit({ ...edit, name: e.target.value })}
              />
            </label>
            <div className="owner-service-form-row">
              <label>
                Price (₹)
                <input
                  className="input"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="Price"
                  value={edit.price}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      price:
                        e.target.value === ""
                          ? ""
                          : Math.max(0, Number(e.target.value)),
                    })
                  }
                />
              </label>
              <label>
                Duration (minutes)
                <input
                  className="input"
                  type="number"
                  min="1"
                  step="1"
                  placeholder="Duration"
                  value={edit.duration}
                  onChange={(e) =>
                    setEdit({
                      ...edit,
                      duration:
                        e.target.value === ""
                          ? ""
                          : Math.max(1, Number(e.target.value)),
                    })
                  }
                />
              </label>
            </div>
            {edit.err && <p className="text-rose">{edit.err}</p>}
          </div>
        </Modal>
      )}
      {availability && (
        <Modal
          title={`Manage availability: ${availability.name}`}
          subtitle="Mark unavailable dates and review existing exceptions."
          size="standard"
          onClose={() => setAvailability(null)}
          panelClassName="owner-service-modal"
          actions={<button type="button" className="btn" disabled={availabilityBusy} onClick={saveAvailability}>{availabilityBusy ? "Saving..." : "Save date"}</button>}
        >
          <div className="owner-service-availability-form">
            <label>
              Unavailable date
              <input className="input" type="date" value={availabilityDate} onChange={(e) => setAvailabilityDate(e.target.value)} />
            </label>
            <label>
              Reason <span>(optional)</span>
              <input className="input" placeholder="Add a note" maxLength={255} value={availabilityReason} onChange={(e) => setAvailabilityReason(e.target.value)} />
            </label>
            {availabilityMessage && <p className="text-sm text-olive" role="status">{availabilityMessage}</p>}
            {availabilityError && <p className="text-sm text-rose" role="alert">{availabilityError}</p>}
            <div className="owner-service-availability-list">
              <h4>Unavailable dates</h4>
              {availabilityBusy && !availabilityRows.length ? <p className="mt-2">Loading dates...</p> : availabilityRows.length ? (
                <ul className="mt-2 space-y-2">
                  {availabilityRows.map((row) => <li key={row.id} className="flex justify-between gap-3 text-sm">
                    <span>{row.date}{row.reason ? ` · ${row.reason}` : ""}</span>
                    <button type="button" disabled={availabilityBusy} onClick={() => removeAvailability(row)}>Remove</button>
                  </li>)}
                </ul>
              ) : <p className="mt-2">No unavailable dates.</p>}
            </div>
          </div>
        </Modal>
      )}
      {warn && (
        <Modal
          title={
            warn.kind === "disable"
              ? `Disable ${warn.s.name}?`
              : `Delete ${warn.s.name}?`
          }
          subtitle="Review the effect on existing queue entries before proceeding."
          size="compact"
          onClose={() => setWarn(null)}
          actions={
            <button
              type="button"
              className="btn !bg-rose"
              onClick={() => {
                up("services", (l) =>
                  warn.kind === "delete"
                    ? l.filter((x) => x.id !== warn.s.id)
                    : l.map((x) =>
                        x.id === warn.s.id ? { ...x, enabled: false } : x,
                      ),
                );
                setWarn(null);
              }}
            >
              {warn.kind === "disable" ? "Disable for new bookings" : "Delete"}
            </button>
          }
        >
          {queued(warn.s.id) > 0 ? (
            <p>
              {queued(warn.s.id)} customer(s) are already queued for this
              service. They will stay in their queues and still be served. Only
              new bookings are blocked.
            </p>
          ) : (
            <p>No customers are queued for this service.</p>
          )}
          {warn.kind === "delete" && (
            <p>Deleting also removes it from barbers who provide it.</p>
          )}
        </Modal>
      )}
    </div>
  );
}
