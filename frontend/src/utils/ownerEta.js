export const ACTIVE = ["Waiting", "Your Turn", "In Service"];
export const activeOf = (q = []) => q.filter((e) => ACTIVE.includes(e.status));
export const durOf = (services = [], id) => Number(services.find((s) => s.id === id)?.duration) || 0;
// ETA is based only on the service durations of active customers ahead in this barber's queue.
export const etaFor = (services = [], q = [], index = 0) => activeOf(q).slice(0, Math.max(0, index)).reduce((total, entry) => total + (Number(entry.serviceDuration) || durOf(services, entry.service)), 0);
export const queueStatsFor = (services = [], shop, barber) => {
  const barberId = typeof barber === "string" ? barber : barber?.id;
  const entries = shop?.queues?.[barberId] || [];
  const active = activeOf(entries);
  if (active.length > 0) {
    return {
      count: active.length,
      wait: etaFor(services, entries, active.length),
    };
  }
  const summary = shop?.queueSummary?.[barberId];
  return {
    count: Number(summary?.queueCount ?? barber?.queueCount ?? 0),
    wait: Number(summary?.waitMinutes ?? barber?.waitMinutes ?? 0),
  };
};
