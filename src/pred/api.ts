// Prediction league client: talks to /api/pred and remembers this device's leagues.
import { callApi, copy, shareOrCopy, ApiError } from "../lib/client";
import { linkTo, makeMine, makeRef } from "../lib/kit";
export { ApiError, copy, shareOrCopy };

export type Match = { id: string; home: string; away: string; kickoff: string; homeGoals: number | null; awayGoals: number | null; locked: boolean };
export type Pick = { playerId: string; matchId: string; home: number; away: number };
export type League = {
  reference: string;
  name: string;
  about: string;
  exactPoints: number;
  resultPoints: number;
  expiresAt: string;
  endedAt: string | null;
  comp: string | null;
  compName: string | null;
  matches: Match[];
  players: { id: string; name: string }[];
  table: { playerId: string; name: string; points: number; exact: number; results: number; played: number }[];
  picks: Pick[];
  pickCounts: Record<string, number>;
  canExtend?: boolean;
  meId?: string;
};
type MatchIn = { home: string; away: string; kickoff: string };

const call = <T>(path: string, init?: RequestInit) => callApi<T>("pred", path, init);
const send = <T>(method: string, path: string, data?: unknown) => call<T>(path, { method, body: data === undefined ? undefined : JSON.stringify(data) });

export const api = {
  create: (d: { name: string; about: string; exactPoints: number; resultPoints: number; matches: MatchIn[]; comp: string | null; retentionDays: 30 | 90 | 180 | 300 }) =>
    send<{ reference: string; adminToken: string }>("POST", "/leagues", d),
  get: (ref: string) => call<League>(`/leagues/${encodeURIComponent(ref)}`),
  join: (ref: string, name: string) => send<League & { token: string }>("POST", `/leagues/${encodeURIComponent(ref)}/players`, { name }),
  me: (token: string) => call<League>(`/me/${token}`),
  picks: (token: string, picks: { matchId: string; home: number | null; away: number | null }[]) => send<League & { late: number }>("PUT", `/me/${token}/picks`, { picks }),
  leave: (token: string) => send<{ ok: true }>("DELETE", `/me/${token}`),
  admin: (token: string) => call<League>(`/admin/${token}`),
  addMatches: (token: string, matches: MatchIn[]) => send<League>("POST", `/admin/${token}/matches`, { matches }),
  result: (token: string, id: string, homeGoals: number | null, awayGoals: number | null) => send<League>("PUT", `/admin/${token}/matches/${id}`, { homeGoals, awayGoals }),
  removeMatch: (token: string, id: string) => send<League>("DELETE", `/admin/${token}/matches/${id}`),
  removePlayer: (token: string, id: string) => send<League>("DELETE", `/admin/${token}/players/${id}`),
  end: (token: string, ended: boolean) => send<League>("POST", `/admin/${token}/end`, { ended }),
  extend: (token: string) => send<{ expiresAt: string }>("POST", `/admin/${token}/extend`, {}),
};

export const mine = makeMine("pred:mine");
export const normaliseRef = makeRef("PL");
export const leagueLink = (ref: string) => linkTo("predictions", "l", ref);
export const adminLink = (token: string) => linkTo("predictions", "admin", token);
export const meLink = (token: string) => linkTo("predictions", "me", token);
export const kickoffText = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** Competitions with automatic fixtures (football-data.org free plan). */
export const COMPETITIONS: [string, string][] = [
  ["PL", "Premier League"], ["ELC", "Championship"], ["CL", "Champions League"], ["WC", "World Cup"], ["EC", "European Championship"],
  ["PD", "La Liga"], ["BL1", "Bundesliga"], ["SA", "Serie A"], ["FL1", "Ligue 1"], ["DED", "Eredivisie"], ["PPL", "Primeira Liga"], ["BSA", "Brasileirão"],
];
