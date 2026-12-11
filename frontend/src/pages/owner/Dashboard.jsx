import { relativeTime } from "../../utils/relativeTime";
import { Link } from "react-router-dom";
import {
  Store,
  Hourglass,
  XCircle,
  PlusCircle,
  Users,
  Wallet,
  ListOrdered,
  Scissors,
  CalendarDays,
  Check,
  Bell,
} from "lucide-react";
import { useState } from "react";
import { useOwner } from "../../hooks/useOwnerStore";
import { PageHead, StatusBadge, Modal } from "../../components/common/ui";
import { activeOf } from "../../utils/ownerEta";
import { getTemporaryClosure } from "../../utils/closedDays";
export default function Dashboard() {
  const {
    shop,
    owner,
    payments,
    queues,
    barbers,
    notifications,
    finished,
    sessionRole,
    shopsLoading,
    shopLoadError,
  } = useOwner();
  const [showRejection, setShowRejection] = useState(false);
  const base = sessionRole === "shop" ? "/shop" : "/owner";
  if (shopsLoading)
    return (
      <>
        <PageHead
          title="Loading dashboard"
          sub="Loading your shop from the database..."
        />
        <div className="border border-khaki p-8 max-w-xl">
          <p className="text-coffee/70">
            Please wait while we load your latest shop data.
          </p>
        </div>
      </>
    );
  if (shopLoadError)
    return (
      <>
        <PageHead
          title="Could not load shop"
          sub="The database request failed."
        />
        <div className="border border-rose p-8 max-w-xl">
          <p className="text-rose">{shopLoadError}</p>
          <button className="btn mt-5" onClick={() => window.location.reload()}>
            Retry
          </button>
        </div>
      </>
    );
  if (!shop)
    return (
      <div className="mx-auto w-full max-w-3xl">
        <div className="mb-8 text-center">
          <h1 className="text-4xl md:text-5xl">Welcome</h1>
          <p className="text-soft mt-1">
            Your account does not have a shop yet.
          </p>
        </div>
        <div className="border border-khaki p-8 max-w-xl mx-auto text-center">
          <Store className="mx-auto text-gold" />
          <h2 className="text-4xl mt-3">Create your shop</h2>
          <p className="text-coffee/70 mt-2">
            Add your shop details, photos, exact location, services and
            policies. Once an administrator approves it, customers can find you.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link to={`${base}/create-shop`} className="btn">
              <PlusCircle size={16} />
              Add New Shop
            </Link>
            <Link to="/owner/shops" className="btn-ghost">
              My Shops
            </Link>
          </div>
        </div>
      </div>
    );
  if (shop.status === "pending")
    return (
      <>
        <PageHead title="Dashboard" />
        <div className="border border-brass p-8 max-w-xl">
          <Hourglass className="text-gold" />
          <h2 className="text-4xl mt-3">Shop pending approval</h2>
          <p className="text-coffee/70 mt-2">
            {shop.name} has been submitted. It is not publicly visible until
            approved. You can keep setting up barbers and services in the
            meantime.
          </p>
          <Link to={`${base}/barbers`} className="btn mt-6">
            Set up barbers
          </Link>
        </div>
      </>
    );
  if (shop.status === "rejected")
    return (
      <>
        <PageHead title="Dashboard" />
        <div className="border border-rose p-8 max-w-xl">
          <XCircle className="text-rose" />
          <h2 className="text-4xl mt-3">Shop rejected</h2>
          <p className="text-coffee/70 mt-2">
            Admin requested changes before approval.
          </p>
          <div className="flex flex-wrap gap-3 mt-6">
            <button
              className="btn-ghost"
              onClick={() => setShowRejection(true)}
            >
              View rejection reason
            </button>
            <Link to="/owner/shops" className="btn">
              Review and resubmit
            </Link>
          </div>
        </div>
        {showRejection && (
          <Modal
            title="Admin rejection reason"
            subtitle="Feedback from the admin review."
            size="compact"
            onClose={() => setShowRejection(false)}
          >
            <div className="border border-rose/30 bg-rose/10 p-4 rounded-md text-rose whitespace-pre-wrap">
              {shop.rejection || "Admin requested changes before approval."}
            </div>
          </Modal>
        )}
      </>
    );
  const TODAY = new Date().toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const today = payments.filter(
    (p) => p.date === TODAY && p.status === "Successful",
  );
  const queued = Object.values(queues).reduce(
    (t, q) => t + activeOf(q).length,
    0,
  );
  const stats = [
    { label: "Today's customers", value: today.length, Icon: Users },
    {
      label: "Today's earnings",
      value: "₹" + today.reduce((t, p) => t + p.amount, 0),
      Icon: Wallet,
    },
    {
      label: "Active queues",
      value: Object.values(queues).filter((q) => activeOf(q).length).length,
      Icon: ListOrdered,
    },
    {
      label: "Available barbers",
      value:
        barbers.filter((b) => b.status === "Available").length +
        " / " +
        barbers.length,
      Icon: Scissors,
    },
  ];
  const pending = [];
  Object.values(queues)
    .flat()
    .filter((e) => e.status === "Your Turn")
    .forEach((e) =>
      pending.push(
        `${e.token} ${e.name} has been called and is waiting to start.`,
      ),
    );
  barbers
    .filter((b) => b.status !== "Available")
    .forEach((b) => pending.push(`${b.name} is ${b.status.toLowerCase()}.`));
  const closure = getTemporaryClosure(shop);
  const shopStatus = closure.isClosed
    ? "Emergency Closed"
    : shop.isOpen
      ? "Open"
      : "Closed";
  return (
    <div className="owner-dashboard">
      <section className="dashboard-hero">
        <img
          src="/img/dashboard-banner.svg?v=2"
          alt=""
          className="dashboard-hero-art"
        />
        <div className="dashboard-hero-content">
          <div className="dashboard-hero-copy">
            <span className="dashboard-eyebrow">Owner dashboard</span>
            <h1 className="dashboard-welcome">
              Welcome back, {owner?.name || "Owner"}
            </h1>
            <p className="dashboard-shop-name">{shop.name}</p>
            <p className="dashboard-date">
              <CalendarDays size={15} aria-hidden="true" />
              Today · {TODAY}
            </p>
          </div>
          <div className="dashboard-hero-status">
            <span>Current shop status</span>
            <StatusBadge s={shopStatus} />
          </div>
        </div>
      </section>

      <dl className="dashboard-stat-grid">
        {stats.map(({ label, value, Icon }) => (
          <div key={label} className="dashboard-stat-card">
            <div className="dashboard-stat-top">
              <dt>{label}</dt>
              <span className="dashboard-stat-icon">
                <Icon size={18} aria-hidden="true" />
              </span>
            </div>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <div className="dashboard-content-grid">
        <section className="dashboard-panel dashboard-pending-panel">
          <div className="dashboard-panel-heading">
            <div>
              <span className="dashboard-panel-kicker">Needs attention</span>
              <h2>Pending actions</h2>
            </div>
            {pending.length > 0 && (
              <span className="dashboard-count">{pending.length}</span>
            )}
          </div>
          {pending.length ? (
            <div className="dashboard-pending-list">
              {pending.map((t) => (
                <div key={t} className="dashboard-pending-item">
                  <span className="dashboard-pending-icon">
                    <Hourglass size={15} aria-hidden="true" />
                  </span>
                  <p>{t}</p>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state">
              <span className="dashboard-empty-icon">
                <Check size={17} aria-hidden="true" />
              </span>
              <p>Nothing needs your attention.</p>
              <span>You’re all caught up for now.</span>
            </div>
          )}
          <Link to={`${base}/queue`} className="dashboard-panel-link">
            Open queue
          </Link>
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <span className="dashboard-panel-kicker">Latest activity</span>
              <h2>Recent payments</h2>
            </div>
            <Wallet size={18} className="dashboard-panel-heading-icon" />
          </div>
          {payments.slice(0, 4).length ? (
            <div className="dashboard-payment-list">
              {payments.slice(0, 4).map((p) => (
                <article key={p.id} className="dashboard-payment-item">
                  <div className="dashboard-payment-copy">
                    <strong>{p.customer}</strong>
                    <span>{p.service}</span>
                  </div>
                  <div className="dashboard-payment-meta">
                    <strong>₹{p.amount}</strong>
                    <StatusBadge s={p.status} />
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state dashboard-empty-compact">
              <p>No recent payments yet.</p>
              <span>Payment activity will appear here.</span>
            </div>
          )}
        </section>

        <section className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <span className="dashboard-panel-kicker">Live updates</span>
              <h2>Queue activity</h2>
            </div>
            <Bell size={18} className="dashboard-panel-heading-icon" />
          </div>
          {notifications.slice(0, 4).length ? (
            <div className="dashboard-timeline">
              {notifications.slice(0, 4).map((n) => (
                <article key={n.id} className="dashboard-timeline-item">
                  <span className="dashboard-timeline-icon">
                    <Bell size={13} aria-hidden="true" />
                  </span>
                  <div>
                    <p>{n.text}</p>
                    <time>{relativeTime(n.createdAt || n.time)}</time>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state dashboard-empty-compact">
              <p>No queue updates yet.</p>
              <span>New activity will appear here.</span>
            </div>
          )}
          <div className="dashboard-served-count">
            <span>Customers served today</span>
            <strong>{finished}</strong>
          </div>
        </section>
      </div>
    </div>
  );
}
