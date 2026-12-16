import { pool } from "../config/db.js";
import { logger } from "../utils/logger.js";
import { TOPICS, publish, hasClients } from "./realtimeHub.js";
import { invalidateShopList } from "./shopListCache.js";

/**
 * "Who should be told about this change?" for the SSE hub.
 * Every function here is fire-and-forget safe: a failure to publish is logged and never
 * breaks the request or background job that caused the change. Call them AFTER the
 * database transaction has committed, otherwise the browser may re-read old data.
 */

export const userKey = (id) => `user:${id}`;
export const shopKey = (id) => `shop:${id}`;
export const CUSTOMERS_KEY = "role:customer";

const OWNER_TTL_MS = 10 * 60 * 1000;
const ownerCache = new Map(); // shopId -> { ownerId, at }

async function ownerIdOfShop(shopId) {
  const hit = ownerCache.get(shopId);
  if (hit && Date.now() - hit.at < OWNER_TTL_MS) return hit.ownerId;
  const [rows] = await pool.query(
    "SELECT owner_id FROM shops WHERE id=? LIMIT 1",
    [shopId],
  );
  const ownerId = rows[0]?.owner_id || null;
  if (ownerId) ownerCache.set(shopId, { ownerId, at: Date.now() });
  return ownerId;
}

// Customers who currently have a live ticket or a payment waiting at this shop.
async function liveCustomerIds(shopId) {
  const [rows] = await pool.query(
    `SELECT DISTINCT customer_id FROM payment_bookings
     WHERE shop_id=? AND deleted_at IS NULL
       AND (status='payment_submitted'
            OR (status='accepted' AND queue_status IN
                ('Waiting','Your Turn','In Service','Scheduled','Prebooked','Emergency Closed')))`,
    [shopId],
  );
  return rows.map((r) => r.customer_id);
}

const safely = (label, fn) =>
  Promise.resolve()
    .then(fn)
    .catch((error) =>
      logger.warn({ err: error, label }, "Could not publish realtime event"),
    );

/** Tell specific users (customers, owners, admins) their data changed. */
export function notifyUsers(userIds, topics) {
  return safely("notifyUsers", () =>
    publish([...new Set(userIds.filter(Boolean))].map(userKey), topics),
  );
}

/**
 * Tell a shop's staff (shop login, co-owners, the owner) something changed.
 * With `customers: true` the customers who have a live booking there are told too
 * (a queue change moves everyone's position, a closure puts their tickets on hold, ...).
 */
export function notifyShop(shopId, topics, { customers = false } = {}) {
  return safely("notifyShop", async () => {
    if (!shopId) return;
    const keys = [shopKey(shopId)];
    const ownerId = await ownerIdOfShop(shopId);
    if (ownerId) keys.push(userKey(ownerId));
    if (customers && hasClients(CUSTOMERS_KEY)) {
      for (const id of await liveCustomerIds(shopId)) keys.push(userKey(id));
    }
    publish(keys, topics);
  });
}

/**
 * Tell the people involved in one booking: its customer and the shop's staff.
 * `shopWide` also tells the other customers queueing at that shop.
 */
export function notifyBooking(bookingId, topics, { shopWide = false } = {}) {
  return safely("notifyBooking", async () => {
    if (!bookingId) return;
    const [rows] = await pool.query(
      "SELECT shop_id, customer_id FROM payment_bookings WHERE id=? LIMIT 1",
      [bookingId],
    );
    const booking = rows[0];
    if (!booking) return;
    publish([userKey(booking.customer_id)], topics);
    await notifyShop(booking.shop_id, topics, { customers: shopWide });
  });
}

/** A service-edit request changed: tell its customer and the shop (and optionally the queue). */
export function notifyServiceEdit(editId, topics, options) {
  return safely("notifyServiceEdit", async () => {
    const [rows] = await pool.query(
      "SELECT booking_id FROM booking_service_edits WHERE id=? LIMIT 1",
      [editId],
    );
    if (rows[0]) await notifyBooking(rows[0].booking_id, topics, options);
  });
}

/** The public shop list changed: drop the server cache and tell every signed-in customer. */
export function notifyShopsChanged() {
  invalidateShopList();
  return safely("notifyShopsChanged", () =>
    publish([CUSTOMERS_KEY], [TOPICS.SHOPS]),
  );
}

export { TOPICS };
