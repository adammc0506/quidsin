// Pulls played matches from D1, tunes, and writes predict/tune/out.sql. Run from GitHub (Football data workflow).
// Usage: node --experimental-strip-types predict/tune/run.ts
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import type { BtGame } from "../backtest.ts";
import { tune } from "./tune.ts";

const sql = `SELECT m.league, m.date, m.season, h.name AS home, a.name AS away, m.fthg AS hg, m.ftag AS ag, m.hst, m.ast,
  m.odd_h AS oddH, m.odd_d AS oddD, m.odd_a AS oddA, m.odd_over25 AS oddOver, m.odd_under25 AS oddUnder,
  m.close_h AS closeH, m.close_d AS closeD, m.close_a AS closeA, m.close_over25 AS closeOver, m.close_under25 AS closeUnder
  FROM matches m JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id WHERE m.fthg IS NOT NULL`;
const raw = execFileSync("npx", ["wrangler", "d1", "execute", "predict", "--remote", "--json", "-c", "predict/wrangler.toml", "--command", sql], { maxBuffer: 1 << 30, encoding: "utf8" });
const rows = JSON.parse(raw)[0].results as (BtGame & { league: string })[];
const byLeague = new Map<string, BtGame[]>();
for (const r of rows) (byLeague.get(r.league) ?? byLeague.set(r.league, []).get(r.league)!).push(r);
console.log(`Tuning on ${rows.length} matches in ${byLeague.size} leagues…`);
const t0 = Date.now();
const report = { at: new Date().toISOString(), ...tune(byLeague) };
const f = (x: number) => x.toFixed(4);
console.log(`Done in ${((Date.now() - t0) / 1000).toFixed(1)}s. Held-back seasons: ${report.holdoutSeasons.join(", ")}`);
console.log(`Defaults: log loss ${f(report.defaults.holdout.logLoss)}, accuracy ${(report.defaults.holdout.accuracy * 100).toFixed(1)}%`);
console.log(`Tuned ${JSON.stringify(report.tuned.params)}: log loss ${f(report.tuned.holdout.logLoss)}, accuracy ${(report.tuned.holdout.accuracy * 100).toFixed(1)}%`);
console.log(`Market on the same matches: ${f(report.tuned.holdout.vsMarket.market)} (ours ${f(report.tuned.holdout.vsMarket.ours)})`);
if (report.blended) console.log(`Blend ${report.blended.params.blend}: log loss ${f(report.blended.holdout.logLoss)}`);
const v = report.tuned.holdout.value;
console.log(`Value bets on held-back seasons: ${v.bets} bets, profit ${v.profit.toFixed(1)} units (${v.bets ? ((v.profit / v.bets) * 100).toFixed(1) : 0}%)`);
for (const [k, a] of Object.entries(report.tuned.holdout.accas as Record<string, { accas: number; landed: number; profit: number; avgOdds: number }>))
  console.log(`Acca ${k}: ${a.accas} placed, ${a.landed} landed, average odds ${a.avgOdds.toFixed(1)}, profit ${a.profit.toFixed(1)} units (${a.accas ? ((a.profit / a.accas) * 100).toFixed(1) : 0}%)`);
writeFileSync("predict/tune/out.sql", `INSERT INTO model_params (at, report) VALUES ('${report.at}', '${JSON.stringify(report).replace(/'/g, "''")}');\n`);
writeFileSync("predict/tune/summary.txt", `Tuned log loss ${f(report.tuned.holdout.logLoss)} v market ${f(report.tuned.holdout.vsMarket.market)} v defaults ${f(report.defaults.holdout.logLoss)}. Value bets ${v.bets}, profit ${v.profit.toFixed(1)} units.`);
