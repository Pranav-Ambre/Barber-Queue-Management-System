import crypto from "node:crypto";
import { pool } from "../config/db.js";
import { AppError } from "../utils/AppError.js";
import { localDateKey } from "../utils/time.js";
import { writeAuditLog } from "./auditLogService.js";
import { holdBookingsForClosure } from "./closureService.js";
import { kickMailWorker, queueMail } from "./mailService.js";
import { adminMessageTemplate } from "./mailTemplates.js";
import {
  authStateKey,
  cacheDelete,
  invalidateShopCache,
  withWorkerLeaderLock,
} from "./redisCache.js";

/**
 * Admin suspension of a shop.
 *   temp5 / temp10 : closed for 5 or 10 days, then re-opens by itself
 *   permanent      : stays suspended until an admin lifts it
 *
 * A suspension behaves like an emergency closure for customers: their live
 * bookings go on hold and they get an email with the wait / refund choice.
 */

export const SUSPENSION_MODES = Object.freeze({
  temp5: { days: 5 },
  temp10: { days: 10 },
  permanent: { days: null },
});

const DAY_MS = 24 * 60 * 60 * 1000;
const toSqlUtc = (date) => date.toISOString().slice(0, 19).replace("T", " ");

async function notifyOwner(db, { ownerId, shopId, tone, subject, body }) {
  await db.query(
    "INSERT INTO notifications (id, user_id, shop_id, tone, text) VALUES (?,?,?,?,?)",
    [crypto.randomUUID(), ownerId, shopId, tone, `${subject}: ${body}`.slice(0, 1000)],
  );
}

export async function suspendShop({ shopId, mode, reason, admin }) {
  const rule = SUSPENSION_MODES[mode];
  if (!rule)
    throw AppError.badRequest("Choose 5 days, 10 days or permanent suspension.", "INVALID_SUSPENSION_MODE");
  const cleanReason = String(reason || "").trim();
  if (cleanReason.length < 5)
    throw AppError.badRequest("Give a reason of at least 5 characters.", "REASON_REQUIRED");

  const connection = await pool.getConnection();
  let coOwnerIds = [];
  try {
    await connection.beginTransaction();
    const [shops] = await connection.query(
      `SELECT s.id, s.name, s.status, s.owner_id, u.email AS owner_email, u.name AS owner_name
       FROM shops s JOIN users u ON u.id = s.owner_id WHERE s.id=? FOR UPDATE`,
      [shopId],
    );
    const shop = shops[0];
    if (!shop) throw AppError.notFound("Shop not found.", "SHOP_NOT_FOUND");
    if (shop.status === "suspended")
      throw AppError.conflict("This shop is already suspended.", "ALREADY_SUSPENDED");
    if (shop.status !== "approved")
      throw AppError.conflict("Only an approved shop can be suspended.", "SHOP_NOT_APPROVED");
    const [coOwners] = await connection.query(
      "SELECT id FROM shop_co_owners WHERE shop_id=?",
      [shopId],
    );
    coOwnerIds = coOwners.map((row) => row.id);

    const now = new Date();
    const until = rule.days ? new Date(now.getTime() + rule.days * DAY_MS) : null;
    await connection.query(
      "UPDATE shops SET status='suspended', active=0, suspended_until=?, suspension_reason=? WHERE id=?",
      [until ? toSqlUtc(until) : null, cleanReason.slice(0, 255), shopId],
    );

    const closureId = crypto.randomUUID();
    await connection.query(
      `INSERT INTO emergency_closures (id, shop_id, closure_type, start_at, end_at, reason, status, created_by, source)
       VALUES (?, ?, 'days', ?, ?, ?, 'active', ?, 'admin')`,
      [closureId, shopId, toSqlUtc(now), until ? toSqlUtc(until) : null, cleanReason.slice(0, 255), admin.sub],
    );
    const held = await holdBookingsForClosure(connection, {
      shopId,
      shopName: shop.name,
      closureId,
      kind: "suspension",
      reason: cleanReason,
      startAt: now,
      endAt: until,
      startDate: localDateKey(now),
      endDate: until ? localDateKey(until) : "9999-12-31",
      actor: { id: admin.sub, role: "admin" },
    });

    const lengthText = until
      ? `for ${rule.days} days (until ${localDateKey(until)})`
      : "until an administrator lifts the suspension";
    const subject = `Your shop ${shop.name} has been suspended`;
    const body = `Your shop has been suspended ${lengthText}. Reason: ${cleanReason}`;
    await notifyOwner(connection, { ownerId: shop.owner_id, shopId, tone: "alert", subject, body });
    await queueMail(connection, {
      to: shop.owner_email,
      ...adminMessageTemplate({ recipientName: shop.owner_name, subject, body }),
    });
    await writeAuditLog(connection, {
      actorId: admin.sub,
      actorRole: "admin",
      action: "shop_suspended",
      entityType: "shop",
      entityId: shopId,
      metadata: { mode, until: until?.toISOString() || null, reason: cleanReason, bookingsOnHold: held.count },
    });
    await connection.commit();
    await invalidateShopCache(shopId, { queue: true, unavailability: true });
    await cacheDelete(
      authStateKey("shop", shopId),
      ...coOwnerIds.map((id) => authStateKey("co_owner", id)),
    );
    kickMailWorker();
    return { status: "suspended", until: until?.toISOString() || null, permanent: !until, bookingsOnHold: held.count };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

/**
 * Lifts a suspension. `admin` is the acting admin, or null when a temporary
 * suspension runs out by itself (permanent ones are never lifted automatically).
 */
export async function unsuspendShop({ shopId, admin = null, automatic = false }) {
  const connection = await pool.getConnection();
  let coOwnerIds = [];
  try {
    await connection.beginTransaction();
    const [shops] = await connection.query(
      `SELECT s.id, s.name, s.status, s.owner_id, s.suspended_until, u.email AS owner_email, u.name AS owner_name
       FROM shops s JOIN users u ON u.id = s.owner_id WHERE s.id=? FOR UPDATE`,
      [shopId],
    );
    const shop = shops[0];
    if (!shop) throw AppError.notFound("Shop not found.", "SHOP_NOT_FOUND");
    if (shop.status !== "suspended")
      throw AppError.conflict("This shop is not suspended.", "NOT_SUSPENDED");
    if (automatic && !shop.suspended_until)
      throw AppError.conflict("A permanent suspension can only be lifted by an admin.", "PERMANENT_SUSPENSION");
    const [coOwners] = await connection.query(
      "SELECT id FROM shop_co_owners WHERE shop_id=?",
      [shopId],
    );
    coOwnerIds = coOwners.map((row) => row.id);

    await connection.query(
      "UPDATE shops SET status='approved', active=1, suspended_until=NULL, suspension_reason=NULL WHERE id=?",
      [shopId],
    );
    await connection.query(
      "UPDATE emergency_closures SET status='ended', ended_at=UTC_TIMESTAMP() WHERE shop_id=? AND source='admin' AND status='active'",
      [shopId],
    );
    const subject = `Your shop ${shop.name} is active again`;
    const body = automatic
      ? "The temporary suspension has ended and your shop is visible to customers again."
      : "An administrator has lifted the suspension. Your shop is visible to customers again.";
    await notifyOwner(connection, { ownerId: shop.owner_id, shopId, tone: "ok", subject, body });
    await queueMail(connection, {
      to: shop.owner_email,
      ...adminMessageTemplate({ recipientName: shop.owner_name, subject, body }),
    });
    await writeAuditLog(connection, {
      actorId: admin?.sub || null,
      actorRole: admin ? "admin" : "system",
      action: automatic ? "shop_suspension_expired" : "shop_unsuspended",
      entityType: "shop",
      entityId: shopId,
      metadata: {},
    });
    await connection.commit();
    await invalidateShopCache(shopId, { queue: true, unavailability: true });
    await cacheDelete(
      authStateKey("shop", shopId),
      ...coOwnerIds.map((id) => authStateKey("co_owner", id)),
    );
    kickMailWorker();
    return { status: "approved" };
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
}

/** Re-opens every shop whose temporary suspension has ended. Returns how many. */
export async function liftExpiredSuspensions() {
  const [due] = await pool.query(
    "SELECT id FROM shops WHERE status='suspended' AND suspended_until IS NOT NULL AND suspended_until <= UTC_TIMESTAMP() LIMIT 50",
  );
  let lifted = 0;
  for (const shop of due) {
    try {
      await unsuspendShop({ shopId: shop.id, automatic: true });
      lifted += 1;
    } catch (error) {
      if (!["NOT_SUSPENDED", "PERMANENT_SUSPENSION"].includes(error.code)) throw error;
    }
  }
  return lifted;
}

let timer = null;
export function startSuspensionWatcher(logger = console) {
  if (timer) return timer;
  const run = () =>
    withWorkerLeaderLock("suspension-watcher", liftExpiredSuspensions).catch((error) =>
      logger.error?.({ err: error }, "Could not lift expired suspensions"),
    );
  run();
  timer = setInterval(run, 5 * 60 * 1000);
  timer.unref?.();
  return timer;
}
export function stopSuspensionWatcher() {
  if (timer) clearInterval(timer);
  timer = null;
}
