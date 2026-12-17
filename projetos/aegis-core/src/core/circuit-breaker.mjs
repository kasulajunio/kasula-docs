/**
 * Per-target Circuit Breaker registry (CLOSED -> OPEN -> HALF_OPEN).
 */
export function createCircuitBreakerRegistry({ failureThreshold = 3, cooldownMs = 15000 } = {}) {
  const breakers = new Map();

  function getOrCreate(key) {
    let b = breakers.get(key);
    if (!b) {
      b = { key, state: "CLOSED", failures: 0, successes: 0, openedAt: 0, lastError: null, lastChangedAt: new Date().toISOString() };
      breakers.set(key, b);
    }
    return b;
  }

  function canRequest(key) {
    const b = getOrCreate(key);
    if (b.state === "CLOSED") return { allowed: true, state: b.state };
    if (b.state === "OPEN") {
      const elapsed = Date.now() - b.openedAt;
      if (elapsed >= cooldownMs) {
        b.state = "HALF_OPEN";
        b.lastChangedAt = new Date().toISOString();
        return { allowed: true, state: b.state };
      }
      return { allowed: false, state: b.state, retryInMs: cooldownMs - elapsed };
    }
    return { allowed: true, state: b.state };
  }

  function onSuccess(key) {
    const b = getOrCreate(key);
    b.failures = 0;
    b.successes += 1;
    b.lastError = null;
    if (b.state !== "CLOSED") {
      b.state = "CLOSED";
      b.lastChangedAt = new Date().toISOString();
    }
  }

  function onFailure(key, errorMsg) {
    const b = getOrCreate(key);
    b.failures += 1;
    b.lastError = String(errorMsg || "failure").slice(0, 200);
    if (b.state === "HALF_OPEN" || b.failures >= failureThreshold) {
      b.state = "OPEN";
      b.openedAt = Date.now();
      b.lastChangedAt = new Date().toISOString();
    }
  }

  function snapshot() {
    const now = Date.now();
    return [...breakers.values()].map((b) => ({
      ...b,
      retryInMs: b.state === "OPEN" ? Math.max(0, cooldownMs - (now - b.openedAt)) : 0,
    }));
  }

  function reset(key) {
    if (key) breakers.delete(key);
    else breakers.clear();
  }

  return { canRequest, onSuccess, onFailure, snapshot, reset };
}
