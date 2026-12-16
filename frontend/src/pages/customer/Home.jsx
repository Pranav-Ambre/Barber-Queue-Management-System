import { Link } from "react-router-dom";
import { ArrowUpRight, Clock3, MapPin, Search, Star, Ticket } from "lucide-react";
import ShopCard from "../../components/common/ShopCard";
import LiveWait from "../../components/common/LiveWait";
import { useOwner } from "../../hooks/useOwnerStore";
import { activeOf, etaFor } from "../../utils/ownerEta";
import { fmtMin } from "../../utils/eta";
const DONE = ["Cancelled", "Completed", "Skipped", "No Show"];
export default function Home() {
  const { shops, customerQueue } = useOwner();
  const live = shops.filter((s) => s.status === "approved" && s.active);
  const q = customerQueue;
  const showQ = q && !DONE.includes(q.entry.status);
  const active = q ? activeOf(q.shop.queues?.[q.barberId] || []) : [];
  const index = q ? active.findIndex((e) => e.id === q.entry.id) : -1;
  const wait =
    q && q.entry.status === "Waiting"
      ? etaFor(q.shop.servicesList, q.shop.queues?.[q.barberId] || [], index)
      : 0;
  const available = live
    .flatMap((s) =>
      (s.barbersList || [])
        .filter((b) => b.status === "Available")
        .map((b) => ({
          s,
          b,
          wait: etaFor(
            s.servicesList,
            s.queues?.[b.id] || [],
            activeOf(s.queues?.[b.id] || []).length,
          ),
        })),
    )
    .sort((a, b) => a.wait - b.wait)
    .slice(0, 3);
  const actions = [
    ["/app/shops", "Find shops", Search, "Explore nearby shops and services"],
    ["/app/queue", "My queue", Ticket, "Follow your active booking"],
    ["/app/reviews", "Reviews", Star, "Rate a recent visit"],
  ];
  return (
    <div className="fade customer-home-page">
      <header className="customer-home-heading">
        <div>
          <p className="label">BARBER QUEUE</p>
          <h1>Find your next great cut</h1>
          <p>Discover nearby barbers, compare availability, and stay on top of your visit.</p>
        </div>
      </header>

      {showQ && (
        <Link
          to="/app/queue"
          className="customer-home-queue-banner"
        >
          <div className="customer-home-queue-top">
            <p className="label !text-brass">
              <Ticket size={15} />
              Your active queue
            </p>
            <span className="customer-home-queue-status">{q.entry.status}</span>
          </div>
          <div className="customer-home-queue-content">
            <div className="customer-home-token">
              <span>Queue token</span>
              <strong>#{q.entry.token}</strong>
            </div>
            <div className="customer-home-queue-shop">
              <h2>{q.shop.name}</h2>
              <p>
                {q.service.name} with {q.barber.name}
              </p>
            </div>
            <div className="customer-home-queue-metrics">
              <div>
                <span>Queue position</span>
                <strong>{index >= 0 ? `#${index + 1}` : "Updating"}</strong>
                <small>
                  {index >= 0
                    ? `${Math.max(index, 0)} ahead`
                    : "Position updating"}
                </small>
              </div>
              <div>
                <span>Estimated wait</span>
                <strong>
                  {q.entry.status === "Waiting" ? (
                    <LiveWait id={q.entry.id} minutes={wait} />
                  ) : ["Your Turn", "In Service"].includes(q.entry.status) ? (
                    "Now"
                  ) : (
                    q.entry.status
                  )}
                </strong>
              </div>
            </div>
          </div>
          <span className="customer-home-queue-link">
            View queue <ArrowUpRight size={16} />
          </span>
        </Link>
      )}
      <nav className="customer-home-actions" aria-label="Quick actions">
        {actions.map(([to, label, Icon, description]) => (
          <Link
            key={to}
            to={to}
            className="customer-home-action-card"
          >
            <span className="customer-home-action-icon"><Icon size={19} /></span>
            <span className="customer-home-action-copy">
              <strong>{label}</strong>
              <small>{description}</small>
            </span>
            <ArrowUpRight className="customer-home-action-arrow" size={16} />
          </Link>
        ))}
      </nav>

      <section className="customer-home-section">
        <div className="customer-home-section-heading">
          <div>
            <p className="label">EXPLORE NEARBY</p>
            <h2>Nearby shops</h2>
          </div>
          <Link to="/app/shops" className="customer-home-section-link">
            Browse all shops <ArrowUpRight size={15} />
          </Link>
        </div>
      {live.length ? (
        <div className="customer-home-shop-grid">
          {live.slice(0, 4).map((s) => (
            <ShopCard key={s.id} shop={s} />
          ))}
        </div>
      ) : (
        <p className="customer-home-empty">No shops available yet.</p>
      )}
      </section>

      <section className="customer-home-section customer-home-barbers-section">
        <div className="customer-home-section-heading">
          <div>
            <p className="label">LESS WAIT, MORE STYLE</p>
            <h2>Barbers with the shortest wait</h2>
          </div>
        </div>
        {available.length ? (
          <div className="customer-home-barbers">
            {available.map(({ s, b, wait }) => (
              <Link
                key={b.id}
                to={`/app/shops/${s.id}`}
                className="customer-home-barber-card"
              >
                <img
                  src={b.photo || "/img/barber-placeholder.svg"}
                  alt={b.name}
                  loading="lazy"
                />
                <div className="customer-home-barber-copy">
                  <strong>{b.name}</strong>
                  <span>{b.specialization || "Barber"}</span>
                  <small><MapPin size={13} /> {s.name}</small>
                </div>
                <span className="customer-home-barber-wait">
                  <Clock3 size={14} />
                  {fmtMin(wait)}
                </span>
              </Link>
            ))}
          </div>
        ) : (
          <p className="customer-home-empty">
            No barbers are currently available.
          </p>
        )}
      </section>
    </div>
  );
}
