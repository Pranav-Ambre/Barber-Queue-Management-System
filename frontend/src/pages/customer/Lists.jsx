import { useEffect, useState } from "react";
import { useOwner } from "../../hooks/useOwnerStore";
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock3,
  CreditCard,
  Info,
  Scissors,
  Store,
  Trash2,
  UserRound,
} from "lucide-react";
import {
  Badge,
  Empty,
  Modal,
  Pagination,
} from "../../components/common/ui";
import usePagination from "../../hooks/usePagination";
import { relativeTime } from "../../utils/relativeTime";
import { api } from "../../services/api";
import {
  formatDateDisplay,
  toLocalDateString,
} from "../../utils/closedDays";

const bookingDateKey = (value) =>
  /^\d{4}-\d{2}-\d{2}/.test(String(value || ""))
    ? String(value).slice(0, 10)
    : "";

const bookingDisplayStatus = (queueStatus, paymentStatus) => {
  if (["Waiting", "Your Turn", "In Service"].includes(queueStatus))
    return "Upcoming";
  if (["Scheduled", "Prebooked"].includes(queueStatus) || paymentStatus === "Scheduled")
    return "Scheduled";
  if (
    ["Completed", "Cancelled", "Skipped", "No Show", "Emergency Closed"].includes(
      queueStatus,
    )
  )
    return queueStatus;
  if (paymentStatus === "Successful") return "Completed";
  if (paymentStatus === "Cancelled" || paymentStatus === "Refunded")
    return "Cancelled";
  return paymentStatus || queueStatus || "Pending";
};

export function Bookings() {
  const { customerPayments, customerQueue } = useOwner();
  const grouped = new Map();
  customerPayments.forEach((p) => {
    const key = p.queueId || p.id;
    if (!grouped.has(key))
      grouped.set(key, {
        ...p,
        price: Number(p.amount || 0),
        service: p.service || "Service",
        _payments: 1,
      });
    else {
      const x = grouped.get(key);
      x.price += Number(p.amount || 0);
      x.service = x.service.includes(p.service)
        ? x.service
        : `${x.service} + ${p.service}`;
      x._payments += 1;
    }
  });
  const rows = [...grouped.values()].map((p) => {
    const liveEntry =
      customerQueue?.entry?.id === p.queueId ? customerQueue.entry : null;
    return {
      ...p,
      status: bookingDisplayStatus(
        liveEntry?.status || p.queueStatus,
        p.status,
      ),
    };
  });
  const live = customerQueue
    ? [
        {
          id: customerQueue.entry.id,
          shop: customerQueue.shop.name,
          service: (customerQueue.entry.services || [customerQueue.service])
            .map((x) => x?.name)
            .filter(Boolean)
            .join(" + "),
          barber: customerQueue.barber.name,
          date: new Date(
            customerQueue.entry.createdAt || Date.now(),
          ).toLocaleDateString("en-IN", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          }),
          time: customerQueue.entry.scheduledTime || "",
          price: customerQueue.entry.paymentAmount,
          status: bookingDisplayStatus(
            customerQueue.entry.status,
            customerQueue.entry.status === "Scheduled" ||
              customerQueue.entry.status === "Prebooked"
              ? "Scheduled"
              : "Successful",
          ),
        },
      ]
    : [];
  const all = [
    ...live,
    ...rows.filter(
      (r) => !live.some((x) => x.id === r.queueId || x.id === r.id),
    ),
  ].filter((b, i, a) => a.findIndex((x) => x.id === b.id) === i);
  const upcoming = all.filter((booking) =>
    ["Upcoming", "Scheduled"].includes(booking.status),
  );
  const history = all.filter(
    (booking) => !["Upcoming", "Scheduled"].includes(booking.status),
  );
  const upcomingPagination = usePagination(upcoming);
  const historyPagination = usePagination(history);
  const renderBooking = (booking) => (
    <article key={booking.id} className="customer-booking-card">
      <div className="customer-booking-heading">
        <span className="customer-record-icon"><Store size={18} /></span>
        <div className="customer-record-main">
          <h3>{booking.shop || "Shop"}</h3>
          <p>
            <UserRound size={14} />
            {booking.barber || "Barber"}
          </p>
        </div>
        <Badge
          tone={
            booking.status === "Cancelled"
              ? "alert"
              : ["Upcoming", "Scheduled"].includes(booking.status)
                ? "info"
                : "ok"
          }
        >
          {booking.status}
        </Badge>
      </div>
      <div className="customer-booking-service">
        <Scissors size={15} />
        <span>{booking.service || "Service"}</span>
      </div>
      <div className="customer-booking-meta">
        {booking.date && (
          <span>
            <CalendarDays size={15} />
            {booking.date}
          </span>
        )}
        {booking.time && (
          <span>
            <Clock3 size={15} />
            {booking.time}
          </span>
        )}
      </div>
      <div className="customer-booking-total">
        <span>Amount</span>
        <strong>₹{Number(booking.price || 0).toFixed(2)}</strong>
      </div>
    </article>
  );
  return (
    <div className="fade customer-records-page">
      <header className="customer-page-heading">
        <div>
          <p className="label">Your visits</p>
          <h1>Bookings</h1>
          <p>Keep track of your upcoming appointments and past visits.</p>
        </div>
      </header>
      {!all.length ? (
        <Empty
          title="No bookings"
          text="Your queue payments and completed visits will appear here."
        />
      ) : (
        <div className="customer-booking-sections">
          {upcoming.length > 0 && (
            <section>
              <div className="customer-section-heading">
                <div>
                  <p className="label">Next on your schedule</p>
                  <h2>Upcoming</h2>
                </div>
                <span>{upcoming.length}</span>
              </div>
              <div className="customer-booking-grid">
                {upcomingPagination.pageItems.map(renderBooking)}
              </div>
              {upcomingPagination.pagination && (
                <Pagination {...upcomingPagination.pagination} />
              )}
            </section>
          )}
          {history.length > 0 && (
            <section>
              <div className="customer-section-heading">
                <div>
                  <p className="label">Your past appointments</p>
                  <h2>Booking history</h2>
                </div>
                <span>{history.length}</span>
              </div>
              <div className="customer-booking-grid">
                {historyPagination.pageItems.map(renderBooking)}
              </div>
              {historyPagination.pagination && (
                <Pagination {...historyPagination.pagination} />
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
export function Payments() {
  const { customerPayments } = useOwner();
  const [selected, setSelected] = useState(null);
  const paymentPagination = usePagination(customerPayments);
  const total = customerPayments
    .filter((p) => p.status === "Successful")
    .reduce((n, p) => n + Number(p.amount || 0), 0);

  return (
    <div className="fade customer-records-page">
      <div className="customer-page-heading customer-payment-heading">
        <div>
          <p className="label">Transaction history</p>
          <h1>My Payments</h1>
          <p>View payments linked to your bookings and visits.</p>
        </div>
        <div className="customer-payment-total">
          <span className="customer-record-icon"><CreditCard size={19} /></span>
          <div>
            <p className="label">Successful spend</p>
            <p>₹{total}</p>
          </div>
        </div>
      </div>

      {!customerPayments.length ? (
        <Empty
          title="No payments yet"
          text="Your booking payments will appear here."
        />
      ) : (
        <div className="customer-payment-list">
          {paymentPagination.pageItems.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelected(p)}
              className="customer-payment-row"
            >
              <span className="customer-record-icon"><CreditCard size={17} /></span>
              <div className="customer-record-main">
                <b>{p.shop || "Shop"}</b>
                <p className="customer-payment-service">
                  <Scissors size={14} />
                  {p.service || "Service"}
                  {p.barber ? ` · ${p.barber}` : ""}
                </p>
                <p className="customer-payment-id">
                  Transaction {p.id}
                </p>
              </div>
              <div className="customer-payment-date">
                <CalendarDays size={15} />
                <span>
                  {[p.date, p.time].filter(Boolean).join(" · ") ||
                    "Date unavailable"}
                </span>
              </div>
              <div className="customer-payment-amount">
                <strong>₹{Number(p.amount || 0).toFixed(2)}</strong>
                <Badge
                  tone={
                    p.status === "Successful"
                      ? "ok"
                      : p.status === "Cancelled"
                        ? "alert"
                        : "warn"
                  }
                >
                  {p.status}
                </Badge>
              </div>
            </button>
          ))}
          {paymentPagination.pagination && (
            <Pagination {...paymentPagination.pagination} />
          )}
        </div>
      )}

      {selected && (
        <Modal
          title={selected.shop || "Shop"}
          subtitle="Transaction details"
          size="standard"
          onClose={() => setSelected(null)}
        >
            <div className="customer-payment-modal-rows space-y-3 text-sm">
              <Row k="Transaction ID" v={selected.id} />
              <Row k="Service" v={selected.service} />
              <Row k="Barber" v={selected.barber} />
              <Row k="Amount" v={`₹${selected.amount}`} />
              <Row k="Payment method" v={selected.paymentMethod || "UPI QR"} />
              <Row k="Status" v={selected.status} />
              <Row k="Date" v={`${selected.date}, ${selected.time}`} />
              {selected.queueId && <Row k="Queue" v={selected.queueId} />}
            </div>

            {(selected.status === "Successful" ||
              selected.status === "Cancelled") && (
              <div className="border-t border-khaki mt-6 pt-6">
                <div className="border border-brass/40 bg-brass/10 p-5">
                  <p className="label">PAYMENT</p>
                  <h3 className="font-serif text-2xl mt-1">
                    {selected.status === "Cancelled"
                      ? "Payment cancelled"
                      : "Payment details"}
                  </h3>
                  <p className="text-sm text-coffee/70 mt-2">
                    Payment status and booking details are shown here.
                  </p>
                  {selected.status === "Cancelled" && (
                    <div className="mt-4 border border-khaki bg-mist/40 p-3 text-sm">
                      <span className="label">Payment</span>
                      <p className="font-medium mt-1">Cancelled</p>
                    </div>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-3">
                  <a
                    className="btn"
                    href={
                      selected.shopContact
                        ? `tel:${selected.shopContact}`
                        : undefined
                    }
                    onClick={(e) => {
                      if (!selected.shopContact) e.preventDefault();
                    }}
                  >
                    Call Owner
                  </a>
                  {selected.shopContact ? (
                    <span className="text-sm text-coffee/65">
                      {selected.shopContact}
                    </span>
                  ) : (
                    <span className="text-sm text-rose">
                      Owner phone number is not available.
                    </span>
                  )}
                </div>

                <p className="text-xs text-coffee/50 mt-3">
                  Share transaction ID <b>{selected.id}</b> with the shop owner.
                </p>
              </div>
            )}
        </Modal>
      )}
    </div>
  );
}

const Row = ({ k, v }) => (
  <div className="flex justify-between gap-5 border-b border-khaki/60 pb-2">
    <span className="text-coffee/60">{k}</span>
    <b className="text-right">{v}</b>
  </div>
);
export function Refunds() {
  const [refunds, setRefunds] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    api
      .get("/bookings/refunds", { toastOnError: false })
      .then((response) => {
        if (active) setRefunds(response.data || []);
      })
      .catch((error) => {
        console.error("Could not load refunds:", error.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="fade customer-records-page">
      <header className="customer-page-heading">
        <div>
          <p className="label">Payment support</p>
          <h1>Refunds</h1>
          <p>Follow the status of refunds requested for your bookings.</p>
        </div>
      </header>
      <div className="customer-refund-note">
        <Info size={17} />
        <p>Emergency-closure refund requests remain visible here until completed.</p>
      </div>
      {loading ? (
        <p className="customer-loading-note">Loading refunds...</p>
      ) : !refunds.length ? (
        <Empty
          title="No refunds"
          text="Refund requests and completed refunds will appear here."
        />
      ) : (
        <div className="customer-refund-list">
          {refunds.map((refund) => (
            <article key={refund.id} className="customer-refund-card">
              <div className="customer-refund-main">
                <div className="customer-refund-shop">
                  <span className="customer-record-icon"><Store size={17} /></span>
                  <div>
                    <h2>{refund.shopName || "Shop"}</h2>
                    <p className="customer-refund-services">
                  {refund.services?.map((service) => service.name).join(" + ") ||
                    "Booking"}{" "}
                  · Token {refund.token || "-"}
                    </p>
                  </div>
                </div>
                <div className="customer-refund-reference">
                  <span>Refund request</span>
                  <strong>{refund.id}</strong>
                  {refund.createdAt && (
                    <time>
                      {new Date(refund.createdAt).toLocaleDateString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </time>
                  )}
                </div>
              </div>
              <div className="customer-refund-status">
                <strong>₹{Number(refund.amount || 0).toFixed(2)}</strong>
                <Badge tone={refund.refundStatus === "completed" ? "ok" : "warn"}>
                  {refund.refundStatus === "completed"
                    ? "Refunded"
                    : "Refund requested"}
                </Badge>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
export const Notifications = () => {
  const { notifications, removeNotification } = useOwner();
  const notificationPagination = usePagination(notifications);
  return (
    <div className="fade customer-records-page">
      <header className="customer-page-heading">
        <div>
          <p className="label">Stay up to date</p>
          <h1>Notifications</h1>
          <p>Updates about your bookings, payments and shops.</p>
        </div>
      </header>
      {!notifications.length ? (
        <Empty title="All caught up" text="No notifications." />
      ) : (
        <div className="customer-notification-list">
          {notificationPagination.pageItems.map((n) => {
            const NotificationIcon =
              n.tone === "alert"
                ? AlertCircle
                : n.tone === "ok"
                  ? CheckCircle2
                  : Bell;
            return (
              <article
                key={n.id}
                className={`customer-notification-row tone-${n.tone || "info"}`}
              >
                <span className="customer-notification-icon">
                  <NotificationIcon size={19} />
                </span>
                <div className="customer-notification-copy">
                  <p>{n.text}</p>
                  <div>
                    {n.shop && <span>{n.shop}</span>}
                    <time>{relativeTime(n.createdAt || n.time)}</time>
                  </div>
                </div>
                <button
                  type="button"
                  className="customer-notification-delete"
                  title="Delete notification"
                  aria-label="Delete notification"
                  onClick={() => removeNotification(n.id)}
                >
                  <Trash2 size={17} />
                </button>
              </article>
            );
          })}
          {notificationPagination.pagination && (
            <Pagination {...notificationPagination.pagination} />
          )}
        </div>
      )}
    </div>
  );
};
export const Settings = () => (
  <div className="fade">
    <h1 className="text-5xl mb-4">Settings</h1>
    <p className="text-coffee/70">
      Account settings are secured by your authenticated session.
    </p>
  </div>
);
