import crypto from "node:crypto";
import { pool } from "../config/db.js";
import { AppError } from "../utils/AppError.js";
import { writeAuditLog } from "../services/auditLogService.js";
import { draftComplaintEmail } from "../services/groqService.js";
import { kickMailWorker, queueMailBatch } from "../services/mailService.js";
import { adminMessageTemplate } from "../services/mailTemplates.js";
import { suspendShop, unsuspendShop } from "../services/suspensionService.js";
import { TOPICS, notifyUsers } from "../services/realtimeEvents.js";

const iso = (v) => (v ? new Date(v).toISOString() : null);

/* ----------------------------- read-only lists ----------------------------- */

export async function overview(_req, res) {
  const [[row]] = await pool.query(
    `SELECT
       (SELECT COUNT(*) FROM shops) AS shops,
       (SELECT COUNT(*) FROM shops WHERE status='pending') AS pending,
       (SELECT COUNT(*) FROM shops WHERE status='approved' AND active=1) AS active,
       (SELECT COUNT(*) FROM shops WHERE status='suspended') AS suspended,
       (SELECT COUNT(*) FROM users WHERE role='customer') AS customers,
       (SELECT COUNT(*) FROM users WHERE role='owner') AS owners,
       (SELECT COUNT(*) FROM complaints WHERE status IN ('open','investigating')) AS openComplaints,
       (SELECT COALESCE(SUM(amount),0) FROM payment_bookings WHERE status='accepted' AND (refund_status IS NULL OR refund_status<>'completed')) AS revenue`,
  );
  res.json({ ...row, revenue: Number(row.revenue) });
}

export async function listPayments(_req, res) {
  const [rows] = await pool.query(
    `SELECT b.id, b.token, b.amount, b.status, b.queue_status, b.refund_status, b.refund_phone, b.payment_reference, b.created_at,
            u.name AS customer_name, u.email AS customer_email, s.name AS shop_name
     FROM payment_bookings b JOIN users u ON u.id=b.customer_id JOIN shops s ON s.id=b.shop_id
     ORDER BY b.created_at DESC LIMIT 200`,
  );
  res.json(
    rows.map((r) => ({
      id: r.id, token: r.token, amount: Number(r.amount), status: r.status, queueStatus: r.queue_status,
      refundStatus: r.refund_status, refundPhone: r.refund_phone, reference: r.payment_reference,
      customer: r.customer_name, customerEmail: r.customer_email, shop: r.shop_name, createdAt: iso(r.created_at),
    })),
  );
}

export async function listRefunds(_req, res) {
  const [rows] = await pool.query(
    `SELECT b.id, b.token, b.amount, b.refund_status, b.refund_phone, b.closure_reason, b.created_at,
            u.name AS customer_name, s.name AS shop_name
     FROM payment_bookings b JOIN users u ON u.id=b.customer_id JOIN shops s ON s.id=b.shop_id
     WHERE b.refund_status IS NOT NULL ORDER BY b.created_at DESC LIMIT 200`,
  );
  res.json(
    rows.map((r) => ({
      id: r.id, token: r.token, amount: Number(r.amount), refundStatus: r.refund_status, refundPhone: r.refund_phone,
      reason: r.closure_reason, customer: r.customer_name, shop: r.shop_name, createdAt: iso(r.created_at),
    })),
  );
}

export async function listReviews(_req, res) {
  const [rows] = await pool.query(
    `SELECT r.id, r.rating, r.text, r.created_at, u.name AS customer_name, s.name AS shop_name
     FROM booking_reviews r JOIN users u ON u.id=r.customer_id JOIN shops s ON s.id=r.shop_id
     ORDER BY r.created_at DESC LIMIT 200`,
  );
  res.json(rows.map((r) => ({ id: r.id, rating: Number(r.rating), text: r.text, customer: r.customer_name, shop: r.shop_name, createdAt: iso(r.created_at) })));
}

export async function listCustomers(_req, res) {
  const [rows] = await pool.query(
    `SELECT u.id, u.name, u.email, u.phone, u.status, u.created_at, COALESCE(x.cnt,0) AS bookings
     FROM users u
     LEFT JOIN (SELECT customer_id, COUNT(*) AS cnt FROM payment_bookings WHERE status='accepted' GROUP BY customer_id) x ON x.customer_id=u.id
     WHERE u.role='customer' ORDER BY u.created_at DESC LIMIT 500`,
  );
  res.json(rows.map((r) => ({ id: r.id, name: r.name, email: r.email, phone: r.phone || "", status: r.status, bookings: Number(r.bookings), createdAt: iso(r.created_at) })));
}

export async function listAuditLogs(_req, res) {
  const [rows] = await pool.query(
    "SELECT id, action, entity_type, entity_id, created_at FROM audit_logs ORDER BY id DESC LIMIT 50",
  );
  res.json(rows.map((r) => ({ id: r.id, action: r.action, entityType: r.entity_type, entityId: r.entity_id, createdAt: iso(r.created_at) })));
}

/* -------------------------------- messaging -------------------------------- */

async function resolveRecipients({ audience, recipientId }) {
  if (audience === "user") {
    const [rows] = await pool.query(
      "SELECT id,name,email,role FROM users WHERE id=? AND role IN ('customer','owner') AND status='active' LIMIT 1",
      [recipientId],
    );
    if (!rows.length) throw AppError.notFound("Recipient not found.", "RECIPIENT_NOT_FOUND");
    return rows;
  }
  const role = audience === "all_owners" ? "owner" : "customer";
  const [rows] = await pool.query("SELECT id,name,email,role FROM users WHERE role=? AND status='active' LIMIT 5000", [role]);
  return rows;
}

/** In-app message and/or email from the admin to one person or a whole group. */
export async function sendMessage(req, res) {
  const { audience, recipientId, subject, body, inApp, sendEmail } = req.body;
  const recipients = await resolveRecipients({ audience, recipientId });
  if (!recipients.length) throw AppError.badRequest("There is nobody to send this to.", "NO_RECIPIENTS");

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    if (inApp) {
      await connection.query(
        `INSERT INTO notifications (id,user_id,tone,text) VALUES ${recipients.map(() => "(?,?,?,?)").join(",")}`,
        recipients.flatMap((r) => [crypto.randomUUID(), r.id, "info", `${subject}: ${body}`.slice(0, 1000)]),
      );
    }
    if (sendEmail) {
      await queueMailBatch(
        connection,
        recipients.map((r) => ({ to: r.email, ...adminMessageTemplate({ recipientName: r.name, subject, body }) })),
      );
    }
    await connection.query(
      "INSERT INTO admin_messages (id,admin_id,recipient_id,recipient_role,subject,body) VALUES (?,?,?,?,?,?)",
      [crypto.randomUUID(), req.user.sub, audience === "user" ? recipients[0].id : null, audience === "user" ? recipients[0].role : audience === "all_owners" ? "owner" : "customer", subject, body],
    );
    await writeAuditLog(connection, {
      actorId: req.user.sub, actorRole: "admin", action: "admin_message_sent", entityType: "user",
      entityId: audience === "user" ? recipients[0].id : null, metadata: { audience, recipients: recipients.length, inApp, sendEmail },
    });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  if (sendEmail) kickMailWorker();
  // Real-time (SSE): the in-app message shows up in the recipients' notification lists at once.
  if (inApp) notifyUsers(recipients.map((r) => r.id), [TOPICS.NOTIFICATIONS]);
  res.status(201).json({ ok: true, recipients: recipients.length });
}

export async function listMessages(_req, res) {
  const [rows] = await pool.query(
    `SELECT m.id, m.subject, m.body, m.recipient_role, m.ai_generated, m.created_at, u.name AS recipient_name
     FROM admin_messages m LEFT JOIN users u ON u.id=m.recipient_id ORDER BY m.created_at DESC LIMIT 50`,
  );
  res.json(rows.map((r) => ({ id: r.id, subject: r.subject, body: r.body, audience: r.recipient_name || `All ${r.recipient_role}s`, aiGenerated: Boolean(r.ai_generated), createdAt: iso(r.created_at) })));
}

/* ------------------------ complaint -> owner email ------------------------- */

async function loadComplaint(id) {
  const [rows] = await pool.query(
    `SELECT c.id, c.status, c.issue_type, c.subject, c.description, c.shop_id, s.name AS shop_name,
            o.id AS owner_id, o.name AS owner_name, o.email AS owner_email
     FROM complaints c JOIN shops s ON s.id=c.shop_id JOIN users o ON o.id=s.owner_id WHERE c.id=? LIMIT 1`,
    [id],
  );
  if (!rows.length) throw AppError.notFound("Complaint not found.", "COMPLAINT_NOT_FOUND");
  return rows[0];
}

/** Step 1: AI drafts the email. Nothing is sent; the admin reviews it first. */
export async function draftOwnerEmail(req, res) {
  const c = await loadComplaint(req.params.id);
  const draft = await draftComplaintEmail({
    shopName: c.shop_name, ownerName: c.owner_name, issueType: c.issue_type, subject: c.subject, description: c.description,
  });
  res.json({ ...draft, to: c.owner_email, ownerName: c.owner_name });
}

/** Step 2: the admin sends the reviewed (and possibly edited) email to the shop owner. */
export async function sendOwnerEmail(req, res) {
  const { subject, body, aiGenerated } = req.body;
  const c = await loadComplaint(req.params.id);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await queueMailBatch(connection, [{ to: c.owner_email, ...adminMessageTemplate({ recipientName: c.owner_name, subject, body }) }]);
    await connection.query(
      "INSERT INTO notifications (id,user_id,shop_id,tone,text) VALUES (?,?,?,?,?)",
      [crypto.randomUUID(), c.owner_id, c.shop_id, "warn", `${subject}: ${body}`.slice(0, 1000)],
    );
    await connection.query(
      "INSERT INTO admin_messages (id,admin_id,recipient_id,recipient_role,complaint_id,subject,body,ai_generated) VALUES (?,?,?,?,?,?,?,?)",
      [crypto.randomUUID(), req.user.sub, c.owner_id, "owner", c.id, subject, body, aiGenerated ? 1 : 0],
    );
    if (c.status === "open") await connection.query("UPDATE complaints SET status='investigating' WHERE id=? AND status='open'", [c.id]);
    await writeAuditLog(connection, {
      actorId: req.user.sub, actorRole: "admin", action: "complaint_owner_emailed", entityType: "complaint", entityId: c.id, metadata: { aiGenerated: Boolean(aiGenerated) },
    });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  kickMailWorker();
  notifyUsers([c.owner_id], [TOPICS.NOTIFICATIONS]);
  res.json({ ok: true });
}

/* ------------------------------- suspension -------------------------------- */

export async function suspend(req, res) {
  res.json(await suspendShop({ shopId: req.params.id, mode: req.body.mode, reason: req.body.reason, admin: req.user }));
}

export async function unsuspend(req, res) {
  res.json(await unsuspendShop({ shopId: req.params.id, admin: req.user }));
}
