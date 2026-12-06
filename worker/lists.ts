// Tab & Tally Lists API (/api/lists/...), in the shared "lists" database.
// One engine for three tools: Sign-up sheet (SU-), Find a date (FD-) and Gift list (GL-).
// A list has items; people answer them by name and get a private link to change their answers. No accounts, no money.

import { looksLikeAccountDetails } from "./guard";
import { HttpError, body, chunks, cleanText, hashToken, inserts, json, newReference, newToken, now, refPattern, uid } from "./http";
import { KINDS, MAX_ITEMS, MAX_PEOPLE, PREFIX, RuleError, cleanAnswers, cleanItem, cleanItems, type Kind } from "./listlogic";
import { expiryFor, extend, isExpired, parseRetention } from "./retention";

export interface ListsEnv {
  LISTS: D1Database;
}

const TOKEN_RE = /^[0-9a-z]{32}$/;
const REF_RES = KINDS.map((k) => refPattern(PREFIX[k]));
const NOUN: Record<Kind, string> = { signup: "sign-up sheet", dates: "date poll", gifts: "gift list" };

type ListRow = {
  id: string; reference: string; kind: Kind; title: string; about: string; options: string; chosen_item_id: string | null;
  created_at: string; expires_at: string; extended: number;
};
const COLS = "id, reference, kind, title, about, options, chosen_item_id, created_at, expires_at, extended";
type Options = { paid?: boolean; surprise?: boolean };
const opts = (l: ListRow): Options => { try { return JSON.parse(l.options) as Options; } catch { return {}; } };

/** Rule errors become 400s with the message intact. */
async function rules<T>(f: () => T | Promise<T>): Promise<T> {
  try { return await f(); } catch (e) { if (e instanceof RuleError) throw new HttpError(400, e.message); throw e; }
}

function live(l: ListRow | null, missing = "List not found"): ListRow {
  if (!l) throw new HttpError(404, missing);
  if (isExpired(Date.parse(l.expires_at), Date.now())) throw new HttpError(410, `This ${NOUN[l.kind]} has expired and been deleted`);
  return l;
}

function noBankDetails(...texts: string[]) {
  if (texts.some(looksLikeAccountDetails)) throw new HttpError(400, "Please don't put bank or card details here. Share those privately.");
}

type Role = "public" | "admin" | "me";

async function view(env: ListsEnv, l: ListRow, role: Role, meId?: string) {
  const db = env.LISTS;
  const [items, people, answers] = await db.batch([
    db.prepare("SELECT id, label, detail, capacity, day FROM lists_items WHERE list_id = ? ORDER BY position").bind(l.id),
    db.prepare("SELECT id, name, paid FROM lists_people WHERE list_id = ? ORDER BY created_at, rowid").bind(l.id),
    db.prepare("SELECT person_id AS personId, item_id AS itemId, value FROM lists_answers WHERE list_id = ? ORDER BY rowid").bind(l.id),
  ]);
  const o = opts(l);
  // A gift list owner doesn't see claims, so it stays a surprise.
  const hide = l.kind === "gifts" && role === "admin" && o.surprise !== false;
  const out: Record<string, unknown> = {
    reference: l.reference, kind: l.kind, title: l.title, about: l.about, options: o,
    chosenId: l.chosen_item_id, expiresAt: l.expires_at,
    items: items.results,
    people: hide ? [] : (people.results as { id: string; name: string; paid: number }[]).map((p) => ({ id: p.id, name: p.name, ...(role === "admin" && o.paid ? { paid: p.paid === 1 } : {}) })),
    answers: hide ? [] : answers.results,
    hidden: hide,
  };
  if (role === "admin") out.canExtend = extend(Date.parse(l.created_at), Date.parse(l.expires_at), l.extended === 1).ok;
  if (meId) out.meId = meId;
  return out;
}

async function byRef(env: ListsEnv, ref: string) {
  return live(await env.LISTS.prepare(`SELECT ${COLS} FROM lists_lists WHERE reference = ?`).bind(ref).first<ListRow>());
}
async function byAdmin(env: ListsEnv, token: string) {
  return live(await env.LISTS.prepare(`SELECT ${COLS} FROM lists_lists WHERE admin_hash = ?`).bind(await hashToken(token)).first<ListRow>(), "This organiser link isn't valid");
}
async function byMe(env: ListsEnv, token: string) {
  const p = await env.LISTS.prepare("SELECT id, list_id FROM lists_people WHERE edit_hash = ?").bind(await hashToken(token)).first<{ id: string; list_id: string }>();
  if (!p) throw new HttpError(404, "This link isn't valid any more. You may have been removed from the list.");
  const l = live(await env.LISTS.prepare(`SELECT ${COLS} FROM lists_lists WHERE id = ?`).bind(p.list_id).first<ListRow>());
  return { l, personId: p.id };
}

async function itemIds(env: ListsEnv, l: ListRow) {
  const r = await env.LISTS.prepare("SELECT id FROM lists_items WHERE list_id = ?").bind(l.id).all<{ id: string }>();
  return new Set(r.results.map((x) => x.id));
}

async function create(env: ListsEnv, req: Request) {
  const b = await body(req);
  const kind = b.kind as Kind;
  if (!KINDS.includes(kind)) throw new HttpError(400, "Unknown list type");
  const title = cleanText(b.title, "Title", 80);
  const about = typeof b.about === "string" ? b.about.trim().slice(0, 400) : "";
  const items = await rules(() => cleanItems(kind, b.items));
  noBankDetails(title, about, ...items.map((i) => i.detail));
  const retention = parseRetention(b.retentionDays);
  if (!retention) throw new HttpError(400, "Lists can be kept for 30 or 90 days");
  const o = (b.options && typeof b.options === "object" ? b.options : {}) as Record<string, unknown>;
  const options: Options = kind === "signup" ? { paid: o.paid === true } : kind === "gifts" ? { surprise: o.surprise !== false } : {};

  const id = uid();
  const created = now();
  const adminToken = newToken();
  const adminHash = await hashToken(adminToken);
  const expires = new Date(expiryFor(Date.parse(created), retention)).toISOString();
  const db = env.LISTS;
  for (let attempt = 0; attempt < 5; attempt++) {
    const reference = newReference(PREFIX[kind]);
    try {
      await db.batch([
        db.prepare("INSERT INTO lists_lists (id, reference, kind, title, about, options, admin_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
          .bind(id, reference, kind, title, about, JSON.stringify(options), adminHash, created, expires),
        ...inserts(db, "INSERT INTO lists_items (id, list_id, position, label, detail, capacity, day)", 7, items.map((it, i) => [uid(), id, i, it.label, it.detail, it.capacity, it.day])),
      ]);
      return json({ reference, adminToken }, 201);
    } catch (e) {
      if (!String(e).includes("UNIQUE")) throw e;
    }
  }
  throw new HttpError(500, "Couldn't create a unique reference");
}

/**
 * Brings one person's answers in line with `want`. Answers they keep aren't touched, so nobody loses their
 * place in a full slot by changing something else. A gift someone else has claimed is refused.
 */
async function setAnswers(env: ListsEnv, l: ListRow, personId: string, want: Map<string, number>) {
  const db = env.LISTS;
  const had = await db.prepare("SELECT item_id AS itemId, value FROM lists_answers WHERE person_id = ?").bind(personId).all<{ itemId: string; value: number }>();
  const old = new Map(had.results.map((a) => [a.itemId, a.value]));
  const t = now();
  const stmts: D1PreparedStatement[] = [];
  const gone = [...old.keys()].filter((id) => !want.has(id));
  for (const part of chunks(gone)) stmts.push(db.prepare(`DELETE FROM lists_answers WHERE person_id = ? AND item_id IN (${part.map(() => "?").join(", ")})`).bind(personId, ...part));
  for (const v of new Set(want.values())) {
    const ids = [...want].filter(([id, x]) => x === v && old.has(id) && old.get(id) !== v).map(([id]) => id);
    for (const part of chunks(ids)) stmts.push(db.prepare(`UPDATE lists_answers SET value = ? WHERE person_id = ? AND item_id IN (${part.map(() => "?").join(", ")})`).bind(v, personId, ...part));
  }
  const fresh = [...want].filter(([id]) => !old.has(id));
  stmts.push(...inserts(db, "INSERT INTO lists_answers (list_id, person_id, item_id, value, created_at)", 5, fresh.map(([id, v]) => [l.id, personId, id, v, t])));
  if (!stmts.length) return;
  try {
    await db.batch(stmts);
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, "Someone has just claimed that gift. Pick another.");
    throw e;
  }
}

async function addPerson(env: ListsEnv, l: ListRow, req: Request, byOrganiser: boolean) {
  const b = await body(req);
  const name = cleanText(b.name, "Your name", 40);
  const want = await rules(async () => cleanAnswers(l.kind, await itemIds(env, l), b.answers ?? []));
  if (l.kind !== "dates" && want.size === 0) throw new HttpError(400, l.kind === "gifts" ? "Pick a gift to claim" : "Pick at least one slot");
  const db = env.LISTS;
  const n = await db.prepare("SELECT COUNT(*) AS n FROM lists_people WHERE list_id = ?").bind(l.id).first<{ n: number }>();
  if ((n?.n ?? 0) >= MAX_PEOPLE) throw new HttpError(409, `This list is full (${MAX_PEOPLE} people)`);
  const id = uid();
  const token = byOrganiser ? null : newToken();
  try {
    await db.prepare("INSERT INTO lists_people (id, list_id, name, edit_hash, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(id, l.id, name, token ? await hashToken(token) : null, now()).run();
  } catch (e) {
    if (String(e).includes("UNIQUE")) throw new HttpError(409, `${name} is already on this list. Add a surname or initial.`);
    throw e;
  }
  try {
    await setAnswers(env, l, id, want);
  } catch (e) {
    await db.batch([
      db.prepare("DELETE FROM lists_answers WHERE person_id = ?").bind(id),
      db.prepare("DELETE FROM lists_people WHERE id = ?").bind(id),
    ]);
    throw e;
  }
  const v = await view(env, l, byOrganiser ? "admin" : "me", byOrganiser ? undefined : id);
  return json(token ? { token, ...v } : v, 201);
}

async function removePerson(env: ListsEnv, l: ListRow, personId: string) {
  const db = env.LISTS;
  const r = await db.batch([
    db.prepare("DELETE FROM lists_answers WHERE person_id = ? AND list_id = ?").bind(personId, l.id),
    db.prepare("DELETE FROM lists_people WHERE id = ? AND list_id = ?").bind(personId, l.id),
  ]);
  if (r[1].meta.changes !== 1) throw new HttpError(404, "That person isn't on this list");
}

async function addItem(env: ListsEnv, l: ListRow, req: Request) {
  const db = env.LISTS;
  const rows = await db.prepare("SELECT label, day, position FROM lists_items WHERE list_id = ? ORDER BY position").bind(l.id).all<{ label: string; day: string | null; position: number }>();
  if (rows.results.length >= MAX_ITEMS[l.kind]) throw new HttpError(409, `A list holds up to ${MAX_ITEMS[l.kind]}`);
  const it = await rules(async () => cleanItem(l.kind, await body(req), rows.results.length + 1));
  noBankDetails(it.label, it.detail);
  const key = (label: string, day: string | null) => `${day ?? ""} ${label.toLowerCase()}`;
  if (rows.results.some((r) => key(r.label, r.day) === key(it.label, it.day))) throw new HttpError(409, "That's already on the list");
  let position = (rows.results.at(-1)?.position ?? -1) + 1;
  if (l.kind === "dates") {
    // Keep dates in order: shift the later ones along.
    const after = rows.results.filter((r) => (r.day ?? "") + r.label > it.day! + it.label);
    if (after.length) {
      position = after[0].position;
      await db.prepare("UPDATE lists_items SET position = position + 1 WHERE list_id = ? AND position >= ?").bind(l.id, position).run();
    }
  }
  await db.prepare("INSERT INTO lists_items (id, list_id, position, label, detail, capacity, day) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(uid(), l.id, position, it.label, it.detail, it.capacity, it.day).run();
}

async function removeItem(env: ListsEnv, l: ListRow, itemId: string) {
  const db = env.LISTS;
  const r = await db.batch([
    db.prepare("DELETE FROM lists_answers WHERE item_id = ? AND list_id = ?").bind(itemId, l.id),
    db.prepare("UPDATE lists_lists SET chosen_item_id = NULL WHERE id = ? AND chosen_item_id = ?").bind(l.id, itemId),
    db.prepare("DELETE FROM lists_items WHERE id = ? AND list_id = ?").bind(itemId, l.id),
  ]);
  if (r[2].meta.changes !== 1) throw new HttpError(404, "That isn't on this list");
}

async function adminRoute(env: ListsEnv, req: Request, token: string, sub?: string, id?: string, act?: string) {
  const m = req.method;
  const l = await byAdmin(env, token);
  const db = env.LISTS;
  const again = async () => json(await view(env, (await byAdmin(env, token)), "admin"));
  if (!sub && m === "GET") return json(await view(env, l, "admin"));
  if (sub === "people" && !id && m === "POST") return addPerson(env, l, req, true);
  if (sub === "people" && id && !act && m === "DELETE") { await removePerson(env, l, id); return again(); }
  if (sub === "people" && id && act === "paid" && m === "POST") {
    if (l.kind !== "signup" || !opts(l).paid) throw new HttpError(400, "This list doesn't track payments");
    const b = await body(req);
    const r = await db.prepare("UPDATE lists_people SET paid = ? WHERE id = ? AND list_id = ?").bind(b.paid === true ? 1 : 0, id, l.id).run();
    if (r.meta.changes !== 1) throw new HttpError(404, "That person isn't on this list");
    return again();
  }
  if (sub === "people" && id && act === "answers" && m === "PUT") {
    const exists = await db.prepare("SELECT 1 FROM lists_people WHERE id = ? AND list_id = ?").bind(id, l.id).first();
    if (!exists) throw new HttpError(404, "That person isn't on this list");
    const b = await body(req);
    await setAnswers(env, l, id, await rules(async () => cleanAnswers(l.kind, await itemIds(env, l), b.answers)));
    return again();
  }
  if (sub === "items" && !id && m === "POST") { await addItem(env, l, req); return again(); }
  if (sub === "items" && id && m === "DELETE") { await removeItem(env, l, id); return again(); }
  if (sub === "choose" && m === "POST") {
    if (l.kind !== "dates") throw new HttpError(400, "Only date polls have a chosen date");
    const b = await body(req);
    const itemId = typeof b.itemId === "string" ? b.itemId : null;
    if (itemId && !(await itemIds(env, l)).has(itemId)) throw new HttpError(404, "That date isn't on this poll");
    await db.prepare("UPDATE lists_lists SET chosen_item_id = ? WHERE id = ?").bind(itemId, l.id).run();
    return again();
  }
  if (sub === "details" && m === "PUT") {
    const b = await body(req);
    const title = cleanText(b.title, "Title", 80);
    const about = typeof b.about === "string" ? b.about.trim().slice(0, 400) : "";
    noBankDetails(title, about);
    await db.prepare("UPDATE lists_lists SET title = ?, about = ? WHERE id = ?").bind(title, about, l.id).run();
    return again();
  }
  if (sub === "extend" && m === "POST") {
    const r = extend(Date.parse(l.created_at), Date.parse(l.expires_at), l.extended === 1);
    if (!r.ok) throw new HttpError(409, r.reason);
    const expiresAt = new Date(r.expiresMs).toISOString();
    await db.prepare("UPDATE lists_lists SET expires_at = ?, extended = 1 WHERE id = ?").bind(expiresAt, l.id).run();
    return json({ expiresAt });
  }
  throw new HttpError(404, "Not found");
}

/** path is everything after /api/lists */
export async function handleLists(req: Request, env: ListsEnv, path: string[]): Promise<Response> {
  const [kind, key, sub, id, act] = path;
  const m = req.method;
  if (kind === "lists" && !key) {
    if (m === "POST") return create(env, req);
    throw new HttpError(405, "Method not allowed");
  }
  if (kind === "lists") {
    const ref = decodeURIComponent(key).toUpperCase();
    if (!REF_RES.some((r) => r.test(ref))) throw new HttpError(404, "List not found");
    const l = await byRef(env, ref);
    if (!sub && m === "GET") return json(await view(env, l, "public"));
    if (sub === "people" && !id && m === "POST") return addPerson(env, l, req, false);
  }
  if (kind === "me") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    const { l, personId } = await byMe(env, token);
    if (!sub && m === "GET") return json(await view(env, l, "me", personId));
    if (!sub && m === "PUT") {
      const b = await body(req);
      await setAnswers(env, l, personId, await rules(async () => cleanAnswers(l.kind, await itemIds(env, l), b.answers)));
      return json(await view(env, l, "me", personId));
    }
    if (!sub && m === "DELETE") { await removePerson(env, l, personId); return json({ ok: true }); }
  }
  if (kind === "admin") {
    const token = (key ?? "").toLowerCase();
    if (!TOKEN_RE.test(token)) throw new HttpError(404, "This link isn't valid");
    return adminRoute(env, req, token, sub, id, act);
  }
  throw new HttpError(404, "Not found");
}

export async function purgeLists(env: ListsEnv): Promise<number> {
  const t = now();
  const db = env.LISTS;
  const old = "SELECT id FROM lists_lists WHERE expires_at < ?";
  const r = await db.batch([
    db.prepare(`DELETE FROM lists_answers WHERE list_id IN (${old})`).bind(t),
    db.prepare(`DELETE FROM lists_people WHERE list_id IN (${old})`).bind(t),
    db.prepare(`DELETE FROM lists_items WHERE list_id IN (${old})`).bind(t),
    db.prepare("DELETE FROM lists_lists WHERE expires_at < ?").bind(t),
  ]);
  return r[3].meta.changes;
}
