// Model experiments: for each variant, pick half-life and prior on older seasons, then score the two held-back
// seasons on log loss (and against the market), value-bet profit and, above all, closing-price value (CLV).
// Usage (GitHub, "Football Predict experiment" workflow): node --experimental-strip-types predict/tune/experiment.ts '<variants JSON>'
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";
import { replay, score, type BtGame, type BtParams, type BtRow } from "../backtest.ts";
import { RULE } from "./tune.ts";

type Variant = { name: string; rule?: Partial<typeof RULE> } & Partial<BtParams>;
const VARIANTS: Variant[] = process.argv[2]?.trim() ? JSON.parse(process.argv[2]) : [
  { name: "Current (home/away games only)" },
  { name: "All games + home advantage", venue: 0 },
  { name: "Half and half", venue: 0.5 },
  { name: "All games + 30% shots on target", venue: 0, sot: 0.3 },
  { name: "All games + 50% shots on target", venue: 0, sot: 0.5 },
  { name: "All games + 70% shots on target", venue: 0, sot: 0.7 },
];
const HALF_LIVES = [120, 180, 270, 365, 540];
const PRIORS = [2, 4, 6, 10];

const sql = `SELECT m.league, m.date, m.season, h.name AS home, a.name AS away, m.fthg AS hg, m.ftag AS ag, m.hst, m.ast,
  m.odd_h AS oddH, m.odd_d AS oddD, m.odd_a AS oddA, m.odd_over25 AS oddOver, m.odd_under25 AS oddUnder,
  m.close_h AS closeH, m.close_d AS closeD, m.close_a AS closeA, m.close_over25 AS closeOver, m.close_under25 AS closeUnder
  FROM matches m JOIN teams h ON h.id = m.home_id JOIN teams a ON a.id = m.away_id WHERE m.fthg IS NOT NULL`;
const raw = execFileSync("npx", ["wrangler", "d1", "execute", "predict", "--remote", "--json", "-c", "predict/wrangler.toml", "--command", sql], { maxBuffer: 1 << 30, encoding: "utf8" });
const games = JSON.parse(raw)[0].results as (BtGame & { league: string })[];
const byLeague = new Map<string, BtGame[]>();
for (const r of games) (byLeague.get(r.league) ?? byLeague.set(r.league, []).get(r.league)!).push(r);
const seasons = [...new Set(games.map((g) => g.season))].sort();
const holdout = new Set(seasons.slice(-2));
const ll = (rows: BtRow[]) => rows.reduce((s, r) => s + -Math.log(Math.max(r.p[r.outcome], 1e-12)), 0) / rows.length;
const llOver = (rows: BtRow[]) => rows.reduce((s, r) => s + -Math.log(Math.max(r.over25 ? r.pOver : 1 - r.pOver, 1e-12)), 0) / rows.length;
const llOverMkt = (rows: BtRow[]) => { const m = rows.filter((r) => r.marketOver !== null); return { n: m.length, model: llOver(m), market: m.reduce((s, r) => s + -Math.log(Math.max(r.over25 ? r.marketOver! : 1 - r.marketOver!, 1e-12)), 0) / m.length }; };

const run = (prm: BtParams) => {
  const all: BtRow[] = [];
  const perLeague = new Map<string, BtRow[]>();
  for (const [code, g] of byLeague) { const r = replay(g, prm); perLeague.set(code, r); all.push(...r); }
  return { fit: all.filter((r) => !holdout.has(r.game.season)), test: all.filter((r) => holdout.has(r.game.season)), perLeague };
};

const pct = (x: number) => `${(x * 100).toFixed(2)}%`;
const out: string[] = [`Held-back seasons: ${[...holdout].join(", ")}. ${games.length} matches, ${byLeague.size} leagues.`, "",
  "| Variant | Settings | Log loss (1X2) | vs market | O/U log loss vs market | Value bets | Profit | CLV | Beat close | CLV by market | Leagues with CLV > 0 |",
  "|---|---|---|---|---|---|---|---|---|---|---|"];
for (const v of VARIANTS) {
  const t0 = Date.now();
  let best: { prm: BtParams; loss: number } | null = null;
  for (const halfLifeDays of HALF_LIVES) for (const priorGames of PRIORS) {
    const { name: _n, rule: _r, ...over } = v;
    const prm: BtParams = { halfLifeDays, priorGames, minGames: 3, rho: -0.05, blend: 0, ...over };
    const loss = ll(run(prm).fit);
    if (!best || loss < best.loss) best = { prm, loss };
  }
  const r = run(best!.prm);
  const rule = { ...RULE, ...(v.rule ?? {}) };
  const s = score(r.test, rule);
  const ou = llOverMkt(r.test);
  const byM = Object.entries(s.value.byMarket).map(([k, m]) => `${k} ${m.bets} bets ${(m.profit / m.bets * 100).toFixed(1)}% return, CLV ${m.clvN ? pct(m.clv / m.clvN) : "-"}`).join("; ");
  let posLeagues = 0;
  const overLeagues: string[] = [];
  for (const [code, rows] of r.perLeague) {
    const t = score(rows.filter((x) => holdout.has(x.game.season)), rule);
    if (t.value.clvN && t.value.clv > 0) posLeagues++;
    const o = t.value.byMarket["Over 2.5"];
    if (o?.clvN) overLeagues.push(`${code} ${o.bets}:${pct(o.clv / o.clvN)}`);
  }
  // The honesty check: the same settings on the older seasons (chosen without looking at them).
  const f = score(r.fit.filter((x) => x.game.closeH != null || x.game.closeOver != null), rule);
  const fByM = Object.entries(f.value.byMarket).map(([k, m]) => `${k} ${m.bets}:${m.clvN ? pct(m.clv / m.clvN) : "-"}`).join(", ");
  console.log(`::notice title=${v.name} OLDER SEASONS::${f.value.bets} bets, return ${(f.value.profit / Math.max(f.value.bets, 1) * 100).toFixed(1)}%, CLV ${f.value.clvN ? pct(f.value.clv / f.value.clvN) : "-"}, beat close ${f.value.clvN ? pct(f.value.beatClose / f.value.clvN) : "-"}; ${fByM}`);
  const line = `| ${v.name} | hl ${best!.prm.halfLifeDays}, prior ${best!.prm.priorGames} | ${s.logLoss.toFixed(4)} | ${s.vsMarket.ours.toFixed(4)} v ${s.vsMarket.market.toFixed(4)} | ${ou.model.toFixed(4)} v ${ou.market.toFixed(4)} | ${s.value.bets} | ${s.value.profit.toFixed(1)} | ${s.value.clvN ? pct(s.value.clv / s.value.clvN) : "-"} | ${s.value.clvN ? pct(s.value.beatClose / s.value.clvN) : "-"} | ${byM} | ${posLeagues}/${byLeague.size} |`;
  out.push(line);
  console.log(`::notice title=${v.name}::LL ${s.logLoss.toFixed(4)} (market ${s.vsMarket.market.toFixed(4)}), O/U LL ${ou.model.toFixed(4)} v ${ou.market.toFixed(4)}, value ${s.value.bets} bets, profit ${s.value.profit.toFixed(1)}, CLV ${s.value.clvN ? pct(s.value.clv / s.value.clvN) : "-"}, beat close ${s.value.clvN ? pct(s.value.beatClose / s.value.clvN) : "-"}, ${byM}, leagues CLV>0 ${posLeagues}/${byLeague.size}, hl ${best!.prm.halfLifeDays} prior ${best!.prm.priorGames} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, out.join("\n") + "\n");
console.log(out.join("\n"));
