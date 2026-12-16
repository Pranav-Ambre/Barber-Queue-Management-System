import { Router } from "express";
import { auth, requirePermission, requireRole } from "../middleware/auth.js";
import { emitAfter } from "../middleware/realtime.js";
import {
  TOPICS,
  notifyBooking,
  notifyServiceEdit,
} from "../services/realtimeEvents.js";
import {
  paymentQuote,
  submitPayment,
} from "../controllers/paymentController.js";
import {
  listMine,
  listRefunds,
  listClosureResolutions,
  getMine,
  listPending,
  listPrebookings,
  takePrebooking,
  acceptBooking,
  declineBooking,
  getUpiSettings,
  saveUpiSettings,
  listQueue,
  setQueueStatus,
  deleteBookingHistory,
  requestServiceEdit,
  listMyServiceEdits,
  listPendingServiceEdits,
  resolveServiceEdit,
} from "../controllers/bookingController.js";

const router = Router();

// Real-time (SSE): after a successful change, tell the people involved so their screens refresh.
const BOOKING_TOPICS = [TOPICS.BOOKINGS, TOPICS.NOTIFICATIONS];
const EDIT_TOPICS = [TOPICS.SERVICE_EDITS, TOPICS.BOOKINGS, TOPICS.NOTIFICATIONS];
const bookingChanged = (options) =>
  emitAfter((_req, _body, params) => notifyBooking(params.id, BOOKING_TOPICS, options));

router.post("/payment-quote", auth, requireRole("customer"), paymentQuote);
router.post(
  "/payment-submit",
  auth,
  requireRole("customer"),
  emitAfter((_req, body) => notifyBooking(body?.booking?.id, BOOKING_TOPICS)),
  submitPayment,
);

router.get("/mine", auth, requireRole("customer"), listMine);
router.get("/refunds", auth, requireRole("customer"), listRefunds);
router.get(
  "/closure-resolutions",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue"),
  listClosureResolutions,
);
router.get(
  "/pending",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue"),
  listPending,
);
router.get(
  "/prebookings",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue"),
  listPrebookings,
);

router.get(
  "/upi-settings",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_upi"),
  getUpiSettings,
);
router.put(
  "/upi-settings",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_upi"),
  saveUpiSettings,
);

router.get(
  "/queue",
  auth,
  requireRole("customer", "owner", "shop", "co_owner"),
  requirePermission(["manage_queue", "view_analytics"], { anyOf: true }),
  listQueue,
);
router.get("/service-edits/mine", auth, requireRole("customer"), listMyServiceEdits);
router.get(
  "/service-edits/pending",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue"),
  listPendingServiceEdits,
);
router.patch(
  "/service-edits/:editId",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue", { resource: "serviceEdit" }),
  emitAfter((_req, _body, params) =>
    notifyServiceEdit(params.editId, EDIT_TOPICS, { shopWide: true }),
  ),
  resolveServiceEdit,
);
router.post(
  "/:id/service-edits",
  auth,
  requireRole("customer"),
  emitAfter((_req, _body, params) => notifyBooking(params.id, EDIT_TOPICS, { shopWide: true })),
  requestServiceEdit,
);
router.patch(
  "/:id/queue-status",
  auth,
  requireRole("customer", "owner", "shop", "co_owner"),
  requirePermission("manage_queue", { resource: "booking" }),
  bookingChanged({ shopWide: true }),
  setQueueStatus,
);
router.delete(
  "/:id/history",
  auth,
  requireRole("owner", "shop"),
  bookingChanged(),
  deleteBookingHistory,
);

router.get("/:id", auth, requireRole("customer"), getMine);
router.patch(
  "/:id/accept",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue", { resource: "booking" }),
  bookingChanged({ shopWide: true }),
  acceptBooking,
);
router.patch(
  "/:id/take-into-queue",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue", { resource: "booking" }),
  bookingChanged({ shopWide: true }),
  takePrebooking,
);
router.patch(
  "/:id/decline",
  auth,
  requireRole("owner", "shop", "co_owner"),
  requirePermission("manage_queue", { resource: "booking" }),
  bookingChanged(),
  declineBooking,
);

export default router;
