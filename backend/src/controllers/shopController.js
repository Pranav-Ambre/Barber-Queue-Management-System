import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { pool } from "../config/db.js";
import { holdBookingsForClosure, newlyClosedDates, closureWindowForDates } from "../services/closureService.js";
import { kickMailWorker } from "../services/mailService.js";
import { suspendShop, unsuspendShop } from "../services/suspensionService.js";
import {
  isValidEmail,
  isValidPhone,
  isValidName,
  isStrongPassword,
  isValidShopName,
  isValidServiceName,
  isValidAge,
  isValidExperience,
  isValidPrice,
  isValidDuration,
  isValidTime,
  normalizePhone,
} from "../utils/validators.js";

import { parseJson } from "../utils/json.js";
import { localDateKey, isValidDateKey } from "../utils/time.js";
import { AppError } from "../utils/AppError.js";
import { writeAuditLog } from "../services/auditLogService.js";
import { recordBookingTransition } from "../services/bookingStateMachine.js";
import {
  authStateKey,
  cacheDelete,
  cacheGet,
  cacheSet,
  invalidateAuthStates,
  invalidateShopCache,
  shopDetailKey,
  shopQueueSummaryKey,
} from "../services/redisCache.js";

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

const notOwned = () => {
  throw AppError.notFound(
    "Shop not found or not owned by this account.",
    "SHOP_NOT_FOUND",
  );
};

const toUtcDateTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 19).replace("T", " ");
};

const dateAfter = (value) => {
  const date = new Date(`${value}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

const closurePeriod = (closure) => {
  const start = closure?.startAt || `${closure?.startDate || ""}T00:00:00+05:30`;
  const end =
    closure?.endAt ||
    (closure?.endDate
      ? `${dateAfter(closure.endDate)}T00:00:00+05:30`
      : null);
  return { start: toUtcDateTime(start), end: end ? toUtcDateTime(end) : null };
};

/** Validates the per-day weekly shifts in availability.schedule.
 *  Returns an error string or "" if valid.
 */
function validateShifts(availability = {}) {
  const schedule = availability?.schedule;
  if (!schedule || typeof schedule !== "object") return "";

  const ALL_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const TIME_RE = /^\d{2}:\d{2}$/;

  for (const day of ALL_DAYS) {
    const dayObj = schedule[day];
    if (!dayObj || dayObj.closed) continue;

    const shifts =
      Array.isArray(dayObj.shifts) && dayObj.shifts.length
        ? dayObj.shifts
        : [{ open: dayObj.open || "09:00", close: dayObj.close || "21:00" }];

    for (let i = 0; i < shifts.length; i++) {
      const s = shifts[i];
      const open = String(s.open || "").slice(0, 5);
      const close = String(s.close || "").slice(0, 5);

      if (!TIME_RE.test(open) || !TIME_RE.test(close)) {
        return `${day} Shift ${i + 1}: Enter valid times in HH:MM format.`;
      }
      if (close <= open) {
        return `${day} Shift ${i + 1}: Closing time must be after opening time.`;
      }
      // No overnight shifts
      if (close < open) {
        return `${day} Shift ${i + 1}: Overnight shifts (crossing midnight) are not supported.`;
      }
    }

    // Check overlaps
    for (let i = 0; i < shifts.length; i++) {
      for (let j = i + 1; j < shifts.length; j++) {
        const a = shifts[i];
        const b = shifts[j];
        if (a.open < b.close && b.open < a.close) {
          return `${day}: Shift ${i + 1} (${a.open}–${a.close}) overlaps with Shift ${j + 1} (${b.open}–${b.close}). Please select a different time.`;
        }
      }
    }
  }
  return "";
}

function validateAnnualSchedules(availability = {}, previousSchedules = {}) {
  const schedules =
    availability?.annualSchedules &&
    typeof availability.annualSchedules === "object"
      ? availability.annualSchedules
      : {};
  const today = localDateKey();
  for (const [date, item] of Object.entries(schedules)) {
    if (!isValidDateKey(date)) {
      return "Annual schedule dates must be real calendar dates in YYYY-MM-DD format.";
    }
    // A date that already passed may stay in the saved schedule untouched; only
    // adding or changing a past date is rejected. Without this, one old entry
    // blocked every later save of the shop's hours.
    const unchanged =
      previousSchedules?.[date] &&
      JSON.stringify(previousSchedules[date]) === JSON.stringify(item);
    if (date < today && !unchanged) return "Past dates cannot be scheduled or modified.";
    if (!["closed", "half_day", "special_hours"].includes(item?.type)) {
      return "Choose Closed, Half Day, or Special Hours for each scheduled date.";
    }
    if (item.type !== "closed") {
      const open = String(item.open || "").slice(0, 5);
      const close = String(item.close || "").slice(0, 5);
      if (
        !/^\d{2}:\d{2}$/.test(open) ||
        !/^\d{2}:\d{2}$/.test(close) ||
        close <= open
      ) {
        return "Scheduled hours must have a valid opening time before closing time.";
      }
    }
  }
  return "";
}

/** Group rows into Map<key, row[]> keeping the original row order. */
const groupBy = (rows, key) => {
  const map = new Map();
  for (const row of rows) {
    const k = row[key];
    const bucket = map.get(k);
    if (bucket) bucket.push(row);
    else map.set(k, [row]);
  }
  return map;
};

const mapCoOwner = (c) => ({
  id: c.id,
  shopId: c.shop_id,
  name: c.name,
  email: c.email,
  phone: c.phone || "",
  title: c.title || "Co-Owner",
  permissions: parseJson(c.permissions_json, {}),
  status: c.status || "active",
  createdAt: c.created_at,
  updatedAt: c.updated_at,
});

const CO_OWNER_COLUMNS =
  "id, shop_id, name, email, phone, title, permissions_json, status, created_at, updated_at";
const BARBER_COLUMNS =
  "id,shop_id,name,gender,age,phone,email,experience_years,specialization,working_days_json,queue_limit,rating,status,photo_url";
const PUBLIC_BARBER_COLUMNS =
  "id,shop_id,name,gender,age,experience_years,specialization,working_days_json,queue_limit,rating,status,photo_url";
const SHOP_PUBLIC_COLUMNS =
  "id,name,description,contact,address,latitude,longitude,hours_open,hours_close,availability_json,policies_json,status,active,rating,review_count,upi_qr_url,created_at,updated_at";
const SHOP_OWNER_COLUMNS =
  `${SHOP_PUBLIC_COLUMNS},owner_id,login_email,rejection_reason,suspended_until,suspension_reason`;
const SHOP_ADMIN_COLUMNS = SHOP_OWNER_COLUMNS;

const mapBarberResponse = (barber, shopId, includePrivate) => {
  const response = {
    id: barber.id,
    shopId,
    name: barber.name,
    gender: barber.gender || "",
    age: barber.age != null ? Number(barber.age) : null,
    experience: barber.experience_years || 0,
    specialization: barber.specialization || "",
    workingDays: parseJson(barber.working_days_json, null),
    queueLimit: Number(barber.queue_limit || 10),
    rating: Number(barber.rating),
    status: barber.status,
    photo: barber.photo_url || "",
    services: barber.serviceIds || [],
  };
  if (includePrivate) {
    response.phone = barber.phone || "";
    response.email = barber.email || "";
  }
  return response;
};

function mapShopCommon(row, details, includePrivate) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    contact: row.contact,
    address: row.address,
    latitude: row.latitude,
    longitude: row.longitude,
    hours_open: row.hours_open,
    hours_close: row.hours_close,
    availability_json: row.availability_json,
    policies_json: row.policies_json,
    status: row.status,
    active: row.active,
    rating: row.rating,
    review_count: row.review_count,
    upi_qr_url: row.upi_qr_url,
    created_at: row.created_at,
    updated_at: row.updated_at,
    reviewsList: (details.reviews || []).map((review) => ({
      id: review.id,
      queueId: review.queueId,
      ...(includePrivate ? { customerId: review.customerId } : {}),
      customer: review.customer,
      rating: Number(review.rating),
      text: review.text,
      date: review.date,
      shopId: row.id,
    })),
    hours: {
      open: String(row.hours_open || "09:00").slice(0, 5),
      close: String(row.hours_close || "21:00").slice(0, 5),
    },
    location:
      row.latitude == null
        ? null
        : {
            lat: Number(row.latitude),
            lng: Number(row.longitude),
            confirmed: true,
          },
    availability: details.availability || {},
    policy: parseJson(row.policies_json),
    upiQrUrl: row.upi_qr_url || "",
    photos: details.photos || [],
    services: details.services || [],
    barbers: (details.barbers || []).map((barber) =>
      mapBarberResponse(barber, row.id, includePrivate),
    ),
  };
}

/** Suspension details are only for the owner and admin views, never the public list. */
const mapSuspension = (row) =>
  row.status === "suspended"
    ? {
        until: row.suspended_until ? new Date(row.suspended_until).toISOString() : null,
        permanent: !row.suspended_until,
        reason: row.suspension_reason || "",
      }
    : null;

export function mapPublicShopResponse(row, details = {}) {
  return {
    ...mapShopCommon(row, details, false),
    coOwners: [],
  };
}

export function mapOwnerShopResponse(row, details = {}) {
  return {
    ...mapShopCommon(row, details, true),
    ownerId: row.owner_id,
    loginEmail: row.login_email || "",
    rejection: row.rejection_reason || "",
    suspension: mapSuspension(row),
    coOwners: details.coOwners || [],
  };
}

export function mapAdminShopResponse(row, details = {}) {
  return {
    ...mapShopCommon(row, details, true),
    ownerId: row.owner_id,
    loginEmail: row.login_email || "",
    rejection: row.rejection_reason || "",
    suspension: mapSuspension(row),
    coOwners: details.coOwners || [],
  };
}

/* ------------------------------------------------------------------ */
/* Access helpers                                                      */
/* ------------------------------------------------------------------ */

/** Owner-only access (owner_id match). */
async function ownsShop(req, shopId) {
  const [rows] = await pool.query(
    "SELECT id FROM shops WHERE id=? AND owner_id=? LIMIT 1",
    [shopId, req.user.sub],
  );
  return rows.length > 0;
}

/** Owner OR the shop / co-owner login that belongs to this shop. */
async function canManageShop(req, shopId) {
  const isShopOrCoOwner =
    req.user.role === "shop" || req.user.role === "co_owner";
  const shopIdFromUser = req.user.shopId || req.user.sub;
  const [rows] = await pool.query(
    "SELECT id FROM shops WHERE id=? AND (owner_id=? OR id=?) LIMIT 1",
    [shopId, req.user.sub, isShopOrCoOwner ? shopIdFromUser : "__no_shop__"],
  );
  return rows.length > 0;
}

/* ------------------------------------------------------------------ */
/* Bulk insert                                                         */
/* ------------------------------------------------------------------ */

/**
 * - `sql` must end with `VALUES ?` (mysql2 expands the nested array).
 *   Works with `.query()` only, NOT `.execute()`.
 * - Rows are chunked so one payload never exceeds `max_allowed_packet`.
 */
const BULK_CHUNK_SIZE = 500;
async function bulkInsert(conn, sql, rows) {
  if (!rows.length) return;
  for (let i = 0; i < rows.length; i += BULK_CHUNK_SIZE) {
    await conn.query(sql, [rows.slice(i, i + BULK_CHUNK_SIZE)]);
  }
}

const SHOP_PHOTO_INSERT =
  "INSERT INTO shop_photos(id,shop_id,url,is_primary) VALUES ?";
const SERVICE_INSERT =
  "INSERT INTO services(id,shop_id,name,price,duration_minutes,enabled) VALUES ?";
const BARBER_INSERT =
  "INSERT INTO barbers(id,shop_id,name,gender,age,phone,email,experience_years,specialization,working_days_json,queue_limit,status,photo_url) VALUES ?";
const BARBER_SERVICE_INSERT =
  "INSERT INTO barber_services(barber_id,service_id) VALUES ?";
const CO_OWNER_INSERT =
  "INSERT INTO shop_co_owners(id,shop_id,name,email,phone,title,password_hash,permissions_json,status) VALUES ?";

/**
 * Links a barber to services in one statement. Only services that belong to
 * `shopId` are linked; unknown / foreign ids and duplicates are skipped.
 */
async function linkBarberServices(conn, barberId, shopId, serviceIds) {
  if (!Array.isArray(serviceIds) || !serviceIds.length) return;
  await conn.query(
    "INSERT IGNORE INTO barber_services(barber_id,service_id) SELECT ?,id FROM services WHERE shop_id=? AND id IN (?)",
    [barberId, shopId, serviceIds],
  );
}

/* ------------------------------------------------------------------ */
/* Hydration (batched: ~6 queries total regardless of shop count)      */
/* ------------------------------------------------------------------ */

async function hydrateShops(shopRows, audience = "public") {
  if (!shopRows.length) return [];
  const shopIds = shopRows.map((r) => r.id);
  const includePrivate = audience !== "public";
  const shopMapper =
    audience === "admin"
      ? mapAdminShopResponse
      : audience === "owner"
        ? mapOwnerShopResponse
        : mapPublicShopResponse;

  const [[photoRows], [serviceRows], [barberRows], coOwnerRows, reviewRows, closureRows] =
    await Promise.all([
      pool.query(
        "SELECT id,shop_id,url,is_primary FROM shop_photos WHERE shop_id IN (?) ORDER BY is_primary DESC, created_at ASC",
        [shopIds],
      ),
      pool.query(
        "SELECT id,shop_id,name,price,duration_minutes,enabled FROM services WHERE shop_id IN (?) ORDER BY id ASC",
        [shopIds],
      ),
      pool.query(
        `SELECT ${includePrivate ? BARBER_COLUMNS : PUBLIC_BARBER_COLUMNS} FROM barbers WHERE shop_id IN (?) ORDER BY id ASC`,
        [shopIds],
      ),
      includePrivate
        ? pool
            .query(
          `SELECT ${CO_OWNER_COLUMNS} FROM shop_co_owners WHERE shop_id IN (?) ORDER BY created_at ASC`,
          [shopIds],
        )
        .then(([rows]) => rows)
        .catch((error) => {
          if (error.code === "ER_NO_SUCH_TABLE") return [];
          throw error;
        })
        : Promise.resolve([]),
      pool
        .query(
          "SELECT r.id,r.shop_id,r.queue_id,r.customer_id,r.rating,r.text,r.created_at,u.name AS customer_name FROM booking_reviews r JOIN users u ON u.id=r.customer_id WHERE r.shop_id IN (?) ORDER BY r.created_at DESC",
          [shopIds],
        )
        .then(([rows]) => rows)
        .catch(() => []),
      pool
        .query(
          `SELECT id, shop_id, closure_type, start_at, end_at, reason
           FROM emergency_closures
           WHERE shop_id IN (?) AND status='active' AND (end_at IS NULL OR end_at > NOW())
           ORDER BY start_at DESC`,
          [shopIds],
        )
        .then(([rows]) => rows)
        .catch(() => []),
    ]);

  // barber -> services mapping
  const servicesByBarber = new Map();
  if (barberRows.length) {
    const [mapRows] = await pool.query(
      "SELECT barber_id,service_id FROM barber_services WHERE barber_id IN (?)",
      [barberRows.map((b) => b.id)],
    );
    for (const m of mapRows) {
      const list = servicesByBarber.get(m.barber_id);
      if (list) list.push(m.service_id);
      else servicesByBarber.set(m.barber_id, [m.service_id]);
    }
  }

  const photosByShop = groupBy(photoRows, "shop_id");
  const servicesByShop = groupBy(serviceRows, "shop_id");
  const barbersByShop = groupBy(barberRows, "shop_id");
  const coOwnersByShop = groupBy(coOwnerRows, "shop_id");
  const reviewsByShop = groupBy(reviewRows, "shop_id");
  const closuresByShop = groupBy(closureRows, "shop_id");

  return shopRows.map((row) => {
    const reviews = (reviewsByShop.get(row.id) || []).map((r) => ({
      id: r.id,
      queueId: r.queue_id,
      customerId: r.customer_id,
      customer: r.customer_name,
      rating: Number(r.rating),
      text: r.text,
      date: new Date(r.created_at).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Kolkata",
      }),
      shopId: row.id,
    }));
    const availability = (() => {
      const availability = parseJson(row.availability_json, {});
      const activeClosures = closuresByShop.get(row.id) || [];
      const now = new Date();
      // Derive active temporary closure from emergency_closures table
      const currentClosure =
        activeClosures.find((c) => {
          const start = new Date(c.start_at);
          const end = c.end_at ? new Date(c.end_at) : null;
          return start <= now && (!end || end > now);
        }) || activeClosures[0];

      if (
        currentClosure &&
        new Date(currentClosure.start_at) <= now &&
        (!currentClosure.end_at || new Date(currentClosure.end_at) > now)
      ) {
        availability.emergencyClosed = true;
        availability.isOpen = false;
        availability.temporaryClosure = {
          id: currentClosure.id,
          active: true,
          type: currentClosure.closure_type,
          startAt: new Date(currentClosure.start_at).toISOString(),
          endAt: currentClosure.end_at
            ? new Date(currentClosure.end_at).toISOString()
            : null,
          reason: currentClosure.reason || "",
        };
      } else {
        availability.emergencyClosed = false;
        availability.temporaryClosure = currentClosure
          ? {
              id: currentClosure.id,
              active: true,
              type: currentClosure.closure_type,
              startAt: new Date(currentClosure.start_at).toISOString(),
              endAt: currentClosure.end_at
                ? new Date(currentClosure.end_at).toISOString()
                : null,
              reason: currentClosure.reason || "",
            }
          : null;
      }
      return availability;
    })();
    const details = {
      reviews,
      coOwners: (coOwnersByShop.get(row.id) || []).map(mapCoOwner),
      availability,
      photos: (photosByShop.get(row.id) || []).map((photo) => ({
        id: photo.id,
        url: photo.url,
        primary: Boolean(photo.is_primary),
      })),
      services: (servicesByShop.get(row.id) || []).map((service) => ({
        id: service.id,
        shopId: row.id,
        name: service.name,
        price: Number(service.price),
        duration: Number(service.duration_minutes),
        enabled: Boolean(service.enabled),
      })),
      barbers: (barbersByShop.get(row.id) || []).map((barber) => ({
        ...barber,
        serviceIds: servicesByBarber.get(barber.id) || [],
      })),
    };
    return shopMapper(row, details);
  });
}

const hydrateShop = async (row, audience = "public") =>
  (await hydrateShops([row], audience))[0];

async function cachedRatings(shopRows) {
  const cached = await Promise.all(
    shopRows.map((shop) => cacheGet(`shop:${shop.id}:rating`)),
  );
  const ratings = new Map();
  const missing = [];
  shopRows.forEach((shop, index) => {
    if (cached[index]) ratings.set(shop.id, cached[index]);
    else missing.push(shop.id);
  });
  if (missing.length) {
    const [rows] = await pool.query(
      `SELECT shop_id,COUNT(*) AS review_count,ROUND(AVG(rating),2) AS avg_rating
       FROM booking_reviews WHERE shop_id IN (?) GROUP BY shop_id`,
      [missing],
    );
    const fresh = new Map(
      rows.map((row) => [
        row.shop_id,
        { count: Number(row.review_count), avg: Number(row.avg_rating || 0) },
      ]),
    );
    await Promise.all(
      missing.map(async (shopId) => {
        const aggregate = fresh.get(shopId) || { count: 0, avg: 0 };
        ratings.set(shopId, aggregate);
        await cacheSet(`shop:${shopId}:rating`, aggregate, 600);
      }),
    );
  }
  return ratings;
}

/**
 * Lightweight hydration for the public shops listing (GET /shops).
 * Key differences from hydrateShops:
 *  - No full reviewsList: only avgRating + reviewCount (one aggregate query)
 *  - No coOwners (not needed by customers)
 * Everything else (photos, services, barbers, closures) is the same.
 */
async function hydrateShopsLite(shopRows) {
  if (!shopRows.length) return [];
  const shopIds = shopRows.map((r) => r.id);

  const [[photoRows], [serviceRows], [barberRows], reviewAggRows, closureRows] =
    await Promise.all([
      pool.query(
        "SELECT id,shop_id,url,is_primary FROM shop_photos WHERE shop_id IN (?) ORDER BY is_primary DESC, created_at ASC",
        [shopIds],
      ),
      pool.query(
        "SELECT id,shop_id,name,price,duration_minutes,enabled FROM services WHERE shop_id IN (?) ORDER BY id ASC",
        [shopIds],
      ),
      pool.query(
        `SELECT ${BARBER_COLUMNS} FROM barbers WHERE shop_id IN (?) ORDER BY id ASC`,
        [shopIds],
      ),
      // Single aggregate instead of fetching every review row
      pool
        .query(
          `SELECT shop_id,
                  COUNT(*) AS review_count,
                  ROUND(AVG(rating), 2) AS avg_rating
           FROM booking_reviews WHERE shop_id IN (?) GROUP BY shop_id`,
          [shopIds],
        )
        .then(([rows]) => rows)
        .catch(() => []),
      pool
        .query(
          `SELECT id, shop_id, closure_type, start_at, end_at, reason
           FROM emergency_closures
           WHERE shop_id IN (?) AND status='active' AND (end_at IS NULL OR end_at > NOW())
           ORDER BY start_at DESC`,
          [shopIds],
        )
        .then(([rows]) => rows)
        .catch(() => []),
    ]);

  // barber -> services mapping
  const servicesByBarber = new Map();
  if (barberRows.length) {
    const [mapRows] = await pool.query(
      "SELECT barber_id,service_id FROM barber_services WHERE barber_id IN (?)",
      [barberRows.map((b) => b.id)],
    );
    for (const m of mapRows) {
      const list = servicesByBarber.get(m.barber_id);
      if (list) list.push(m.service_id);
      else servicesByBarber.set(m.barber_id, [m.service_id]);
    }
  }

  const photosByShop = groupBy(photoRows, "shop_id");
  const servicesByShop = groupBy(serviceRows, "shop_id");
  const barbersByShop = groupBy(barberRows, "shop_id");
  const closuresByShop = groupBy(closureRows, "shop_id");
  const reviewAggByShop = new Map(
    reviewAggRows.map((r) => [r.shop_id, { count: Number(r.review_count), avg: Number(r.avg_rating || 0) }]),
  );

  return shopRows.map((row) => {
    const agg = reviewAggByShop.get(row.id) || { count: 0, avg: 0 };
    const activeClosures = closuresByShop.get(row.id) || [];
    const now = new Date();
    const availability = (() => {
      const av = parseJson(row.availability_json, {});
      const currentClosure =
        activeClosures.find((c) => {
          const start = new Date(c.start_at);
          const end = c.end_at ? new Date(c.end_at) : null;
          return start <= now && (!end || end > now);
        }) || activeClosures[0];
      if (
        currentClosure &&
        new Date(currentClosure.start_at) <= now &&
        (!currentClosure.end_at || new Date(currentClosure.end_at) > now)
      ) {
        av.emergencyClosed = true;
        av.isOpen = false;
        av.temporaryClosure = {
          id: currentClosure.id, active: true, type: currentClosure.closure_type,
          startAt: new Date(currentClosure.start_at).toISOString(),
          endAt: currentClosure.end_at ? new Date(currentClosure.end_at).toISOString() : null,
          reason: currentClosure.reason || "",
        };
      } else {
        av.emergencyClosed = false;
        av.temporaryClosure = currentClosure ? {
          id: currentClosure.id, active: true, type: currentClosure.closure_type,
          startAt: new Date(currentClosure.start_at).toISOString(),
          endAt: currentClosure.end_at ? new Date(currentClosure.end_at).toISOString() : null,
          reason: currentClosure.reason || "",
        } : null;
      }
      return av;
    })();

    return {
      ...row,
      // Aggregate only — no full reviewsList in listing response
      reviewCount: agg.count,
      avgRating: agg.avg,
      reviewsList: [], // empty for listing; full list available on shop detail
      coOwners: [],
      ownerId: row.owner_id,
      loginEmail: row.login_email,
      rejection: row.rejection_reason || "",
      hours: {
        open: String(row.hours_open || "09:00").slice(0, 5),
        close: String(row.hours_close || "21:00").slice(0, 5),
      },
      location:
        row.latitude == null
          ? null
          : { lat: Number(row.latitude), lng: Number(row.longitude), confirmed: true },
      availability,
      policy: parseJson(row.policies_json),
      upiQrUrl: row.upi_qr_url || "",
      photos: (photosByShop.get(row.id) || []).map((p) => ({
        id: p.id, url: p.url, primary: Boolean(p.is_primary),
      })),
      services: (servicesByShop.get(row.id) || []).map((x) => ({
        id: x.id, shopId: row.id, name: x.name,
        price: Number(x.price), duration: Number(x.duration_minutes), enabled: Boolean(x.enabled),
      })),
      barbers: (barbersByShop.get(row.id) || []).map((b) => ({
        id: b.id, shopId: row.id, name: b.name, gender: b.gender || "",
        age: b.age != null ? Number(b.age) : null, phone: b.phone || "", email: b.email || "",
        experience: b.experience_years || 0, specialization: b.specialization || "",
        workingDays: parseJson(b.working_days_json, null),
        queueLimit: Number(b.queue_limit || 10), rating: Number(b.rating),
        status: b.status, photo: b.photo_url || "",
        services: servicesByBarber.get(b.id) || [],
      })),
    };
  });
}

/* ------------------------------------------------------------------ */
/* Shops                                                               */
/* ------------------------------------------------------------------ */

export function buildQueueSummaryMap(rows = []) {
  const byShop = {};
  for (const row of rows) {
    if (!row?.shop_id || !row?.barber_id) continue;
    if (!byShop[row.shop_id]) byShop[row.shop_id] = {};
    byShop[row.shop_id][row.barber_id] = {
      queueCount: Number(row.queue_count || 0),
      waitMinutes: Number(row.wait_minutes || 0),
    };
  }
  return byShop;
}

export async function getPublicQueueSummary(_req, res) {
  const key = shopQueueSummaryKey();
  const cached = await cacheGet(key);
  if (cached && typeof cached === "object") {
    return res.json(cached);
  }
  const [rows] = await pool.query(
    `SELECT b.shop_id, b.barber_id,
            COUNT(*) AS queue_count,
            COALESCE(SUM(b.duration_minutes), 0) AS wait_minutes
     FROM payment_bookings b
     JOIN shops s ON s.id = b.shop_id
     WHERE s.status='approved' AND s.active=1
       AND b.status='accepted'
       AND b.deleted_at IS NULL
       AND COALESCE(b.queue_status, 'Waiting') IN ('Waiting', 'Your Turn', 'In Service')
     GROUP BY b.shop_id, b.barber_id`,
  );
  const summary = buildQueueSummaryMap(rows);
  await cacheSet(key, summary, 4);
  res.json(summary);
}

export async function listApproved(req, res) {
  const cached = await cacheGet("shops:approved:v1");
  if (cached) {
    res.set("ETag", cached.etag);
    res.set("Cache-Control", "no-cache");
    if (req.headers["if-none-match"] === cached.etag) return res.sendStatus(304);
    return res.json(cached.data);
  }
  const [rows] = await pool.query(
    `SELECT ${SHOP_PUBLIC_COLUMNS} FROM shops WHERE status='approved' AND active=1 ORDER BY created_at DESC`,
  );
  const hydrated = await hydrateShops(rows);
  const ratings = await cachedRatings(rows);
  for (const shop of hydrated) {
    const aggregate = ratings.get(shop.id);
    if (aggregate) {
      shop.rating = aggregate.avg;
      shop.review_count = aggregate.count;
    }
  }
  const etag = `"${crypto
    .createHash("sha256")
    .update(JSON.stringify(hydrated))
    .digest("hex")
    .slice(0, 16)}"`;
  res.set("ETag", etag);
  res.set("Cache-Control", "no-cache");
  if (req.headers["if-none-match"] === etag) return res.sendStatus(304);
  await cacheSet("shops:approved:v1", { data: hydrated, etag }, 90);
  res.json(hydrated);
}

export async function getApprovedShop(req, res) {
  const shopId = String(req.params.id || "");
  const cached = await cacheGet(shopDetailKey(shopId));
  if (cached) return res.json(cached);
  const [rows] = await pool.query(
    `SELECT ${SHOP_PUBLIC_COLUMNS} FROM shops
     WHERE id=? AND status='approved' AND active=1 LIMIT 1`,
    [shopId],
  );
  if (!rows.length) return res.status(404).json({ message: "Shop not found." });
  const [shop] = await hydrateShops(rows);
  const [rating] = await pool.query(
    `SELECT COUNT(*) AS review_count,ROUND(AVG(rating),2) AS avg_rating
     FROM booking_reviews WHERE shop_id=?`,
    [shopId],
  );
  const aggregate = {
    count: Number(rating[0].review_count),
    avg: Number(rating[0].avg_rating || 0),
  };
  await cacheSet(`shop:${shopId}:rating`, aggregate, 600);
  shop.rating = aggregate.avg;
  shop.review_count = aggregate.count;
  await cacheSet(shopDetailKey(shopId), shop, 300);
  res.json(shop);
}

export async function listMine(req, res) {
  const [rows] = await pool.query(
    `SELECT ${SHOP_OWNER_COLUMNS} FROM shops WHERE owner_id=? ORDER BY created_at DESC`,
    [req.user.sub],
  );
  res.json(await hydrateShops(rows, "owner"));
}

export async function listAdmin(_req, res) {
  const [rows] = await pool.query(
    `SELECT ${SHOP_ADMIN_COLUMNS} FROM shops ORDER BY created_at DESC`,
  );
  res.json(await hydrateShops(rows, "admin"));
}

export async function createShop(req, res) {
  const b = req.body;
  if (!b.name?.trim() || !b.contact?.trim() || !b.address?.trim())
    return res
      .status(400)
      .json({ message: "Shop name, contact and address are required." });

  if (!isValidShopName(b.name))
    return res
      .status(400)
      .json({ message: "Enter a valid shop name (2 to 100 characters)." });

  if (!isValidPhone(b.contact))
    return res
      .status(400)
      .json({ message: "Enter a valid 10-digit Indian contact number." });

  if (b.hours?.open && !isValidTime(b.hours.open))
    return res.status(400).json({ message: "Invalid opening time format (HH:MM)." });

  if (b.hours?.close && !isValidTime(b.hours.close))
    return res.status(400).json({ message: "Invalid closing time format (HH:MM)." });

  const annualError = validateAnnualSchedules(b.availability || {});

  if (annualError) return res.status(400).json({ message: annualError });

  const shiftError = validateShifts(b.availability || {});

  if (shiftError) return res.status(400).json({ message: shiftError });
  if (
    !Array.isArray(b.barbers) ||
    !b.barbers.length ||
    b.barbers.some(
      (barber) =>
        !Number.isInteger(Number(barber?.queueLimit)) ||
        Number(barber.queueLimit) <= 0,
    )
  )
    return res.status(400).json({
      message: "Queue capacity must be a positive whole number for every barber.",
    });

  const id = crypto.randomUUID();

  // Legacy schema keeps these columns NOT NULL; credentials are generated
  // internally and are not shown to owners.

  const internalLoginEmail = `shop-${id}@internal.invalid`;

  // Co-owners to create (hash passwords up-front, in parallel, so the
  // transaction does not stay open while bcrypt runs).
  const coOwners = Array.isArray(b.coOwners)
    ? b.coOwners
    : b.coOwner
      ? [b.coOwner]
      : [];
  const submittedCoOwners = coOwners.filter(
    (co) => co?.name?.trim() && co?.email?.trim(),
  );
  if (submittedCoOwners.some((co) => !isStrongPassword(String(co.password || "")))) {
    return res.status(400).json({
      message: "Co-owner passwords must be 12-128 characters and include uppercase, lowercase, a number and a symbol.",
    });
  }

  const [hash, coOwnerRows] = await Promise.all([
    bcrypt.hash(crypto.randomBytes(32).toString("hex"), 12),
    Promise.all(
      submittedCoOwners
        .map(async (co) => [
          crypto.randomUUID(),
          id,
          String(co.name).trim(),
          String(co.email).trim().toLowerCase(),
          String(co.phone || "").trim(),
          String(co.title || "Co-Owner").trim(),
          await bcrypt.hash(String(co.password), 12),
          JSON.stringify(co.permissions || {}),
          co.status || "active",
        ]),
    ),
  ]);

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();
    await connection.query(
      `INSERT INTO shops(id,owner_id,name,description,contact,address,latitude,longitude,hours_open,hours_close,availability_json,policies_json,status,active,login_email,login_password_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [
        id,
        req.user.sub,
        b.name.trim(),
        b.description || "",
        b.contact.trim(),
        b.address.trim(),
        b.location?.lat ?? null,
        b.location?.lng ?? null,
        b.hours?.open || "09:00",
        b.hours?.close || "21:00",
        JSON.stringify(b.availability || {}),
        JSON.stringify(b.policy || {}),
        "pending",
        0,
        internalLoginEmail,
        hash,
      ],
    );

    // ---- photos ----
    const photoRows = (b.photos || [])
      .filter((photo) => photo?.url)
      .map((photo) => [
        crypto.randomUUID(),
        id,
        photo.url,
        photo.primary ? 1 : 0,
      ]);
    await bulkInsert(connection, SHOP_PHOTO_INSERT, photoRows);

    // ---- services ----
    const services = (b.services || []).filter(
      (x) => x?.name && Number(x.price) > 0 && Number(x.duration) > 0,
    );

    const serviceIds = [];
    const serviceIdMap = new Map();
    const serviceRows = services.map((service) => {
      const sid = crypto.randomUUID();
      serviceIds.push(sid);
      if (service.id) serviceIdMap.set(String(service.id), sid);
      return [
        sid,
        id,
        service.name.trim(),
        Number(service.price),
        Number(service.duration),
        1,
      ];
    });
    await bulkInsert(connection, SERVICE_INSERT, serviceRows);

    // ---- barbers + barber_services ----
    const barberCount = Math.max(1, Number(b.barberCount || b.barbers || 1));

    const barbers = Array.isArray(b.barbers)
      ? b.barbers
      : Array.from({ length: barberCount }, (_, i) => ({
          name: `Barber ${i + 1}`,
          services: serviceIds,
        }));

    const barberRows = [];
    const barberServiceRows = [];
    barbers.forEach((rawBarber, i) => {
      const barber = rawBarber || {};
      const bid = crypto.randomUUID();
      barberRows.push([
        bid,
        id,
        barber.name?.trim() || `Barber ${i + 1}`,
        String(barber.gender || "Prefer not to say"),
        barber.age != null && barber.age !== ""
          ? Math.max(0, Number(barber.age))
          : null,
        barber.phone
          ? String(barber.phone).replace(/\D/g, "").slice(0, 20)
          : null,
        barber.email ? String(barber.email).trim().toLowerCase() : null,
        Math.max(0, Number(barber.experience) || 0),
        String(barber.specialization || ""),
        barber.workingDays ? JSON.stringify(barber.workingDays) : null,
        Number(barber.queueLimit),
        barber.status || "Available",
        barber.photo || null,
      ]);

      const requestedServices = Array.isArray(barber.services)
        ? barber.services
        : [];
      const mapped = requestedServices
        .map((sid) => serviceIdMap.get(String(sid)))
        .filter(Boolean);
      const idsToUse = mapped.length ? mapped : serviceIds;
      for (const sid of idsToUse) barberServiceRows.push([bid, sid]);
    });

    // barbers first, then mappings (FK order)
    await bulkInsert(connection, BARBER_INSERT, barberRows);
    await bulkInsert(connection, BARBER_SERVICE_INSERT, barberServiceRows);

    // ---- co-owners ----
    await bulkInsert(connection, CO_OWNER_INSERT, coOwnerRows);

    await connection.commit();

    await invalidateShopCache(id);
    const [rows] = await pool.query(`SELECT ${SHOP_OWNER_COLUMNS} FROM shops WHERE id=?`, [id]);
    res.status(201).json(await hydrateShop(rows[0], "owner"));
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY")
      return res
        .status(409)
        .json({ message: "This shop login email is already in use." });

    throw error;
  } finally {
    connection.release();
  }
}

export async function updateShop(req, res) {
  const b = req.body || {};
  const shopId = req.params.id;

  if (!(await canManageShop(req, shopId))) return notOwned(res);

  const [[currentShop]] = await pool.query(
    "SELECT name,availability_json,owner_id FROM shops WHERE id=? LIMIT 1",
    [shopId],
  );
  if (!currentShop) return notOwned(res);
  const shopRow = currentShop;
  const actorId = req.user.role === "owner" ? req.user.sub : currentShop.owner_id;
  const currentAvailability = parseJson(
    currentShop?.availability_json,
    {},
  );
  let nextAvailability =
    b.availability !== undefined ? b.availability || {} : currentAvailability;
  const annualClosedDates =
    b.availability !== undefined
      ? newlyClosedDates(currentAvailability.annualSchedules, nextAvailability.annualSchedules)
      : [];
  const previousClosure = currentAvailability.temporaryClosure;
  const nextClosure = nextAvailability.temporaryClosure;
  let closureId = nextClosure?.id || null;
  const period = closurePeriod(nextClosure);
  if (nextClosure?.active) {
    if (!period.start || !period.end || new Date(period.end) <= new Date(period.start)) {
      return res.status(400).json({
        message: "Closure start and reopening time must be valid, and reopening must be after the start.",
      });
    }
    const [duplicates] = await pool.query(
      `SELECT id, closure_type, start_at, end_at, reason FROM emergency_closures
       WHERE shop_id=? AND start_at=? AND end_at=? AND status='active' LIMIT 1`,
      [shopId, period.start, period.end],
    );
    if (duplicates.length && duplicates[0].id !== closureId) {
      return res.status(409).json({ message: "An identical emergency closure is already active." });
    }
    closureId ||= crypto.randomUUID();
    nextAvailability.temporaryClosure = { ...nextClosure, id: closureId };
  }
  const closureStarted =
    nextClosure?.active &&
    new Date(period.start) <= new Date() &&
    !(previousClosure?.active && previousClosure.id === closureId);
  const closureEnded =
    previousClosure?.active && (!nextClosure || nextClosure.active !== true);
  const manuallyReopened =
    nextClosure?.active !== true &&
    (b.isOpen === true || b.availability?.isOpen === true);
  let closureBookingIds = [];
  if (b.isOpen !== undefined) {
    nextAvailability = {
      ...nextAvailability,
      isOpen: Boolean(b.isOpen),
    };
  }
  if (closureStarted) {
    nextAvailability = {
      ...nextAvailability,
      isOpen: false,
      emergencyClosed: true,
    };
  } else if (closureEnded) {
    nextAvailability = {
      ...nextAvailability,
      isOpen: true,
      emergencyClosed: false,
    };
  } else if (nextClosure?.active) {
    nextAvailability = {
      ...nextAvailability,
      isOpen: currentAvailability.isOpen !== false,
    };
  }

  const fields = [];
  const values = [];
  const add = (column, value) => {
    fields.push(`${column}=?`);
    values.push(value);
  };

  if (b.name !== undefined) {
    if (!isValidShopName(b.name)) {
      return res.status(400).json({ message: "Enter a valid shop name (2 to 100 characters)." });
    }
    add("name", String(b.name).trim());
  }
  if (b.description !== undefined)
    add("description", String(b.description || ""));
  if (b.contact !== undefined) {
    if (!isValidPhone(b.contact)) {
      return res.status(400).json({ message: "Enter a valid 10-digit Indian contact number." });
    }
    add("contact", normalizePhone(b.contact));
  }
  if (b.address !== undefined) add("address", String(b.address).trim());

  if (b.location !== undefined) {
    add("latitude", b.location?.lat ?? null);
    add("longitude", b.location?.lng ?? null);
  }

  if (b.hours !== undefined) {
    if (b.hours?.open && !isValidTime(b.hours.open))
      return res.status(400).json({ message: "Invalid opening time format (HH:MM)." });
    if (b.hours?.close && !isValidTime(b.hours.close))
      return res.status(400).json({ message: "Invalid closing time format (HH:MM)." });
    add("hours_open", b.hours?.open || "09:00");
    add("hours_close", b.hours?.close || "21:00");
  }

  if (b.availability !== undefined) {
    const annualError = validateAnnualSchedules(b.availability || {});
    if (annualError) return res.status(400).json({ message: annualError });
    const shiftError = validateShifts(b.availability || {});
    if (shiftError) return res.status(400).json({ message: shiftError });
    const { temporaryClosure, emergencyClosed, ...cleanAvailability } =
      nextAvailability;
    add("availability_json", JSON.stringify(cleanAvailability));
  }

  if (b.isOpen !== undefined && b.availability === undefined) {
    const { temporaryClosure, emergencyClosed, ...cleanCurrent } =
      currentAvailability;
    add(
      "availability_json",
      JSON.stringify({ ...cleanCurrent, isOpen: Boolean(b.isOpen) }),
    );
  }

  if (b.policy !== undefined)
    add("policies_json", JSON.stringify(b.policy || {}));

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (nextClosure?.active) {
      await connection.query(
        `INSERT INTO emergency_closures
           (id, shop_id, closure_type, start_at, end_at, reason, status, created_by)
         VALUES (?, ?, ?, ?, ?, ?, 'active', ?)
         ON DUPLICATE KEY UPDATE reason=VALUES(reason), end_at=VALUES(end_at)`,
        [
          closureId,
          shopId,
          nextClosure.type === "hours" ? "hours" : "days",
          period.start,
          period.end,
          String(nextClosure.reason || "").trim() || null,
          actorId,
        ],
      );
    }

    if (fields.length) {
      await connection.query(
        `UPDATE shops SET ${fields.join(", ")} WHERE id=?`,
        [...values, shopId],
      );
    }

    if (manuallyReopened) {
      await connection.query(
        `UPDATE emergency_closures
         SET status='ended', ended_at=NOW()
         WHERE shop_id=? AND status='active'
           AND start_at<=NOW() AND (end_at IS NULL OR end_at>NOW())`,
        [shopId],
      );
    }

    if (Array.isArray(b.photos)) {
      await connection.query("DELETE FROM shop_photos WHERE shop_id=?", [
        shopId,
      ]);
      const photoRows = b.photos
        .filter((photo) => photo?.url)
        .map((photo) => [
          crypto.randomUUID(),
          shopId,
          photo.url,
          photo.primary ? 1 : 0,
        ]);
      await bulkInsert(connection, SHOP_PHOTO_INSERT, photoRows);
    }

    if (closureStarted) {
      const startDate = nextClosure.startDate || localDateKey(new Date(period.start));
      const endDate = nextClosure.endDate || localDateKey(new Date(period.end));
      const held = await holdBookingsForClosure(connection, {
        shopId,
        shopName: shopRow.name,
        closureId,
        kind: "emergency",
        reason: nextClosure.reason || "",
        startAt: period.start,
        endAt: period.end,
        startDate,
        endDate,
        actor: { id: req.user.sub, role: req.user.role },
      });
      closureBookingIds = held.bookingIds;
      await writeAuditLog(connection, {
        actorId: req.user.sub,
        actorRole: req.user.role,
        action: "emergency_closure_started",
        entityType: "shop",
        entityId: shopId,
        metadata: {
          startDate: nextClosure.startDate,
          endDate: nextClosure.endDate || null,
          reason: nextClosure.reason || "",
          bookingsCancelled: held.count,
        },
      });
    }

    // Annual schedule: dates newly marked "closed" put the bookings on those dates on hold.
    if (annualClosedDates.length) {
      const annualClosureId = crypto.randomUUID();
      const window = closureWindowForDates(annualClosedDates);
      const label = annualClosedDates.join(", ");
      await connection.query(
        `INSERT INTO emergency_closures (id, shop_id, closure_type, start_at, end_at, reason, status, created_by, source)
         VALUES (?, ?, 'days', ?, ?, ?, 'active', ?, 'annual')`,
        [annualClosureId, shopId, window.startAt, window.endAt, `Scheduled closure: ${label}`.slice(0, 255), actorId],
      );
      const held = await holdBookingsForClosure(connection, {
        shopId,
        shopName: shopRow.name,
        closureId: annualClosureId,
        kind: "annual",
        reason: `Scheduled closure on ${label}`,
        startAt: window.startAt,
        endAt: window.endAt,
        dates: annualClosedDates,
        actor: { id: req.user.sub, role: req.user.role },
      });
      await writeAuditLog(connection, {
        actorId: req.user.sub,
        actorRole: req.user.role,
        action: "annual_closure_scheduled",
        entityType: "shop",
        entityId: shopId,
        metadata: { dates: annualClosedDates, bookingsOnHold: held.count },
      });
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  await invalidateShopCache(shopId, {
    unavailability: b.availability !== undefined || b.hours !== undefined,
    queue: true,
  });
  const [rows] = await pool.query(
    `SELECT ${SHOP_OWNER_COLUMNS} FROM shops WHERE id=? LIMIT 1`,
    [shopId],
  );
  if (closureStarted) {
    // Emails were queued inside the transaction; ask the worker to send them now.
    if (closureBookingIds.length) kickMailWorker();
  }
  if (closureEnded && previousClosure?.id) {
    await pool.query(
      "UPDATE emergency_closures SET status='ended', ended_at=NOW() WHERE id=? AND shop_id=? AND status='active'",
      [previousClosure.id, shopId],
    );
  }
  if (annualClosedDates.length) kickMailWorker();
  res.json(await hydrateShop(rows[0], "owner"));
}

export async function listEmergencyClosures(req, res) {
  if (!(await canManageShop(req, req.params.id))) return notOwned(res);
  const [rows] = await pool.query(
    `SELECT id, closure_type AS type, start_at AS startAt, end_at AS endAt,
            reason, status, created_at AS createdAt, ended_at AS endedAt
     FROM emergency_closures
     WHERE shop_id=?
     ORDER BY start_at DESC LIMIT 100`,
    [req.params.id],
  );
  res.json(rows);
}

export async function endEmergencyClosure(req, res) {
  if (!(await canManageShop(req, req.params.id))) notOwned();
  const [result] = await pool.query(
    "UPDATE emergency_closures SET status='ended', ended_at=NOW() WHERE id=? AND shop_id=? AND status='active'",
    [req.params.closureId, req.params.id],
  );
  if (!result.affectedRows)
    throw AppError.notFound("Active emergency closure not found.", "CLOSURE_NOT_FOUND");
  await invalidateShopCache(req.params.id, {
    queue: true,
    unavailability: true,
  });
  res.json({ ok: true });
}

export async function updateStatus(req, res) {
  const allowed = ["approved", "rejected", "suspended", "reactivated"];
  if (!allowed.includes(req.body.status))
    return res.status(400).json({ message: "Invalid shop status." });
  const status =
    req.body.status === "reactivated" ? "approved" : req.body.status;
  if (status === "rejected" && !String(req.body.rejection || "").trim())
    return res.status(400).json({ message: "A rejection reason is required." });
  if (status === "suspended") {
    // Same behaviour as the admin Suspend button (permanent): customers' bookings go on hold.
    const result = await suspendShop({
      shopId: req.params.id,
      mode: "permanent",
      reason: String(req.body.rejection || "").trim() || "Suspended by an administrator.",
      admin: req.user,
    });
    return res.json({ ok: true, status: "suspended", ...result });
  }
  const [[existing]] = await pool.query("SELECT status FROM shops WHERE id=? LIMIT 1", [req.params.id]);
  if (status === "approved" && existing?.status === "suspended") {
    await unsuspendShop({ shopId: req.params.id, admin: req.user });
    return res.json({ ok: true, status });
  }
  const connection = await pool.getConnection();
  let coOwnerIds = [];
  try {
    await connection.beginTransaction();
    const [coOwners] = await connection.query(
      "SELECT id FROM shop_co_owners WHERE shop_id=?",
      [req.params.id],
    );
    coOwnerIds = coOwners.map((row) => row.id);
    const [shops] = await connection.query(
      "SELECT status FROM shops WHERE id=? FOR UPDATE",
      [req.params.id],
    );
    if (!shops.length) throw AppError.notFound("Shop not found.", "SHOP_NOT_FOUND");
    await connection.query(
      "UPDATE shops SET status=?,active=?,rejection_reason=? WHERE id=?",
      [
        status,
        status === "approved" ? 1 : 0,
        status === "rejected" ? String(req.body.rejection).trim() : null,
        req.params.id,
      ],
    );
    await writeAuditLog(connection, {
      actorId: req.user.sub,
      actorRole: req.user.role,
      action: "shop_status_changed",
      entityType: "shop",
      entityId: req.params.id,
      metadata: {
        before: shops[0].status,
        after: status,
        rejection: status === "rejected" ? String(req.body.rejection).trim() : null,
      },
    });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  await invalidateShopCache(req.params.id, {
    queue: true,
    unavailability: true,
  });
  await cacheDelete(
    authStateKey("shop", req.params.id),
    ...coOwnerIds.map((id) => authStateKey("co_owner", id)),
  );
  res.json({ ok: true, status });
}

export async function resubmit(req, res) {
  const connection = await pool.getConnection();
  let coOwnerIds = [];
  try {
    await connection.beginTransaction();
    const [coOwners] = await connection.query(
      "SELECT id FROM shop_co_owners WHERE shop_id=?",
      [req.params.id],
    );
    coOwnerIds = coOwners.map((row) => row.id);
    const [shops] = await connection.query(
      "SELECT status FROM shops WHERE id=? AND owner_id=? FOR UPDATE",
      [req.params.id, req.user.sub],
    );
    if (!shops.length) return notOwned(res);
    await connection.query(
      "UPDATE shops SET status='pending',active=0,rejection_reason=NULL WHERE id=? AND owner_id=?",
      [req.params.id, req.user.sub],
    );
    await writeAuditLog(connection, {
      actorId: req.user.sub,
      actorRole: req.user.role,
      action: "shop_resubmitted",
      entityType: "shop",
      entityId: req.params.id,
      metadata: { before: shops[0].status, after: "pending" },
    });
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  await invalidateShopCache(req.params.id, {
    queue: true,
    unavailability: true,
  });
  await cacheDelete(
    authStateKey("shop", req.params.id),
    ...coOwnerIds.map((id) => authStateKey("co_owner", id)),
  );
  res.json({ ok: true, status: "pending" });
}

export async function deleteShop(req, res) {
  const connection = await pool.getConnection();
  let coOwnerIds = [];
  try {
    await connection.beginTransaction();
    const [coOwners] = await connection.query(
      "SELECT id FROM shop_co_owners WHERE shop_id=?",
      [req.params.id],
    );
    coOwnerIds = coOwners.map((row) => row.id);
    const [shops] = await connection.query(
      "SELECT id,name,status FROM shops WHERE id=? AND owner_id=? FOR UPDATE",
      [req.params.id, req.user.sub],
    );
    if (!shops.length) return notOwned(res);
    await writeAuditLog(connection, {
      actorId: req.user.sub,
      actorRole: req.user.role,
      action: "shop_deleted",
      entityType: "shop",
      entityId: req.params.id,
      metadata: { name: shops[0].name, status: shops[0].status },
    });
    await connection.query("DELETE FROM shops WHERE id=? AND owner_id=?", [
      req.params.id,
      req.user.sub,
    ]);
    await connection.commit();
  } catch (error) {
    await connection.rollback().catch(() => {});
    throw error;
  } finally {
    connection.release();
  }
  await invalidateShopCache(req.params.id, {
    queue: true,
    unavailability: true,
  });
  await cacheDelete(
    authStateKey("shop", req.params.id),
    ...coOwnerIds.map((id) => authStateKey("co_owner", id)),
  );
  res.json({ ok: true });
}

/* ------------------------------------------------------------------ */
/* Services                                                            */
/* ------------------------------------------------------------------ */

export async function createService(req, res) {
  const { id: shopId } = req.params;
  if (!(await canManageShop(req, shopId))) return notOwned(res);

  const name = String(req.body?.name || "").trim();
  const price = req.body?.price;
  const duration = req.body?.duration;

  if (!name || !isValidServiceName(name)) {
    return res.status(400).json({
      message: "Enter a valid service name (2 to 80 characters).",
    });
  }
  if (!isValidPrice(price)) {
    return res.status(400).json({
      message: "Price must be a valid positive number.",
    });
  }
  if (!isValidDuration(duration)) {
    return res.status(400).json({
      message: "Duration must be a positive integer in minutes.",
    });
  }

  const [existing] = await pool.query(
    "SELECT id,name,price,duration_minutes,enabled FROM services WHERE shop_id=? AND LOWER(name)=LOWER(?) LIMIT 1",
    [shopId, name],
  );
  if (existing.length) {
    const e = existing[0];
    return res.json({
      existing: true,
      service: {
        id: e.id,
        shopId,
        name: e.name,
        price: Number(e.price),
        duration: Number(e.duration_minutes),
        enabled: Boolean(e.enabled),
      },
    });
  }

  const id = crypto.randomUUID();
  await pool.query(
    "INSERT INTO services(id,shop_id,name,price,duration_minutes,enabled) VALUES (?,?,?,?,?,1)",
    [id, shopId, name, price, duration],
  );

  await invalidateShopCache(shopId);
  res.status(201).json({
    existing: false,
    service: { id, shopId, name, price, duration, enabled: true },
  });
}

/* ------------------------------------------------------------------ */
/* Service unavailability                                              */
/* ------------------------------------------------------------------ */

// Date-specific restrictions are scoped to a service in the requested shop.
async function ownedService(req) {
  const { id: shopId, serviceId } = req.params;
  const isShopLogin = ["shop", "co_owner"].includes(req.user.role);
  const userShopId = req.user.shopId || req.user.sub;
  const [rows] = await pool.query(
    `SELECT s.id FROM services s JOIN shops sh ON sh.id=s.shop_id
     WHERE s.id=? AND s.shop_id=? AND (sh.owner_id=? OR sh.id=?) LIMIT 1`,
    [serviceId, shopId, req.user.sub, isShopLogin ? userShopId : "__no_shop__"],
  );
  return rows.length > 0;
}

const serviceNotFound = (res) =>
  res.status(404).json({ message: "Service not found for this shop." });

export async function listServiceUnavailability(req, res) {
  if (!(await ownedService(req))) return serviceNotFound(res);
  const [rows] = await pool.query(
    "SELECT id, DATE_FORMAT(unavailable_date, '%Y-%m-%d') AS date, reason FROM service_unavailability WHERE shop_id=? AND service_id=? ORDER BY unavailable_date ASC",
    [req.params.id, req.params.serviceId],
  );
  res.json(
    rows.map((row) => ({
      id: row.id,
      date: row.date,
      reason: row.reason || "",
    })),
  );
}

export async function listPublicServiceUnavailability(req, res) {
  const date = String(req.query?.date || "");
  if (!isValidDateKey(date))
    return res.status(400).json({ message: "Enter a valid booking date." });

  const cacheKey = `shop:${req.params.id}:unavail`;
  const cached = await cacheGet(cacheKey);
  if (cached) return res.json(cached[date] || []);

  let rows;
  try {
    [rows] = await pool.query(
      `SELECT u.service_id, s.name, u.unavailable_date, u.reason
       FROM service_unavailability u
       JOIN services s ON s.id=u.service_id
       JOIN shops sh ON sh.id=u.shop_id AND sh.status='approved' AND sh.active=1
       WHERE u.shop_id=? AND s.enabled=1`,
      [req.params.id],
    );
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE")
      return res.status(503).json({
        message: "Service availability could not be checked right now.",
      });
    throw error;
  }

  const byDate = {};
  for (const row of rows) {
    const rowDate = new Date(row.unavailable_date).toISOString().slice(0, 10);
    (byDate[rowDate] ||= []).push({
      serviceId: row.service_id,
      serviceName: row.name,
      reason: row.reason || "",
    });
  }
  await cacheSet(cacheKey, byDate, 600);
  res.json(byDate[date] || []);
}

export async function saveServiceUnavailability(req, res) {
  if (!(await ownedService(req))) return serviceNotFound(res);

  const date = String(req.body?.date || "");
  const reason =
    String(req.body?.reason || "")
      .trim()
      .slice(0, 255) || null;
  if (!isValidDateKey(date))
    return res.status(400).json({ message: "Enter a valid unavailable date." });

  try {
    await pool.query(
      `INSERT INTO service_unavailability (id, shop_id, service_id, unavailable_date, reason)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE reason=VALUES(reason)`,
      [crypto.randomUUID(), req.params.id, req.params.serviceId, date, reason],
    );
    const [rows] = await pool.query(
      "SELECT id, DATE_FORMAT(unavailable_date, '%Y-%m-%d') AS date, reason FROM service_unavailability WHERE shop_id=? AND service_id=? AND unavailable_date=? LIMIT 1",
      [req.params.id, req.params.serviceId, date],
    );
    await invalidateShopCache(req.params.id, { unavailability: true });
    res.json({
      restriction: {
        id: rows[0].id,
        date: rows[0].date,
        reason: rows[0].reason || "",
      },
      message: "Availability restriction saved.",
    });
  } catch (error) {
    if (error.code === "ER_NO_SUCH_TABLE")
      return res
        .status(503)
        .json({ message: "Availability migration must be applied first." });
    throw error;
  }
}

export async function removeServiceUnavailability(req, res) {
  if (!(await ownedService(req))) return serviceNotFound(res);
  const [result] = await pool.query(
    "DELETE FROM service_unavailability WHERE id=? AND shop_id=? AND service_id=?",
    [req.params.restrictionId, req.params.id, req.params.serviceId],
  );
  if (!result.affectedRows)
    return res
      .status(404)
      .json({ message: "Availability restriction not found." });
  await invalidateShopCache(req.params.id, { unavailability: true });
  res.json({ message: "Availability restriction removed." });
}

/* ------------------------------------------------------------------ */
/* Barbers                                                             */
/* ------------------------------------------------------------------ */

const BARBER_STATUSES = ["Available", "On Break", "Unavailable"];

export async function createBarber(req, res) {
  const { id: shopId } = req.params;
  if (!(await canManageShop(req, shopId))) return notOwned(res);

  const b = req.body || {};
  if (!String(b.name || "").trim() || !isValidName(b.name))
    return res
      .status(400)
      .json({ message: "Enter a valid barber name (2 to 60 alphabetic characters)." });

  // Phone validation with regex
  if (b.phone) {
    if (!isValidPhone(b.phone))
      return res
        .status(400)
        .json({ message: "Phone number must be a valid 10-digit mobile number." });
  }
  // Email validation with regex
  if (b.email) {
    if (!isValidEmail(b.email))
      return res
        .status(400)
        .json({ message: "Enter a valid email address." });
  }
  // Age validation with regex
  if (b.age !== undefined && b.age !== null && b.age !== "") {
    if (!isValidAge(b.age))
      return res
        .status(400)
        .json({ message: "Age must be between 18 and 70." });
  }
  // Experience validation with regex
  if (b.experience !== undefined && b.experience !== null && b.experience !== "") {
    if (!isValidExperience(b.experience))
      return res
        .status(400)
        .json({ message: "Experience must be between 0 and 60 years." });
  }

  const id = crypto.randomUUID();
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    await connection.query(
      "INSERT INTO barbers(id,shop_id,name,gender,age,phone,email,experience_years,specialization,working_days_json,queue_limit,status,photo_url) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
      [
        id,
        shopId,
        String(b.name).trim(),
        String(b.gender || "Prefer not to say"),
        b.age !== undefined && b.age !== null && b.age !== ""
          ? Math.max(0, Number(b.age))
          : null,
        b.phone ? normalizePhone(b.phone) : null,
        b.email ? String(b.email).trim().toLowerCase() : null,
        Math.max(0, Number(b.experience) || 0),
        String(b.specialization || ""),
        b.workingDays ? JSON.stringify(b.workingDays) : null,
        Number.isInteger(Number(b.queueLimit)) && Number(b.queueLimit) > 0
          ? Number(b.queueLimit)
          : 10,
        BARBER_STATUSES.includes(b.status) ? b.status : "Available",
        b.photo ? String(b.photo) : null,
      ],
    );
    await linkBarberServices(
      connection,
      id,
      shopId,
      Array.isArray(b.services) ? b.services : [],
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  await invalidateShopCache(shopId);
  const [rows] = await pool.query(
    `SELECT ${BARBER_COLUMNS} FROM barbers WHERE id=?`,
    [id],
  );
  const row = rows[0];
  res.status(201).json({
    barber: {
      id: row.id,
      shopId: row.shop_id,
      name: row.name,
      gender: row.gender || "",
      age: row.age != null ? Number(row.age) : null,
      phone: row.phone || "",
      email: row.email || "",
      experience: row.experience_years || 0,
      specialization: row.specialization || "",
      workingDays: parseJson(row.working_days_json, null),
      queueLimit: Number(row.queue_limit || 10),
      rating: Number(row.rating),
      status: row.status,
      photo: row.photo_url || "",
    },
  });
}

export async function updateBarber(req, res) {
  const { id: shopId, barberId } = req.params;
  if (!(await canManageShop(req, shopId))) return notOwned(res);

  const fields = [];
  const values = [];
  const add = (k, v) => {
    fields.push(`${k}=?`);
    values.push(v);
  };
  const b = req.body || {};

  // Name validation
  if (b.name !== undefined) {
    if (!String(b.name).trim() || !isValidName(b.name))
      return res
        .status(400)
        .json({ message: "Enter a valid barber name (2 to 60 alphabetic characters)." });
    add("name", String(b.name).trim());
  }
  // Phone validation
  if (b.phone !== undefined && b.phone !== null && b.phone !== "") {
    if (!isValidPhone(b.phone))
      return res
        .status(400)
        .json({ message: "Phone number must be a valid 10-digit mobile number." });
    add("phone", normalizePhone(b.phone));
  } else if (b.phone === null || b.phone === "") {
    add("phone", null);
  }
  // Email validation
  if (b.email !== undefined && b.email !== null && b.email !== "") {
    if (!isValidEmail(b.email))
      return res
        .status(400)
        .json({ message: "Enter a valid email address." });
    add("email", String(b.email).trim().toLowerCase());
  } else if (b.email === null || b.email === "") {
    add("email", null);
  }
  // Age validation
  if (b.age !== undefined && b.age !== null && b.age !== "") {
    if (!isValidAge(b.age))
      return res
        .status(400)
        .json({ message: "Age must be between 18 and 70." });
    add("age", Number(b.age));
  } else if (b.age === null || b.age === "") {
    add("age", null);
  }
  // Experience validation
  if (b.experience !== undefined && b.experience !== null && b.experience !== "") {
    if (!isValidExperience(b.experience))
      return res
        .status(400)
        .json({ message: "Experience must be between 0 and 60 years." });
    add("experience_years", Number(b.experience));
  }
  if (b.specialization !== undefined)
    add("specialization", String(b.specialization || ""));
  if (b.queueLimit !== undefined) {
    if (!Number.isInteger(Number(b.queueLimit)) || Number(b.queueLimit) <= 0)
      return res.status(400).json({ message: "Queue capacity must be a positive whole number." });
    add("queue_limit", Number(b.queueLimit));
  }
  if (b.workingDays !== undefined)
    add(
      "working_days_json",
      b.workingDays ? JSON.stringify(b.workingDays) : null,
    );
  if (b.status !== undefined && BARBER_STATUSES.includes(b.status))
    add("status", b.status);
  if (b.photo !== undefined) add("photo_url", b.photo ? String(b.photo) : null);

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    if (fields.length) {
      const [result] = await connection.query(
        `UPDATE barbers SET ${fields.join(", ")} WHERE id=? AND shop_id=?`,
        [...values, barberId, shopId],
      );
      if (!result.affectedRows) {
        await connection.rollback();
        return res
          .status(404)
          .json({ message: "Barber not found in this shop." });
      }
    }

    if (Array.isArray(b.services)) {
      await connection.query("DELETE FROM barber_services WHERE barber_id=?", [
        barberId,
      ]);
      await linkBarberServices(connection, barberId, shopId, b.services);
    }

    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  await invalidateShopCache(shopId);
  const [[rows], [maps]] = await Promise.all([
    pool.query(`SELECT ${BARBER_COLUMNS} FROM barbers WHERE id=?`, [barberId]),
    pool.query("SELECT service_id FROM barber_services WHERE barber_id=?", [
      barberId,
    ]),
  ]);
  const row = rows[0];
  res.json({
    barber: {
      id: row.id,
      shopId: row.shop_id,
      name: row.name,
      gender: row.gender || "",
      age: row.age != null ? Number(row.age) : null,
      phone: row.phone || "",
      email: row.email || "",
      experience: row.experience_years || 0,
      specialization: row.specialization || "",
      workingDays: parseJson(row.working_days_json, null),
      queueLimit: Number(row.queue_limit || 10),
      rating: Number(row.rating),
      status: row.status,
      photo: row.photo_url || "",
      services: maps.map((x) => x.service_id),
    },
  });
}

/* ------------------------------------------------------------------ */
/* Co-owners                                                           */
/* ------------------------------------------------------------------ */

async function fetchCoOwner(id) {
  const [rows] = await pool.query(
    `SELECT ${CO_OWNER_COLUMNS} FROM shop_co_owners WHERE id=? LIMIT 1`,
    [id],
  );
  return rows[0];
}

export async function listCoOwners(req, res) {
  const { id: shopId } = req.params;
  if (!(await ownsShop(req, shopId))) return notOwned(res);

  const [rows] = await pool.query(
    `SELECT ${CO_OWNER_COLUMNS} FROM shop_co_owners WHERE shop_id=? ORDER BY created_at ASC`,
    [shopId],
  );
  res.json(rows.map(mapCoOwner));
}

export async function createCoOwner(req, res) {
  const { id: shopId } = req.params;
  if (!(await ownsShop(req, shopId))) return notOwned(res);

  const b = req.body || {};
  const name = String(b.name || "").trim();
  const email = String(b.email || "")
    .trim()
    .toLowerCase();
  const phone = String(b.phone || "").trim();
  const title = String(b.title || "Co-Owner").trim();
  const password = String(b.password || "");
  const permissions =
    typeof b.permissions === "object" && b.permissions !== null
      ? b.permissions
      : {};

  if (!name || !isValidName(name)) {
    return res
      .status(400)
      .json({ message: "Enter a valid co-owner full name (2 to 60 alphabetic characters)." });
  }
  if (!email || !isValidEmail(email)) {
    return res
      .status(400)
      .json({ message: "Enter a valid co-owner email address." });
  }
  if (!phone || !isValidPhone(phone)) {
    return res
      .status(400)
      .json({ message: "Enter a valid 10-digit mobile number for the co-owner." });
  }
  if (!isStrongPassword(password)) {
    return res
      .status(400)
      .json({ message: "Password must be 12-128 characters and include uppercase, lowercase, a number and a symbol." });
  }

  const [existing] = await pool.query(
    "SELECT id FROM shop_co_owners WHERE shop_id=? AND LOWER(email)=? LIMIT 1",
    [shopId, email],
  );
  if (existing.length) {
    return res.status(409).json({
      message: "A co-owner with this email is already assigned to this shop.",
    });
  }

  const id = crypto.randomUUID();
  const passwordHash = await bcrypt.hash(password, 12);
  await pool.query(
    "INSERT INTO shop_co_owners(id, shop_id, name, email, phone, title, password_hash, permissions_json, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active')",
    [
      id,
      shopId,
      name,
      email,
      normalizePhone(phone),
      title,
      passwordHash,
      JSON.stringify(permissions),
    ],
  );

  res.status(201).json({ coOwner: mapCoOwner(await fetchCoOwner(id)) });
}

export async function updateCoOwner(req, res) {
  const { id: shopId, coOwnerId } = req.params;
  if (!(await ownsShop(req, shopId))) return notOwned(res);

  const b = req.body || {};
  const fields = [];
  const values = [];
  const add = (column, value) => {
    fields.push(`${column}=?`);
    values.push(value);
  };

  if (b.name !== undefined) {
    if (!isValidName(b.name)) {
      return res.status(400).json({ message: "Enter a valid co-owner full name (2 to 60 alphabetic characters)." });
    }
    add("name", String(b.name).trim());
  }
  if (b.email !== undefined) {
    if (!isValidEmail(b.email)) {
      return res.status(400).json({ message: "Enter a valid co-owner email address." });
    }
    add("email", String(b.email).trim().toLowerCase());
  }
  if (b.phone !== undefined) {
    if (!isValidPhone(b.phone)) {
      return res.status(400).json({ message: "Enter a valid 10-digit mobile number for the co-owner." });
    }
    add("phone", normalizePhone(b.phone));
  }
  if (b.title !== undefined) add("title", String(b.title).trim());
  if (b.status !== undefined && ["active", "inactive"].includes(b.status))
    add("status", b.status);
  if (b.permissions !== undefined)
    add("permissions_json", JSON.stringify(b.permissions));
  if (b.password) {
    if (!isStrongPassword(String(b.password))) {
      return res.status(400).json({
        message: "Password must be 12-128 characters and include uppercase, lowercase, a number and a symbol.",
      });
    }
    add("password_hash", await bcrypt.hash(String(b.password), 12));
  }

  if (fields.length) {
    await pool.query(
      `UPDATE shop_co_owners SET ${fields.join(", ")} WHERE id=? AND shop_id=?`,
      [...values, coOwnerId, shopId],
    );
  }

  const row = await fetchCoOwner(coOwnerId);
  if (!row) return res.status(404).json({ message: "Co-owner not found." });

  await invalidateAuthStates("co_owner", [coOwnerId]);
  res.json({ coOwner: mapCoOwner(row) });
}

export async function deleteCoOwner(req, res) {
  const { id: shopId, coOwnerId } = req.params;
  if (!(await ownsShop(req, shopId))) return notOwned(res);

  const [result] = await pool.query(
    "DELETE FROM shop_co_owners WHERE id=? AND shop_id=?",
    [coOwnerId, shopId],
  );
  if (!result.affectedRows)
    return res.status(404).json({ message: "Co-owner not found." });
  await invalidateAuthStates("co_owner", [coOwnerId]);
  res.json({ ok: true });
}
