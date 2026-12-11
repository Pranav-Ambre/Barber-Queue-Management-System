import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../src/config/db.js";
import {
  buildQueueSummaryMap,
  getPublicQueueSummary,
} from "../src/controllers/shopController.js";
import { listQueue } from "../src/controllers/bookingController.js";
import { hydrateBookings } from "../src/models/bookingModel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

test.after(async () => {
  await pool.end();
});

function mockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("buildQueueSummaryMap aggregates counts and wait minutes per shop and barber without PII", () => {
  const summary = buildQueueSummaryMap([
    { shop_id: "s1", barber_id: "b1", queue_count: 3, wait_minutes: 75 },
    { shop_id: "s1", barber_id: "b2", queue_count: 1, wait_minutes: 20 },
    { shop_id: "s2", barber_id: "b3", queue_count: 2, wait_minutes: 40 },
  ]);

  assert.deepEqual(summary, {
    s1: {
      b1: { queueCount: 3, waitMinutes: 75 },
      b2: { queueCount: 1, waitMinutes: 20 },
    },
    s2: {
      b3: { queueCount: 2, waitMinutes: 40 },
    },
  });
});

test("getPublicQueueSummary returns barber counts and wait times from DB", async (t) => {
  const originalQuery = pool.query;
  const queries = [];
  pool.query = async (sql, params) => {
    queries.push({ sql: String(sql), params });
    return [
      [{ shop_id: "shop-1", barber_id: "barber-1", queue_count: 2, wait_minutes: 45 }],
      [],
    ];
  };
  t.after(() => {
    pool.query = originalQuery;
  });

  const res = mockRes();
  await getPublicQueueSummary({}, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, {
    "shop-1": {
      "barber-1": { queueCount: 2, waitMinutes: 45 },
    },
  });
  assert.match(queries[0].sql, /s\.status='approved' AND s\.active=1/);
  assert.match(queries[0].sql, /COALESCE\(b\.queue_status, 'Waiting'\) IN \('Waiting', 'Your Turn', 'In Service'\)/);
});

test("shopRoutes registers /queue-summary before /:id", () => {
  const routes = fs.readFileSync(
    path.resolve(__dirname, "../src/routes/shopRoutes.js"),
    "utf8",
  );
  const summaryPos = routes.indexOf('router.get("/queue-summary"');
  const detailPos = routes.indexOf('router.get("/:id"');
  assert.ok(summaryPos > -1, "/queue-summary route must exist");
  assert.ok(detailPos > summaryPos, "/queue-summary must appear before /:id");
});

test("hydrateBookings supplies fallback queueId for legacy accepted rows", async (t) => {
  const originalQuery = pool.query;
  pool.query = async (sql) => {
    if (String(sql).includes("FROM services")) return [[], []];
    if (String(sql).includes("FROM booking_service_edits")) return [[], []];
    return [[], []];
  };
  t.after(() => {
    pool.query = originalQuery;
  });

  const [booking] = await hydrateBookings([
    {
      id: "bk-legacy",
      shop_id: "shop-1",
      shop_name: "Shop One",
      barber_id: "barber-1",
      barber_name: "Barber One",
      customer_id: "cust-1",
      customer_name: "Asha",
      booking_date_string: "2026-12-11",
      service_ids_json: "[]",
      service_quantities_json: "{}",
      free_service_quantities_json: "{}",
      amount: 200,
      duration_minutes: 30,
      beneficiary_json: "{}",
      status: "accepted",
      queue_id: null,
      queue_status: null,
      created_at: new Date("2026-12-11T05:00:00Z"),
    },
  ]);

  assert.equal(booking.queueId, "q-bk-legacy");
  assert.equal(booking.queueStatus, "Waiting");
});

test("listQueue returns customer ticket with consistent IST date scope", async (t) => {
  const originalQuery = pool.query;
  const originalGetConnection = pool.getConnection;

  const ownBookingRow = {
    id: "bk-1",
    shop_id: "shop-1",
    shop_name: "Shop One",
    shop_upi_qr_url: "https://example.com/qr.png",
    barber_id: "barber-1",
    barber_name: "Barber One",
    customer_id: "cust-1",
    customer_name: "Asha",
    booking_date: new Date("2026-12-11T00:00:00+05:30"),
    booking_date_string: "2026-12-11",
    scheduled_time: null,
    service_ids_json: '["svc-1"]',
    service_quantities_json: '{"svc-1":1}',
    free_service_quantities_json: "{}",
    amount: 250,
    original_amount: 250,
    discount_amount: 0,
    duration_minutes: 30,
    beneficiary_json: '{"isSelf":true}',
    status: "accepted",
    queue_status: "Waiting",
    queue_id: "q-bk-1",
    token: "A001",
    accepted_at: new Date("2026-12-11T04:00:00Z"),
    created_at: new Date("2026-12-11T03:55:00Z"),
  };

  const scopeQueries = [];
  pool.query = async (sql, params = []) => {
    const statement = String(sql);
    if (statement.includes("FROM payment_bookings b")) {
      if (statement.includes("b.customer_id=?")) return [[ownBookingRow], []];
      scopeQueries.push({ sql: statement, params });
      return [[ownBookingRow], []];
    }
    if (statement.includes("ROW_NUMBER() OVER")) {
      return [[{ id: "bk-1", queue_position: 1 }], []];
    }
    if (statement.includes("FROM services")) {
      return [[{ id: "svc-1", name: "Haircut", price: 250, duration_minutes: 30 }], []];
    }
    if (statement.includes("FROM booking_service_edits")) {
      return [[], []];
    }
    return [[], []];
  };

  pool.getConnection = async () => ({
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async query(sql) {
      if (String(sql).includes("SELECT id,status,queue_status")) {
        return [[{ id: "bk-1", status: "accepted", queue_status: "Waiting" }], []];
      }
      return [[], []];
    },
  });

  t.after(() => {
    pool.query = originalQuery;
    pool.getConnection = originalGetConnection;
  });

  const req = { user: { sub: "cust-1", role: "customer" } };
  const res = mockRes();
  await listQueue(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].id, "bk-1");
  assert.equal(res.body[0].queueId, "q-bk-1");
  assert.equal(res.body[0].queuePosition, 1);
  assert.ok(scopeQueries[0].params.includes("2026-12-11"));
});
