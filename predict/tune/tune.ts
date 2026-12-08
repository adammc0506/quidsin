// Picks model settings by replaying every league, scoring on older seasons and reporting on the newest two.
import { accaBacktest, replay, score, type BtGame, type BtParams, type BtRow, type ValueRule } from "../backtest.ts";

// Home-win value picks lost to the closing price in every test (Dec 2026 review), so they are left out.
export const RULE: ValueRule = { minEdge: 0.05, maxEdge: 0.3, minProb: 0.2, skip: ["Home"] };
// Model v2 (Dec 2026 review): all games with home advantage, 70% shots on target. Retunes keep these and tune the rest.
export const DEFAULT: BtParams = { halfLifeDays: 180, priorGames: 2, minGames: 3, rho: -0.05, blend: 0, venue: 0, sot: 0.7 };
const HALF_LIVES = [90, 120, 180, 270, 365, Infinity];
const PRIORS = [1, 2, 4, 6];
const RHOS = [0, -0.05, -0.1];
const BLENDS = [0, 0.4, 0.5, 0.6, 0.7];

const mean = (rows: BtRow[], f: (r: BtRow) => number) => rows.reduce((s, r) => s + f(r), 0) / rows.length;
const logLoss = (rows: BtRow[]) => mean(rows, (r) => -Math.log(Math.max(r.p[r.outcome], 1e-12)));

export function tune(byLeague: Map<string, BtGame[]>) {
  const seasons = [...new Set([...byLeague.values()].flat().map((g) => g.season))].sort();
  const holdout = new Set(seasons.slice(-2));
  const run = (prm: BtParams) => {
    const rows = new Map<string, BtRow[]>();
    for (const [code, games] of byLeague) rows.set(code, replay(games, prm));
    const all = [...rows.values()].flat();
    return { rows, fit: all.filter((r) => !holdout.has(r.game.season)), test: all.filter((r) => holdout.has(r.game.season)) };
  };

  let best = { prm: DEFAULT, loss: Infinity };
  for (const halfLifeDays of HALF_LIVES) for (const priorGames of PRIORS) for (const rho of RHOS) {
    const prm = { ...DEFAULT, halfLifeDays, priorGames, rho };
    const loss = logLoss(run(prm).fit);
    if (loss < best.loss) best = { prm, loss };
  }
  // Blending with bookmaker prices is judged only on matches that had prices.
  let blended = { prm: best.prm, loss: logLoss(run(best.prm).fit.filter((r) => r.market)) };
  const unblended = blended;
  for (const blend of BLENDS.slice(1)) {
    const prm = { ...best.prm, blend };
    const loss = logLoss(run(prm).fit.filter((r) => r.market));
    if (loss < blended.loss) blended = { prm, loss };
  }

  const summary = (prm: BtParams) => {
    const r = run(prm);
    const s = score(r.test, RULE);
    const leagues: Record<string, unknown> = {};
    for (const [code, rows] of r.rows) {
      const t = score(rows.filter((x) => holdout.has(x.game.season)), RULE);
      leagues[code] = { matches: t.matches, logLoss: t.logLoss, accuracy: t.accuracy, marketLogLoss: t.vsMarket.market, oursVsMarket: t.vsMarket.ours, valueBets: t.value.bets, valueProfit: t.value.profit };
    }
    const accas: Record<string, unknown> = {};
    for (const size of [3, 5]) for (const mode of ["value", "likely"] as const)
      accas[`${size}-${mode}`] = accaBacktest(r.test, { size, mode, rule: RULE, minOdds: 1.2 }).total;
    return { accas, matches: s.matches, logLoss: s.logLoss, accuracy: s.accuracy, brier: s.brier, vsMarket: s.vsMarket, value: s.value, calibration: s.calibration, leagues };
  };
  const enc = (p: BtParams) => ({ ...p, halfLifeDays: Number.isFinite(p.halfLifeDays) ? p.halfLifeDays : null });
  return {
    holdoutSeasons: [...holdout],
    tuned: { params: enc(best.prm), fitLogLoss: best.loss, holdout: summary(best.prm) },
    blended: blended === unblended ? null : { params: enc(blended.prm), holdout: summary(blended.prm) },
    defaults: { params: enc(DEFAULT), holdout: summary(DEFAULT) },
    rule: RULE,
  };
}
