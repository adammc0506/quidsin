// Downloads football-data.co.uk files and writes predict/load/out.sql for `wrangler d1 execute`.
// Run by hand from GitHub (Actions > Football data > Run workflow); never on a timer, out of respect for the site's terms.
// Usage: node --experimental-strip-types predict/load/run.ts <seasons>
import { writeFileSync } from "node:fs";
import { LEAGUES, currentSeasonStart, seasonCode, seasonLabel } from "./leagues.ts";
import { ALIASES } from "./aliases.ts";
import { aliasesSql, fixturesSql, parseMatches, resultsSql } from "./parse.ts";

const seasons = Math.max(1, Math.min(10, Number(process.argv[2] ?? 1) || 1));
const BASE = "https://www.football-data.co.uk";
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(path: string): Promise<string | null> {
  const res = await fetch(BASE + path, { headers: { "user-agent": "footballpredict personal tool (manual run)" } });
  await wait(1500); // be gentle
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  const bytes = new Uint8Array(await res.arrayBuffer());
  // Newer files are UTF-8 (often with a BOM); older ones are Windows-1252.
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

const sql: string[] = [];
for (const l of LEAGUES) sql.push(`INSERT OR REPLACE INTO leagues (code, country, name) VALUES ('${l.code}', '${l.country}', '${l.name.replace(/'/g, "''")}');`);

const start = currentSeasonStart();
let results = 0;
for (let s = start - seasons + 1; s <= start; s++) {
  for (const l of LEAGUES) {
    const text = await get(`/mmz4281/${seasonCode(s)}/${l.code}.csv`);
    if (!text) { console.log(`skip ${l.code} ${seasonLabel(s)}: not found`); continue; }
    const { rows, skipped } = parseMatches(text);
    results += rows.length;
    console.log(`${l.code} ${seasonLabel(s)}: ${rows.length} rows${skipped ? `, ${skipped} skipped` : ""}`);
    sql.push(...resultsSql(rows, l.country, seasonLabel(s)));
  }
}

sql.push(...aliasesSql(ALIASES));
const fx = await get("/fixtures.csv");
const codes = new Set(LEAGUES.map((l) => l.code));
const country = new Map(LEAGUES.map((l) => [l.code, l.country]));
const fixtures = fx ? parseMatches(fx, codes).rows : [];
sql.push(...fixturesSql(fixtures, (c) => country.get(c)!, (d) => seasonLabel(d.slice(5, 7) >= "07" ? Number(d.slice(0, 4)) : Number(d.slice(0, 4)) - 1)));
sql.push(`INSERT INTO loads (at, note) VALUES ('${new Date().toISOString()}', '${seasons} season(s), ${results} results, ${fixtures.length} fixtures');`);
writeFileSync("predict/load/out.sql", sql.join("\n") + "\n");
console.log(`Wrote ${sql.length} statements: ${results} results, ${fixtures.length} fixtures.`);
