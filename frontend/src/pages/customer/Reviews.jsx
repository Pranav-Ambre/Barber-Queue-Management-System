import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, MessageSquareWarning, Scissors, Star, Store } from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { Empty, Rating, Badge } from "../../components/common/ui";
import { notifyError, notifySuccess } from "../../utils/toast";

export default function CustomerReviews() {
  const { completedCustomerVisits, addReview } = useOwner();
  const [drafts, setDrafts] = useState({});
  const [saved, setSaved] = useState({});
  const [submitting, setSubmitting] = useState({});

  if (!completedCustomerVisits.length) {
    return (
      <div className="fade customer-records-page">
        <header className="customer-page-heading">
          <div>
            <p className="label">Share your experience</p>
            <h1>Reviews</h1>
            <p>Your feedback helps the local barber community grow.</p>
          </div>
        </header>
        <Empty
          title="No completed visits yet"
          text="Complete a service and you can review your visit here."
        />
      </div>
    );
  }

  const getExisting = (visit) =>
    visit.shop.reviewsList?.find((r) => r.queueId === visit.entry.id);
  const updateDraft = (id, patch) =>
    setDrafts((p) => ({
      ...p,
      [id]: { rating: 5, text: "", ...(p[id] || {}), ...patch },
    }));

  return (
    <div className="fade customer-records-page">
      <header className="customer-page-heading">
        <div>
          <p className="label">Share your experience</p>
          <h1>Reviews</h1>
          <p>Share feedback after a completed visit.</p>
        </div>
      </header>
      <div className="customer-review-grid">
        {completedCustomerVisits.map((visit) => {
          const existing = getExisting(visit);
          const draft = drafts[visit.entry.id] || { rating: 5, text: "" };
          const reviewDate =
            existing?.createdAt || existing?.updatedAt || visit.entry.completedAt;
          return (
            <section key={visit.entry.id} className="customer-review-card">
              <div className="customer-review-heading">
                <span className="customer-record-icon"><Store size={18} /></span>
                <div className="customer-record-main">
                  <h2>{visit.shop.name}</h2>
                  <p><Scissors size={14} /> {visit.service?.name || "Service"}</p>
                </div>
                <Badge tone="ok">Completed</Badge>
              </div>
              {reviewDate && (
                <p className="customer-review-date">
                  <CalendarDays size={14} />
                  {new Date(reviewDate).toLocaleDateString("en-IN", {
                    day: "2-digit",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
              )}
              {existing ? (
                <div className="customer-review-content">
                  {saved[visit.entry.id] && (
                    <p className="text-sm text-olive mb-3">
                      Review submitted successfully.
                    </p>
                  )}
                  <p className="label">Your review</p>
                  <div className="customer-review-rating">
                    <Rating v={existing.rating} />
                    <span aria-label={`${existing.rating} out of 5 stars`}>
                      {[1, 2, 3, 4, 5].map((star) => (
                        <Star
                          key={star}
                          size={15}
                          fill={star <= existing.rating ? "currentColor" : "none"}
                        />
                      ))}
                    </span>
                  </div>
                  <p className="customer-review-text">{existing.text}</p>
                </div>
              ) : (
                <div className="customer-review-content">
                  <p className="label">Rate your visit</p>
                  <div className="customer-review-input-stars" role="group" aria-label="Rate your visit">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        type="button"
                        key={n}
                        aria-label={`${n} star${n === 1 ? "" : "s"}`}
                        aria-pressed={draft.rating === n}
                        onClick={() =>
                          updateDraft(visit.entry.id, { rating: n })
                        }
                        className={n <= draft.rating ? "is-selected" : ""}
                      >
                        <Star size={24} fill={n <= draft.rating ? "currentColor" : "none"} />
                      </button>
                    ))}
                  </div>
                  <textarea name="howWasYourVisit" aria-label="How was your visit?"
                    className="input"
                    rows={3}
                    placeholder="How was your visit?"
                    value={draft.text}
                    onChange={(e) =>
                      updateDraft(visit.entry.id, { text: e.target.value })
                    }
                  />
                  <div className="customer-review-actions">
                    <button
                      className="btn"
                      disabled={submitting[visit.entry.id]}
                      onClick={async () => {
                        setSubmitting((p) => ({
                          ...p,
                          [visit.entry.id]: true,
                        }));
                        let ok = false;
                        try {
                          ok = await addReview({
                            shopId: visit.shop.id,
                            queueId: visit.entry.id,
                            rating: draft.rating,
                            text: draft.text,
                          });
                        } catch {
                          ok = false;
                        }
                        setSubmitting((p) => ({
                          ...p,
                          [visit.entry.id]: false,
                        }));
                        if (ok) {
                          setSaved((p) => ({ ...p, [visit.entry.id]: true }));
                          notifySuccess("Review submitted successfully.");
                        } else {
                          notifyError(
                            "This review could not be submitted. Please refresh and try again.",
                          );
                        }
                      }}
                    >
                      {submitting[visit.entry.id]
                        ? "Submitting..."
                        : "Submit review"}
                    </button>
                    <Link
                      className="btn-ghost customer-review-complaint-link"
                      to={`/app/complaints?shopId=${encodeURIComponent(visit.shop.id)}&queueId=${encodeURIComponent(visit.entry.id)}`}
                    >
                      <MessageSquareWarning size={16} />
                      Report an issue instead
                    </Link>
                  </div>
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
