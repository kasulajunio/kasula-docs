/**
 * In-memory token bucket rate limiter keyed by client identity (API key / user / IP).
 */
export function createRateLimiter({ rpm = 300, burst = null } = {}) {
  const capacity = Math.max(1, burst ?? rpm);
  const refillPerMs = rpm / 60000;
  const buckets = new Map();

  function consume(key, cost = 1) {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { tokens: capacity, updatedAt: now };
      buckets.set(key, bucket);
    } else {
      const elapsed = Math.max(0, now - bucket.updatedAt);
      bucket.tokens = Math.min(capacity, bucket.tokens + elapsed * refillPerMs);
      bucket.updatedAt = now;
    }

    if (buckets.size > 10000) {
      for (const [k, b] of buckets) {
        if (now - b.updatedAt > 120000) buckets.delete(k);
      }
    }

    if (bucket.tokens >= cost) {
      bucket.tokens -= cost;
      const resetSec = Math.ceil((capacity - bucket.tokens) / Math.max(refillPerMs * 1000, 0.001));
      return { allowed: true, limit: capacity, remaining: Math.floor(bucket.tokens), resetSec };
    }

    const retryAfterSec = Math.max(1, Math.ceil((cost - bucket.tokens) / Math.max(refillPerMs * 1000, 0.001)));
    return { allowed: false, limit: capacity, remaining: 0, resetSec: retryAfterSec, retryAfterSec };
  }

  return { consume };
}
