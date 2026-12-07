// Automatic fixtures and results for Prediction leagues, from football-data.org (free plan: 10 calls a minute).
// Fixture lists themselves aren't protected in UK or EU law; the API's terms ask for the attribution line shown on
// the Predictions pages. Everything here is set-based SQL so a run costs only a handful of D1 writes.

import { inserts, now } from "./http";

export interface FeedEnv {
  PRED: D1Database;
  FD_TOKEN?: string; // Worker secret, set by the deploy workflow from the FOOTBALL_DATA_TOKEN GitHub secret
  FD_BASE?: string; // for local tests only
}

/** Competitions on football-data.org's free plan. */
export const COMPETITIONS: Record<string, string> = {
  PL: "Premier League",
  ELC: "Championship",
  CL: "Champions League",
  BL1: "Bundesliga",
  PD: "La Liga",
  SA: "Serie A",
  FL1: "Ligue 1",
  DED: "Eredivisie",
  PPL: "Primeira Liga",
  WC: "World Cup",
  EC: "European Championship",
  BSA: "Brasileirão",
};

const DAY = 86_400_000;
const PER_RUN = 8; // stay under 10 calls a minute
type ApiMatch = {
  id: number;
  utcDate: string;
  status: string;
  homeTeam: { name: string | null; shortName: string | null };
  awayTeam: { name: string | null; shortName: string | null };
  score: { fullTime: { home: number | null; away: number | null } };
};

const team = (t: ApiMatch["homeTeam"]) => (t.shortName || t.name || "").trim();

/** Fetches one competition from two days ago to eight days ahead (the free plan allows a 10-day window). */
export async function fetchComp(env: FeedEnv, comp: string): Promise<{ ok: boolean; note: string }> {
  if (!env.FD_TOKEN) return { ok: false, note: "No API token" };
  const from = new Date(Date.now() - 2 * DAY).toISOString().slice(0, 10);
  const to = new Date(Date.now() + 8 * DAY).toISOString().slice(0, 10);
  const base = env.FD_BASE || "https://api.football-data.org/v4";
  let res: Response;
  try {
    res = await fetch(`${base}/competitions/${comp}/matches?dateFrom=${from}&dateTo=${to}`, { headers: { "X-Auth-Token": env.FD_TOKEN } });
  } catch (e) {
    return { ok: false, note: `Network: ${String(e).slice(0, 80)}` };
  }
  const t = now();
  if (!res.ok) {
    await env.PRED.prepare("INSERT INTO feed_runs (comp, fetched_at, note) VALUES (?, ?, ?) ON CONFLICT (comp) DO UPDATE SET fetched_at = excluded.fetched_at, note = excluded.note")
      .bind(comp, t, `HTTP ${res.status}`).run();
    return { ok: false, note: `HTTP ${res.status}` };
  }
  const body = (await res.json()) as { matches?: ApiMatch[] };
  const rows = (body.matches ?? [])
    .filter((m) => team(m.homeTeam) && team(m.awayTeam)) // knockout ties can have teams still to be decided
    .map((m) => [String(m.id), comp, team(m.homeTeam), team(m.awayTeam), new Date(m.utcDate).toISOString(), m.status,
      m.status === "FINISHED" ? m.score.fullTime.home : null, m.status === "FINISHED" ? m.score.fullTime.away : null, t]);
  const changed = "feed_matches.home IS NOT excluded.home OR feed_matches.away IS NOT excluded.away OR feed_matches.kickoff IS NOT excluded.kickoff OR feed_matches.status IS NOT excluded.status OR feed_matches.home_goals IS NOT excluded.home_goals OR feed_matches.away_goals IS NOT excluded.away_goals";
  await env.PRED.batch([
    ...inserts(env.PRED, "INSERT INTO feed_matches (ext_id, comp, home, away, kickoff, status, home_goals, away_goals, updated_at)", 9, rows,
      `ON CONFLICT (ext_id) DO UPDATE SET home = excluded.home, away = excluded.away, kickoff = excluded.kickoff, status = excluded.status, home_goals = excluded.home_goals, away_goals = excluded.away_goals, updated_at = excluded.updated_at WHERE ${changed}`),
    env.PRED.prepare("INSERT INTO feed_runs (comp, fetched_at, note) VALUES (?, ?, ?) ON CONFLICT (comp) DO UPDATE SET fetched_at = excluded.fetched_at, note = excluded.note")
      .bind(comp, t, `${rows.length} matches`),
  ]);
  return { ok: true, note: `${rows.length} matches` };
}

/**
 * Copies the feed into leagues that follow a competition: new fixtures from the league's start onwards, kick-off
 * changes before kick-off, and results for matches still without one (a result the organiser typed is never replaced).
 * `leagueId` limits it to one league (used straight after creating one).
 */
export async function syncLeagues(env: FeedEnv, leagueId?: string) {
  const t = now();
  const only = leagueId ? " AND l.id = ?" : "";
  const args = (...xs: unknown[]) => (leagueId ? [...xs, leagueId] : xs);
  const db = env.PRED;
  const cancelled = `SELECT m.id FROM pred_matches m JOIN feed_matches f ON f.ext_id = m.ext_id
       WHERE f.status IN ('CANCELLED', 'AWARDED') AND m.home_goals IS NULL${leagueId ? " AND m.league_id = ?" : ""}`;
  await db.batch([
    // A cancelled match comes out of the league, with any picks for it.
    db.prepare(`DELETE FROM pred_picks WHERE match_id IN (${cancelled})`).bind(...(leagueId ? [leagueId] : [])),
    db.prepare(`DELETE FROM pred_matches WHERE id IN (${cancelled})`).bind(...(leagueId ? [leagueId] : [])),
    db.prepare(
      `INSERT OR IGNORE INTO pred_matches (id, league_id, home, away, kickoff, ext_id)
       SELECT lower(hex(randomblob(16))), l.id, f.home, f.away, f.kickoff, f.ext_id
       FROM feed_matches f JOIN pred_leagues l ON l.comp = f.comp
       WHERE l.expires_at > ? AND l.ended_at IS NULL AND f.kickoff >= l.created_at AND f.status NOT IN ('CANCELLED', 'AWARDED')${only}`,
    ).bind(...args(t)),
    db.prepare(
      `UPDATE pred_matches SET kickoff = f.kickoff, home = f.home, away = f.away
       FROM feed_matches f
       WHERE f.ext_id = pred_matches.ext_id AND pred_matches.home_goals IS NULL AND pred_matches.kickoff > ?
         AND (f.kickoff IS NOT pred_matches.kickoff OR f.home IS NOT pred_matches.home OR f.away IS NOT pred_matches.away)
         AND pred_matches.league_id IN (SELECT id FROM pred_leagues WHERE ended_at IS NULL)
         ${leagueId ? "AND pred_matches.league_id = ?" : ""}`,
    ).bind(...args(t)),
    db.prepare(
      `UPDATE pred_matches SET home_goals = f.home_goals, away_goals = f.away_goals
       FROM feed_matches f
       WHERE f.ext_id = pred_matches.ext_id AND pred_matches.home_goals IS NULL AND f.status = 'FINISHED' AND f.home_goals IS NOT NULL
         AND pred_matches.league_id IN (SELECT id FROM pred_leagues WHERE ended_at IS NULL)
         ${leagueId ? "AND pred_matches.league_id = ?" : ""}`,
    ).bind(...(leagueId ? [leagueId] : [])),
  ]);
}

/** Scheduled run: fetch the competitions that live leagues follow (oldest first, up to 8), then sync. */
export async function runFeed(env: FeedEnv): Promise<string> {
  if (!env.FD_TOKEN) return "Feed off: no FD_TOKEN";
  const comps = await env.PRED.prepare(
    `SELECT l.comp, MIN(COALESCE(r.fetched_at, '')) AS last FROM pred_leagues l LEFT JOIN feed_runs r ON r.comp = l.comp
     WHERE l.comp IS NOT NULL AND l.ended_at IS NULL AND l.expires_at > ? GROUP BY l.comp ORDER BY last LIMIT ?`,
  ).bind(now(), PER_RUN).all<{ comp: string }>();
  const notes: string[] = [];
  for (const { comp } of comps.results) notes.push(`${comp}: ${(await fetchComp(env, comp)).note}`);
  if (comps.results.length) await syncLeagues(env);
  // Keep the cache small: old matches no league can still need.
  await env.PRED.prepare("DELETE FROM feed_matches WHERE kickoff < ?").bind(new Date(Date.now() - 100 * DAY).toISOString()).run();
  return notes.join("; ") || "No leagues follow a competition";
}

/** Straight after a league is created: fetch its competition if the cache is over an hour old, then fill the league. */
export async function primeLeague(env: FeedEnv, leagueId: string, comp: string) {
  const r = await env.PRED.prepare("SELECT fetched_at FROM feed_runs WHERE comp = ?").bind(comp).first<{ fetched_at: string }>();
  if (!r || Date.now() - Date.parse(r.fetched_at) > 3_600_000) await fetchComp(env, comp);
  await syncLeagues(env, leagueId);
}

