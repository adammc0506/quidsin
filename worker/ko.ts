// Tab & Tally Knockout API (/api/ko/...), in the shared "scores" database.
// A single-elimination bracket. The organiser taps the winner of each match; winners move on by themselves.

import { build, bracketSize, rounds, setWinner, type M } from "./bracket";
import { HttpError, body, cleanText, hashToken, inserts, json, newReference, newToken, now, randomInt, refPattern, uid } from "./http";
import { expiryFor, extend, isExpired, parseRetention } from "./retention";

export interface KoEnv {
  KO: D1Database;
}

const REF_RE = refPattern("KO");
const TOKEN_RE = /^[0-9a-z]{32}$/;
const MAX = 128;

type CupRow = { id: string; reference: string; name: string; about: string; size: number; created_at: string; expires_at: string; extended: number };
const COLS = "id, reference, name, about, size, created_at, expires_at, extended";
type MatchRow = { id: string; round: number; slot: number; a_id: string | null; b_id: string | null; a_score: number | null; b_score: number | null; winner_id: string | null };

function live(c: CupRow | null, missing = "Knockout not found"): CupRow {
  if (!c) throw new HttpError(404, missing);
  if (isExpired(Date.parse(c.expires_at), Date.now())) throw new HttpError(410, "This knockout has expired and been deleted");
  return c;
}

async function view(env: KoEnv, c: CupRow, admin: boolean) {
  const [es, ms] = await env.KO.batch([
    env.KO.prepare("SELECT id, name, seed FROM ko_entrants WHERE cup_id = ? ORDER BY seed").bind(c.id),
    env.KO.prepare("SELECT id, round, slot, a_id, b_id, a_score, b_score, winner_id FROM ko_matches WHERE cup_id = ? ORDER BY round, slot").bind(c.id),
  ]);
  const matches = (ms.results as MatchRow[]).map((m) => ({ id: m.id, round: m.round, slot: m.slot, a: m.a_id, b: m.b_id, aScore: m.a_score, bScore: m.b_score, winner: m.winner_id }));
  const out: Record<string, unknown> = {
    reference: c.reference, name: c.name, about: c.about, size: c.size, rounds: rounds(c.size), expiresAt: c.expires_at,
    entrants: es.results, matches,
    champion: matches.find((m) => m.round === rounds(c.size))?.winner ?? null,
  };
  if (admin) out.canExtend = extend(Date.parse(c.created_at), Date.parse(c.expires_at), c.extended === 1).ok;
  return json(out);
}

function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

async function create(env: KoEnv, req: Request) {
  const b = await body(req);
  const name = cleanText(b.name, "Name", 60);
  const about = typeof b.about === "string" ? b.about.trim().slice(0, 300) : "";
  if (!Array.isArray(b.entrants) || b.entrants.length < 2 || b.entrants.length > MAX) throw new HttpError(400, `Add between 2 and ${MAX} players or teams`);
  let names = b.entrants.map((x, i) => cleanText(x, `Player ${i + 1}`, 40));
  if (new Set(names.map((x) => x.toLowerCase())).size !== names.length) throw new HttpError(400, "Each player or team needs a different name");
  if (b.shuffle !== false) names = shuffle(names);
  const retention = parseRetention(b.retentionDays);
  if (!retention) throw new HttpError(400, "Knockouts can be kept for 30 or 90 days");
  const ids = names.map(() => uid());
  const plan = build(ids);
  const id = uid(), created = now(), adminToken = newToken(), adminHash = await hashToken(adminToken);
  const expires = new Date(expiryFor(Date.parse(created), retention)).toISOString();
  const db = env.KO;
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference("KO");
    try {
      await db.batch([
        db.prepare("INSERT INTO ko_cups (id, reference, name, about, size, admin_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, reference, name, about, bracketSize(names.length), adminHash, created, expires),
        ...inserts(db, "INSERT INTO ko_entrants (id, cup_id, name, seed)", 4, names.map((n, i) => [ids[i], id, n, i + 1])),
        ...inserts(db, "INSERT INTO ko_matches (id, cup_id, round, slot, a_id, b_id, winner_id)", 7, plan.map((m) => [uid(), id, m.round, m.slot, m.a, m.b, m.winner])),
      ]);
      return json({ reference, adminToken }, 201);
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  throw new HttpError(500, "Couldn't create a unique reference");
}

const byAdmin = async (env: KoEnv, token: string) =>
  live(await env.KO.prepare(`SELECT ${COLS} FROM ko_cups WHERE admin_hash = ?`).bind(await hashToken(token)).first<CupRow>(), "This organiser link isn't valid");

const score = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 999 ? (v as number) : NaN);

async function result(env: KoEnv, c: CupRow, matchId: string, req: Request) {
  const b = await body(req);
  const rows = (await env.KO.prepare("SELECT id, round, slot, a_id, b_id, a_score, b_score, winner_id FROM ko_matches WHERE cup_id = ?").bind(c.id).all<MatchRow>()).results;
  const row = rows.find((r) => r.id === matchId);
  if (!row) throw new HttpError(404, "That match isn't in this knockout");
  if (!row.a_id || !row.b_id) throw new HttpError(409, "Both sides need to be known first");
  const winner = b.winner === null ? null : typeof b.winner === "string" ? b.winner : undefined;
  if (winner === undefined) throw new HttpError(400, "Choose a winner");
  const aScore = score(b.aScore), bScore = score(b.bScore);
  if (Number.isNaN(aScore) || Number.isNaN(bScore)) throw new HttpError(400, "Scores must be whole numbers");
  const ms: (M & { id: string })[] = rows.map((r) => ({ id: r.id, round: r.round, slot: r.slot, a: r.a_id, b: r.b_id, winner: r.winner_id, aScore: r.a_score, bScore: r.b_score }));
  let changed: M[];
  try {
    changed = setWinner(ms, row.round, row.slot, winner, winner ? aScore : null, winner ? bScore : null);
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  await env.KO.batch((changed as (M & { id: string })[]).map((m) =>
    env.KO.prepare("UPDATE ko_matches SET a_id = ?, b_id = ?, a_score = ?, b_score = ?, winner_id = ? WHERE id = ? AND cup_id = ?").bind(m.a, m.b, m.aScore, m.bScore, m.winner, m.id, c.id)));
  return view(env, c, true);
}

/** path is everything after /api/ko */
export async function handleKo(req: Request, env: KoEnv, path: string[]): Promise<Response> {
  const [kind, key, sub, id] = path;
  const m = req.method;
  if (kind === "cups" && !key) {
    if (m === "POST") return create(env, req);
    throw new HttpError(405, "Method not allowed");
  }
  if (kind === "cups") {
    const ref = decodeURIComponent(key).toUpperCase();
    if (!REF_RE.test(ref)) throw new HttpError(404, "Knockout not found");
    if (!sub && m === "GET") return view(env, live(await env.KO.prepare(`SELECT ${COLS} FROM ko_cups WHERE reference = ?`).bind(ref).first<CupRow>()), false);
  }
  if (kind === "admin") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    const c = await byAdmin(env, token);
    if (!sub && m === "GET") return view(env, c, true);
    if (sub === "matches" && id && m === "POST") return result(env, c, id, req);
    if (sub === "entrants" && id && m === "PUT") {
      const b = await body(req);
      const name = cleanText(b.name, "Name", 40);
      try {
        const r = await env.KO.prepare("UPDATE ko_entrants SET name = ? WHERE id = ? AND cup_id = ?").bind(name, id, c.id).run();
        if (r.meta.changes !== 1) throw new HttpError(404, "That player isn't in this knockout");
      } catch (e) {
        if (String(e).includes("UNIQUE")) throw new HttpError(409, "Someone already has that name");
        throw e;
      }
      return view(env, c, true);
    }
    if (sub === "extend" && m === "POST") {
      const r = extend(Date.parse(c.created_at), Date.parse(c.expires_at), c.extended === 1);
      if (!r.ok) throw new HttpError(409, r.reason);
      const expiresAt = new Date(r.expiresMs).toISOString();
      await env.KO.prepare("UPDATE ko_cups SET expires_at = ?, extended = 1 WHERE id = ?").bind(expiresAt, c.id).run();
      return json({ expiresAt });
    }
  }
  throw new HttpError(404, "Not found");
}

export async function purgeKo(env: KoEnv): Promise<number> {
  const t = now(), db = env.KO, old = "SELECT id FROM ko_cups WHERE expires_at < ?";
  const r = await db.batch([
    db.prepare(`DELETE FROM ko_matches WHERE cup_id IN (${old})`).bind(t),
    db.prepare(`DELETE FROM ko_entrants WHERE cup_id IN (${old})`).bind(t),
    db.prepare("DELETE FROM ko_cups WHERE expires_at < ?").bind(t),
  ]);
  return r[2].meta.changes;
}
