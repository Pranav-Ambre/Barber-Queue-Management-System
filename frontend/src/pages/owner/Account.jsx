import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useOwner } from "../../hooks/useOwnerStore";
import { useAuth } from "../../hooks/useAuth";
import { PageHead, Empty, StatusBadge } from "../../components/common/ui";
import { relativeTime } from "../../utils/relativeTime";
import { Bell, Check, Hourglass, Trash2, XCircle } from "lucide-react";
export function Notifications() {
  const { notifications, removeNotification } = useOwner();
  const notificationIcons = {
    ok: Check,
    info: Bell,
    warn: Hourglass,
    alert: XCircle,
  };
  return (
    <div className="owner-notifications-page">
      <PageHead
        title="Notifications"
        sub="Updates about your shop, bookings, and customer activity."
      />
      {!notifications.length ? (
        <Empty title="All caught up" text="No notifications." />
      ) : (
        <div className="owner-notification-list">
          {notifications.map((n) => {
            const Icon = notificationIcons[n.tone] || Bell;
            return (
              <article
                key={n.id}
                className={`owner-notification-row tone-${n.tone || "info"}`}
              >
                <span className="owner-notification-icon">
                  <Icon size={18} aria-hidden="true" />
                </span>
                <div className="owner-notification-copy">
                  <p>{n.text}</p>
                  <time className="owner-notification-date">
                    {relativeTime(n.createdAt || n.time)}
                  </time>
                </div>
                <button
                  type="button"
                  className="owner-notification-delete"
                  title="Delete notification"
                  aria-label="Delete notification"
                  onClick={() => removeNotification(n.id)}
                >
                  <Trash2 size={16} />
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
export function Profile() {
  const { owner, shop, up } = useOwner();
  const [d, setD] = useState(owner);
  const [ok, setOk] = useState(false);
  return (
    <>
      <PageHead title="Owner profile" />
      <div className="max-w-lg space-y-3">
        <input name="name" aria-label="Name"
          className="input"
          value={d.name}
          onChange={(e) => {
            setD({ ...d, name: e.target.value });
            setOk(false);
          }}
        />
        <input name="email" aria-label="Email" className="input" value={d.email} disabled />
        <input name="mobileNumber" aria-label="Mobile number"
          className="input"
          placeholder="Mobile number"
          value={d.mobile}
          onChange={(e) => {
            setD({ ...d, mobile: e.target.value });
            setOk(false);
          }}
        />
        <div className="flex justify-between text-sm py-2 border-y border-khaki">
          <span>Account status</span>
          <StatusBadge s="Approved" />
        </div>
        <div className="text-sm">
          Associated shop:{" "}
          <b>{shop.status === "none" ? "None yet" : shop.name}</b>
        </div>
        <button
          className="btn"
          onClick={() => {
            up("owner", d);
            setOk(true);
          }}
        >
          Save
        </button>
        {ok && <span className="text-sm text-olive ml-3">Saved</span>}
      </div>
    </>
  );
}
export function Settings() {
  const { prefs, up } = useOwner();
  const { logout } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState(false);
  const labels = {
    newQueue: "New queue entries",
    payments: "Payments received",
    noShow: "No-shows and cancellations",
    announcements: "Platform announcements",
  };
  return (
    <>
      <PageHead title="Settings" />
      <div className="max-w-lg space-y-10">
        <section>
          <h2 className="text-2xl mb-2">Notification preferences</h2>
          {Object.entries(labels).map(([k, l]) => (
            <label
              key={k}
              className="flex justify-between py-3 border-b border-khaki text-sm"
            >
              {l}
              <input name="k"
                type="checkbox"
                className="accent-[#B39A6A]"
                checked={prefs[k]}
                onChange={(e) =>
                  up("prefs", (p) => ({ ...p, [k]: e.target.checked }))
                }
              />
            </label>
          ))}
        </section>
        <section>
          <h2 className="text-2xl mb-2">Security</h2>
          <p className="text-sm text-coffee/70 mb-3">
            You sign in with an emailed one-time code. Passwords and codes are
            never shown.
          </p>
          <button className="btn-ghost" onClick={() => setPw(true)}>
            Reset password
          </button>
          {pw && (
            <p className="text-sm text-olive mt-2">
              A reset link would be emailed to you (mock).
            </p>
          )}
        </section>
        <section>
          <h2 className="text-2xl mb-2">Account</h2>
          <button
            className="btn-ghost"
            onClick={() => {
              logout();
              nav("/");
            }}
          >
            Logout
          </button>
        </section>
      </div>
    </>
  );
}
