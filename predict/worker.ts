// Football Predict API: read-only data for the browser, which runs the maths (engine.ts).
// Protected by Cloudflare Access on the custom domain; workers.dev is off.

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

/** Every match in one league (results and fixtures) as compact rows: [date, home, away, fthg, ftag, hthg, htag, hc, ac, hy, ay, hr, ar, oddH, oddD, oddA, over, under, season]. */
async function matches(env: Env, league: string) {
  const r = await env.PREDICT.prepare(
    `SELECT m.date, h.name AS home, a.name AS away, m.fthg, m.ftag, m.hthg, m.htag, m.hc, m.ac, m.hy, m.ay, m.hr, m.ar,
            m.odd_h, m.odd_d, m.odd_a, m.odd_over25, m.odd_under25, m.season
     FROM matches m JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id
     WHERE m.league = ? ORDER BY m.date`,
  ).bind(league).raw();
  return json(r);
}

async function status(env: Env) {
  const [loads, unmapped] = await env.PREDICT.batch([
    env.PREDICT.prepare("SELECT at, note FROM loads ORDER BY id DESC LIMIT 5"),
    env.PREDICT.prepare("SELECT country, name, league, first_seen AS firstSeen FROM unmapped_names ORDER BY country, name"),
  ]);
  return json({ loads: loads.results, unmapped: unmapped.results });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    // Belt and braces: Access adds this header to every request it lets through.
    if (env.REQUIRE_ACCESS === "1" && !req.headers.get("cf-access-jwt-assertion")) return new Response("Forbidden", { status: 403, headers: HEADERS });
    const url = new URL(req.url);
    if (req.method !== "GET") return json({ error: "Read only" }, 405);
    try {
      if (url.pathname === "/api/leagues") return await leagues(env);
      if (url.pathname === "/api/status") return await status(env);
      if (url.pathname === "/api/params") {
        const r = await env.PREDICT.prepare("SELECT report FROM model_params ORDER BY id DESC LIMIT 1").first<{ report: string }>();
        return new Response(r?.report ?? "null", { headers: { ...HEADERS, "content-type": "application/json; charset=utf-8" } });
      }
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
  },
};
