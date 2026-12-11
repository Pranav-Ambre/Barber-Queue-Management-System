/**
 * Pure functions that turn data into { subject, text, html }.
 * No I/O here, so every template is trivial to unit-test.
 * All user-supplied values are HTML-escaped before they reach the HTML part.
 */

export const escapeHtml = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const nl2br = (value) => escapeHtml(value).replace(/\r?\n/g, "<br>");
const dash = (value) =>
  value === undefined || value === null || value === "" ? "—" : value;

const wrap = (heading, innerHtml, footer = "") =>
  `<div style="font-family:Arial,sans-serif;line-height:1.6;color:#33281f"><h2 style="margin-bottom:8px">${escapeHtml(heading)}</h2>${innerHtml}${footer}</div>`;

const AUTO_FOOTER =
  '<p style="font-size:12px;color:#777">This is an automated notification. Please do not reply to this email.</p>';

/** Formats a date/ISO string in Indian time, e.g. "05 Dec 2026, 6:30 pm". */
export function formatIST(value) {
  if (!value) return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

const ttlMinutes = () => process.env.OTP_TTL_MINUTES || 5;

export function otpTemplate(otp) {
  return {
    subject: "Your Barber Queue verification code",
    text: `Your Barber Queue OTP is ${otp}. It expires in ${ttlMinutes()} minutes.`,
    html: `<p>Your Barber Queue verification code is:</p><h2>${escapeHtml(otp)}</h2><p>This code expires in ${ttlMinutes()} minutes.</p>`,
  };
}

export function customerContactTemplate(data) {
  const name = data.customerName || "Customer";
  return {
    subject: `Queue update | ${data.shopName || "Barber Queue"} | #${data.token || ""}`,
    text: `Dear ${name},\n\n${data.message}\n\nBooking details\nToken: #${dash(data.token)}\nShop: ${dash(data.shopName)}\nBarber: ${dash(data.barber)}\nService: ${dash(data.services)}\nStatus: ${dash(data.status)}\n\nRegards,\nBarber Queue Team\n\nThis is an automated notification. Please do not reply to this email.`,
    html: wrap(
      "Queue update",
      `<p>Dear ${escapeHtml(name)},</p><p>${nl2br(data.message)}</p><h3>Booking details</h3><p><b>Token:</b> #${escapeHtml(dash(data.token))}<br><b>Shop:</b> ${escapeHtml(dash(data.shopName))}<br><b>Barber:</b> ${escapeHtml(dash(data.barber))}<br><b>Service:</b> ${escapeHtml(dash(data.services))}<br><b>Status:</b> ${escapeHtml(dash(data.status))}</p><p>Regards,<br>Barber Queue Team</p>`,
      AUTO_FOOTER,
    ),
  };
}

export function bookingNotificationTemplate(data) {
  const name = data.recipientName || "Customer";
  const shop = data.shopName || "the barber shop";
  const intro = data.forSomeoneElse
    ? `${data.bookedBy || "A customer"} has booked a slot for you at ${shop}.`
    : `Your queue booking at ${shop} has been confirmed.`;
  return {
    subject: data.forSomeoneElse
      ? `${data.bookedBy || "A customer"} booked a slot for you | ${data.shopName || "Barber Queue"}`
      : `Your Barber Queue booking | #${data.token || ""}`,
    text: `Dear ${name},\n\n${intro}\n\nBooking details\nToken: #${dash(data.token)}\nShop: ${dash(data.shopName)}\nBarber: ${dash(data.barber)}\nServices: ${dash(data.services)}\nAmount: ₹${dash(data.amount)}\n\nRegards,\nBarber Queue Team\n\nThis is an automated notification. Please do not reply to this email.`,
    html: wrap(
      "Booking confirmation",
      `<p>Dear ${escapeHtml(name)},</p><p>${escapeHtml(intro)}</p><h3>Booking details</h3><p><b>Token:</b> #${escapeHtml(dash(data.token))}<br><b>Shop:</b> ${escapeHtml(dash(data.shopName))}<br><b>Barber:</b> ${escapeHtml(dash(data.barber))}<br><b>Services:</b> ${escapeHtml(dash(data.services))}<br><b>Amount:</b> ₹${escapeHtml(dash(data.amount))}</p><p>Regards,<br>Barber Queue Team</p>`,
      AUTO_FOOTER,
    ),
  };
}

const CLOSURE_HEADINGS = {
  emergency: [
    "Temporary emergency closure",
    "will be temporarily closed due to an emergency",
  ],
  annual: [
    "Scheduled shop closure",
    "has scheduled a closure on a date you have booked",
  ],
  suspension: [
    "Shop temporarily unavailable",
    "has been closed by the Barber Queue administrators",
  ],
};

/**
 * Closure email for emergency closures, annual-schedule closures and admin
 * suspensions. It always explains the two choices the customer has.
 */
export function closureTemplate(data) {
  const kind = CLOSURE_HEADINGS[data.kind] ? data.kind : "emergency";
  const [heading, sentence] = CLOSURE_HEADINGS[kind];
  const name = data.customerName || "Customer";
  const shop = data.shopName || "The shop";
  const start = data.startAt ? formatIST(data.startAt) : "now";
  const end = data.endAt ? formatIST(data.endAt) : "further notice";
  const reason =
    data.reason || (kind === "annual" ? "Scheduled closure" : "Closure");
  const choices =
    "Your booking is on hold. Open My Queue in the Barber Queue app and choose to either wait for the shop to reopen, or get your payment back (you will be asked which phone number to send the refund to).";
  const link = data.queueUrl ? `\n\nOpen My Queue: ${data.queueUrl}` : "";
  return {
    subject: `${heading} – ${data.shopName || "Barber Queue"}`,
    text: `Dear ${name},\n\n${shop} ${sentence}.\n\nClosure starts: ${start}\nExpected reopening: ${end}\nReason: ${reason}${data.token ? `\nYour token: #${data.token}` : ""}\n\n${choices}${link}\n\nRegards,\nBarber Queue Team`,
    html: wrap(
      heading,
      `<p>Dear ${escapeHtml(name)},</p><p>${escapeHtml(shop)} ${escapeHtml(sentence)}.</p><p><b>Closure starts:</b> ${escapeHtml(start)}<br><b>Expected reopening:</b> ${escapeHtml(end)}<br><b>Reason:</b> ${escapeHtml(reason)}${data.token ? `<br><b>Your token:</b> #${escapeHtml(data.token)}` : ""}</p><p>${escapeHtml(choices)}</p>${data.queueUrl ? `<p><a href="${escapeHtml(data.queueUrl)}">Open My Queue</a></p>` : ""}<p>Regards,<br>Barber Queue Team</p>`,
    ),
  };
}

/** Free-form mail written (or AI-drafted and reviewed) by an admin. */
export function adminMessageTemplate({ recipientName, subject, body }) {
  const name = recipientName || "there";
  return {
    subject,
    text: `Dear ${name},\n\n${body}\n\nRegards,\nBarber Queue Administration`,
    html: wrap(
      subject,
      `<p>Dear ${escapeHtml(name)},</p><p>${nl2br(body)}</p><p>Regards,<br>Barber Queue Administration</p>`,
    ),
  };
}
