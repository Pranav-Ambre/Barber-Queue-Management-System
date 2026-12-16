import { Router } from "express";
import { auth, requireRole } from "../middleware/auth.js";
import { emitAfter } from "../middleware/realtime.js";
import { TOPICS, notifyShop, notifyUsers } from "../services/realtimeEvents.js";
import {
  contactCustomer,
  bookingNotification,
  listMyNotifications,
  deleteMyNotification,
} from "../controllers/notificationController.js";
const router = Router();
// Real-time (SSE): the recipient's notification list changed.
router.post(
  "/contact",
  auth,
  requireRole("owner", "shop"),
  emitAfter((req) => notifyUsers([req.body?.customerId], [TOPICS.NOTIFICATIONS])),
  contactCustomer,
);
router.post("/booking", auth, requireRole("customer"), bookingNotification);
router.get(
  "/mine",
  auth,
  requireRole("owner", "shop", "customer"),
  listMyNotifications,
);
// A notification deleted in one tab/device disappears from the person's other tabs/devices too.
router.delete(
  "/:id",
  auth,
  requireRole("owner", "shop", "customer"),
  emitAfter((req) =>
    notifyUsers(
      req.user.role === "shop" ? [] : [req.user.sub],
      [TOPICS.NOTIFICATIONS],
    ).then(() =>
      req.user.role === "shop"
        ? notifyShop(req.user.sub, [TOPICS.NOTIFICATIONS])
        : undefined,
    ),
  ),
  deleteMyNotification,
);
export default router;
