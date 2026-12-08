// Football Predict API: read-only data for the browser, which runs the maths (engine.ts).
// Open to anyone with the link (REQUIRE_ACCESS = "0"), but not indexed. API answers are cached at the edge for
// 10 minutes, so visitors barely touch the database, whose free daily allowance is shared with Tab & Tally.

export interface Env {
  PREDICT: D1Database;
  ASSETS: Fetcher;
  REQUIRE_ACCESS: string;
}

const HEADERS = { "x-robots-tag": "noindex, nofollow", "cache-control": "private, max-age=60" };
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...HEADERS, "content-type": "application/json; charset=utf-8" } });

async function leagues(env: Env) {
  const r = await env.PREDICT.prepare(
    `SELECT l.code, l.country, l.name, COUNT(m.id) AS matches, MAX(CASE WHEN m.fthg IS NOT NULL THEN m.date END) AS lastResult,
            SUM(CASE WHEN m.fthg IS NULL THEN 1 ELSE 0 END) AS fixtures
     FROM leagues l LEFT JOIN matches m ON m.league = l.code GROUP BY l.code ORDER BY l.country, l.code`,
  ).all();
  return json(r.results);
}

/** Every match in one league (results and fixtures) as compact rows: [date, home, away, fthg, ftag, hthg, htag, hc, ac, hy, ay, hr, ar, oddH, oddD, oddA, over, under, season, closeH, closeD, closeA, closeOver, closeUnder, hst, ast]. */
async function matches(env: Env, league: string) {
  const r = await env.PREDICT.prepare(
    `SELECT m.date, h.name AS home, a.name AS away, m.fthg, m.ftag, m.hthg, m.htag, m.hc, m.ac, m.hy, m.ay, m.hr, m.ar,
            m.odd_h, m.odd_d, m.odd_a, m.odd_over25, m.odd_under25, m.season,
            m.close_h, m.close_d, m.close_a, m.close_over25, m.close_under25, m.hst, m.ast
     FROM matches m JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id
     WHERE m.league = ? ORDER BY m.date`,
  ).bind(league).raw();
  return json(r);
}

/** Upcoming absences and the league's top scorers/assisters, with our team names. */
async function news(env: Env, league: string) {
  const [abs, key] = await env.PREDICT.batch([
    env.PREDICT.prepare(
      `SELECT i.date, t.name AS team, i.api_player AS apiPlayer, i.player, i.type, i.reason
       FROM injuries i LEFT JOIN api_teams a ON a.api_id = i.api_team LEFT JOIN teams t ON t.id = a.team_id
       WHERE i.league = ? ORDER BY i.date, t.name, i.player`,
    ).bind(league),
    env.PREDICT.prepare(
      `SELECT k.api_player AS apiPlayer, k.player, t.name AS team, k.goals, k.assists
       FROM key_players k LEFT JOIN api_teams a ON a.api_id = k.api_team LEFT JOIN teams t ON t.id = a.team_id WHERE k.league = ?`,
    ).bind(league),
  ]);
  return json({ absences: abs.results, keyPlayers: key.results });
}

async function status(env: Env) {
  const [loads, unmapped, apiUnmatched] = await env.PREDICT.batch([
    env.PREDICT.prepare("SELECT at, note FROM loads ORDER BY id DESC LIMIT 5"),
    env.PREDICT.prepare("SELECT country, name, league, first_seen AS firstSeen FROM unmapped_names ORDER BY country, name"),
    env.PREDICT.prepare("SELECT league, api_name AS name FROM api_teams WHERE team_id IS NULL ORDER BY league, api_name"),
  ]);
  return json({ loads: loads.results, unmapped: unmapped.results, newsUnmatched: apiUnmatched.results });
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    // Belt and braces: Access adds this header to every request it lets through.
    if (env.REQUIRE_ACCESS === "1" && !req.headers.get("cf-access-jwt-assertion")) return new Response("Forbidden", { status: 403, headers: HEADERS });
    const url = new URL(req.url);
    if (req.method !== "GET") return json({ error: "Read only" }, 405);
    if (url.pathname.startsWith("/api/")) {
      const cache = (caches as unknown as { default: Cache }).default; // Workers edge cache
      // The key carries a data version, so a new load or retune is visible at once instead of after the cache expires.
      const v = await env.PREDICT.prepare("SELECT (SELECT COALESCE(MAX(id), 0) FROM loads) AS a, (SELECT COALESCE(MAX(rowid), 0) FROM model_params) AS b").first<{ a: number; b: number }>();
      const key = new Request(`${url.toString()}${url.search ? "&" : "?"}_v=${v?.a ?? 0}.${v?.b ?? 0}`);
      const hit = await cache.match(key);
      if (hit) return hit;
      const res = await route(req, env, url);
      if (res.status === 200) {
        const stored = new Response(res.clone().body, res);
        stored.headers.set("cache-control", "public, max-age=600");
        ctx.waitUntil(cache.put(key, stored));
      }
      return res;
    }
    return route(req, env, url);
  },
};

async function route(req: Request, env: Env, url: URL): Promise<Response> {
  {
    try {
      if (url.pathname === "/api/leagues") return await leagues(env);
      if (url.pathname === "/api/status") return await status(env);
      if (url.pathname === "/api/params") {
        const r = await env.PREDICT.prepare("SELECT report FROM model_params ORDER BY id DESC LIMIT 1").first<{ report: string }>();
        return new Response(r?.report ?? "null", { headers: { ...HEADERS, "content-type": "application/json; charset=utf-8" } });
      }
      const n = /^\/api\/news\/([A-Z0-9]{1,5})$/.exec(url.pathname);
      if (n) return await news(env, n[1]);
      const m = /^\/api\/matches\/([A-Z0-9]{1,5})$/.exec(url.pathname);
      if (m) return await matches(env, m[1]);
      if (url.pathname === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { ...HEADERS, "content-type": "text/plain" } });
      if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
      // The app itself, with noindex added to every page.
      const res = await env.ASSETS.fetch(req);
      const out = new Response(res.body, res);
      out.headers.set("x-robots-tag", "noindex, nofollow");
      return out;
    } catch (e) {
      console.error(e);
      return json({ error: "Something went wrong" }, 500);
    }
  }
}
