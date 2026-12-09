/**
 * Finished query results kept in the browser for the session, so returning to a view you already saw (a day you clicked
 * before, a page you came back to) shows its data at once instead of a loading placeholder and a round trip.
 * Entries expire after the app's cache TTL (the server caches for the same time) and the oldest go first past `max`.
 */
export class QueryCache {
  private entries = new Map<string, { data: unknown; at: number }>();
  private max: number;
  constructor(max = 300) { this.max = max; }

  get(key: string, ttlMs: number, now = Date.now()): unknown {
    const e = this.entries.get(key);
    if (!e) return undefined;
    if (now - e.at > ttlMs) { this.entries.delete(key); return undefined; }
    this.entries.delete(key); this.entries.set(key, e);   // most recently used last
    return e.data;
  }

  set(key: string, data: unknown, now = Date.now()) {
    this.entries.delete(key);
    this.entries.set(key, { data, at: now });
    while (this.entries.size > this.max) this.entries.delete(this.entries.keys().next().value!);
  }

  get size() { return this.entries.size; }
}
