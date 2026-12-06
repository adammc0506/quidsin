// Lists client (Sign-up sheet, Find a date, Gift list): talks to /api/lists and remembers this device's lists.
import { callApi, copy, shareOrCopy, ApiError } from "../lib/client";
import { linkTo, makeMine, makeRef } from "../lib/kit";
export { ApiError, copy, shareOrCopy };

export type Kind = "signup" | "dates" | "gifts";
export type Item = { id: string; label: string; detail: string; capacity: number | null; day: string | null };
export type Person = { id: string; name: string; paid?: boolean };
export type Answer = { personId: string; itemId: string; value: number };
export type List = {
  reference: string;
  kind: Kind;
  title: string;
  about: string;
  options: { paid?: boolean; surprise?: boolean };
  chosenId: string | null;
  expiresAt: string;
  items: Item[];
  people: Person[];
  answers: Answer[];
  hidden: boolean;
  canExtend?: boolean;
  meId?: string;
};
export type ItemIn = { label?: string; detail?: string; capacity?: number | null; day?: string };
export type AnswerIn = { itemId: string; value: number };

const call = <T>(path: string, init?: RequestInit) => callApi<T>("lists", path, init);
const send = <T>(method: string, path: string, data?: unknown) => call<T>(path, { method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  create: (d: { kind: Kind; title: string; about: string; items: ItemIn[]; options: List["options"]; retentionDays: 30 | 90 }) =>
    send<{ reference: string; adminToken: string }>("POST", "/lists", d),
  get: (ref: string) => call<List>(`/lists/${encodeURIComponent(ref)}`),
  join: (ref: string, name: string, answers: AnswerIn[]) => send<List & { token: string }>("POST", `/lists/${encodeURIComponent(ref)}/people`, { name, answers }),
  me: (token: string) => call<List>(`/me/${token}`),
  update: (token: string, answers: AnswerIn[]) => send<List>("PUT", `/me/${token}`, { answers }),
  leave: (token: string) => send<{ ok: true }>("DELETE", `/me/${token}`),
  admin: (token: string) => call<List>(`/admin/${token}`),
  addPerson: (token: string, name: string, answers: AnswerIn[]) => send<List>("POST", `/admin/${token}/people`, { name, answers }),
  removePerson: (token: string, id: string) => send<List>("DELETE", `/admin/${token}/people/${id}`),
  setAnswers: (token: string, id: string, answers: AnswerIn[]) => send<List>("PUT", `/admin/${token}/people/${id}/answers`, { answers }),
  paid: (token: string, id: string, paid: boolean) => send<List>("POST", `/admin/${token}/people/${id}/paid`, { paid }),
  addItem: (token: string, item: ItemIn) => send<List>("POST", `/admin/${token}/items`, item),
  removeItem: (token: string, id: string) => send<List>("DELETE", `/admin/${token}/items/${id}`),
  choose: (token: string, itemId: string | null) => send<List>("POST", `/admin/${token}/choose`, { itemId }),
  details: (token: string, title: string, about: string) => send<List>("PUT", `/admin/${token}/details`, { title, about }),
  extend: (token: string) => send<{ expiresAt: string }>("POST", `/admin/${token}/extend`, {}),
};

export type Tool = { kind: Kind; name: string; path: string; prefix: string };
export const TOOLS: Record<Kind, Tool> = {
  signup: { kind: "signup", name: "Sign-up sheet", path: "signup", prefix: "SU" },
  dates: { kind: "dates", name: "Find a date", path: "finddate", prefix: "FD" },
  gifts: { kind: "gifts", name: "Gift list", path: "giftlist", prefix: "GL" },
};

export const mineFor = (k: Kind) => makeMine(`${k}:mine`);
export const refFor = (k: Kind) => makeRef(TOOLS[k].prefix);
export const listLink = (k: Kind, ref: string) => linkTo(TOOLS[k].path, "l", ref);
export const adminLink = (k: Kind, token: string) => linkTo(TOOLS[k].path, "admin", token);
export const meLink = (k: Kind, token: string) => linkTo(TOOLS[k].path, "me", token);

/** "Sat 12 Dec" for a YYYY-MM-DD day. */
export const dayName = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
export const isUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

/** A one-day calendar file for the chosen date. */
export function icsFor(title: string, day: string, label: string, url: string): string {
  const d = day.replace(/-/g, "");
  const next = new Date(`${day}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  const e = next.toISOString().slice(0, 10).replace(/-/g, "");
  const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Tab & Tally//Find a date//EN", "BEGIN:VEVENT",
    `UID:${d}-${Math.abs([...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7))}@tabandtally.co.uk`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;VALUE=DATE:${d}`, `DTEND;VALUE=DATE:${e}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc([label, url].filter(Boolean).join("\n"))}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}
