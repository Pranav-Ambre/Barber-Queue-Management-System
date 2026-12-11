import { useState } from "react";
import {
  CalendarDays,
  BarChart3,
  Clock3,
  Search,
  Scissors,
  TrendingUp,
  Users,
  Wallet,
} from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import {
  PageHead,
  StatusBadge,
  Empty,
  Rating,
  Pagination,
} from "../../components/common/ui";
import usePagination from "../../hooks/usePagination";
import useConfirmDialog from "../../components/common/useConfirmDialog";
import UpiSettings from "../../components/owner/UpiSettings";
import { notifySuccess } from "../../utils/toast";
const Row = ({ cols, head }) => (
  <div
    className={`grid grid-cols-2 md:grid-cols-[repeat(auto-fit,minmax(0,1fr))] gap-x-4 gap-y-1 py-3 border-b border-khaki text-sm ${head ? "hidden md:grid label" : ""}`}
  >
    {cols.map((c, i) => (
      <div key={i}>{c}</div>
    ))}
  </div>
);
const formatMoney = (value) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
const parsePaymentDate = (value) => {
  if (!value) return null;
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
};
const dateKey = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const paymentServiceCount = (payment) => {
  if (Array.isArray(payment.services))
    return payment.services.reduce(
      (count, service) => count + Math.max(1, Number(service.quantity) || 1),
      0,
    );
  return typeof payment.service === "string" && payment.service.trim()
    ? payment.service.split(/\s+\+\s+/).length
    : 0;
};
const earningsRange = (period, now) => {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let start;
  if (period === "week") {
    start = new Date(end);
    start.setDate(end.getDate() - ((end.getDay() + 6) % 7));
  } else if (period === "year") {
    start = new Date(end.getFullYear(), 0, 1);
  } else {
    start = new Date(end.getFullYear(), end.getMonth(), 1);
  }
  return { start, end, startKey: dateKey(start), endKey: dateKey(end) };
};
const buildEarningsBuckets = (period, range, payments) => {
  let buckets = [];
  if (period === "week") {
    buckets = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(range.start);
      date.setDate(date.getDate() + index);
      return {
        key: dateKey(date),
        label: date.toLocaleDateString("en-IN", { weekday: "short" }),
      };
    });
  } else if (period === "year") {
    buckets = Array.from({ length: 12 }, (_, month) => ({
      key: `${range.start.getFullYear()}-${String(month + 1).padStart(2, "0")}`,
      label: new Date(range.start.getFullYear(), month, 1).toLocaleDateString(
        "en-IN",
        { month: "short" },
      ),
    }));
  } else {
    const lastDate = new Date(
      range.start.getFullYear(),
      range.start.getMonth() + 1,
      0,
    ).getDate();
    buckets = Array.from({ length: Math.ceil(lastDate / 7) }, (_, index) => {
      const firstDay = index * 7 + 1;
      const lastDay = Math.min(firstDay + 6, lastDate);
      return {
        key: `${range.start.getFullYear()}-${String(range.start.getMonth() + 1).padStart(2, "0")}-${firstDay}-${lastDay}`,
        label: `${firstDay}–${lastDay}`,
        firstDay,
        lastDay,
      };
    });
  }
  return buckets.map((bucket) => {
    const amount = payments
      .filter((payment) => {
        const date = parsePaymentDate(payment.date);
        if (!date) return false;
        if (period === "week") return dateKey(date) === bucket.key;
        if (period === "year")
          return dateKey(date).slice(0, 7) === bucket.key;
        const day = date.getDate();
        return day >= bucket.firstDay && day <= bucket.lastDay;
      })
      .reduce((total, payment) => total + (Number(payment.amount) || 0), 0);
    return { ...bucket, amount };
  });
};
export function Payments() {
  const { payments, currentShopId, deletePayment } = useOwner();
  const [deleting, setDeleting] = useState("");
  const [f, setF] = useState("All");
  const { confirm, dialog: confirmationDialog } = useConfirmDialog();
  const rows = payments.filter((p) => f === "All" || p.status === f);
  const paymentPagination = usePagination(rows);
  const successfulCount = payments.filter(
    (payment) => payment.status === "Successful",
  ).length;
  const refundedCount = payments.filter(
    (payment) => payment.status === "Refunded",
  ).length;
  const handleDeletePayment = async (payment) => {
    const confirmed = await confirm(
      "Delete this completed/cancelled payment record?",
      { title: "Delete payment record?", confirmLabel: "Delete record" },
    );
    if (!confirmed) return;
    setDeleting(payment.id);
    try {
      await deletePayment(payment);
      notifySuccess("Payment record deleted.");
    } catch {
      // Failures surface through the global API error toast.
    } finally {
      setDeleting("");
    }
  };
  return (
    <div className="owner-payments-page">
      {confirmationDialog}
      <PageHead
        title="Payments"
        sub="Customers pay using your original UPI QR. You confirm each submitted payment from the Queue."
      />
      <section className="payment-summary-grid" aria-label="Payment summary">
        <article className="payment-summary-card">
          <span className="payment-summary-label">Total payments</span>
          <strong>{payments.length.toLocaleString("en-IN")}</strong>
          <span className="payment-summary-note">All recorded transactions</span>
        </article>
        <article className="payment-summary-card payment-summary-success">
          <span className="payment-summary-label">Successful payments</span>
          <strong>{successfulCount.toLocaleString("en-IN")}</strong>
          <span className="payment-summary-note">Confirmed transactions</span>
        </article>
        <article className="payment-summary-card payment-summary-refunded">
          <span className="payment-summary-label">Refunded payments</span>
          <strong>{refundedCount.toLocaleString("en-IN")}</strong>
          <span className="payment-summary-note">Refunded transactions</span>
        </article>
      </section>
      <UpiSettings shopId={currentShopId} />
      <section className="payment-transactions">
        <div className="payment-transactions-heading">
          <div>
            <h2>Transactions</h2>
            <p>Review payment activity for this shop.</p>
          </div>
          <span>{rows.length.toLocaleString("en-IN")} records</span>
        </div>
        <div className="payment-filter-tabs" role="group" aria-label="Filter payments">
        {["All", "Successful", "Cancelled", "Refunded"].map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setF(s)}
            className={f === s ? "is-active" : ""}
            aria-pressed={f === s}
          >
            {s}
          </button>
        ))}
        </div>
        {!rows.length ? (
          <div className="payment-empty-state">
            <Empty title="No payments" text="Accepted payments will appear here." />
          </div>
        ) : (
          <div className="payment-table-scroll">
            <div className="payment-table">
              <Row
                head
                className="payment-table-head"
                cols={[
                  "Transaction",
                  "Customer",
                  "Service",
                  "Barber",
                  "Amount",
                  "Date / time",
                  "Status",
                ]}
              />
              {paymentPagination.pageItems.map((p) => (
                <Row
                  key={p.id}
                  className="payment-table-row"
                  cols={[
                    <span
                      key="transaction-id"
                      className="payment-transaction-id"
                      title={p.id}
                    >
                      {p.id}
                    </span>,
                    p.customer,
                    p.service,
                    p.barber,
                    "₹" + p.amount,
                    `${p.date}, ${p.time}`,
                    <div key="status-actions" className="payment-status-actions">
                      <StatusBadge s={p.status} />
                      {(p.queueStatus === "Completed" ||
                        p.status === "Cancelled") && (
                        <button
                          type="button"
                          className="payment-delete-action"
                          disabled={deleting === p.id}
                          onClick={() => handleDeletePayment(p)}
                        >
                          {deleting === p.id ? "Deleting..." : "Delete"}
                        </button>
                      )}
                    </div>,
                  ]}
                />
              ))}
            </div>
          </div>
        )}
        {paymentPagination.pagination && (
          <Pagination {...paymentPagination.pagination} />
        )}
      </section>
    </div>
  );
}
export function Customers() {
  const { payments } = useOwner();
  const [query, setQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const customers = new Set(
    payments
      .map((payment) => payment.customerId || payment.customer)
      .filter(Boolean),
  );
  const completedServices = payments
    .filter((payment) => payment.queueStatus === "Completed")
    .reduce((count, payment) => count + paymentServiceCount(payment), 0);
  const rows = payments.filter((payment) => {
    const searchText = [
      payment.customer,
      payment.service,
      payment.barber,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    const normalizedQuery = query.trim().toLowerCase();
    if (normalizedQuery && !searchText.includes(normalizedQuery)) return false;
    const date = parsePaymentDate(payment.date);
    if (fromDate && (!date || dateKey(date) < fromDate)) return false;
    if (toDate && (!date || dateKey(date) > toDate)) return false;
    return true;
  });
  return (
    <div className="owner-customers-page">
      <PageHead
        title="Customers"
        sub="Only what is needed to run your shop. Contact details are not shown."
      />
      <section className="owner-customer-summary">
        <article className="owner-customer-summary-card">
          <span className="owner-customer-summary-icon"><Users size={18} /></span>
          <div>
            <p>Customers</p>
            <strong>{customers.size.toLocaleString("en-IN")}</strong>
          </div>
        </article>
        <article className="owner-customer-summary-card">
          <span className="owner-customer-summary-icon"><Scissors size={18} /></span>
          <div>
            <p>Completed services</p>
            <strong>{completedServices.toLocaleString("en-IN")}</strong>
          </div>
        </article>
      </section>
      <section className="owner-customer-filters" aria-label="Filter customer records">
        <label className="owner-customer-search">
          <Search size={17} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search customer, service or barber"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search customer records"
          />
        </label>
        <label>
          <span>From</span>
          <input
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            aria-label="From date"
          />
        </label>
        <label>
          <span>To</span>
          <input
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            aria-label="To date"
          />
        </label>
      </section>
      {!payments.length ? (
        <div className="owner-customer-empty">
          <Empty
            title="No customers yet"
            text="Customer records appear after their first booking."
          />
        </div>
      ) : !rows.length ? (
        <div className="owner-customer-empty">
          <Empty
            title="No matching records"
            text="Try changing the search text or date range."
          />
        </div>
      ) : (
        <section className="owner-customer-records">
          <div className="owner-customer-records-heading">
            <div>
              <h2>Customer records</h2>
              <p>Booking history without private contact details.</p>
            </div>
            <span>{rows.length.toLocaleString("en-IN")} records</span>
          </div>
          <div className="owner-customer-table-scroll">
            <table className="owner-customer-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th>Service</th>
                  <th>Barber</th>
                  <th>Date</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((payment) => (
                  <tr key={payment.id}>
                    <td className="owner-customer-name">{payment.customer}</td>
                    <td>{payment.service}</td>
                    <td>{payment.barber}</td>
                    <td>{payment.date}</td>
                    <td className="owner-customer-amount">
                      {formatMoney(payment.amount)}
                    </td>
                    <td>
                      <StatusBadge
                        s={
                          payment.status === "Successful"
                            ? "Completed"
                            : payment.status
                        }
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
export function Earnings() {
  const { payments } = useOwner();
  const [period, setPeriod] = useState("month");
  const [now] = useState(() => new Date());
  const range = earningsRange(period, now);
  const successful = payments.filter((payment) => payment.status === "Successful");
  const periodPayments = successful.filter((payment) => {
    const date = parsePaymentDate(payment.date);
    if (!date) return false;
    const key = dateKey(date);
    return key >= range.startKey && key <= range.endKey;
  });
  const total = periodPayments.reduce(
    (sum, payment) => sum + (Number(payment.amount) || 0),
    0,
  );
  const serviceCount = periodPayments.reduce(
    (count, payment) => count + paymentServiceCount(payment),
    0,
  );
  const dailyTotals = periodPayments.reduce((totals, payment) => {
    const date = parsePaymentDate(payment.date);
    const key = dateKey(date);
    if (!totals[key])
      totals[key] = { date: payment.date, services: 0, amount: 0 };
    totals[key].services += paymentServiceCount(payment);
    totals[key].amount += Number(payment.amount) || 0;
    return totals;
  }, {});
  const recent = Object.entries(dailyTotals)
    .sort(([a], [b]) => b.localeCompare(a))
    .slice(0, 12);
  const buckets = buildEarningsBuckets(period, range, periodPayments);
  const maxBucket = Math.max(0, ...buckets.map((bucket) => bucket.amount));
  const periodLabel =
    period === "week"
      ? "This week"
      : period === "year"
        ? "This year"
        : "This month";
  return (
    <div className="owner-earnings-page">
      <PageHead
        title="Earnings"
        sub="Successful payments only. Refunded, failed and cancelled payments are excluded."
      />
      <section className="owner-earnings-hero">
        <div className="owner-earnings-hero-main">
          <p className="owner-earnings-kicker"><Wallet size={16} /> {periodLabel} earnings</p>
          <strong>{formatMoney(total)}</strong>
          <div className="owner-earnings-hero-stats">
            <span>{periodPayments.length.toLocaleString("en-IN")} successful payments</span>
            <span>{serviceCount.toLocaleString("en-IN")} services</span>
          </div>
        </div>
        <div
          className="owner-earnings-period-controls"
          role="group"
          aria-label="Earnings period"
        >
          {[
            ["week", "Weekly"],
            ["month", "Monthly"],
            ["year", "Yearly"],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              className={period === value ? "is-active" : ""}
              aria-pressed={period === value}
              onClick={() => setPeriod(value)}
            >
              {label}
            </button>
          ))}
        </div>
      </section>
      <section className="owner-earnings-metrics">
        <article>
          <span><Scissors size={17} /></span>
          <div>
            <p>Paid services</p>
            <strong>{serviceCount.toLocaleString("en-IN")}</strong>
          </div>
        </article>
        <article>
          <span><TrendingUp size={17} /></span>
          <div>
            <p>Successful payments</p>
            <strong>{periodPayments.length.toLocaleString("en-IN")}</strong>
          </div>
        </article>
        <article>
          <span><CalendarDays size={17} /></span>
          <div>
            <p>Period</p>
            <strong>{periodLabel}</strong>
          </div>
        </article>
      </section>
      <section className="owner-earnings-chart-card">
        <div className="owner-earnings-section-heading">
          <div>
            <p className="label"><BarChart3 size={15} /> PERFORMANCE</p>
            <h2>Earnings trend</h2>
          </div>
          <span>{range.start.toLocaleDateString("en-IN", { day: "2-digit", month: "short" })} – {range.end.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</span>
        </div>
        {periodPayments.length ? (
          <div className="owner-earnings-chart" aria-label={`${periodLabel} earnings trend`}>
            {buckets.map((bucket) => (
              <div
                key={bucket.key}
                className="owner-earnings-chart-column"
                role="img"
                aria-label={`${bucket.label}: ${formatMoney(bucket.amount)}`}
              >
                <div className="owner-earnings-chart-track">
                  <div
                    className="owner-earnings-chart-bar"
                    style={{
                      height: maxBucket
                        ? `${Math.max(3, (bucket.amount / maxBucket) * 100)}%`
                        : "0%",
                    }}
                  />
                </div>
                <span>{bucket.label}</span>
              </div>
            ))}
          </div>
        ) : (
          <div className="owner-earnings-empty">
            <Empty
              title="No earnings in this period"
              text="Successful payments will appear here as they are recorded."
            />
          </div>
        )}
      </section>
      <section className="owner-earnings-records">
        <div className="owner-earnings-section-heading">
          <div>
            <p className="label"><Clock3 size={14} /> ACTIVITY</p>
            <h2>Recent earnings</h2>
          </div>
          <span>{recent.length.toLocaleString("en-IN")} days shown</span>
        </div>
        {recent.length ? (
          <div className="owner-earnings-table-scroll">
            <table className="owner-earnings-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Services</th>
                  <th>Earned</th>
                </tr>
              </thead>
              <tbody>
                {recent.map(([key, day]) => (
                  <tr key={key}>
                    <td>{day.date}</td>
                    <td>{day.services.toLocaleString("en-IN")}</td>
                    <td>{formatMoney(day.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="owner-earnings-no-records">
            No successful earnings have been recorded for {periodLabel.toLowerCase()}.
          </p>
        )}
      </section>
    </div>
  );
}
export function Reviews() {
  const { reviews } = useOwner();
  return (
    <>
      <PageHead title="Reviews" />
      {!reviews.length ? (
        <Empty
          title="No reviews"
          text="Reviews appear after customers complete a service."
        />
      ) : (
        reviews.map((r) => (
          <div key={r.id} className="py-4 border-b border-khaki">
            <div className="flex justify-between">
              <span>
                <b>{r.customer}</b> <Rating v={r.rating} />
              </span>
              <span className="text-xs text-coffee/60">{r.date}</span>
            </div>
            <p className="text-sm text-coffee/70">
              {r.service} with {r.barber}
            </p>
            <p className="mt-1">{r.text}</p>
          </div>
        ))
      )}
    </>
  );
}
