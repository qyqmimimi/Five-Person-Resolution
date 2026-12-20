const WINDOW_MS = 60 * 60 * 1000;
const MAX_REQUESTS = 8;
const hitsByCaller = new Map();

export function consumeRateLimit(callerKey) {
  const now = Date.now();
  const recent = (hitsByCaller.get(callerKey) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= MAX_REQUESTS) {
    return false;
  }
  recent.push(now);
  hitsByCaller.set(callerKey, recent);
  return true;
}
