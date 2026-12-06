// Pure rules for the Lists engine (Sign-up sheet, Find a date, Gift list). No database here, so it's easy to test.

export type Kind = "signup" | "dates" | "gifts";
export const KINDS: Kind[] = ["signup", "dates", "gifts"];
export const PREFIX: Record<Kind, string> = { signup: "SU", dates: "FD", gifts: "GL" };
export const MAX_ITEMS: Record<Kind, number> = { signup: 100, dates: 60, gifts: 150 };
export const MAX_PEOPLE = 300;
export const MAX_CAPACITY = 500;
/** Answer values each kind accepts. Sign-up 1 = in; dates 1 = maybe, 2 = yes; gifts 3 = claimed. */
export const VALUES: Record<Kind, number[]> = { signup: [1], dates: [1, 2], gifts: [3] };

export type ItemIn = { label: string; detail: string; capacity: number | null; day: string | null };

export class RuleError extends Error {}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

export function isDay(s: string): boolean {
  if (!DAY_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** Cleans one item for a kind. Throws RuleError with a message for the person. */
export function cleanItem(kind: Kind, raw: unknown, n: number): ItemIn {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const label = text(r.label, 80);
  const detail = text(r.detail, 200);
  if (kind === "dates") {
    const day = typeof r.day === "string" ? r.day : "";
    if (!isDay(day)) throw new RuleError(`Date ${n} isn't a real date`);
    return { label, detail: "", capacity: null, day };
  }
  if (!label) throw new RuleError(kind === "gifts" ? `Gift ${n} needs a name` : `Slot ${n} needs a name`);
  if (kind === "gifts") return { label, detail, capacity: 1, day: null };
  let capacity: number | null = null;
  if (r.capacity !== null && r.capacity !== undefined && r.capacity !== "") {
    const c = Number(r.capacity);
    if (!Number.isInteger(c) || c < 1 || c > MAX_CAPACITY) throw new RuleError(`Places for "${label}" must be between 1 and ${MAX_CAPACITY}, or left empty`);
    capacity = c;
  }
  return { label, detail, capacity, day: null };
}

export function cleanItems(kind: Kind, raw: unknown): ItemIn[] {
  if (!Array.isArray(raw) || raw.length < 1) throw new RuleError(kind === "dates" ? "Add at least one date" : kind === "gifts" ? "Add at least one gift" : "Add at least one slot");
  if (raw.length > MAX_ITEMS[kind]) throw new RuleError(`A list holds up to ${MAX_ITEMS[kind]}`);
  const items = raw.map((x, i) => cleanItem(kind, x, i + 1));
  const key = (i: ItemIn) => (kind === "dates" ? `${i.day} ${i.label.toLowerCase()}` : i.label.toLowerCase());
  if (new Set(items.map(key)).size !== items.length) throw new RuleError(kind === "dates" ? "The same date and time is in twice" : "Two entries have the same name");
  if (kind === "dates") items.sort((a, b) => (a.day! + a.label).localeCompare(b.day! + b.label));
  return items;
}

/** Keeps answers for real items with an allowed value, one per item. */
export function cleanAnswers(kind: Kind, itemIds: Set<string>, raw: unknown): Map<string, number> {
  if (!Array.isArray(raw)) throw new RuleError("Answers must be a list");
  const out = new Map<string, number>();
  for (const a of raw) {
    const r = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
    if (typeof r.itemId !== "string" || !itemIds.has(r.itemId)) throw new RuleError("One of those isn't on this list any more. Refresh and try again.");
    const v = Number(r.value);
    if (!VALUES[kind].includes(v)) throw new RuleError("That answer isn't allowed here");
    out.set(r.itemId, v);
  }
  return out;
}

export type Answer = { personId: string; itemId: string; value: number };

/** Sign-ups: the first `capacity` people to join a slot are in, the rest are reserves, in joining order. */
export function placeSignups(items: { id: string; capacity: number | null }[], ordered: Answer[]) {
  const out = new Map<string, { in: string[]; reserve: string[] }>();
  for (const i of items) out.set(i.id, { in: [], reserve: [] });
  for (const a of ordered) {
    const slot = out.get(a.itemId);
    const cap = items.find((i) => i.id === a.itemId)?.capacity ?? null;
    if (!slot) continue;
    (cap === null || slot.in.length < cap ? slot.in : slot.reserve).push(a.personId);
  }
  return out;
}

/** Find a date: most yeses first, then most maybes, then earliest. Returns item ids. */
export function rankDates(items: { id: string; day: string | null; label: string }[], answers: Answer[]): string[] {
  const score = (id: string, v: number) => answers.filter((a) => a.itemId === id && a.value === v).length;
  return [...items]
    .sort((a, b) => score(b.id, 2) - score(a.id, 2) || score(b.id, 1) - score(a.id, 1) || ((a.day ?? "") + a.label).localeCompare((b.day ?? "") + b.label))
    .map((i) => i.id);
}
