import { useMemo, useState } from "react";
import {
  Clock3,
  Plus,
  Search,
  Store,
  Layers3,
  Wallet,
} from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { PageHead, Empty, Modal } from "../../components/common/ui";
import { notifyError, notifySuccess } from "../../utils/toast";
import {
  isValidServiceName,
  isValidPrice,
  isValidDuration,
} from "../../utils/validators";

export default function AllShopServices() {
  const { shops, owner, addServiceToAllShops } = useOwner();
  const mine = shops.filter((s) => s.ownerId === owner?.id);
  const [scope, setScope] = useState("all");
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ name: "", price: "", duration: "" });
  const [query, setQuery] = useState("");

  const visibleShops =
    scope === "all" ? mine : mine.filter((s) => String(s.id) === scope);
  const services = useMemo(() => {
    const map = new Map();
    visibleShops.forEach((shop) =>
      (shop.servicesList || []).forEach((service) => {
        const key = service.name.trim().toLowerCase();
        const item = map.get(key) || {
          name: service.name,
          prices: new Set(),
          durations: new Set(),
          shops: [],
        };
        item.prices.add(Number(service.price));
        item.durations.add(Number(service.duration));
        item.shops.push(shop.name);
        map.set(key, item);
      }),
    );
    return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [visibleShops]);
  const filteredServices = services.filter((service) => {
    const searchText = [service.name, ...service.shops].join(" ").toLowerCase();
    return searchText.includes(query.trim().toLowerCase());
  });

  const save = async () => {
    const name = form.name.trim();
    if (!name || !isValidServiceName(name)) {
      notifyError("Enter a valid service name (2 to 80 characters).");
      return;
    }
    if (!isValidPrice(form.price)) {
      notifyError("Price must be a valid positive amount.");
      return;
    }
    if (!isValidDuration(form.duration)) {
      notifyError("Duration must be a positive integer in minutes.");
      return;
    }
    const targets = visibleShops;
    if (!targets.length) {
      notifyError("Create a shop first.");
      return;
    }
    setSaving(true);
    try {
      await addServiceToAllShops(
        targets.map((s) => s.id),
        { name, price, duration },
      );
      setForm({ name: "", price: "", duration: "" });
      setOpen(false);
      notifySuccess(
        `“${name}” is now available in ${targets.length} shop${targets.length === 1 ? "" : "s"}. Existing copies were kept.`,
      );
    } catch {
      // Failures surface through the global API error toast.
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="owner-all-services-page fade">
      <PageHead
        title="All Shop Services"
        sub="See the services across your shops and add one service to every selected shop at once."
        action={
          <button
            type="button"
            className="btn"
            onClick={() => setOpen(true)}
          >
            <Plus size={16} />
            Add service to shops
          </button>
        }
      />
      <section className="owner-all-services-toolbar" aria-label="Service catalogue filters">
        <div className="owner-all-services-toolbar-heading">
          <div>
            <p className="label">SHOP SCOPE</p>
            <h2>Service catalogue</h2>
          </div>
          <span>{visibleShops.length} of {mine.length} shops in view</span>
        </div>
        <div className="owner-all-services-controls">
          <label className="owner-all-services-search">
            <Search size={17} aria-hidden="true" />
            <input
              type="search"
              placeholder="Search service or shop..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Search services or shops"
            />
          </label>
          <label className="owner-all-services-scope">
            <span>Show services from</span>
            <select
              className="input"
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              aria-label="Filter by shop"
            >
              <option value="all">All my shops</option>
              {mine.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      {!mine.length ? (
        <Empty
          title="No shops yet"
          text="Create a shop before managing shared services."
        />
      ) : !services.length ? (
        <Empty
          title={scope === "all" ? "No services yet" : "No services in this shop"}
          text="Add a service to make it available across the selected shop scope."
          action={
            <button type="button" className="btn mt-4" onClick={() => setOpen(true)}>
              <Plus size={16} />
              Add service to shops
            </button>
          }
        />
      ) : !filteredServices.length ? (
        <div className="owner-all-services-empty">
          <Empty
            title="No matching services"
            text="Try a different service or shop name."
            action={
              <button type="button" className="btn-ghost mt-4" onClick={() => setQuery("")}>
                Clear search
              </button>
            }
          />
        </div>
      ) : (
        <section className="owner-all-services-results">
          <div className="owner-all-services-results-heading">
            <div>
              <h2>Available services</h2>
              <p>Grouped by service name across the selected shops.</p>
            </div>
            <span>{filteredServices.length} services</span>
          </div>
          <div className="owner-all-services-grid">
            {filteredServices.map((s) => (
              <article
                key={s.name.toLowerCase()}
                className="owner-all-service-card"
              >
                <div className="owner-all-service-heading">
                  <span className="owner-all-service-icon"><Layers3 size={17} /></span>
                  <div>
                    <h3>{s.name}</h3>
                    <span>{s.shops.length} shop{s.shops.length === 1 ? "" : "s"} offering</span>
                  </div>
                </div>
                <div className="owner-all-service-facts">
                  <div>
                    <span><Wallet size={14} /> Price</span>
                    <strong>
                      {s.prices.size === 1
                        ? `₹${[...s.prices][0].toLocaleString("en-IN")}`
                        : "Price varies"}
                    </strong>
                  </div>
                  <div>
                    <span><Clock3 size={14} /> Duration</span>
                    <strong>
                      {s.durations.size === 1
                        ? `${[...s.durations][0]} min`
                        : "Varies by shop"}
                    </strong>
                  </div>
                </div>
                <div className="owner-all-service-shops">
                  <div className="owner-all-service-shops-heading">
                    <span>Offered at</span>
                    <span>{s.shops.length}</span>
                  </div>
                  <div className="owner-all-service-chips">
                    {s.shops.map((name, index) => (
                      <span key={`${name}-${index}`}>
                        <Store size={12} />
                        {name}
                      </span>
                    ))}
                  </div>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {open && (
        <Modal
          title="Add service to shops"
          subtitle="Add this service to the selected shop scope."
          size="standard"
          onClose={() => !saving && setOpen(false)}
          panelClassName="owner-service-modal"
          actions={
            <button type="button" className="btn" disabled={saving} onClick={save}>
              {saving ? "Adding..." : "Add service"}
            </button>
          }
        >
          <div className="owner-service-form">
            <div className="owner-all-services-scope-note">
              <div className="flex gap-2 items-center">
                <Layers3 size={16} />
                <b>
                  {scope === "all"
                    ? `All ${mine.length} of your shops`
                    : visibleShops[0]?.name}
                </b>
              </div>
              <p className="text-sm text-coffee/70 mt-1">
                The service will be added to every shop in the selected scope.
                If a shop already has the same service name, it will not be
                duplicated.
              </p>
            </div>
            <label>
              Service name
              <input
                className="input"
                placeholder="e.g. Classic haircut"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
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
                  value={form.price}
                  onChange={(e) =>
                    setForm({
                      ...form,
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
                  value={form.duration}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      duration:
                        e.target.value === ""
                          ? ""
                          : Math.max(1, Number(e.target.value)),
                    })
                  }
                />
              </label>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
