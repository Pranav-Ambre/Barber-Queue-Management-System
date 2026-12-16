import { Router } from "express";
import { auth } from "../middleware/auth.js";
import { issueTicket, openStream } from "../controllers/eventController.js";

const router = Router();

router.post("/ticket", auth, issueTicket);
router.get("/stream", openStream);

export default router;
