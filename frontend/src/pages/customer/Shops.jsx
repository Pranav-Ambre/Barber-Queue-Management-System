import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownWideNarrow,
  ChevronLeft,
  ChevronRight,
  MapPinOff,
  RotateCcw,
  Search,
  SlidersHorizontal,
  X,
} from "lucide-react";
import ShopCard from "../../components/common/ShopCard";
import { Empty } from "../../components/common/ui";
import { useOwner } from "../../hooks/useOwnerStore";
import { distanceKm, getCurrentLocation } from "../../utils/location";
import { isShopOpenNow } from "../../utils/closedDays";

const DEFAULT_FILTERS = {
  q: "",
  dist: 0,
  min: "",
  max: "",
  rating: 0,
  open: false,
  svc: "",
};
const PAGE_SIZE = 6;

const startingPrice = (shop) => {
  const prices = (shop.servicesList || shop.services || [])
    .map((service) => Number(service.price))
    .filter(Number.isFinite);
  return prices.length ? Math.min(...prices) : Number.POSITIVE_INFINITY;
};

export default function Shops() {
  const { shops } = useOwner();
  const [f, setF] = useState(DEFAULT_FILTERS);
  const [sortBy, setSortBy] = useState("nearest");
  const [page, setPage] = useState(1);
  const [userLoc, setUserLoc] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("customerLocation") || "null");
    } catch {
      return null;
    }
  });
  const [loc, setLoc] = useState(true);
  const setFilter = (key, value) => {
    setF((current) => ({ ...current, [key]: value }));
    setPage(1);
  };

  useEffect(() => {
    getCurrentLocation()
      .then((user) => {
        setLoc(true);
        setUserLoc(user);
        localStorage.setItem("customerLocation", JSON.stringify(user));
      })
      .catch(() => setLoc(false));
  }, []);

  const withDistance = shops.map((s) => ({
    ...s,
    distanceKm: (() => {
      try {
        if (!userLoc || !s.location) return null;
        const distance = distanceKm(userLoc, s.location);
        return Number.isFinite(distance) ? distance : null;
      } catch {
        return null;
      }
    })(),
  }));

  const serviceOptions = useMemo(
    () => [
      ...new Map(
        shops.flatMap((s) => s.servicesList || []).map((s) => [s.id, s]),
      ).values(),
    ],
    [shops],
  );

  const rows = withDistance
    .filter((s) => s.status === "approved" && s.active)
    .filter((s) => {
      const list = s.servicesList || [];
      const prices = list
        .map((x) => Number(x.price))
        .filter((x) => Number.isFinite(x));
      const matchesDistance =
        !f.dist ||
        (s.distanceKm !== null &&
          s.distanceKm !== undefined &&
          s.distanceKm <= Number(f.dist));

      const query = f.q.trim().toLowerCase();
      const matchesSearch =
        !query ||
        `${s.name || ""} ${s.address || ""}`.toLowerCase().includes(query);

      return (
        matchesSearch &&
        matchesDistance &&
        (s.rating ?? 0) >= f.rating &&
        (!f.open || isShopOpenNow(s)) &&
        (!f.svc || list.some((x) => x.id === f.svc)) &&
        (!f.min || (prices.length && Math.max(...prices) >= Number(f.min))) &&
        (!f.max || (prices.length && Math.min(...prices) <= Number(f.max)))
      );
    });

  const sortedRows = [...rows].sort((a, b) => {
    if (sortBy === "highest-rated")
      return Number(b.rating || 0) - Number(a.rating || 0);
    if (sortBy === "lowest-price")
      return startingPrice(a) - startingPrice(b);
    if (sortBy === "most-popular") {
      const aReviews = Number(a.reviewCount ?? a.reviewsList?.length ?? 0);
      const bReviews = Number(b.reviewCount ?? b.reviewsList?.length ?? 0);
      return bReviews - aReviews || Number(b.rating || 0) - Number(a.rating || 0);
    }
    return (
      (a.distanceKm ?? Number.POSITIVE_INFINITY) -
      (b.distanceKm ?? Number.POSITIVE_INFINITY)
    );
  });
  const totalPages = Math.ceil(sortedRows.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(totalPages, 1));
  const pageStart = (currentPage - 1) * PAGE_SIZE;
  const displayedRows = sortedRows.slice(pageStart, pageStart + PAGE_SIZE);
  const pageWindowStart = Math.max(1, Math.min(currentPage - 2, totalPages - 4));
  const pageWindowEnd = Math.min(totalPages, pageWindowStart + 4);
  const pageNumbers = Array.from(
    { length: Math.max(0, pageWindowEnd - pageWindowStart + 1) },
    (_, index) => pageWindowStart + index,
  );
  const selectedService = serviceOptions.find((service) => service.id === f.svc);
  const activeFilters = [
    ...(f.q.trim() ? [`Search: ${f.q.trim()}`] : []),
    ...(f.dist ? [`Within ${f.dist} km`] : []),
    ...(selectedService ? [`Service: ${selectedService.name}`] : []),
    ...(f.rating ? [`Rating: ${f.rating}+`] : []),
    ...(f.min !== "" ? [`Min ₹${f.min}`] : []),
    ...(f.max !== "" ? [`Max ₹${f.max}`] : []),
    ...(f.open ? ["Open now"] : []),
  ];
  const clearFilters = () => {
    setF(DEFAULT_FILTERS);
    setPage(1);
  };

  return (
    <div className="fade shop-discovery-page">
      <header className="shop-discovery-heading">
        <div>
          <p className="label">Discover local barbers</p>
          <h1>Find a shop</h1>
          <p>Find the right barber for your next visit.</p>
        </div>
      </header>

      {!loc && (
        <div className="shop-location-notice border border-rose text-rose p-3 mb-4 text-sm flex gap-2 items-center">
          <MapPinOff size={16} />
          Location permission is off. Distances are approximate.
        </div>
      )}

      <div className="shop-search">
        <Search size={20} aria-hidden="true" />
        <input
          className="input"
          aria-label="Search shops by name or location"
          placeholder="Search by shop name or location..."
          value={f.q}
          onChange={(e) => setFilter("q", e.target.value)}
        />
        {f.q && (
          <button
            type="button"
            className="shop-search-clear"
            aria-label="Clear search"
            onClick={() => setFilter("q", "")}
          >
            <X size={17} />
          </button>
        )}
      </div>

      <section className="shop-filter-panel" aria-label="Shop filters">
        <div className="shop-filter-heading">
          <span><SlidersHorizontal size={17} /> Filters</span>
          {activeFilters.length > 0 && (
            <button type="button" onClick={clearFilters}>
              <RotateCcw size={14} /> Clear all
            </button>
          )}
        </div>
        <div className="shop-filter-grid">
          <label>
            <span>Distance</span>
            <select
              className="input"
              value={f.dist}
              onChange={(e) => setFilter("dist", Number(e.target.value))}
            >
              <option value={0}>Any distance</option>
              {[1, 1.5, 2, 2.5, 3, 4, 5].map((distance) => (
                <option key={distance} value={distance}>
                  Within {distance} km
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Service</span>
            <select
              className="input"
              value={f.svc}
              onChange={(e) => setFilter("svc", e.target.value)}
            >
              <option value="">Any service</option>
              {serviceOptions.map((service) => (
                <option key={service.id} value={service.id}>
                  {service.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Rating</span>
            <select
              className="input"
              value={f.rating}
              onChange={(e) => setFilter("rating", Number(e.target.value))}
            >
              <option value={0}>Any rating</option>
              <option value={4}>4.0+</option>
              <option value={4.5}>4.5+</option>
            </select>
          </label>
          <label>
            <span>Minimum price</span>
            <input
              className="input"
              type="number"
              min="0"
              placeholder="₹ Min"
              value={f.min}
              onChange={(e) =>
                setFilter(
                  "min",
                  e.target.value === ""
                    ? ""
                    : Math.max(0, Number(e.target.value)),
                )
              }
            />
          </label>
          <label>
            <span>Maximum price</span>
            <input
              className="input"
              type="number"
              min="0"
              placeholder="₹ Max"
              value={f.max}
              onChange={(e) =>
                setFilter(
                  "max",
                  e.target.value === ""
                    ? ""
                    : Math.max(0, Number(e.target.value)),
                )
              }
            />
          </label>
          <label className="shop-open-filter">
            <input
              type="checkbox"
              checked={f.open}
              onChange={(e) => setFilter("open", e.target.checked)}
            />
            <span>Open now</span>
          </label>
        </div>
        {activeFilters.length > 0 && (
          <div className="shop-active-filters" aria-label="Active filters">
            {activeFilters.map((filter) => (
              <span key={filter}>{filter}</span>
            ))}
          </div>
        )}
      </section>

      <div className="shop-results-toolbar">
        <p>
          {sortedRows.length
            ? `Showing ${pageStart + 1}–${Math.min(pageStart + PAGE_SIZE, sortedRows.length)} of ${sortedRows.length} shops`
            : "No matching shops"}
        </p>
        <label className="shop-sort-control">
          <span><ArrowDownWideNarrow size={16} /> Sort by</span>
          <select
            className="input"
            value={sortBy}
            onChange={(event) => {
              setSortBy(event.target.value);
              setPage(1);
            }}
          >
            <option value="nearest">Nearest</option>
            <option value="highest-rated">Highest Rated</option>
            <option value="lowest-price">Lowest Price</option>
            <option value="most-popular">Most Popular</option>
          </select>
        </label>
      </div>

      {sortedRows.length === 0 ? (
        <Empty
          title="No shops found"
          text="Only admin-approved shops are visible to customers. Try widening distance or budget."
        />
      ) : (
        <>
          <div className="shop-card-grid">
            {displayedRows.map((shop) => (
              <div className="shop-discovery-card-wrap" key={shop.id}>
                <ShopCard shop={shop} />
              </div>
            ))}
          </div>

          {totalPages > 1 && (
            <nav className="shop-pagination" aria-label="Shop result pages">
              <button
                type="button"
                onClick={() => setPage(currentPage - 1)}
                disabled={currentPage === 1}
                aria-label="Previous page"
              >
                <ChevronLeft size={17} /> Previous
              </button>
              {pageWindowStart > 1 && (
                <>
                  <button type="button" onClick={() => setPage(1)}>1</button>
                  {pageWindowStart > 2 && <span aria-hidden="true">…</span>}
                </>
              )}
              {pageNumbers.map((pageNumber) => (
                <button
                  type="button"
                  key={pageNumber}
                  onClick={() => setPage(pageNumber)}
                  aria-current={currentPage === pageNumber ? "page" : undefined}
                  className={currentPage === pageNumber ? "is-current" : ""}
                >
                  {pageNumber}
                </button>
              ))}
              {pageWindowEnd < totalPages && (
                <>
                  {pageWindowEnd < totalPages - 1 && <span aria-hidden="true">…</span>}
                  <button type="button" onClick={() => setPage(totalPages)}>
                    {totalPages}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => setPage(currentPage + 1)}
                disabled={currentPage === totalPages}
                aria-label="Next page"
              >
                Next <ChevronRight size={17} />
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
