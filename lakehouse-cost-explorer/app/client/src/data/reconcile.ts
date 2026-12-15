export type BillingCheck = { billed_usd: number; lines_usd: number; raw_dbus: number; lines_dbus: number };

/** Both checks: every dollar of the bill is in the lines, and every DBU billing recorded is in exactly one line. */
export function reconcile(s: BillingCheck): { reconciled: boolean; mismatch: string | null } {
  const usd = Math.abs(s.billed_usd - s.lines_usd) >= 0.01;
  const dbus = Math.abs(s.raw_dbus - s.lines_dbus) > Math.max(0.001, s.raw_dbus * 1e-7);
  const mismatch = usd
    ? `Lines total $${s.lines_usd.toFixed(2)}; the bill is $${s.billed_usd.toFixed(2)}.`
    : dbus ? `Lines hold ${s.lines_dbus.toFixed(4)} DBU; system.billing.usage has ${s.raw_dbus.toFixed(4)}.` : null;
  return { reconciled: mismatch === null, mismatch };
}
