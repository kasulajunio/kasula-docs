export function createEventBus(metrics) {
  const subscribers = new Map(); // tenantId -> Set<(event) => void>

  function subscribe(tenantId, handler) {
    if (!subscribers.has(tenantId)) subscribers.set(tenantId, new Set());
    subscribers.get(tenantId).add(handler);
    updateGauge();
    return () => {
      const set = subscribers.get(tenantId);
      if (set) {
        set.delete(handler);
        if (set.size === 0) subscribers.delete(tenantId);
      }
      updateGauge();
    };
  }

  function publish(tenantId, type, data) {
    const set = subscribers.get(tenantId);
    if (!set || set.size === 0) return;
    const payload = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`, type, ts: new Date().toISOString(), data };
    for (const handler of [...set]) {
      try {
        handler(payload);
      } catch {
        // subscriber stream closed
      }
    }
  }

  function count() {
    let total = 0;
    for (const set of subscribers.values()) total += set.size;
    return total;
  }

  function updateGauge() {
    metrics?.setGauge("aegis_sse_clients", count());
  }

  return { subscribe, publish, count };
}
