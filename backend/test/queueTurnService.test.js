import test from "node:test";
import assert from "node:assert/strict";
import { reconcileQueueTurn } from "../src/services/queueTurnService.js";

function connectionFor(queueRows) {
  const statements = [];
  return {
    statements,
    async query(sql, params = []) {
      const statement = String(sql);
      statements.push({ sql: statement, params });
      if (statement.includes("SELECT id,status,queue_status"))
        return [queueRows, []];
      return [{ affectedRows: 1 }, []];
    },
  };
}

test("persists Your Turn for the first waiting booking when no service is in progress", async () => {
  const connection = connectionFor([
    { id: "first", status: "accepted", queue_status: "Waiting" },
    { id: "second", status: "accepted", queue_status: "Waiting" },
  ]);

  await reconcileQueueTurn(connection, {
    shopId: "shop-1",
    barberId: "barber-1",
  });

  const updates = connection.statements.filter((item) =>
    item.sql.includes("UPDATE payment_bookings SET queue_status=?"),
  );
  assert.deepEqual(updates.map((item) => item.params), [
    ["Your Turn", "first"],
  ]);
});

test("keeps the active service and demotes any stale Your Turn until service ends", async () => {
  const connection = connectionFor([
    { id: "serving", status: "accepted", queue_status: "In Service" },
    { id: "stale-turn", status: "accepted", queue_status: "Your Turn" },
  ]);

  await reconcileQueueTurn(connection, {
    shopId: "shop-1",
    barberId: "barber-1",
  });

  const updates = connection.statements.filter((item) =>
    item.sql.includes("UPDATE payment_bookings SET queue_status=?"),
  );
  assert.deepEqual(updates.map((item) => item.params), [
    ["Waiting", "stale-turn"],
  ]);
});

test("includes accepted legacy bookings with no queue status", async () => {
  const connection = connectionFor([
    { id: "legacy", status: "accepted", queue_status: null },
  ]);

  await reconcileQueueTurn(connection, {
    shopId: "shop-1",
    barberId: "barber-1",
  });

  const queueRead = connection.statements.find((item) =>
    item.sql.includes("SELECT id,status,queue_status"),
  );
  const updates = connection.statements.filter((item) =>
    item.sql.includes("UPDATE payment_bookings SET queue_status=?"),
  );
  assert.match(queueRead.sql, /COALESCE\(queue_status,'Waiting'\)/);
  assert.deepEqual(updates.map((item) => item.params), [
    ["Your Turn", "legacy"],
  ]);
});
