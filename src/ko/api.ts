// Knockout client: talks to /api/ko and remembers this device's brackets.
import { callApi, copy, shareOrCopy, ApiError } from "../lib/client";
import { linkTo, makeMine, makeRef } from "../lib/kit";
export { ApiError, copy, shareOrCopy };

export type KoMatch = { id: string; round: number; slot: number; a: string | null; b: string | null; aScore: number | null; bScore: number | null; winner: string | null };
export type Cup = {
  reference: string;
  name: string;
  about: string;
  size: number;
  rounds: number;
  expiresAt: string;
  entrants: { id: string; name: string; seed: number }[];
  matches: KoMatch[];
  champion: string | null;
  canExtend?: boolean;
};

const call = <T>(path: string, init?: RequestInit) => callApi<T>("ko", path, init);
const send = <T>(method: string, path: string, data?: unknown) => call<T>(path, { method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  create: (d: { name: string; about: string; entrants: string[]; shuffle: boolean; retentionDays: 30 | 90 }) =>
    send<{ reference: string; adminToken: string }>("POST", "/cups", d),
  get: (ref: string) => call<Cup>(`/cups/${encodeURIComponent(ref)}`),
  admin: (token: string) => call<Cup>(`/admin/${token}`),
  result: (token: string, id: string, winner: string | null, aScore: number | null, bScore: number | null) =>
    send<Cup>("POST", `/admin/${token}/matches/${id}`, { winner, aScore, bScore }),
  rename: (token: string, id: string, name: string) => send<Cup>("PUT", `/admin/${token}/entrants/${id}`, { name }),
  extend: (token: string) => send<{ expiresAt: string }>("POST", `/admin/${token}/extend`, {}),
};

export const mine = makeMine("ko:mine");
export const normaliseRef = makeRef("KO");
export const cupLink = (ref: string) => linkTo("knockout", "k", ref);
export const adminLink = (token: string) => linkTo("knockout", "admin", token);

export function roundName(round: number, total: number): string {
  const fromEnd = total - round;
  return fromEnd === 0 ? "Final" : fromEnd === 1 ? "Semi-finals" : fromEnd === 2 ? "Quarter-finals" : `Round ${round}`;
}
