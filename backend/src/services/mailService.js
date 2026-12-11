import crypto from "node:crypto";
import { pool } from "../config/db.js";
import { deliverMail, emailConfigured } from "../config/mail.js";
import { logger } from "../utils/logger.js";
import { withWorkerLeaderLock } from "./redisCache.js";

/**
 * Asynchronous mail, without Redis.
 *
 *  - queueMail()          writes the email to the mail_outbox table (inside the
 *                         caller's transaction when one is passed). A worker
 *                         sends it afterwards, so API requests never wait on SMTP
 *                         and nothing is lost if the server restarts.
 *  - sendInBackground()   fire-and-forget with a few retries, kept in memory
 *                         only. Used for OTP codes, which must never be stored
 *                         in plain text.
 */

export const MAX_ATTEMPTS = 5;
const BATCH_SIZE = 20;
const POLL_MS = 10_000;
const LEASE_SECONDS = 120;

/** Adds one email to the outbox. `db` is the pool or an open transaction connection. */
export async function queueMail(db, { to, subject, text }) {
  await queueMailBatch(db, [{ to, subject, text }]);
}

export async function queueMailBatch(db, mails) {
  const rows = mails.filter((mail) => mail?.to && mail.subject && mail.text);
  if (!rows.length) return 0;
  await db.query(
    `INSERT INTO mail_outbox (id, to_email, subject, body_text) VALUES ${rows.map(() => "(?,?,?,?)").join(",")}`,
    rows.flatMap((mail) => [crypto.randomUUID(), mail.to, mail.subject, mail.text]),
  );
  return rows.length;
}

/**
 * Sends one batch of due emails. Dependencies are injectable for tests.
 * A row is "leased" (pushed a couple of minutes into the future) before it is
 * sent, so a crash mid-send simply makes it eligible again later.
 */
export async function processMailBatch({
  query = pool.query.bind(pool),
  send = deliverMail,
  limit = BATCH_SIZE,
} = {}) {
  const [due] = await query(
    `SELECT id, to_email, subject, body_text, attempts FROM mail_outbox
     WHERE status='pending' AND send_after <= UTC_TIMESTAMP()
     ORDER BY created_at ASC LIMIT ${Number(limit)}`,
  );
  let sent = 0;
  for (const mail of due) {
    const [lease] = await query(
      `UPDATE mail_outbox SET attempts=attempts+1, send_after=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${LEASE_SECONDS} SECOND)
       WHERE id=? AND status='pending' AND attempts=?`,
      [mail.id, mail.attempts],
    );
    if (!lease.affectedRows) continue; // another worker took it
    try {
      const delivered = await send({
        to: mail.to_email,
        subject: mail.subject,
        text: mail.body_text,
      });
      if (delivered === false) throw new Error("Mail transport is not configured.");
      await query("UPDATE mail_outbox SET status='sent', sent_at=UTC_TIMESTAMP(), last_error=NULL WHERE id=?", [mail.id]);
      sent += 1;
    } catch (error) {
      const attempts = mail.attempts + 1;
      const giveUp = attempts >= MAX_ATTEMPTS;
      await query(
        `UPDATE mail_outbox SET status=?, last_error=?, send_after=DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND) WHERE id=?`,
        [giveUp ? "failed" : "pending", String(error.message).slice(0, 255), attempts * 60, mail.id],
      );
      logger.warn({ mailId: mail.id, attempts, giveUp }, `Email to outbox row failed: ${error.message}`);
    }
  }
  return { due: due.length, sent };
}

let timer = null;
let running = false;

async function tick() {
  if (running || !emailConfigured) return;
  running = true;
  try {
    await withWorkerLeaderLock("mail", processMailBatch);
  } catch (error) {
    logger.error({ err: error }, "Mail worker batch failed");
  } finally {
    running = false;
  }
}

/** Sends pending mail right away instead of waiting for the next poll. */
export const kickMailWorker = () => {
  setImmediate(tick);
};

export function startMailWorker() {
  if (timer) return timer;
  if (!emailConfigured)
    logger.warn("Email is not configured: queued emails will wait in mail_outbox until EMAIL_* is set.");
  timer = setInterval(tick, POLL_MS);
  timer.unref?.();
  kickMailWorker();
  return timer;
}

export function stopMailWorker() {
  if (timer) clearInterval(timer);
  timer = null;
}

/**
 * Runs `task` without making the caller wait. Retries a couple of times with
 * a short pause; failures are logged, never thrown to the request.
 */
export function sendInBackground(task, { label = "email", retries = 2, delayMs = 2000 } = {}) {
  const attempt = async (n) => {
    try {
      await task();
    } catch (error) {
      if (n < retries) {
        const wait = setTimeout(() => attempt(n + 1), delayMs * (n + 1));
        wait.unref?.();
      } else {
        logger.error({ label }, `Background ${label} failed after ${n + 1} attempts: ${error.message}`);
      }
    }
  };
  setImmediate(() => attempt(0));
}
