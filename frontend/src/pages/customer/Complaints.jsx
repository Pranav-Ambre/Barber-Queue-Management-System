import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, CalendarDays, MessageSquareWarning, Store } from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { api } from "../../services/api";
import { Badge, Empty, Modal } from "../../components/common/ui";
import { relativeTime } from "../../utils/relativeTime";
import { notifyError } from "../../utils/toast";

// Subject: 3-190 chars, word chars + common punctuation (mirrors backend regex)
const SUBJECT_REGEX = /^[\w\s.,?!'"()\-]{3,190}$/;

export default function Complaints() {
  const { shops } = useOwner();
  const [customerComplaints, setCustomerComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [params] = useSearchParams();
  const presetShopId = params.get("shopId") || "";
  const presetQueueId = params.get("queueId") || "";
  const [open, setOpen] = useState(Boolean(presetShopId));
  const [f, setF] = useState({
    shopId: presetShopId,
    targetType: "staff",
    targetBarberId: "",
    issueType: "Service",
    subject: "",
    description: "",
  });
  const selectedShop = shops.find((s) => s.id === f.shopId);
  const staffMembers = selectedShop?.barbersList?.length
    ? selectedShop.barbersList
    : selectedShop?.barbers || [];
  useEffect(() => {
    api
      .get("/complaints/mine")
      .then(({ data }) => setCustomerComplaints(data || []))
      .catch((err) => setError(err.response?.data?.message || "Could not load complaints."))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (presetShopId) setF((p) => ({ ...p, shopId: presetShopId }));
  }, [presetShopId]);
  const submit = async (e) => {
    e.preventDefault();
    if (!f.shopId) {
      notifyError("Select a shop.");
      return;
    }
    if (!f.subject.trim() || !SUBJECT_REGEX.test(f.subject.trim())) {
      notifyError("Subject must be 3 to 190 characters (letters, numbers and basic punctuation only).");
      return;
    }
    if (f.description.trim().length < 5) {
      notifyError("Description must be at least 5 characters long.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const { data } = await api.post("/complaints", f);
      setCustomerComplaints((rows) => [data.complaint, ...rows]);
      setF({ shopId: "", targetType: "staff", targetBarberId: "", issueType: "Service", subject: "", description: "" });
      setOpen(false);
    } catch (err) {
      setError(err.response?.data?.message || "Could not submit your complaint.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <div className="fade customer-records-page customer-complaints-page">
      <div className="customer-page-heading customer-complaints-heading">
        <div>
          <p className="label">Customer support</p>
          <h1>My Complaints</h1>
          <p>Raise an issue and follow its progress with the shop.</p>
        </div>
        <button className="btn" onClick={() => setOpen(true)}>
          <MessageSquareWarning size={17} />
          New Complaint
        </button>
      </div>
      {error && <p className="customer-complaint-error text-sm text-rose mb-4" role="alert">{error}</p>}
      {loading ? (
        <p className="customer-loading-note">Loading complaints...</p>
      ) : !customerComplaints.length ? (
        <Empty
          title="No complaints"
          text="Your complaints and their resolution status will appear here."
        />
      ) : (
        <div className="customer-complaint-list">
          {customerComplaints.map((c) => {
            const status = String(c.status || "");
            const normalizedStatus = status.toLowerCase();
            const statusTone = ["resolved", "closed"].includes(normalizedStatus)
              ? "ok"
              : ["rejected", "cancelled"].includes(normalizedStatus)
                ? "alert"
                : "warn";
            return (
              <article key={c.id} className="customer-complaint-card">
                <div className="customer-complaint-card-heading">
                  <span className="customer-record-icon"><AlertCircle size={18} /></span>
                  <div className="customer-record-main">
                    <h2>{c.subject || c.issueType}</h2>
                    <p>
                      <Store size={14} />
                      {c.shop} · {c.issueType}
                      {` · About ${c.targetName || c.targetType}`}
                    </p>
                  </div>
                  <Badge tone={statusTone}>{c.status}</Badge>
                </div>
                <p className="customer-complaint-description">{c.description}</p>
                <div className="customer-complaint-meta">
                  <span>
                    <CalendarDays size={14} />
                    Submitted {relativeTime(c.createdAt)}
                  </span>
                  {c.resolvedAt && (
                    <span className="is-resolved">
                      <CalendarDays size={14} />
                      Resolved {relativeTime(c.resolvedAt)}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {open && (
        <Modal
          title="New complaint"
          subtitle="Customer support · Tell us what happened and we’ll route it to the shop."
          size="standard"
          onClose={() => setOpen(false)}
          actions={
            <button type="submit" form="customer-complaint-form" className="btn" disabled={saving}>
              {saving ? "Submitting..." : "Submit complaint"}
            </button>
          }
        >
          <form id="customer-complaint-form" onSubmit={submit} className="customer-complaint-form">
            {error && <p className="text-sm text-rose" role="alert">{error}</p>}
            <div className="customer-complaint-form-grid">
            <select
              className="input"
              required
              value={f.shopId}
              onChange={(e) => setF({ ...f, shopId: e.target.value })}
            >
              <option value="">Select shop</option>
              {shops
                .filter((s) => s.status === "approved")
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
            </select>
            <select name="targetType" aria-label="Target type"
              className="input"
              required
              value={f.targetType}
              onChange={(e) => setF({ ...f, targetType: e.target.value, targetBarberId: "" })}
            >
              <option value="staff">Complaint about staff</option>
              <option value="owner">Complaint about shop owner</option>
            </select>
            {f.targetType === "staff" && (
              <select name="targetBarberId" aria-label="Target barber id" className="input" required value={f.targetBarberId}
                onChange={(e) => setF({ ...f, targetBarberId: e.target.value })}>
                <option value="">Select staff member</option>
                {staffMembers.map((barber) => (
                  <option key={barber.id} value={barber.id}>{barber.name}</option>
                ))}
              </select>
            )}
            <select name="issueType" aria-label="Issue type"
              className="input"
              value={f.issueType}
              onChange={(e) => setF({ ...f, issueType: e.target.value })}
            >
              <option>Service</option>
              <option>Queue</option>
              <option>Payment</option>
              <option>Staff</option>
              <option>Shop</option>
              <option>Other</option>
            </select>
            </div>
            <input
              className="input"
              required
              placeholder="Subject"
              value={f.subject}
              onChange={(e) => setF({ ...f, subject: e.target.value })}
            />
            <textarea name="describeTheIssue" aria-label="Describe the issue"
              className="input"
              rows={5}
              required
              placeholder="Describe the issue"
              value={f.description}
              onChange={(e) => setF({ ...f, description: e.target.value })}
            />
            {presetQueueId && (
              <p className="text-xs text-coffee/60">
                This complaint is linked to completed booking {presetQueueId}.
              </p>
            )}
          </form>
        </Modal>
      )}
    </div>
  );
}
