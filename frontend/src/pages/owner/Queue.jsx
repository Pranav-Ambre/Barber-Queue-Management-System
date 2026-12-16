import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { useOwner } from "../../hooks/useOwnerStore";
import { api } from "../../services/api";
import { subscribe } from "../../services/realtime";
import {
  PageHead,
  StatusBadge,
  Modal,
  Empty,
} from "../../components/common/ui";
import { activeOf, etaFor, durOf } from "../../utils/ownerEta";
import { fmtMin } from "../../utils/eta";
import { notifyError, notifySuccess } from "../../utils/toast";
const ARR = {
  ontime: "Arrives on time",
  late: "Late (grace period active)",
  none: "Has not arrived",
};
const RULE = {
  Skip: "Grace period",
  "No Show": "No-show",
  Cancel: "Cancellation",
};
export default function Queue() {
  const {
    barbers,
    queues,
    services,
    shop,
    up,
    setQueueStatus,
    queueAction,
    contactCustomer,
    pendingBookings,
    acceptBooking,
    declineBooking,
    refreshBookings,
  } = useOwner();
  const [busyId, setBusyId] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [declineReason, setDeclineReason] = useState("");
  const [payError, setPayError] = useState("");
  const awaiting = (pendingBookings || []).filter((b) => b.shopId === shop?.id);
  const [ask, setAsk] = useState(null);
  const [msg, setMsg] = useState(null);
  const [message, setMessage] = useState(
    "Your turn is coming up. Please head to the shop.",
  );
  const [sending, setSending] = useState(false);
  const [serviceEdits, setServiceEdits] = useState([]);
  const [serviceEditError, setServiceEditError] = useState("");
  const [serviceEditBusy, setServiceEditBusy] = useState("");
  useEffect(() => {
    let cancelled = false;
    let latest = 0; // only the newest read may update the screen
    const loadServiceEdits = () => {
      const mine = ++latest;
      return api.get("/bookings/service-edits/pending", { toastOnError: false })
        .then(({ data }) => {
          if (!cancelled && mine === latest) {
            setServiceEdits((data || []).filter((edit) => edit.shopId === shop?.id));
            setServiceEditError("");
          }
        })
        .catch((error) => {
          if (!cancelled && mine === latest) setServiceEditError(error.response?.data?.message || "Could not load service edit requests.");
        });
    };
    loadServiceEdits();
    // Server-Sent Events replace the old 8-second polling: re-read when a customer asks for a change.
    const unsubscribe = subscribe(["serviceEdits"], loadServiceEdits);
    return () => { cancelled = true; unsubscribe(); };
  }, [shop?.id]);
  const resolveServiceEdit = async (edit, action) => {
    setServiceEditBusy(edit.id);
    setServiceEditError("");
    try {
      await api.patch("/bookings/service-edits/" + edit.id, { action });
      setServiceEdits((items) => items.filter((item) => item.id !== edit.id));
      await refreshBookings();
      notifySuccess(action === "confirm_refund" ? "Refund confirmation recorded and services updated." : action === "confirm_payment" ? "Payment verified and services updated." : "Service edit declined.");
    } catch (error) {
      setServiceEditError(error.response?.data?.message || "Could not update the service edit.");
    } finally {
      setServiceEditBusy("");
    }
  };
  const accept = async (b) => {
    setBusyId(b.id);
    setPayError("");
    try {
      await acceptBooking(b);
      notifySuccess("Booking accepted and added to the queue.");
    } catch (e) {
      setPayError(
        e.response?.data?.message ||
          e.message ||
          "Could not accept this booking.",
      );
    } finally {
      setBusyId(null);
    }
  };
  const refuse = async () => {
    const b = declining;
    setBusyId(b.id);
    setPayError("");
    try {
      await declineBooking(b, declineReason);
      setDeclining(null);
      setDeclineReason("");
      notifySuccess("Booking declined.");
    } catch (e) {
      setPayError(
        e.response?.data?.message ||
          e.message ||
          "Could not decline this booking.",
      );
      setDeclining(null);
    } finally {
      setBusyId(null);
    }
  };
  const patch = (bid, id, ch) =>
    up("queues", (q) => ({
      ...q,
      [bid]: q[bid].map((e) => (e.id === id ? { ...e, ...ch } : e)),
    }));
  const act = (bid, e, a) => {
    if (a === "Call") return setQueueStatus(shop.id, bid, e.id, "Your Turn");
    if (a === "Start") return setQueueStatus(shop.id, bid, e.id, "In Service");
    if (a === "Complete")
      return setQueueStatus(shop.id, bid, e.id, "Completed");
    setAsk({ bid, e, a });
  };
  const confirm = () => {
    const { bid, e, a } = ask;
    setQueueStatus(
      shop.id,
      bid,
      e.id,
      a === "Skip" ? "Skipped" : a === "No Show" ? "No Show" : "Cancelled",
    );
    setAsk(null);
  };
  const send = async () => {
    if (!msg || !message.trim()) return;
    setSending(true);
    try {
      await contactCustomer({ shopId: shop.id, queueId: msg.id, message });
      setMsg(null);
      notifySuccess("Message sent to the customer.");
    } catch (e) {
      if (!e?.response) notifyError(e.message || "Could not send the email.");
    } finally {
      setSending(false);
    }
  };
  if (!barbers.length)
    return (
      <div className="owner-queue-page">
        <PageHead title="Queue" />
        <Empty
          title="No barbers"
          text="Add a barber to start managing queues."
        />
      </div>
    );
  return (
    <div className="owner-queue-page">
      <PageHead
        title="Queue"
        sub="Each barber has an independent queue. Position 1 is automatically marked Your Turn. Skipped customers move to the end of the queue."
      />
      {(awaiting.length > 0 || payError) && (
        <section className="queue-review-panel queue-payment-panel">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-2xl">Payments awaiting your confirmation</h2>
            <span className="text-sm text-soft">{awaiting.length} waiting</span>
          </div>
          <p className="text-sm text-soft mt-1">
            These customers say they paid the exact amount shown on your QR.
            Check your UPI app, then accept or decline. Only ACCEPT adds a
            customer to the queue.
          </p>
          {payError && (
            <p className="text-rose text-sm mt-3" role="alert">
              {payError}
            </p>
          )}
          {awaiting.map((b) => (
            <div
              key={b.id}
              className="py-4 border-t border-khaki mt-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="text-md">
                <b className="text-base">
                  {b.beneficiary?.isSelf === false
                    ? b.beneficiary.name
                    : b.customerName}
                </b>
                {b.beneficiary?.isSelf === false && (
                  <span className="text-xs ml-2 text-soft">
                    Booked by {b.customerName}
                  </span>
                )}
                <p className="text-soft mt-1">
                  {b.services.map((x) => `${x.name}${x.quantity > 1 ? ` × ${x.quantity}` : ""}`).join(" + ")} with{" "}
                  {b.barberName} · {b.durationMinutes} min · ₹{b.amount}
                </p>
                {b.freeServices?.length > 0 && <p className="text-xs text-olive">FREE: {b.freeServices.map((x) => `${x.name} × ${x.quantity}`).join(", ")}</p>}
                {b.bookingDate && (
                  <p className="text-md text-black mt-1">
                    Booking date: {b.bookingDate}
                    {b.bookingDate !==
                      new Intl.DateTimeFormat("en-CA", {
                        timeZone: "Asia/Kolkata",
                      }).format(new Date()) && (
                      <span className="ml-2 text-black  text-md">
                        · PREBOOKING
                      </span>
                    )}
                    {b.isSameDayScheduled && (
                      <span className="ml-2 text-brass font-semibold">
                        · SAME-DAY SCHEDULED · {b.scheduledTime}
                      </span>
                    )}
                  </p>
                )}
                <p className="text-md text-hint mt-1">
                  Submitted{" "}
                  {b.paymentSubmittedAt
                    ? new Date(b.paymentSubmittedAt).toLocaleTimeString(
                        "en-IN",
                        { hour: "numeric", minute: "2-digit" },
                      )
                    : new Date(b.createdAt).toLocaleTimeString("en-IN", {
                        hour: "numeric",
                        minute: "2-digit",
                      })}{" "}
                  · Payer: {b.payerName || b.customerName}
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  className="btn !py-2"
                  disabled={busyId === b.id}
                  onClick={() => accept(b)}
                >
                  {busyId === b.id ? "Working" : "Accept"}
                </button>
                <button
                  className="btn-ghost !py-2"
                  disabled={busyId === b.id}
                  onClick={() => {
                    setDeclining(b);
                    setDeclineReason("");
                  }}
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      {(serviceEdits.length > 0 || serviceEditError) && (
        <section className="queue-review-panel queue-service-edits-panel">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-2xl">Service changes awaiting review</h2>
            <span className="text-sm text-soft">{serviceEdits.length} pending</span>
          </div>
          <p className="text-sm text-soft mt-1">Verify the UPI transaction before confirming an added service. For a reduction, process the refund outside this app first, then confirm it here.</p>
          {serviceEditError && <p className="text-rose text-sm mt-3" role="alert">{serviceEditError}</p>}
          {serviceEdits.map((edit) => (
            <div key={edit.id} className="py-4 border-t border-khaki mt-4 flex flex-wrap items-center justify-between gap-4">
              <div className="text-sm">
                <b className="text-base">Token #{edit.token} · {edit.customerName}</b>
                <p className="text-soft mt-1">{edit.oldServices.map((item) => item.name).join(" + ") || "No services"} → {edit.requestedServices.map((item) => item.name).join(" + ")}</p>
                <p className="mt-1">{edit.proposedDuration} min · {edit.amountDelta > 0 ? "Additional payment ₹" + edit.amountDelta.toFixed(2) : edit.amountDelta < 0 ? "Refund ₹" + Math.abs(edit.amountDelta).toFixed(2) : "No price change"}</p>
                <p className="text-xs text-soft mt-1">Proposed booking total: ₹{edit.proposedTotal.toFixed(2)}</p>
                {edit.status === "payment_review" && <p className="text-xs text-soft mt-1">Payer: {edit.payerName} · UPI reference: {edit.paymentReference}</p>}
                {edit.status === "refund_review" && <p className="text-xs text-soft mt-1">Confirm only after refunding ₹{Math.abs(edit.amountDelta).toFixed(2)} through your UPI app.</p>}
              </div>
              <div className="flex gap-2">
                <button className="btn-ghost !py-2" disabled={serviceEditBusy === edit.id} onClick={() => resolveServiceEdit(edit, "reject")}>Decline</button>
                <button className="btn !py-2" disabled={serviceEditBusy === edit.id} onClick={() => resolveServiceEdit(edit, edit.status === "payment_review" ? "confirm_payment" : "confirm_refund")}>
                  {serviceEditBusy === edit.id ? "Saving..." : edit.status === "payment_review" ? "Verify payment & apply" : "Confirm refund & apply"}
                </button>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className="owner-queue-grid">
        {barbers.map((b) => {
          const barberQueue = queues[b.id] || [];
          const list = activeOf(barberQueue);
          const scheduled = barberQueue
            .filter((entry) => entry.status === "Scheduled")
            .sort((a, z) =>
              String(a.scheduledTime || "").localeCompare(
                String(z.scheduledTime || ""),
              ),
            );
          const hasSvc = list.some((e) => e.status === "In Service");
          const firstWaiting = list.find((e) => e.status === "Waiting");
          return (
            <section key={b.id} className="owner-queue-barber-panel">
              <div className="owner-queue-barber-heading">
                <h2>{b.name}</h2>
                <span>
                  <StatusBadge s={b.status} />
                  <b>{list.length} active</b>
                </span>
              </div>
              {list.length === 0 ? (
                <div className="owner-queue-empty">
                  <Users size={20} />
                  <p>No active queue</p>
                  <span>New customers joining {b.name}'s queue will appear here.</span>
                </div>
              ) : (
                list.map((e, i) => {
                  const wait = etaFor(services, queues[b.id] || [], i);
                  const d = durOf(services, e.service);
                  const hasPendingEdit = serviceEdits.some((edit) => edit.bookingId === e.bookingId);
                  const svcNames =
                    e.services?.map((x) => x.name).join(" + ") ||
                    services.find((s) => s.id === e.service)?.name;
                  const totalDur = e.serviceDuration || d;
                  return (
                    <article key={e.id} className="owner-queue-ticket">
                      <div className="owner-queue-ticket-top">
                        <div className="owner-queue-ticket-customer">
                          <span className="owner-queue-token">
                            #{e.token}
                          </span>
                          <b>
                            {e.beneficiary?.isSelf === false
                              ? e.beneficiary.name
                              : e.name}
                          </b>
                          {e.beneficiary?.isSelf === false && (
                            <span className="text-xs ml-2 text-coffee/60">
                              Booked by {e.name}
                            </span>
                          )}
                          <p className="owner-queue-ticket-summary">
                            {svcNames} · {totalDur} min · ₹{Number(e.paymentAmount || 0).toFixed(2)} total · Position {i + 1} · {i}{" "}
                            ahead
                          </p>
                        </div>
                        <div className="owner-queue-ticket-state">
                          <StatusBadge s={e.status} />
                          <p>
                            {e.status === "In Service" ||
                            e.status === "Your Turn"
                              ? "Now"
                              : `Wait ${fmtMin(wait)}`}
                          </p>
                        </div>
                      </div>
                      {e.status === "Your Turn" && (
                        <div className="owner-queue-arrival">
                          <div className="flex flex-wrap gap-2 mb-2">
                            {Object.entries(ARR).map(([k, v]) => (
                              <button
                                key={k}
                                onClick={() =>
                                  patch(b.id, e.id, { arrival: k })
                                }
                                className={`px-2 py-1 border text-xs ${e.arrival === k ? "border-coffee bg-olive text-cream" : "border-khaki"}`}
                              >
                                {v}
                              </button>
                            ))}
                          </div>
                          {e.arrival === "late" && (
                            <p>
                              Grace period:{" "}
                              {shop.policy?.["Grace period"] ||
                                "Follow the shop's grace-period policy."}{" "}
                              You can wait, skip or cancel.
                            </p>
                          )}
                          {e.arrival === "none" && (
                            <p>
                              Not arrived. Consider the no-show policy before
                              acting.
                            </p>
                          )}
                        </div>
                      )}
                      <div className="owner-queue-ticket-actions">
                        {hasPendingEdit && <p className="w-full text-xs text-coffee/70">Review the service payment or refund before moving this ticket past the waiting stage.</p>}
                        {e.status === "Waiting" &&
                          e.id === firstWaiting?.id && (
                            <button
                              className="btn !py-2"
                              onClick={() => act(b.id, e, "Call")}
                            >
                              Call customer
                            </button>
                          )}
                        {e.status === "Your Turn" && (
                          <>
                            <button
                              className="btn-ghost !py-2 text-rose"
                              disabled={hasPendingEdit}
                              onClick={() =>
                                queueAction(shop.id, b.id, e.id, "remove")
                              }
                            >
                              Remove from queue
                            </button>
                            <button
                              className="btn !py-2"
                              onClick={() => act(b.id, e, "Start")}
                              disabled={hasSvc || hasPendingEdit}
                            >
                              Start service
                            </button>
                            <button
                              className="btn-ghost !py-2"
                              disabled={hasPendingEdit}
                              onClick={() => act(b.id, e, "No Show")}
                            >
                              No show
                            </button>
                          </>
                        )}
                        {e.status === "In Service" && (
                          <button
                            className="btn !py-2"
                            onClick={() => act(b.id, e, "Complete")}
                          >
                            Complete service
                          </button>
                        )}
                        {e.status !== "In Service" && !hasPendingEdit && (
                          <>
                            <button
                              className="btn-ghost !py-2"
                              onClick={() => act(b.id, e, "Skip")}
                            >
                              Skip to end
                            </button>
                            <button
                              className="btn-ghost !py-2 !border-rose !text-rose hover:!bg-rose hover:!text-cream"
                              onClick={() => act(b.id, e, "Cancel")}
                            >
                              Cancel
                            </button>
                          </>
                        )}
                        <button
                          className="text-sm underline px-2"
                          onClick={() => {
                            setMsg(e);
                            setMessage(
                              "Your turn is coming up. Please head to the shop.",
                            );
                          }}
                        >
                          Contact customer
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
              {scheduled.length > 0 && (
                <div className="owner-queue-scheduled">
                  <div className="owner-queue-scheduled-heading">
                    <h3 className="font-semibold">Same-day scheduled appointments</h3>
                    <p className="text-xs text-coffee/70 mt-1">
                      Accepted slots are protected from normal queue bookings.
                    </p>
                  </div>
                  {scheduled.map((e) => {
                    const svcNames =
                      e.services?.map((x) => x.name).join(" + ") ||
                      services.find((s) => s.id === e.service)?.name;
                    const totalDur =
                      e.serviceDuration ||
                      durOf(services, e.service);
                    return (
                      <div key={e.id} className="owner-queue-scheduled-row">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <p className="text-xl font-semibold">
                              {e.scheduledTime || "--:--"}{" "}
                              <span className="text-base">
                                {e.beneficiary?.isSelf === false
                                  ? e.beneficiary.name
                                  : e.name}
                              </span>
                            </p>
                            <p className="text-sm text-coffee/70">
                              {svcNames} · {totalDur} min · ₹
                              {Number(e.paymentAmount || 0).toFixed(2)} total
                            </p>
                          </div>
                          <div className="flex items-center gap-3">
                            <StatusBadge s={e.status} />
                            <button
                              className="btn-ghost !py-2 text-rose"
                              onClick={() =>
                                queueAction(shop.id, b.id, e.id, "remove")
                              }
                            >
                              Remove / no-show
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
      {ask && (
        <Modal
          title={`${ask.a === "No Show" ? "Mark as no-show" : ask.a === "Skip" ? "Move customer to end?" : ask.a} #${ask.e.token}?`}
          subtitle="Review the queue policy before confirming this change."
          size="compact"
          onClose={() => setAsk(null)}
          actions={
            <button className="btn !bg-rose" onClick={confirm}>
              Confirm
            </button>
          }
        >
          <p>
            {ask.e.beneficiary?.isSelf === false
              ? ask.e.beneficiary.name
              : ask.e.name}
            's queue entry will be updated.
          </p>
          <div className="border-l-2 border-brass pl-3">
            <b>{RULE[ask.a] || "Queue policy"} policy</b>
            <p>
              {shop.policy?.[RULE[ask.a]] ||
                "Apply the shop's configured policy."}
            </p>
          </div>
        </Modal>
      )}
      {declining && (
        <Modal
          title="Payment not received?"
          subtitle="Confirm only after checking the payment status."
          size="compact"
          onClose={() => setDeclining(null)}
          actions={
            <button
              className="btn !bg-rose"
              disabled={busyId === declining.id}
              onClick={refuse}
            >
              {busyId === declining.id ? "Working" : "Decline booking"}
            </button>
          }
        >
          <p>
            Check your UPI app for ₹{declining.amount}. If the payment is not
            visible, decline this booking. The customer will be blocked from
            rebooking this shop for 30 minutes.
          </p>
          <input name="reasonOptional" aria-label="Reason (optional)"
            className="input"
            placeholder="Reason (optional)"
            value={declineReason}
            onChange={(e) => setDeclineReason(e.target.value)}
          />
        </Modal>
      )}
      {msg && (
        <Modal
          title="Contact customer"
          subtitle="Send a private queue update to the booking recipient."
          size="standard"
          onClose={() => setMsg(null)}
          actions={
            <button className="btn" disabled={sending} onClick={send}>
              {sending ? "Sending..." : "Send"}
            </button>
          }
        >
          <p>
            Send a formal queue update to the booking recipient's email. The
            recipient's email and mobile number stay private.
          </p>
          <textarea name="message" aria-label="Message"
            className="input mt-3"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
          <p className="text-xs text-coffee/60 mt-2">
            The email includes the token, shop, barber, services and current
            status automatically.
          </p>
        </Modal>
      )}
    </div>
  );
}
