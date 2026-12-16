import { Router } from "express";
import { auth, requireRole } from "../middleware/auth.js";
import { validate } from "../middleware/validate.js";
import { emitAfter } from "../middleware/realtime.js";
import { notifyShopsChanged } from "../services/realtimeEvents.js";
import { createReviewSchema } from "../schemas/index.js";
import { createReview } from "../controllers/reviewController.js";

const router = Router();
router.post(
  "/",
  auth,
  requireRole("customer"),
  validate(createReviewSchema),
  // A new review changes the shop's rating in the cached public shop list.
  emitAfter(() => notifyShopsChanged()),
  createReview,
);
export default router;
