import { pool } from "../config/db.js";
import { AppError } from "../utils/AppError.js";
import {
  isValidName,
  isValidPhone,
  normalizePhone,
} from "../utils/validators.js";

const iso = (v) => (v ? new Date(v).toISOString() : null);
const TOP = 5;

const mapUser = (u) => ({
  id: u.id,
  name: u.name,
  email: u.email,
  role: u.role,
  phone: u.phone || "",
  memberSince: iso(u.created_at),
});

/** Profile page data: the account plus the customer's five most recent records of each kind. */
export async function getProfile(req, res) {
  const [users] = await pool.query(
    "SELECT id,name,email,role,phone,created_at FROM users WHERE id=? LIMIT 1",
    [req.user.sub],
  );
  if (!users.length)
    throw AppError.notFound("Account not found.", "USER_NOT_FOUND");
  const user = mapUser(users[0]);
  if (user.role !== "customer") return res.json({ user });

  const uid = req.user.sub;
  const [[bookings], [payments], [complaints], [reviews]] = await Promise.all([
    pool.query(
      `SELECT b.id, b.token, b.amount, b.queue_status, b.booking_date, b.created_at, s.name AS shop_name, bar.name AS barber_name
       FROM payment_bookings b JOIN shops s ON s.id=b.shop_id JOIN barbers bar ON bar.id=b.barber_id
       WHERE b.customer_id=? AND b.status='accepted' AND b.deleted_at IS NULL
       ORDER BY b.created_at DESC LIMIT ${TOP}`,
      [uid],
    ),
    pool.query(
      `SELECT b.id, b.amount, b.status, b.refund_status, b.payment_reference, b.created_at, s.name AS shop_name
       FROM payment_bookings b JOIN shops s ON s.id=b.shop_id
       WHERE b.customer_id=? AND b.deleted_at IS NULL
       ORDER BY b.created_at DESC LIMIT ${TOP}`,
      [uid],
    ),
    pool.query(
      `SELECT c.id, c.subject, c.issue_type, c.status, c.created_at, s.name AS shop_name
       FROM complaints c JOIN shops s ON s.id=c.shop_id
       WHERE c.customer_id=? ORDER BY c.created_at DESC LIMIT ${TOP}`,
      [uid],
    ),
    pool.query(
      `SELECT r.id, r.rating, r.text, r.created_at, s.name AS shop_name
       FROM booking_reviews r JOIN shops s ON s.id=r.shop_id
       WHERE r.customer_id=? ORDER BY r.created_at DESC LIMIT ${TOP}`,
      [uid],
    ),
  ]);
  res.json({
    user,
    recent: {
      bookings: bookings.map((b) => ({
        id: b.id,
        token: b.token,
        shop: b.shop_name,
        barber: b.barber_name,
        amount: Number(b.amount),
        status: b.queue_status || "Waiting",
        date: b.booking_date
          ? String(b.booking_date).slice(0, 10)
          : iso(b.created_at)?.slice(0, 10),
      })),
      payments: payments.map((p) => ({
        id: p.id,
        shop: p.shop_name,
        amount: Number(p.amount),
        status: p.status,
        refundStatus: p.refund_status || null,
        reference: p.payment_reference || null,
        date: iso(p.created_at),
      })),
      complaints: complaints.map((c) => ({
        id: c.id,
        subject: c.subject,
        issueType: c.issue_type,
        status: c.status,
        shop: c.shop_name,
        date: iso(c.created_at),
      })),
      reviews: reviews.map((r) => ({
        id: r.id,
        rating: Number(r.rating),
        text: r.text,
        shop: r.shop_name,
        date: iso(r.created_at),
      })),
    },
  });
}

export async function updateProfile(req, res) {
  const { name, phone } = req.body;
  const fields = [];
  const values = [];
  if (name !== undefined) {
    if (!isValidName(name))
      throw AppError.badRequest(
        "Enter a valid name (2 to 60 letters).",
        "INVALID_NAME",
      );
    fields.push("name=?");
    values.push(name.trim());
  }
  if (phone !== undefined) {
    if (phone !== "" && !isValidPhone(phone))
      throw AppError.badRequest(
        "Enter a valid 10-digit mobile number.",
        "INVALID_PHONE",
      );
    fields.push("phone=?");
    values.push(phone === "" ? null : normalizePhone(phone));
  }
  if (!fields.length)
    throw AppError.badRequest("Nothing to update.", "NO_CHANGES");
  await pool.query(`UPDATE users SET ${fields.join(",")} WHERE id=?`, [
    ...values,
    req.user.sub,
  ]);
  const [rows] = await pool.query(
    "SELECT id,name,email,role,phone,created_at FROM users WHERE id=? LIMIT 1",
    [req.user.sub],
  );
  res.json({ user: mapUser(rows[0]) });
}
