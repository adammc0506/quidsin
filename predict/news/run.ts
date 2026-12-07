// Pulls team news from API-Football (free plan: 100 requests a day, 10 a minute) and writes predict/news/out.sql.
// The free plan only serves dates from yesterday to tomorrow and player stats for old seasons, so each run asks for
// today and tomorrow (4 requests). --players (top scorers) only helps on a paid plan.
// Usage: APIFOOTBALL_KEY=... node --experimental-strip-types predict/news/run.ts [--players]
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { currentSeasonStart } from "../load/leagues.ts";
import { assign } from "./match.ts";

const KEY = process.env.APIFOOTBALL_KEY;
if (!KEY) throw new Error("APIFOOTBALL_KEY is not set");
const API_LEAGUE: Record<string, number> = { E0: 39, E1: 40, E2: 41, E3: 42, EC: 43, SC0: 179, D1: 78, I1: 135, SP1: 140, F1: 61 };
const CODE = new Map(Object.entries(API_LEAGUE).map(([c, id]) => [id, c]));
const season = currentSeasonStart();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
let used = 0;

async function api<T>(path: string): Promise<T[]> {
  await wait(6500); // stay under 10 requests a minute
  used++;
  const res = await fetch(`https://v3.football.api-sports.io${path}`, { headers: { "x-apisports-key": KEY! } });
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const body = (await res.json()) as { response: T[]; errors: unknown };
  const errs: unknown[] = !body.errors ? [] : Array.isArray(body.errors) ? body.errors : Object.values(body.errors as object);
  if (errs.length) console.log(`::warning title=API-Football ${path}::${JSON.stringify(body.errors)}`);
  return body.response ?? [];
}
const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const d1 = (sql: string) => JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "predict", "--remote", "--json", "-c", "predict/wrangler.toml", "--command", sql], { encoding: "utf8", maxBuffer: 1 << 28 }))[0].results;

type Fx = { fixture: { date: string; status: { short: string } }; goals: { home: number | null; away: number | null }; league: { id: number }; teams: { home: { id: number; name: string }; away: { id: number; name: string } } };
type Inj = { player: { id: number; name: string; type: string; reason: string | null }; team: { id: number; name: string }; fixture: { date: string }; league: { id: number } };
type Top = { player: { id: number; name: string }; statistics: { team: { id: number }; goals: { total: number | null; assists: number | null } }[] };

const sql: string[] = [];
const dayAt = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
const days = [dayAt(0), dayAt(1)];
// --scores: a light run for results only (2 requests), used hourly while matches are on. Full runs also do team news.
const SCORES_ONLY = process.argv.includes("--scores");
const scoreDays = SCORES_ONLY ? [dayAt(-1), dayAt(0)] : [dayAt(-1), dayAt(0), dayAt(1)]; // yesterday's and today's finished games give live scores
const fixturesOn = new Map<string, Fx[]>();

// 1. Fixtures: find every API team in our leagues so it can be matched to ours.
const apiTeams = new Map<string, Map<number, string>>();
for (const day of scoreDays) {
  fixturesOn.set(day, await api<Fx>(`/fixtures?date=${day}`));
  for (const f of fixturesOn.get(day)!) {
    const code = CODE.get(f.league.id);
    if (!code) continue;
    const m = apiTeams.get(code) ?? apiTeams.set(code, new Map()).get(code)!;
    m.set(f.teams.home.id, f.teams.home.name).set(f.teams.away.id, f.teams.away.name);
  }
}
const known = new Map<number, number | null>(d1("SELECT api_id, team_id FROM api_teams").map((r: { api_id: number; team_id: number | null }) => [r.api_id, r.team_id]));
const unmatched: string[] = [];
for (const [code, teams] of apiTeams) {
  const fresh = [...teams].filter(([id]) => !known.get(id)).map(([id, name]) => ({ id, name }));
  if (!fresh.length) continue;
  const ours: { name: string }[] = d1(`SELECT DISTINCT t.name FROM matches m JOIN teams t ON t.id IN (m.home_id, m.away_id) WHERE m.league = '${code}' AND m.date >= date('now', '-200 days')`);
  const taken = new Set(d1(`SELECT t.name FROM api_teams a JOIN teams t ON t.id = a.team_id WHERE a.league = '${code}'`).map((r: { name: string }) => r.name));
  const r = assign(fresh, ours.map((o) => o.name).filter((n) => !taken.has(n)));
  for (const t of fresh) {
    const mine = r.mapped.get(t.id);
    sql.push(`INSERT INTO api_teams (api_id, league, api_name, team_id) VALUES (${t.id}, '${code}', ${q(t.name)}, ${mine ? `(SELECT id FROM teams WHERE name = ${q(mine)} AND id IN (SELECT team_id FROM team_aliases))` : "NULL"}) ON CONFLICT (api_id) DO UPDATE SET team_id = excluded.team_id, api_name = excluded.api_name;`);
    if (mine) console.log(`${code}: "${t.name}" -> "${mine}"`);
  }
  unmatched.push(...r.unmatched.map((n) => `${code}: ${n}`));
}

// 1b. Live scores: finished games get their score now, so picks settle without waiting for football-data's next file.
// Only goals are known here; football-data's later load replaces these rows with the full record (corners, cards, odds).
let scored = 0;
for (const fx of fixturesOn.values()) {
  for (const f of fx) {
    const code = CODE.get(f.league.id);
    if (!code || !["FT", "AET", "PEN"].includes(f.fixture.status.short) || f.goals.home === null || f.goals.away === null) continue;
    scored++;
    const d = f.fixture.date.slice(0, 10);
    sql.push(`UPDATE matches SET fthg = ${f.goals.home}, ftag = ${f.goals.away} WHERE fthg IS NULL AND league = '${code}' AND date BETWEEN date('${d}', '-1 day') AND date('${d}', '+1 day') ` +
      `AND home_id = (SELECT team_id FROM api_teams WHERE api_id = ${f.teams.home.id}) AND away_id = (SELECT team_id FROM api_teams WHERE api_id = ${f.teams.away.id});`);
  }
}
if (scored) sql.push(`INSERT INTO loads (at, note) VALUES ('${new Date().toISOString()}', 'Live scores: ${scored} finished games');`);

// 2. Injuries and suspensions for the same days.
let injured = 0;
if (!SCORES_ONLY) sql.push("DELETE FROM injuries;"); // replaced in full each run; past absences aren't needed
for (const day of SCORES_ONLY ? [] : days) {
  for (const i of await api<Inj>(`/injuries?date=${day}`)) {
    const code = CODE.get(i.league.id);
    if (!code) continue;
    injured++;
    sql.push(`INSERT OR REPLACE INTO injuries (date, league, api_team, api_player, player, type, reason) VALUES ('${i.fixture.date.slice(0, 10)}', '${code}', ${i.team.id}, ${i.player.id}, ${q(i.player.name)}, ${q(i.player.type)}, ${q(i.player.reason)});`);
  }
}

// 3. Weekly: top scorers and assisters per league.
if (process.argv.includes("--players")) {
  sql.push("DELETE FROM key_players;");
  const best = new Map<string, { league: string; id: number; team: number; name: string; goals: number; assists: number }>();
  for (const [code, id] of Object.entries(API_LEAGUE)) {
    for (const kind of ["topscorers", "topassists"]) {
      for (const p of await api<Top>(`/players/${kind}?league=${id}&season=${season}`)) {
        const st = p.statistics[0];
        if (!st) continue;
        best.set(`${code}|${p.player.id}`, { league: code, id: p.player.id, team: st.team.id, name: p.player.name, goals: st.goals.total ?? 0, assists: st.goals.assists ?? 0 });
      }
    }
  }
  for (const p of best.values()) sql.push(`INSERT OR REPLACE INTO key_players VALUES ('${p.league}', ${p.id}, ${p.team}, ${q(p.name)}, ${p.goals}, ${p.assists});`);
  console.log(`Key players: ${best.size}`);
}
writeFileSync("predict/news/out.sql", sql.join("\n") + "\n");
console.log(`::notice title=Team news::${injured} absences for today and tomorrow, ${scored} finished games scored. ${used} API requests used.`);
if (unmatched.length) console.log(`::warning title=Team names not matched::${unmatched.join("; ")}`);
