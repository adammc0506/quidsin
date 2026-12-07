// Tab & Tally retention rules, shared by every tool.
// Groups live 30 days by default, or 90 if chosen at creation.
// One "keep another month" extension is allowed, never beyond 90 days in total.
// A tool can opt into longer choices (Predictions does, for a whole season) by passing its own list and cap.

export const DAY_MS = 86_400_000;
export const DEFAULT_DAYS = 30;
export const MAX_DAYS = 90;
export const EXTENSION_DAYS = 30;

export type Retention = number;
const STANDARD: readonly number[] = [30, 90];

/** Accepts one of the allowed day counts (30 or 90 unless the tool says otherwise), or nothing, meaning the 30-day default. */
export function parseRetention(v: unknown, allowed: readonly number[] = STANDARD): Retention | null {
  if (v === undefined || v === null) return DEFAULT_DAYS;
  return typeof v === "number" && allowed.includes(v) ? v : null;
}

export function expiryFor(createdMs: number, days: Retention): number {
  return createdMs + days * DAY_MS;
}

export function isExpired(expiresMs: number | null, nowMs: number): boolean {
  return expiresMs !== null && expiresMs < nowMs;
}

export type Extension = { ok: true; expiresMs: number } | { ok: false; reason: string };

export function extend(createdMs: number, expiresMs: number, alreadyExtended: boolean, maxDays: number = MAX_DAYS): Extension {
  if (alreadyExtended) return { ok: false, reason: "This group has already been extended once" };
  const next = Math.min(expiresMs + EXTENSION_DAYS * DAY_MS, createdMs + maxDays * DAY_MS);
  if (next <= expiresMs) return { ok: false, reason: `This group is already kept for the maximum ${maxDays > 90 ? "time" : "3 months"}` };
  return { ok: true, expiresMs: next };
}
