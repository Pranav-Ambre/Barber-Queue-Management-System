import { recordBookingTransition } from "./bookingStateMachine.js";

export async function reconcileQueueTurn(
  connection,
  { shopId, barberId, actorId = null, actorRole = "system" },
) {
  await connection.query(
    "SELECT id FROM barbers WHERE id=? AND shop_id=? FOR UPDATE",
    [barberId, shopId],
  );
  const [rows] = await connection.query(
    `SELECT id,status,queue_status
     FROM payment_bookings
     WHERE shop_id=? AND barber_id=? AND status='accepted' AND deleted_at IS NULL
       AND queue_status IN ('Waiting','Your Turn','In Service')
     ORDER BY COALESCE(skipped_at,accepted_at), accepted_at, id
     FOR UPDATE`,
    [shopId, barberId],
  );

  const hasInService = rows.some((row) => row.queue_status === "In Service");
  const firstWaiting = hasInService
    ? null
    : rows.find((row) => ["Waiting", "Your Turn"].includes(row.queue_status));

  let changed = 0;
  for (const row of rows) {
    if (row.queue_status === "In Service") continue;
    const nextStatus =
      !hasInService && row.id === firstWaiting?.id ? "Your Turn" : "Waiting";
    if (row.queue_status === nextStatus) continue;

    await recordBookingTransition(connection, {
      bookingId: row.id,
      toQueueStatus: nextStatus,
      actorId,
      actorRole,
      action: "queue_turn_reconciled",
      current: row,
    });
    await connection.query(
      "UPDATE payment_bookings SET queue_status=? WHERE id=? AND status='accepted'",
      [nextStatus, row.id],
    );
    changed += 1;
  }
  return changed; // how many tickets moved (callers use it to decide whether to notify clients)
}
