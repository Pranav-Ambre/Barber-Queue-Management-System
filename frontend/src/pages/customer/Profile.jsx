import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../../services/api";
import { Badge, Empty } from "../../components/common/ui";
import { relativeTime } from "../../utils/relativeTime";
import { isValidName, isValidPhone } from "../../utils/validators";
import { notifyError, notifySuccess } from "../../utils/toast";

const money = (n) => `₹${Number(n || 0)}`;

function Section({ title, to, linkText, rows, render, loading, error }) {
  return (
    <section className="border border-khaki p-5">
      <div className="flex items-baseline justify-between gap-3 mb-2">
        <h2 className="text-2xl">{title}</h2>
        <Link to={to} className="underline text-sm">{linkText}</Link>
      </div>
      {!rows.length ? (
        <p className="text-sm text-coffee/60">
          {loading
            ? "Loading recent records..."
            : error
              ? "Recent records unavailable."
              : "Nothing here yet."}
        </p>
      ) : (
        rows.map((row) => (
          <div key={row.id} className="py-3 border-t border-khaki text-sm flex justify-between gap-3">
            {render(row)}
          </div>
        ))
      )}
    </section>
  );
}

export default function Profile() {
  const [data, setData] = useState(() => {
    try {
      const user = JSON.parse(sessionStorage.getItem("user") || "null");
      return user ? { user, recent: {} } : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(() => !data);
  const [activityLoading, setActivityLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [name, setName] = useState(() => data?.user?.name || "");
  const [phone, setPhone] = useState(() => data?.user?.phone || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    api
      .get("/profile")
      .then(({ data: result }) => {
        setData(result);
        setName(result.user.name || "");
        setPhone(result.user.phone || "");
        setLoadError("");
      })
      .catch(() =>
        setLoadError("Could not refresh your profile and recent activity."),
      )
      .finally(() => {
        setLoading(false);
        setActivityLoading(false);
      });
  }, []);

  const save = async (event) => {
    event.preventDefault();
    if (!isValidName(name)) return notifyError("Enter a valid name (2 to 60 letters).");
    if (phone.trim() && !isValidPhone(phone)) return notifyError("Enter a valid 10-digit mobile number.");
    setSaving(true);
    try {
      const { data: result } = await api.patch("/profile", { name: name.trim(), phone: phone.trim() });
      setData((d) => ({ ...d, user: result.user }));
      setPhone(result.user.phone || "");
      const stored = JSON.parse(sessionStorage.getItem("user") || "null");
      if (stored)
        sessionStorage.setItem(
          "user",
          JSON.stringify({
            ...stored,
            name: result.user.name,
            phone: result.user.phone || "",
          }),
        );
      notifySuccess("Profile saved.");
    } catch {
      /* the api layer already showed the server's message */
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="text-sm text-coffee/60">Loading profile...</p>;
  if (!data) return <Empty title="Profile unavailable" text="Could not load your profile. Please refresh." />;
  const { user, recent = {} } = data;

  return (
    <div className="fade max-w-5xl">
      {loadError && (
        <p className="text-sm text-rose mb-4" role="alert">
          {loadError}
        </p>
      )}
      <p className="label">Account</p>
      <h1 className="text-5xl mb-6">Profile</h1>
      <form onSubmit={save} className="grid md:grid-cols-2 gap-4 max-w-3xl mb-10">
        <div>
          <label htmlFor="profile-name" className="label block mb-1">Full name</label>
          <input id="profile-name" name="name" className="input" required minLength={2} maxLength={60}
            autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div>
          <label htmlFor="profile-email" className="label block mb-1">Email (cannot be changed)</label>
          <input id="profile-email" name="email" className="input" value={user.email} disabled readOnly />
        </div>
        <div>
          <label htmlFor="profile-phone" className="label block mb-1">Mobile number</label>
          <input id="profile-phone" name="phone" type="tel" inputMode="numeric" autoComplete="tel"
            className="input" placeholder="10-digit mobile number" maxLength={14}
            value={phone} onChange={(e) => setPhone(e.target.value)} />
          <p className="text-xs text-coffee/60 mt-1">Used as the default number for refunds.</p>
        </div>
        <div>
          <span className="label block mb-1">Member since</span>
          <p className="py-3">{user.memberSince ? new Date(user.memberSince).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—"}</p>
        </div>
        <div className="md:col-span-2">
          <button className="btn" disabled={saving}>{saving ? "Saving..." : "Save profile"}</button>
        </div>
      </form>

      <div className="grid md:grid-cols-2 gap-6">
        <Section title="Recent bookings" to="/app/bookings" linkText="View all" rows={recent.bookings || []} loading={activityLoading} error={!!loadError}
          render={(b) => (<>
            <span><b>{b.shop}</b><br /><small>{b.barber} · Token {b.token || "-"} · {b.date}</small></span>
            <Badge tone={b.status === "Completed" ? "ok" : b.status === "Cancelled" ? "alert" : "info"}>{b.status}</Badge>
          </>)} />
        <Section title="Recent payments" to="/app/payments" linkText="View all" rows={recent.payments || []} loading={activityLoading} error={!!loadError}
          render={(p) => (<>
            <span><b>{p.shop}</b><br /><small>{relativeTime(p.date)}{p.refundStatus ? ` · refund ${p.refundStatus}` : ""}</small></span>
            <span className="text-right"><b>{money(p.amount)}</b><br /><small>{p.status.replace("_", " ")}</small></span>
          </>)} />
        <Section title="Recent complaints" to="/app/complaints" linkText="View all" rows={recent.complaints || []} loading={activityLoading} error={!!loadError}
          render={(c) => (<>
            <span><b>{c.subject || c.issueType}</b><br /><small>{c.shop} · {relativeTime(c.date)}</small></span>
            <Badge tone={c.status === "resolved" ? "ok" : "info"}>{c.status}</Badge>
          </>)} />
        <Section title="Recent reviews" to="/app/reviews" linkText="View all" rows={recent.reviews || []} loading={activityLoading} error={!!loadError}
          render={(r) => (<>
            <span><b>{r.shop}</b><br /><small>{r.text || "No comment"}</small></span>
            <b>{r.rating}/5</b>
          </>)} />
      </div>
    </div>
  );
}
