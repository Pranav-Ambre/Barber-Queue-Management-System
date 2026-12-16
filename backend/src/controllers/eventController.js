import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { pool } from "../config/db.js";
import { isClaimsActive } from "../middleware/auth.js";
import { registerClient } from "../services/realtimeHub.js";
import { CUSTOMERS_KEY, shopKey, userKey } from "../services/realtimeEvents.js";

/**
 * Real-time channel (Server-Sent Events).
 *
 * The browser's EventSource cannot send an Authorization header, and putting the long-lived
 * access token in a URL would leak it into logs and history. So signing in to the stream is
 * two steps:
 *   1. POST /api/events/ticket  (normal Bearer auth)  ->  { ticket }  valid 30 s, usable once
 *   2. GET  /api/events/stream?ticket=...              ->  the event stream
 * A ticket is signed with a key derived from JWT_SECRET, so it is useless as an API access token.
 */

const TICKET_TTL_SECONDS = 30;
const STREAM_ROLES = ["customer", "owner", "shop", "co_owner", "admin"];

const ticketSecret = () =>
  crypto
    .createHmac("sha256", process.env.JWT_SECRET)
    .update("barber-queue:sse-ticket")
    .digest("hex");

// jti -> expiry (ms). Tickets are single use; entries vanish once they would have expired anyway.
const usedTickets = new Map();
function rememberTicket(jti, expiresAtMs) {
  const now = Date.now();
  for (const [id, exp] of usedTickets) if (exp <= now) usedTickets.delete(id);
  usedTickets.set(jti, expiresAtMs);
}

export function issueTicket(req, res) {
  const { sub, role, shopId, exp } = req.user;
  const ticket = jwt.sign(
    {
      sub,
      role,
      ...(shopId ? { shopId } : {}),
      // When the sign-in itself ends, the stream ends too (so an idle tab still notices).
      ...(exp ? { sexp: exp } : {}),
      jti: crypto.randomUUID(),
    },
    ticketSecret(),
    { expiresIn: TICKET_TTL_SECONDS },
  );
  res.set("Cache-Control", "no-store");
  res.json({ ticket });
}

async function streamKeys(claims) {
  const keys = [];
  if (claims.role === "customer") keys.push(userKey(claims.sub), CUSTOMERS_KEY);
  else if (claims.role === "owner" || claims.role === "admin")
    keys.push(userKey(claims.sub));
  else if (claims.role === "shop") keys.push(shopKey(claims.sub));
  else if (claims.role === "co_owner") {
    let shopId = claims.shopId;
    if (!shopId) {
      const [rows] = await pool.query(
        "SELECT shop_id FROM shop_co_owners WHERE id=? LIMIT 1",
        [claims.sub],
      );
      shopId = rows[0]?.shop_id;
    }
    if (shopId) keys.push(shopKey(shopId));
  }
  return keys;
}

export async function openStream(req, res) {
  const deny = (status = 401) =>
    res.status(status).json({ message: "Authentication required." });

  let claims;
  try {
    claims = jwt.verify(String(req.query.ticket || ""), ticketSecret());
  } catch {
    return deny();
  }
  if (!claims.jti || usedTickets.has(claims.jti)) return deny();
  if (claims.sexp && claims.sexp * 1000 <= Date.now()) return deny();
  rememberTicket(claims.jti, (claims.exp || 0) * 1000);

  if (!STREAM_ROLES.includes(claims.role)) return deny(403);
  if (!(await isClaimsActive(claims))) return deny();

  const keys = await streamKeys(claims);
  if (!keys.length) return deny(403);

  registerClient({
    req,
    res,
    keys,
    expiresAt: claims.sexp ? claims.sexp * 1000 : null,
  });
}
