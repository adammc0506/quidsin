// Tab & Tally Prediction league API (/api/pred/...), in the shared "scores" database.
// The organiser adds fixtures and enters results. Players join by name, predict scores, and picks lock at kick-off.
// Other players' picks for a match are hidden until it kicks off. Points only: no money, no betting.

import { HttpError, body, chunks, cleanText, hashToken, inserts, json, newReference, newToken, now, refPattern, uid } from "./http";
import { isGoals, table } from "./predlogic";
import { COMPETITIONS, primeLeague, type FeedEnv } from "./feed";
import { expiryFor, extend, isExpired, parseRetention } from "./retention";

export interface PredEnv extends FeedEnv {
  PRED: D1Database;
}

const REF_RE = refPattern("PL");
const TOKEN_RE = /^[0-9a-z]{32}$/;
const MAX_MATCHES = 500;
const MAX_PLAYERS = 200;
/** Predictions can be kept for a whole season: 30 days, 3 months, 6 months or 10 months. One extra month is allowed up to the 10-month cap. */
const KEEP_DAYS = [30, 90, 180, 300];
const MAX_KEEP = 300;

type LeagueRow = { id: string; reference: string; name: string; about: string; exact_points: number; result_points: number; comp: string | null; created_at: string; expires_at: string; extended: number; ended_at: string | null };
const COLS = "id, reference, name, about, exact_points, result_points, comp, created_at, expires_at, extended, ended_at";
type MatchRow = { id: string; home: string; away: string; kickoff: string; home_goals: number | null; away_goals: number | null };

function live(l: LeagueRow | null, missing = "Prediction league not found"): LeagueRow {
  if (!l) throw new HttpError(404, missing);
  if (isExpired(Date.parse(l.expires_at), Date.now())) throw new HttpError(410, "This prediction league has expired and been deleted");
  return l;
}

/** A match is closed for predictions once it kicks off, or once a result is in (even if entered early). */
const started = (m: MatchRow, t = Date.now()) => Date.parse(m.kickoff) <= t || m.home_goals !== null;

async function view(env: PredEnv, l: LeagueRow, role: "public" | "admin" | "me", meId?: string) {
  const db = env.PRED;
  const [ms, ps, ks] = await db.batch([
    db.prepare("SELECT id, home, away, kickoff, home_goals, away_goals FROM pred_matches WHERE league_id = ? ORDER BY kickoff, rowid").bind(l.id),
    db.prepare("SELECT id, name FROM pred_players WHERE league_id = ? ORDER BY created_at, rowid").bind(l.id),
    db.prepare("SELECT player_id AS playerId, match_id AS matchId, home, away FROM pred_picks WHERE league_id = ?").bind(l.id),
  ]);
  const matches = ms.results as MatchRow[];
  const players = ps.results as { id: string; name: string }[];
  const picks = ks.results as { playerId: string; matchId: string; home: number; away: number }[];
  const t = Date.now();
  // Once the organiser has ended the league every match is closed, so everyone's picks are shown.
  const open = new Set(matches.filter((m) => l.ended_at !== null || started(m, t)).map((m) => m.id));
  const out: Record<string, unknown> = {
    reference: l.reference, name: l.name, about: l.about, exactPoints: l.exact_points, resultPoints: l.result_points, expiresAt: l.expires_at, endedAt: l.ended_at,
    comp: l.comp, compName: l.comp ? COMPETITIONS[l.comp] ?? l.comp : null,
    matches: matches.map((m) => ({ id: m.id, home: m.home, away: m.away, kickoff: m.kickoff, homeGoals: m.home_goals, awayGoals: m.away_goals, locked: open.has(m.id) })),
    players,
    table: table(players, matches, picks, l.exact_points, l.result_points),
    // Everyone's picks once a match has kicked off; before that, only your own.
    picks: picks.filter((k) => open.has(k.matchId) || k.playerId === meId),
    pickCounts: Object.fromEntries(matches.map((m) => [m.id, picks.filter((k) => k.matchId === m.id).length])),
  };
  if (role === "admin") out.canExtend = extend(Date.parse(l.created_at), Date.parse(l.expires_at), l.extended === 1, MAX_KEEP).ok;
  if (meId) out.meId = meId;
  return json(out);
}

function cleanMatch(raw: unknown, n: number) {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const home = cleanText(r.home, `Home team in match ${n}`, 40);
  const away = cleanText(r.away, `Away team in match ${n}`, 40);
  if (home.toLowerCase() === away.toLowerCase()) throw new HttpError(400, `Match ${n} has the same team twice`);
  const k = typeof r.kickoff === "string" ? Date.parse(r.kickoff) : NaN;
  if (isNaN(k)) throw new HttpError(400, `Match ${n} needs a kick-off date and time`);
  return { home, away, kickoff: new Date(k).toISOString() };
}

async function create(env: PredEnv, req: Request) {
  const b = await body(req);
  const name = cleanText(b.name, "Name", 60);
  const about = typeof b.about === "string" ? b.about.trim().slice(0, 400) : "";
  const exact = Number(b.exactPoints ?? 3), result = Number(b.resultPoints ?? 1);
  if (![exact, result].every((x) => Number.isInteger(x) && x >= 0 && x <= 10) || exact < result) throw new HttpError(400, "Points must be 0 to 10, with an exact score worth at least a right result");
  if (!Array.isArray(b.matches) || b.matches.length > MAX_MATCHES) throw new HttpError(400, `Add up to ${MAX_MATCHES} matches`);
  const matches = b.matches.map((m, i) => cleanMatch(m, i + 1));
  const retention = parseRetention(b.retentionDays, KEEP_DAYS);
  if (!retention) throw new HttpError(400, "Leagues can be kept for 30 days, 3 months, 6 months or 10 months");
  const comp = typeof b.comp === "string" && b.comp ? b.comp : null;
  if (comp && !COMPETITIONS[comp]) throw new HttpError(400, "That competition isn't available");
  if (comp && !env.FD_TOKEN) throw new HttpError(503, "Automatic fixtures aren't switched on yet. Add your fixtures by hand for now.");
  const id = uid(), created = now(), adminToken = newToken(), adminHash = await hashToken(adminToken);
  const expires = new Date(expiryFor(Date.parse(created), retention)).toISOString();
  const db = env.PRED;
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference("PL");
    try {
      await db.batch([
        db.prepare("INSERT INTO pred_leagues (id, reference, name, about, exact_points, result_points, comp, admin_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, reference, name, about, exact, result, comp, adminHash, created, expires),
        ...inserts(db, "INSERT INTO pred_matches (id, league_id, home, away, kickoff)", 5, matches.map((m) => [uid(), id, m.home, m.away, m.kickoff])),
      ]);
      // Fill the fixtures now so the organiser sees them straight away. A feed problem never stops the league being made.
      if (comp) {
        try { await primeLeague(env, id, comp); } catch (e) { console.error("prime", e); }
      }
      return json({ reference, adminToken }, 201);
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  throw new HttpError(500, "Couldn't create a unique reference");
}

const byRef = async (env: PredEnv, ref: string) => live(await env.PRED.prepare(`SELECT ${COLS} FROM pred_leagues WHERE reference = ?`).bind(ref).first<LeagueRow>());
const byAdmin = async (env: PredEnv, token: string) =>
  live(await env.PRED.prepare(`SELECT ${COLS} FROM pred_leagues WHERE admin_hash = ?`).bind(await hashToken(token)).first<LeagueRow>(), "This organiser link isn't valid");
async function byMe(env: PredEnv, token: string) {
  const p = await env.PRED.prepare("SELECT id, league_id FROM pred_players WHERE edit_hash = ?").bind(await hashToken(token)).first<{ id: string; league_id: string }>();
  if (!p) throw new HttpError(404, "This link isn't valid any more. You may have been removed from the league.");
  return { l: live(await env.PRED.prepare(`SELECT ${COLS} FROM pred_leagues WHERE id = ?`).bind(p.league_id).first<LeagueRow>()), playerId: p.id };
}

const notEnded = (l: LeagueRow) => {
  if (l.ended_at) throw new HttpError(409, "This league has ended. The final table is still here to look at.");
};

async function join(env: PredEnv, l: LeagueRow, req: Request) {
  notEnded(l);
  const b = await body(req);
  const name = cleanText(b.name, "Your name", 40);
  const n = await env.PRED.prepare("SELECT COUNT(*) AS n FROM pred_players WHERE league_id = ?").bind(l.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_PLAYERS) throw new HttpError(409, `This league is full (${MAX_PLAYERS} players)`);
  const id = uid(), token = newToken();
  try {
    await env.PRED.prepare("INSERT INTO pred_players (id, league_id, name, edit_hash, created_at) VALUES (?, ?, ?, ?, ?)").bind(id, l.id, name, await hashToken(token), now()).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, `${name} is already in this league. Add a surname or initial.`);
    throw e;
  }
  const v = (await (await view(env, l, "me", id)).json()) as Record<string, unknown>;
  return json({ token, ...v }, 201);
}

async function savePicks(env: PredEnv, l: LeagueRow, playerId: string, req: Request) {
  notEnded(l);
  const b = await body(req);
  if (!Array.isArray(b.picks)) throw new HttpError(400, "Picks must be a list");
  const ms = await env.PRED.prepare("SELECT id, home, away, kickoff, home_goals, away_goals FROM pred_matches WHERE league_id = ?").bind(l.id).all<MatchRow>();
  const byId = new Map(ms.results.map((m) => [m.id, m]));
  const t = now();
  const rows: unknown[][] = [], clear: string[] = [];
  let late = 0;
  for (const raw of b.picks) {
    const p = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const m = typeof p.matchId === "string" ? byId.get(p.matchId) : undefined;
    if (!m) throw new HttpError(400, "One of those matches isn't in this league any more. Refresh and try again.");
    if (started(m)) { late++; continue; }
    if (p.home === null && p.away === null) { clear.push(m.id); continue; }
    if (!isGoals(p.home) || !isGoals(p.away)) throw new HttpError(400, `Enter a score for ${m.home} v ${m.away}`);
    rows.push([l.id, playerId, m.id, p.home, p.away, t]);
  }
  const stmts = inserts(env.PRED, "INSERT INTO pred_picks (league_id, player_id, match_id, home, away, updated_at)", 6, rows,
    "ON CONFLICT (player_id, match_id) DO UPDATE SET home = excluded.home, away = excluded.away, updated_at = excluded.updated_at");
  for (const part of chunks(clear)) stmts.push(env.PRED.prepare(`DELETE FROM pred_picks WHERE player_id = ? AND match_id IN (${part.map(() => "?").join(", ")})`).bind(playerId, ...part));
  if (stmts.length) await env.PRED.batch(stmts);
  const res = (await (await view(env, l, "me", playerId)).json()) as Record<string, unknown>;
  return json({ ...res, late });
}

async function removePlayer(env: PredEnv, l: LeagueRow, playerId: string) {
  const r = await env.PRED.batch([
    env.PRED.prepare("DELETE FROM pred_picks WHERE player_id = ? AND league_id = ?").bind(playerId, l.id),
    env.PRED.prepare("DELETE FROM pred_players WHERE id = ? AND league_id = ?").bind(playerId, l.id),
  ]);
  if (r[1].meta.changes !== 1) throw new HttpError(404, "That player isn't in this league");
}

async function admin(env: PredEnv, req: Request, token: string, sub?: string, id?: string) {
  const m = req.method;
  const l = await byAdmin(env, token);
  const db = env.PRED;
  if (!sub && m === "GET") return view(env, l, "admin");
  if (sub === "end" && m === "POST") {
    // { ended: false } reopens it. Results can still be corrected while it is ended.
    const b = await body(req);
    const endedAt = b.ended === false ? null : now();
    await db.prepare("UPDATE pred_leagues SET ended_at = ? WHERE id = ?").bind(endedAt, l.id).run();
    return view(env, { ...l, ended_at: endedAt }, "admin");
  }
  if (sub === "matches" && !id && m === "POST") {
    notEnded(l);
    const b = await body(req);
    const list = Array.isArray(b.matches) ? b.matches : [b];
    const n = await db.prepare("SELECT COUNT(*) AS n FROM pred_matches WHERE league_id = ?").bind(l.id).first<{ n: number }>();
    if ((n?.n ?? 0) + list.length > MAX_MATCHES) throw new HttpError(409, `A league holds up to ${MAX_MATCHES} matches`);
    const ms = list.map((x, i) => cleanMatch(x, i + 1));
    await db.batch(inserts(db, "INSERT INTO pred_matches (id, league_id, home, away, kickoff)", 5, ms.map((x) => [uid(), l.id, x.home, x.away, x.kickoff])));
    return view(env, l, "admin");
  }
  if (sub === "matches" && id && m === "PUT") {
    const b = await body(req);
    const clear = b.homeGoals === null && b.awayGoals === null;
    if (!clear && (!isGoals(b.homeGoals) || !isGoals(b.awayGoals))) throw new HttpError(400, "Enter both scores, 0 to 99");
    const sets: string[] = ["home_goals = ?", "away_goals = ?"];
    const vals: unknown[] = [clear ? null : b.homeGoals, clear ? null : b.awayGoals];
    if (typeof b.kickoff === "string") {
      const k = Date.parse(b.kickoff);
      if (isNaN(k)) throw new HttpError(400, "That kick-off time isn't valid");
      sets.push("kickoff = ?");
      vals.push(new Date(k).toISOString());
    }
    const r = await db.prepare(`UPDATE pred_matches SET ${sets.join(", ")} WHERE id = ? AND league_id = ?`).bind(...vals, id, l.id).run();
    if (r.meta.changes !== 1) throw new HttpError(404, "That match isn't in this league");
    return view(env, l, "admin");
  }
  if (sub === "matches" && id && m === "DELETE") {
    const r = await db.batch([
      db.prepare("DELETE FROM pred_picks WHERE match_id = ? AND league_id = ?").bind(id, l.id),
      db.prepare("DELETE FROM pred_matches WHERE id = ? AND league_id = ?").bind(id, l.id),
    ]);
    if (r[1].meta.changes !== 1) throw new HttpError(404, "That match isn't in this league");
    return view(env, l, "admin");
  }
  if (sub === "players" && id && m === "DELETE") { await removePlayer(env, l, id); return view(env, l, "admin"); }
  if (sub === "extend" && m === "POST") {
    const r = extend(Date.parse(l.created_at), Date.parse(l.expires_at), l.extended === 1, MAX_KEEP);
    if (!r.ok) throw new HttpError(409, r.reason);
    const expiresAt = new Date(r.expiresMs).toISOString();
    await db.prepare("UPDATE pred_leagues SET expires_at = ?, extended = 1 WHERE id = ?").bind(expiresAt, l.id).run();
    return json({ expiresAt });
  }
  throw new HttpError(404, "Not found");
}

/** path is everything after /api/pred */
export async function handlePred(req: Request, env: PredEnv, path: string[]): Promise<Response> {
  const [kind, key, sub, id] = path;
  const m = req.method;
  if (kind === "leagues" && !key) {
    if (m === "POST") return create(env, req);
    throw new HttpError(405, "Method not allowed");
  }
  if (kind === "leagues") {
    const ref = decodeURIComponent(key).toUpperCase();
    if (!REF_RE.test(ref)) throw new HttpError(404, "Prediction league not found");
    const l = await byRef(env, ref);
    if (!sub && m === "GET") return view(env, l, "public");
    if (sub === "players" && m === "POST") return join(env, l, req);
  }
  if (kind === "me") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    const { l, playerId } = await byMe(env, token);
    if (!sub && m === "GET") return view(env, l, "me", playerId);
    if (sub === "picks" && m === "PUT") return savePicks(env, l, playerId, req);
    if (!sub && m === "DELETE") { await removePlayer(env, l, playerId); return json({ ok: true }); }
  }
  if (kind === "admin") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    return admin(env, req, token, sub, id);
  }
  throw new HttpError(404, "Not found");
}

export async function purgePred(env: PredEnv): Promise<number> {
  const t = now(), db = env.PRED, old = "SELECT id FROM pred_leagues WHERE expires_at < ?";
  const r = await db.batch([
    db.prepare(`DELETE FROM pred_picks WHERE league_id IN (${old})`).bind(t),
    db.prepare(`DELETE FROM pred_players WHERE league_id IN (${old})`).bind(t),
    db.prepare(`DELETE FROM pred_matches WHERE league_id IN (${old})`).bind(t),
    db.prepare("DELETE FROM pred_leagues WHERE expires_at < ?").bind(t),
  ]);
  return r[3].meta.changes;
}
