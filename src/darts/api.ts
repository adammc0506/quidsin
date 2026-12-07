// Darts client: talks to /api/darts and remembers this device's matches.
import { callApi, copy, shareOrCopy, ApiError } from "../lib/client";
import { linkTo, makeMine, makeRef } from "../lib/kit";
export { ApiError, copy, shareOrCopy };

export type DPlayer = {
  id: string; name: string; remaining: number; legs: number; average: number; first9: number;
  tons: number; tonForties: number; oneEighties: number; bestCheckout: number; lastScore: number | null; checkout: string[] | null;
};
export type Game = {
  reference: string; name: string; start: number; doubleOut: boolean; legsToWin: number; expiresAt: string;
  leg: number; toThrow: string | null; winner: string | null; legsPlayed: { leg: number; winner: string; darts: number }[];
  players: DPlayer[]; recent: { id: string; playerId: string; score: number; bust: boolean; darts: number }[]; visits: number;
  canExtend?: boolean;
};

const call = <T>(path: string, init?: RequestInit) => callApi<T>("darts", path, init);
const send = <T>(method: string, path: string, data?: unknown) => call<T>(path, { method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  create: (d: { name: string; players: string[]; start: number; doubleOut: boolean; legsToWin: number; retentionDays: 30 | 90 }) =>
    send<{ reference: string; adminToken: string }>("POST", "/games", d),
  get: (ref: string) => call<Game>(`/games/${encodeURIComponent(ref)}`),
  admin: (token: string) => call<Game>(`/admin/${token}`),
  visit: (token: string, playerId: string, score: number, darts?: number) =>
    send<Game & { outcome: "ok" | "out" | "bust" }>("POST", `/admin/${token}/visits`, { playerId, score, darts }),
  undo: (token: string) => send<Game>("DELETE", `/admin/${token}/visits/last`),
  rematch: (token: string) => send<Game>("POST", `/admin/${token}/rematch`, {}),
  extend: (token: string) => send<{ expiresAt: string }>("POST", `/admin/${token}/extend`, {}),
};

export const mine = makeMine("darts:mine");
export const normaliseRef = makeRef("DT");
export const gameLink = (ref: string) => linkTo("darts", "g", ref);
export const adminLink = (token: string) => linkTo("darts", "admin", token);

/** Same rules as the server, so the keypad can ask how many darts before sending a checkout. */
const BOGEY = new Set([159, 162, 163, 165, 166, 168, 169]);
const IMPOSSIBLE = new Set([163, 166, 169, 172, 173, 175, 176, 178, 179]);
export const isCheckout = (remaining: number, score: number, doubleOut: boolean) =>
  score === remaining && (doubleOut ? score >= 2 && score <= 170 && !BOGEY.has(score) : !IMPOSSIBLE.has(score));
