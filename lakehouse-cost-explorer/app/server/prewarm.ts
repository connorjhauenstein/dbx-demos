import type { WarmTarget } from '../shared/cost/prewarm-targets';

/** OBO query caches are per user and the server holds no user token, so warming only applies to SP mode. */
export const shouldPrewarm = (cfg: { authMode: 'sp' | 'obo' }) => cfg.authMode === 'sp';

export type WarmResult = { key: string; ok: boolean; ms: number; detail?: string };

/** Calls the app's own analytics route so results land in the same cache entries browsers read. Never throws. */
export async function runPrewarm(baseUrl: string, targets: WarmTarget[], fetchImpl: typeof fetch = fetch): Promise<WarmResult[]> {
  const results: WarmResult[] = [];
  for (const t of targets) {
    const t0 = Date.now();
    try {
      const res = await fetchImpl(`${baseUrl}/api/analytics/query/${encodeURIComponent(t.key)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: t.body,
      });
      const text = await res.text();
      const ok = res.ok && /(^|\n)event: result\n/.test(text);
      results.push({ key: t.key, ok, ms: Date.now() - t0, detail: ok ? undefined : text.slice(0, 200) });
    } catch (e) {
      results.push({ key: t.key, ok: false, ms: Date.now() - t0, detail: e instanceof Error ? e.message : String(e) });
    }
  }
  return results;
}

/** Milliseconds until the next time the clock shows `minute` past the hour (strictly in the future). */
export function msUntilNextMinute(now: Date, minute: number): number {
  const hourMs = 60 * 60_000;
  const sinceHour = now.getUTCMinutes() * 60_000 + now.getUTCSeconds() * 1000 + now.getUTCMilliseconds();
  const wait = minute * 60_000 - sinceHour;
  return wait > 0 ? wait : wait + hourMs;
}
