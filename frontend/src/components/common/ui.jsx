import { useEffect, useId } from "react";
import { Star, X } from "lucide-react";

export const Rating = ({ v }) => (
  <span className="inline-flex items-center gap-1 text-sm">
    <Star size={14} className="text-brass fill-brass" />
    {v}
  </span>
);
export const Badge = ({ tone = "ok", children }) => {
  const c = {
    ok: "bg-olive/15 text-olive",
    alert: "bg-rose/15 text-rose",
    warn: "bg-wine text-gold-light",
    info: "bg-ivory/10 text-ivory",
  }[tone];
  return (
    <span className={`px-2 py-0.5 text-xs font-medium rounded-md ${c}`}>
      {children}
    </span>
  );
};
export const Empty = ({ title, text, action }) => (
  <div className="border border-dashed border-khaki p-10 text-center rounded-md w-full">
    <h3 className="text-2xl">{title}</h3>
    <p className="mt-1 text-soft">{text}</p>
    {action}
  </div>
);
export const Loader = () => (
  <div className="py-20 text-center label">Loading</div>
);
export const Modal = ({
  title,
  subtitle,
  children,
  onClose,
  actions,
  size = "standard",
  closeLabel = "Close",
  panelClassName = "",
}) => {
  const titleId = useId();
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  return (
    <div
      className="app-modal-overlay"
      onClick={onClose}
      role="presentation"
    >
      <section
        className={`app-modal app-modal-${size} ${panelClassName}`}
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="app-modal-header">
          <div className="app-modal-heading">
            <h2 id={titleId}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <button
            type="button"
            className="app-modal-icon-close"
            onClick={onClose}
            aria-label={closeLabel}
          >
            <X size={19} />
          </button>
        </header>
        <div className="app-modal-content">{children}</div>
        <footer className="app-modal-footer">
          <button type="button" className="app-modal-secondary" onClick={onClose}>
            {closeLabel}
          </button>
          {actions}
        </footer>
      </section>
    </div>
  );
};

export const PageHead = ({ title, sub, action }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 mb-8">
    <div>
      <h1 className="text-4xl md:text-5xl">{title}</h1>
      {sub && <p className="text-soft mt-1 max-w-xl">{sub}</p>}
    </div>
    {action}
  </div>
);
export const StatusBadge = ({ s }) => {
  const m = {
    Waiting: "info",
    "Your Turn": "warn",
    "In Service": "ok",
    Completed: "ok",
    Skipped: "warn",
    Cancelled: "alert",
    Available: "ok",
    "On Break": "warn",
    Unavailable: "alert",
    Successful: "ok",
    Failed: "alert",
    Refunded: "warn",
    Pending: "info",
    Approved: "ok",
    Rejected: "alert",
    Suspended: "alert",
    Enabled: "ok",
    Disabled: "alert",
    Open: "ok",
    Closed: "alert",
    "Emergency Closed": "alert",
    Prebooked: "info",
    Scheduled: "info",
    "Temporarily Closed": "alert",
  };
  return <Badge tone={m[s] || "info"}>{s}</Badge>;
};

export function Pagination({
  page,
  pageCount,
  pageSize,
  totalItems,
  startIndex,
  onPageChange,
  onPageSizeChange,
}) {
  if (!totalItems) return null;

  return (
    <div className="list-pagination">
      <label className="list-pagination-size">
        <span>Rows per page</span>
        <select
          value={pageSize}
          onChange={(event) => onPageSizeChange(Number(event.target.value))}
          aria-label="Rows per page"
        >
          <option value={5}>5</option>
          <option value={10}>10</option>
        </select>
      </label>
      <span className="list-pagination-count">
        Showing {startIndex + 1}–{Math.min(startIndex + pageSize, totalItems)} of{" "}
        {totalItems}
      </span>
      <div className="list-pagination-actions">
        <button
          type="button"
          onClick={() => onPageChange(Math.max(1, page - 1))}
          disabled={page === 1}
          aria-label="Previous page"
        >
          Previous
        </button>
        <span>Page {page} of {pageCount}</span>
        <button
          type="button"
          onClick={() => onPageChange(Math.min(pageCount, page + 1))}
          disabled={page >= pageCount}
          aria-label="Next page"
        >
          Next
        </button>
      </div>
    </div>
  );
}
