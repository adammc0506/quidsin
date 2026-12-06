// Tab & Tally Secret Santa API (/api/santa/...), on its own D1 database.
//
// Privacy model:
//  - The draw is made once, on the server, when the organiser creates it.
//  - The shared reference (SS-XXXX-XXXX) only lists names and whether each has been opened.
//  - Each person claims their name once and gets a private key; only that key reveals who they buy for.
//  - The organiser gets a separate key that can free a name tapped by mistake, add, remove or rename people,
//    or redo the draw. It shows who got who only if the organiser chose that at creation (the group page says so).
//  - Keys are stored as SHA-256 hashes.

import { drawWithExclusions } from "./draw";
import { HttpError, body, cleanText, hashToken, json, newReference, newToken, now, refPattern, uid } from "./http";
import { expiryFor, extend, isExpired, parseRetention } from "./retention";

export interface SantaEnv {
  SANTA: D1Database;
}

const REF_RE = refPattern("SS");
const TOKEN_RE = /^[0-9a-z]{32}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PEOPLE = 50;
const MAX_BUDGET = 100_000; // £1,000
const MAX_WISHLIST = 1000;

type DrawRow = {
  id: string;
  reference: string;
  name: string;
  budget_pence: number | null;
  exchange_date: string | null;
  created_at: string;
  expires_at: string;
  extended: number;
  wishlists: number;
  organiser_sees: number;
};
type PersonRow = { id: string; name: string; claimed: number };

const DRAW_COLS = "id, reference, name, budget_pence, exchange_date, created_at, expires_at, extended, wishlists, organiser_sees";

function live(d: DrawRow | null, missing = "Draw not found"): DrawRow {
  if (!d) throw new HttpError(404, missing);
  if (isExpired(Date.parse(d.expires_at), Date.now())) throw new HttpError(410, "This draw has expired and been deleted");
  return d;
}

async function people(env: SantaEnv, drawId: string): Promise<PersonRow[]> {
  const r = await env.SANTA.prepare(
    "SELECT id, name, claim_hash IS NOT NULL AS claimed FROM santa_participants WHERE draw_id = ? ORDER BY position",
  )
    .bind(drawId)
    .all<PersonRow>();
  return r.results;
}

const canExtend = (d: DrawRow) => extend(Date.parse(d.created_at), Date.parse(d.expires_at), d.extended === 1).ok;

async function publicView(env: SantaEnv, d: DrawRow) {
  return {
    reference: d.reference,
    name: d.name,
    budgetPence: d.budget_pence,
    exchangeDate: d.exchange_date,
    expiresAt: d.expires_at,
    wishlists: d.wishlists === 1,
    organiserSees: d.organiser_sees === 1,
    people: (await people(env, d.id)).map((p) => ({ id: p.id, name: p.name, claimed: p.claimed === 1 })),
  };
}

// ---------- organiser creates the draw ----------

async function createDraw(env: SantaEnv, req: Request) {
  const b = await body(req);
  const name = cleanText(b.name, "Name", 60);
  if (!Array.isArray(b.members)) throw new HttpError(400, "members must be a list");
  const members = b.members.map((m, i) => cleanText(m, `Person ${i + 1}`, 40));
  if (members.length < 3 || members.length > MAX_PEOPLE)
    throw new HttpError(400, `A Secret Santa needs between 3 and ${MAX_PEOPLE} people`);
  if (new Set(members.map((m) => m.toLowerCase())).size !== members.length)
    throw new HttpError(400, "Each person needs a different name");

  let budget: number | null = null;
  if (b.budgetPence !== undefined && b.budgetPence !== null) {
    if (typeof b.budgetPence !== "number" || !Number.isInteger(b.budgetPence) || b.budgetPence < 1 || b.budgetPence > MAX_BUDGET)
      throw new HttpError(400, "Budget must be between 1p and £1,000");
    budget = b.budgetPence;
  }
  let date: string | null = null;
  if (b.exchangeDate !== undefined && b.exchangeDate !== null && b.exchangeDate !== "") {
    if (typeof b.exchangeDate !== "string" || !DATE_RE.test(b.exchangeDate) || isNaN(Date.parse(b.exchangeDate)))
      throw new HttpError(400, "Exchange date must be a date");
    date = b.exchangeDate;
  }
  if (b.wishlists !== undefined && typeof b.wishlists !== "boolean") throw new HttpError(400, "wishlists must be true or false");
  const wishlists = b.wishlists === false ? 0 : 1;
  if (b.organiserSees !== undefined && typeof b.organiserSees !== "boolean") throw new HttpError(400, "organiserSees must be true or false");
  const organiserSees = b.organiserSees === true ? 1 : 0;
  const retention = parseRetention(b.retentionDays);
  if (!retention) throw new HttpError(400, "Draws can be kept for 30 or 90 days");

  // Pairs who must not draw each other, as positions in the members list. Used for the draw only, never stored.
  const banned: [number, number][] = [];
  if (b.exclusions !== undefined && b.exclusions !== null) {
    if (!Array.isArray(b.exclusions) || b.exclusions.length > 100) throw new HttpError(400, "Too many pairs to keep apart");
    for (const x of b.exclusions) {
      const ok = Array.isArray(x) && x.length === 2 && x.every((v) => Number.isInteger(v) && v >= 0 && v < members.length) && x[0] !== x[1];
      if (!ok) throw new HttpError(400, "Each pair must be two different people in the list");
      banned.push([x[0], x[1]]);
    }
  }
  const ids = members.map(() => uid());
  const givesTo = drawWithExclusions(members.length, banned);
  if (!givesTo) throw new HttpError(400, "Those pairs leave no way to draw everyone. Remove one or two pairs and try again.");
  const adminToken = newToken();
  const adminHash = await hashToken(adminToken);
  const did = uid();
  const created = now();
  const expires = new Date(expiryFor(Date.parse(created), retention)).toISOString();

  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference("SS");
    try {
      await env.SANTA.batch([
        env.SANTA.prepare(
          "INSERT INTO santa_draws (id, reference, name, budget_pence, exchange_date, admin_hash, created_at, expires_at, wishlists, organiser_sees) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        ).bind(did, reference, name, budget, date, adminHash, created, expires, wishlists, organiserSees),
        ...members.map((m, i) =>
          env.SANTA.prepare(
            "INSERT INTO santa_participants (id, draw_id, name, position, gives_to) VALUES (?, ?, ?, ?, ?)",
          ).bind(ids[i], did, m, i, ids[givesTo[i]]),
        ),
      ]);
      return json({ reference, adminToken }, 201);
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  throw new HttpError(500, "Couldn't create a unique reference");
}

// ---------- everyone: view names, claim yours ----------

async function getDraw(env: SantaEnv, ref: string) {
  const d = live(await env.SANTA.prepare(`SELECT ${DRAW_COLS} FROM santa_draws WHERE reference = ?`).bind(ref).first<DrawRow>());
  return json(await publicView(env, d));
}

async function claim(env: SantaEnv, ref: string, req: Request) {
  const d = live(await env.SANTA.prepare(`SELECT ${DRAW_COLS} FROM santa_draws WHERE reference = ?`).bind(ref).first<DrawRow>());
  const b = await body(req);
  if (typeof b.personId !== "string") throw new HttpError(400, "Choose your name");
  const token = newToken();
  const r = await env.SANTA.prepare(
    "UPDATE santa_participants SET claim_hash = ?, claimed_at = ? WHERE id = ? AND draw_id = ? AND claim_hash IS NULL",
  )
    .bind(await hashToken(token), now(), b.personId, d.id)
    .run();
  if (r.meta.changes !== 1) {
    const exists = await env.SANTA.prepare("SELECT 1 FROM santa_participants WHERE id = ? AND draw_id = ?").bind(b.personId, d.id).first();
    if (!exists) throw new HttpError(404, "That name isn't in this draw");
    throw new HttpError(409, "That name has already been opened on another phone. Ask the organiser to free it if this is you.");
  }
  return json({ token }, 201);
}

// ---------- a person's private page ----------

async function personByToken(env: SantaEnv, token: string) {
  const p = await env.SANTA.prepare(
    "SELECT id, draw_id, name, gives_to, wishlist FROM santa_participants WHERE claim_hash = ?",
  )
    .bind(await hashToken(token))
    .first<{ id: string; draw_id: string; name: string; gives_to: string; wishlist: string }>();
  if (!p) throw new HttpError(404, "This private link isn't valid any more. Open the group link and choose your name again.");
  const d = live(await env.SANTA.prepare(`SELECT ${DRAW_COLS} FROM santa_draws WHERE id = ?`).bind(p.draw_id).first<DrawRow>());
  return { p, d };
}

async function getMe(env: SantaEnv, token: string) {
  const { p, d } = await personByToken(env, token);
  const to = await env.SANTA.prepare("SELECT name, wishlist FROM santa_participants WHERE id = ?")
    .bind(p.gives_to)
    .first<{ name: string; wishlist: string }>();
  const changed = await env.SANTA.prepare("UPDATE santa_participants SET match_changed = 0 WHERE id = ? AND match_changed = 1").bind(p.id).run();
  return json({
    draw: await publicView(env, d),
    matchChanged: changed.meta.changes === 1,
    me: { id: p.id, name: p.name, wishlist: p.wishlist },
    recipient: { name: to?.name ?? "", wishlist: d.wishlists === 1 ? (to?.wishlist ?? "") : "" },
  });
}

async function setWishlist(env: SantaEnv, token: string, req: Request) {
  const { p, d } = await personByToken(env, token);
  if (d.wishlists !== 1) throw new HttpError(403, "Wishlists are switched off for this draw");
  const b = await body(req);
  if (typeof b.wishlist !== "string") throw new HttpError(400, "Wishlist must be text");
  const w = b.wishlist.replace(/\r\n/g, "\n").trim();
  if (w.length > MAX_WISHLIST) throw new HttpError(400, `Wishlist is too long (max ${MAX_WISHLIST} characters)`);
  await env.SANTA.prepare("UPDATE santa_participants SET wishlist = ? WHERE id = ?").bind(w, p.id).run();
  return json({ wishlist: w });
}

// ---------- organiser page ----------

async function drawByAdmin(env: SantaEnv, token: string) {
  return live(
    await env.SANTA.prepare(`SELECT ${DRAW_COLS} FROM santa_draws WHERE admin_hash = ?`).bind(await hashToken(token)).first<DrawRow>(),
    "This organiser link isn't valid",
  );
}

async function adminView(env: SantaEnv, d: DrawRow) {
  const out: Record<string, unknown> = { ...(await publicView(env, d)), canExtend: canExtend(d) };
  if (d.organiser_sees === 1) {
    const r = await env.SANTA.prepare(
      "SELECT g.name AS giver, r.name AS receiver FROM santa_participants g JOIN santa_participants r ON r.id = g.gives_to WHERE g.draw_id = ? ORDER BY g.position",
    ).bind(d.id).all<{ giver: string; receiver: string }>();
    out.pairs = r.results;
  }
  return json(out);
}

async function getAdmin(env: SantaEnv, token: string) {
  return adminView(env, await drawByAdmin(env, token));
}

// ---------- organiser edits ----------

type Link = { id: string; name: string; gives_to: string; claimed: number };
const links = async (env: SantaEnv, drawId: string) =>
  (await env.SANTA.prepare("SELECT id, name, gives_to, claim_hash IS NOT NULL AS claimed FROM santa_participants WHERE draw_id = ? ORDER BY position").bind(drawId).all<Link>()).results;

/** Saves new matches; anyone who had already opened theirs and now has a different person is flagged. */
async function saveMatches(env: SantaEnv, before: Link[], next: Map<string, string>) {
  const stmts = before
    .filter((p) => next.has(p.id) && next.get(p.id) !== p.gives_to)
    .map((p) => env.SANTA.prepare("UPDATE santa_participants SET gives_to = ?, match_changed = ? WHERE id = ?").bind(next.get(p.id)!, p.claimed ? 1 : 0, p.id));
  if (stmts.length) await env.SANTA.batch(stmts);
  return before.filter((p) => p.claimed && next.has(p.id) && next.get(p.id) !== p.gives_to).length;
}

const pick = <T>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

async function addPerson(env: SantaEnv, token: string, req: Request) {
  const d = await drawByAdmin(env, token);
  const name = cleanText((await body(req)).name, "Name", 40);
  const all = await links(env, d.id);
  if (all.length >= MAX_PEOPLE) throw new HttpError(409, `A Secret Santa holds up to ${MAX_PEOPLE} people`);
  if (all.some((p) => p.name.toLowerCase() === name.toLowerCase())) throw new HttpError(409, "Someone already has that name");
  // Slot the newcomer in after someone who hasn't opened theirs yet, so nobody who has looked gets a surprise change.
  const unopened = all.filter((p) => !p.claimed);
  const x = pick(unopened.length ? unopened : all);
  const id = uid();
  const pos = all.length;
  await env.SANTA.prepare("INSERT INTO santa_participants (id, draw_id, name, position, gives_to) VALUES (?, ?, ?, ?, ?)").bind(id, d.id, name, pos, x.gives_to).run();
  const told = await saveMatches(env, all, new Map([[x.id, id]]));
  return json({ ok: true, changedOpened: told });
}

async function removePerson(env: SantaEnv, token: string, id: string) {
  const d = await drawByAdmin(env, token);
  const all = await links(env, d.id);
  const p = all.find((x) => x.id === id);
  if (!p) throw new HttpError(404, "That name isn't in this draw");
  if (all.length <= 3) throw new HttpError(409, "A Secret Santa needs at least 3 people");
  const giver = all.find((x) => x.gives_to === id)!;
  // The person buying for them takes over their person. If that would make two people simply swap, redo the draw instead.
  if (giver.id === p.gives_to || all.find((x) => x.id === p.gives_to)!.gives_to === giver.id)
    throw new HttpError(409, "Removing them would leave two people buying for each other. Redo the whole draw instead.");
  await env.SANTA.prepare("DELETE FROM santa_participants WHERE id = ? AND draw_id = ?").bind(id, d.id).run();
  const told = await saveMatches(env, all, new Map([[giver.id, p.gives_to]]));
  return json({ ok: true, changedOpened: told });
}

async function renamePerson(env: SantaEnv, token: string, id: string, req: Request) {
  const d = await drawByAdmin(env, token);
  const name = cleanText((await body(req)).name, "Name", 40);
  try {
    const r = await env.SANTA.prepare("UPDATE santa_participants SET name = ? WHERE id = ? AND draw_id = ?").bind(name, id, d.id).run();
    if (r.meta.changes !== 1) throw new HttpError(404, "That name isn't in this draw");
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, "Someone already has that name");
    throw e;
  }
  return json({ ok: true });
}

async function redraw(env: SantaEnv, token: string, req: Request) {
  const d = await drawByAdmin(env, token);
  const b = await body(req);
  const all = await links(env, d.id);
  const index = new Map(all.map((p, i) => [p.id, i]));
  const banned: [number, number][] = [];
  if (b.exclusions !== undefined && b.exclusions !== null) {
    if (!Array.isArray(b.exclusions) || b.exclusions.length > 100) throw new HttpError(400, "Too many pairs to keep apart");
    for (const x of b.exclusions) {
      if (!Array.isArray(x) || x.length !== 2 || !index.has(x[0]) || !index.has(x[1]) || x[0] === x[1]) throw new HttpError(400, "Each pair must be two different people in the draw");
      banned.push([index.get(x[0])!, index.get(x[1])!]);
    }
  }
  const order = drawWithExclusions(all.length, banned);
  if (!order) throw new HttpError(400, "Those pairs leave no way to draw everyone. Remove one or two pairs and try again.");
  const told = await saveMatches(env, all, new Map(all.map((p, i) => [p.id, all[order[i]].id])));
  return json({ ok: true, changedOpened: told });
}

async function release(env: SantaEnv, token: string, req: Request) {
  const d = await drawByAdmin(env, token);
  const b = await body(req);
  if (typeof b.personId !== "string") throw new HttpError(400, "Choose a name to free");
  const r = await env.SANTA.prepare(
    "UPDATE santa_participants SET claim_hash = NULL, claimed_at = NULL WHERE id = ? AND draw_id = ?",
  )
    .bind(b.personId, d.id)
    .run();
  if (r.meta.changes !== 1) throw new HttpError(404, "That name isn't in this draw");
  return json({ ok: true });
}

async function extendDraw(env: SantaEnv, token: string) {
  const d = await drawByAdmin(env, token);
  const r = extend(Date.parse(d.created_at), Date.parse(d.expires_at), d.extended === 1);
  if (!r.ok) throw new HttpError(409, r.reason);
  const expiresAt = new Date(r.expiresMs).toISOString();
  await env.SANTA.prepare("UPDATE santa_draws SET expires_at = ?, extended = 1 WHERE id = ?").bind(expiresAt, d.id).run();
  return json({ expiresAt });
}

// ---------- routing and clean-up ----------

/** path is everything after /api/santa */
export async function handleSanta(req: Request, env: SantaEnv, path: string[]): Promise<Response> {
  const [kind, key, sub, id] = path;
  const m = req.method;
  if (kind === "draws" && !key) {
    if (m === "POST") return createDraw(env, req);
    throw new HttpError(405, "Method not allowed");
  }
  if (kind === "draws") {
    const ref = decodeURIComponent(key).toUpperCase();
    if (!REF_RE.test(ref)) throw new HttpError(404, "Draw not found");
    if (!sub && m === "GET") return getDraw(env, ref);
    if (sub === "claim" && m === "POST") return claim(env, ref, req);
  }
  if (kind === "me" || kind === "admin") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    if (kind === "me" && !sub && m === "GET") return getMe(env, token);
    if (kind === "me" && sub === "wishlist" && m === "PUT") return setWishlist(env, token, req);
    if (kind === "admin" && !sub && m === "GET") return getAdmin(env, token);
    if (kind === "admin" && sub === "release" && m === "POST") return release(env, token, req);
    if (kind === "admin" && sub === "extend" && m === "POST") return extendDraw(env, token);
    if (kind === "admin" && sub === "people" && !id && m === "POST") return addPerson(env, token, req);
    if (kind === "admin" && sub === "people" && id && m === "DELETE") return removePerson(env, token, id);
    if (kind === "admin" && sub === "people" && id && m === "PUT") return renamePerson(env, token, id, req);
    if (kind === "admin" && sub === "redraw" && m === "POST") return redraw(env, token, req);
  }
  throw new HttpError(404, "Not found");
}

export async function purgeSanta(env: SantaEnv): Promise<number> {
  const t = now();
  const r = await env.SANTA.batch([
    env.SANTA.prepare("DELETE FROM santa_participants WHERE draw_id IN (SELECT id FROM santa_draws WHERE expires_at < ?)").bind(t),
    env.SANTA.prepare("DELETE FROM santa_draws WHERE expires_at < ?").bind(t),
  ]);
  return r[1].meta.changes;
}
