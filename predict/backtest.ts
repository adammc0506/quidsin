// Back-test: replays a league in date order, predicting each match from earlier games only, then scores it.
// Uses running time-decayed sums, so a whole league takes milliseconds. Must match engine.expectancy() exactly
// (checked in backtest.test.ts).
import { fairProbs, scoreGrid, type Options } from "./engine.ts";

export type BtGame = {
  date: string; season: string; home: string; away: string; hg: number | null; ag: number | null;
  oddH: number | null; oddD: number | null; oddA: number | null; oddOver: number | null; oddUnder: number | null;
};
export type BtParams = Options & { rho: number; blend: number };
export type ValueRule = { minEdge: number; maxEdge: number; minProb: number };

export type BtRow = {
  game: BtGame; lh: number; la: number;
  model: [number, number, number]; over: number; // model only
  market: [number, number, number] | null; marketOver: number | null;
  p: [number, number, number]; pOver: number; // after blending with the market
  outcome: 0 | 1 | 2; over25: boolean;
};

type Sums = { w: number; gf: number; ga: number; t: number; n: number };
const DAY = 86400000;

/** Predictions for every played match that has enough earlier games, in date order. */
export function replay(games: BtGame[], prm: BtParams): BtRow[] {
  const played = games.filter((g) => g.hg !== null && g.ag !== null).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const decay = (from: number, to: number) => (Number.isFinite(prm.halfLifeDays) ? Math.pow(0.5, (to - from) / DAY / prm.halfLifeDays) : 1);
  const league = { w: 0, hg: 0, ag: 0, t: 0 };
  const home = new Map<string, Sums>(), away = new Map<string, Sums>();
  const at = (m: Map<string, Sums>, team: string, now: number) => {
    let s = m.get(team);
    if (!s) { s = { w: 0, gf: 0, ga: 0, t: now, n: 0 }; m.set(team, s); }
    const f = decay(s.t, now);
    s.w *= f; s.gf *= f; s.ga *= f; s.t = now;
    return s;
  };
  const out: BtRow[] = [];
  const k = prm.priorGames;
  for (let i = 0; i < played.length; ) {
    const day = played[i].date;
    const now = Date.parse(day);
    const f = decay(league.t, now);
    league.w *= f; league.hg *= f; league.ag *= f; league.t = now;
    let j = i;
    while (j < played.length && played[j].date === day) j++;
    // 1. predict today's matches from earlier games only
    for (let x = i; x < j; x++) {
      const g = played[x];
      const hh = at(home, g.home, now), aa = at(away, g.away, now);
      if (!league.w || hh.n < prm.minGames || aa.n < prm.minGames) continue;
      const lh = league.hg / league.w, la = league.ag / league.w;
      if (lh <= 0 || la <= 0) continue;
      const homeAttack = (hh.gf + k * lh) / (hh.w + k) / lh;
      const homeDefence = (hh.ga + k * la) / (hh.w + k) / la;
      const awayAttack = (aa.gf + k * la) / (aa.w + k) / la;
      const awayDefence = (aa.ga + k * lh) / (aa.w + k) / lh;
      const eh = homeAttack * awayDefence * lh, ea = awayAttack * homeDefence * la;
      const grid = scoreGrid(eh, ea, prm.rho);
      let H = 0, D = 0, A = 0, O = 0;
      for (let a = 0; a < grid.length; a++) for (let b = 0; b < grid.length; b++) {
        const v = grid[a][b];
        if (a > b) H += v; else if (a === b) D += v; else A += v;
        if (a + b > 2) O += v;
      }
      const market = g.oddH && g.oddD && g.oddA ? (fairProbs([g.oddH, g.oddD, g.oddA]) as [number, number, number]) : null;
      const marketOver = g.oddOver && g.oddUnder ? fairProbs([g.oddOver, g.oddUnder])[0] : null;
      const w = prm.blend;
      const model: [number, number, number] = [H, D, A];
      out.push({
        game: g, lh: eh, la: ea, model, over: O, market, marketOver,
        p: market && w ? (model.map((v, n) => (1 - w) * v + w * market[n]) as [number, number, number]) : model,
        pOver: marketOver !== null && w ? (1 - w) * O + w * marketOver : O,
        outcome: g.hg! > g.ag! ? 0 : g.hg === g.ag ? 1 : 2,
        over25: g.hg! + g.ag! > 2,
      });
    }
    // 2. then add them to the history
    for (let x = i; x < j; x++) {
      const g = played[x];
      league.w += 1; league.hg += g.hg!; league.ag += g.ag!;
      const hh = at(home, g.home, now), aa = at(away, g.away, now);
      hh.w += 1; hh.gf += g.hg!; hh.ga += g.ag!; hh.n++;
      aa.w += 1; aa.gf += g.ag!; aa.ga += g.hg!; aa.n++;
    }
    i = j;
  }
  return out;
}

const ll = (p: number) => -Math.log(Math.max(p, 1e-12));

/** Scores a set of replayed rows. Market comparisons use only matches that had odds. */
export function score(rows: BtRow[], rule: ValueRule) {
  let n = 0, llModel = 0, hits = 0, brier = 0;
  let nm = 0, llOurs = 0, llMkt = 0;
  const buckets = Array.from({ length: 10 }, () => ({ n: 0, p: 0, won: 0 }));
  const value = { bets: 0, won: 0, profit: 0, byMarket: {} as Record<string, { bets: number; profit: number }> };
  for (const r of rows) {
    n++;
    llModel += ll(r.p[r.outcome]);
    hits += r.p.indexOf(Math.max(...r.p)) === r.outcome ? 1 : 0;
    brier += r.p.reduce((s, v, i) => s + (v - (i === r.outcome ? 1 : 0)) ** 2, 0);
    r.p.forEach((v, i) => {
      const b = buckets[Math.min(9, Math.floor(v * 10))];
      b.n++; b.p += v; b.won += i === r.outcome ? 1 : 0;
    });
    if (r.market) { nm++; llOurs += ll(r.p[r.outcome]); llMkt += ll(r.market[r.outcome]); }
    const g = r.game;
    const bets: [string, number, number | null, boolean][] = [
      ["Home", r.p[0], g.oddH, r.outcome === 0], ["Draw", r.p[1], g.oddD, r.outcome === 1], ["Away", r.p[2], g.oddA, r.outcome === 2],
      ["Over 2.5", r.pOver, g.oddOver, r.over25], ["Under 2.5", 1 - r.pOver, g.oddUnder, !r.over25],
    ];
    for (const [label, p, odds, won] of bets) {
      if (!odds) continue;
      const ev = p * odds - 1;
      if (ev < rule.minEdge || ev > rule.maxEdge || p < rule.minProb) continue;
      const profit = won ? odds - 1 : -1;
      value.bets++; value.won += won ? 1 : 0; value.profit += profit;
      const m = (value.byMarket[label] ??= { bets: 0, profit: 0 });
      m.bets++; m.profit += profit;
    }
  }
  return {
    matches: n,
    logLoss: n ? llModel / n : NaN,
    accuracy: n ? hits / n : NaN,
    brier: n ? brier / n : NaN,
    vsMarket: { matches: nm, ours: nm ? llOurs / nm : NaN, market: nm ? llMkt / nm : NaN },
    calibration: buckets.map((b, i) => ({ from: i / 10, n: b.n, predicted: b.n ? b.p / b.n : 0, actual: b.n ? b.won / b.n : 0 })),
    value,
  };
}
export type Score = ReturnType<typeof score>;
