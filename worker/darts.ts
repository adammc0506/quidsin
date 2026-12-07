// Tab & Tally Darts API (/api/darts/...), in the shared "scores" database.
// The scorer's private link enters each visit; the shared DT- code lets everyone watch.

import { checkoutRoute, judge, replay, validVisit, type Rules } from "./darts.logic";
import { HttpError, body, cleanText, hashToken, inserts, json, newReference, newToken, now, refPattern, uid } from "./http";
import { expiryFor, extend, isExpired, parseRetention } from "./retention";

export interface DartsEnv {
  DARTS: D1Database;
}

const REF_RE = refPattern("DT");
const TOKEN_RE = /^[0-9a-z]{32}$/;
const MAX_VISITS = 3000;

type GameRow = { id: string; reference: string; name: string; start: number; double_out: number; legs_to_win: number; match_no: number; created_at: string; expires_at: string; extended: number };
const COLS = "id, reference, name, start, double_out, legs_to_win, match_no, created_at, expires_at, extended";
type VisitRow = { id: string; player_id: string; score: number; darts: number; bust: number };

function live(g: GameRow | null, missing = "Darts match not found"): GameRow {
  if (!g) throw new HttpError(404, missing);
  if (isExpired(Date.parse(g.expires_at), Date.now())) throw new HttpError(410, "This darts match has expired and been deleted");
  return g;
}

const rulesOf = (g: GameRow): Rules => ({ start: g.start, doubleOut: g.double_out === 1, legsToWin: g.legs_to_win });

async function state(env: DartsEnv, g: GameRow) {
  const [ps, vs] = await env.DARTS.batch([
    env.DARTS.prepare("SELECT id, name FROM darts_players WHERE game_id = ? ORDER BY position").bind(g.id),
    env.DARTS.prepare("SELECT id, player_id, score, darts, bust FROM darts_visits WHERE game_id = ? AND match_no = ? ORDER BY created_at, rowid").bind(g.id, g.match_no),
  ]);
  const players = ps.results as { id: string; name: string }[];
  const visits = vs.results as VisitRow[];
  const r = replay(rulesOf(g), players.map((p) => p.id), visits.map((v) => ({ playerId: v.player_id, score: v.score, darts: v.darts, bust: v.bust === 1 })));
  return { players, visits, r };
}

async function view(env: DartsEnv, g: GameRow, admin: boolean) {
  const { players, visits, r } = await state(env, g);
  const out: Record<string, unknown> = {
    reference: g.reference, name: g.name, start: g.start, doubleOut: g.double_out === 1, legsToWin: g.legs_to_win, expiresAt: g.expires_at,
    leg: r.leg, toThrow: r.toThrow, winner: r.winner, legsPlayed: r.legsPlayed,
    players: players.map((p, i) => {
      const s = r.stats[i];
      return { ...p, ...s, checkout: r.winner ? null : checkoutRoute(s.remaining, g.double_out === 1) };
    }),
    recent: visits.slice(-12).reverse().map((v) => ({ id: v.id, playerId: v.player_id, score: v.score, bust: v.bust === 1, darts: v.darts })),
    visits: visits.length,
  };
  if (admin) out.canExtend = extend(Date.parse(g.created_at), Date.parse(g.expires_at), g.extended === 1).ok;
  return json(out);
}

async function create(env: DartsEnv, req: Request) {
  const b = await body(req);
  const name = cleanText(b.name || "Darts", "Name", 60);
  const start = Number(b.start);
  if (![301, 501, 701].includes(start)) throw new HttpError(400, "Choose 301, 501 or 701");
  const legs = Number(b.legsToWin ?? 1);
  if (!Number.isInteger(legs) || legs < 1 || legs > 21) throw new HttpError(400, "First to between 1 and 21 legs");
  if (!Array.isArray(b.players) || b.players.length < 1 || b.players.length > 8) throw new HttpError(400, "Add 1 to 8 players or teams");
  const names = b.players.map((p, i) => cleanText(p, `Player ${i + 1}`, 30));
  const retention = parseRetention(b.retentionDays);
  if (!retention) throw new HttpError(400, "Matches can be kept for 30 or 90 days");
  const id = uid(), created = now(), adminToken = newToken(), adminHash = await hashToken(adminToken);
  const expires = new Date(expiryFor(Date.parse(created), retention)).toISOString();
  const db = env.DARTS;
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference("DT");
    try {
      await db.batch([
        db.prepare("INSERT INTO darts_games (id, reference, name, start, double_out, legs_to_win, admin_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, reference, name, start, b.doubleOut === false ? 0 : 1, legs, adminHash, created, expires),
        ...inserts(db, "INSERT INTO darts_players (id, game_id, name, position)", 4, names.map((n, i) => [uid(), id, n, i])),
      ]);
      return json({ reference, adminToken }, 201);
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  throw new HttpError(500, "Couldn't create a unique reference");
}

async function addVisit(env: DartsEnv, g: GameRow, req: Request) {
  const b = await body(req);
  const score = Number(b.score);
  if (!validVisit(score)) throw new HttpError(400, score > 180 ? "The most you can score is 180" : `${b.score} can't be scored with three darts`);
  const { r, visits } = await state(env, g);
  if (r.winner) throw new HttpError(409, "This match is over. Start a rematch to play again.");
  if (visits.length >= MAX_VISITS) throw new HttpError(409, "This match is full. Start a rematch.");
  // Guards against two phones scoring at once: the visit must be for the player whose turn it is.
  if (typeof b.playerId === "string" && b.playerId !== r.toThrow) throw new HttpError(409, "Someone else has just scored. Check the board and try again.");
  const me = r.stats.find((s) => s.id === r.toThrow)!;
  const outcome = judge(me.remaining, score, g.double_out === 1);
  const darts = outcome === "out" ? Number(b.darts ?? 3) : 3;
  if (![1, 2, 3].includes(darts)) throw new HttpError(400, "Darts used must be 1, 2 or 3");
  await env.DARTS.prepare("INSERT INTO darts_visits (id, game_id, match_no, player_id, score, darts, bust, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .bind(uid(), g.id, g.match_no, r.toThrow, score, darts, outcome === "bust" ? 1 : 0, now()).run();
  const res = (await (await view(env, g, true)).json()) as Record<string, unknown>;
  return json({ ...res, outcome });
}

/** path is everything after /api/darts */
export async function handleDarts(req: Request, env: DartsEnv, path: string[]): Promise<Response> {
  const [kind, key, sub, act] = path;
  const m = req.method;
  if (kind === "games" && !key) {
    if (m === "POST") return create(env, req);
    throw new HttpError(405, "Method not allowed");
  }
  if (kind === "games") {
    const ref = decodeURIComponent(key).toUpperCase();
    if (!REF_RE.test(ref)) throw new HttpError(404, "Darts match not found");
    if (!sub && m === "GET") return view(env, live(await env.DARTS.prepare(`SELECT ${COLS} FROM darts_games WHERE reference = ?`).bind(ref).first<GameRow>()), false);
  }
  if (kind === "admin") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    const g = live(await env.DARTS.prepare(`SELECT ${COLS} FROM darts_games WHERE admin_hash = ?`).bind(await hashToken(token)).first<GameRow>(), "This scorer link isn't valid");
    if (!sub && m === "GET") return view(env, g, true);
    if (sub === "visits" && !act && m === "POST") return addVisit(env, g, req);
    if (sub === "visits" && act === "last" && m === "DELETE") {
      await env.DARTS.prepare("DELETE FROM darts_visits WHERE id = (SELECT id FROM darts_visits WHERE game_id = ? AND match_no = ? ORDER BY created_at DESC, rowid DESC LIMIT 1)")
        .bind(g.id, g.match_no).run();
      return view(env, g, true);
    }
    if (sub === "rematch" && m === "POST") {
      // Old visits stay for the record until the match expires; the new match starts clean.
      await env.DARTS.prepare("UPDATE darts_games SET match_no = match_no + 1 WHERE id = ?").bind(g.id).run();
      return view(env, { ...g, match_no: g.match_no + 1 }, true);
    }
    if (sub === "extend" && m === "POST") {
      const r = extend(Date.parse(g.created_at), Date.parse(g.expires_at), g.extended === 1);
      if (!r.ok) throw new HttpError(409, r.reason);
      const expiresAt = new Date(r.expiresMs).toISOString();
      await env.DARTS.prepare("UPDATE darts_games SET expires_at = ?, extended = 1 WHERE id = ?").bind(expiresAt, g.id).run();
      return json({ expiresAt });
    }
  }
  throw new HttpError(404, "Not found");
}

export async function purgeDarts(env: DartsEnv): Promise<number> {
  const t = now(), db = env.DARTS, old = "SELECT id FROM darts_games WHERE expires_at < ?";
  const r = await db.batch([
    db.prepare(`DELETE FROM darts_visits WHERE game_id IN (${old})`).bind(t),
    db.prepare(`DELETE FROM darts_players WHERE game_id IN (${old})`).bind(t),
    db.prepare("DELETE FROM darts_games WHERE expires_at < ?").bind(t),
  ]);
  return r[2].meta.changes;
}
