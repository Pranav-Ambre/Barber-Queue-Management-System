import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "../..");
const migration = fs.readFileSync(
  path.join(root, "database/migrations/006_payment_booking_scheduled_time.sql"),
  "utf8",
);
const schema = fs.readFileSync(path.join(root, "database/schema.sql"), "utf8");
const paymentController = fs.readFileSync(
  path.join(root, "backend/src/controllers/paymentController.js"),
  "utf8",
);
const bookingModel = fs.readFileSync(
  path.join(root, "backend/src/models/bookingModel.js"),
  "utf8",
);

test("adds scheduled_time to existing payment_bookings without destructive changes", () => {
  assert.match(migration, /TABLE_NAME = 'payment_bookings'/i);
  assert.match(migration, /COLUMN_NAME = 'scheduled_time'/i);
  assert.match(
    migration,
    /ALTER TABLE payment_bookings ADD COLUMN scheduled_time TIME NULL AFTER booking_date/i,
  );
  assert.doesNotMatch(migration, /\b(DROP|RENAME|TRUNCATE|DELETE)\b/i);
});

test("schema, payment submission, and booking hydration use the same nullable column", () => {
  assert.match(
    schema,
    /CREATE TABLE IF NOT EXISTS payment_bookings[\s\S]*?scheduled_time TIME NULL/i,
  );
  assert.match(
    schema,
    /TABLE_NAME='payment_bookings' AND COLUMN_NAME='scheduled_time'[\s\S]*?ADD COLUMN scheduled_time TIME NULL/i,
  );
  assert.match(
    paymentController,
    /INSERT INTO payment_bookings[\s\S]*?booking_date, scheduled_time,/i,
  );
  assert.match(bookingModel, /row\.scheduled_time/);
});
