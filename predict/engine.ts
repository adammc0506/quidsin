// Football Predict: maths engine (personal use). Pure functions, no I/O, runs in the browser or a Worker.
// Model: venue-specific attack/defence strengths -> goal expectancy -> Poisson score grid (optionally Dixon-Coles).
// Fixes from the legacy workbook: no truncated-grid draw inflation, correct BTTS, true Draw No Bet.

export const GRID = 11; // minimum grid: scores 0..10 each side

/** Grid size that leaves a negligible tail (under about 1e-10) for this expectancy. */
export const gridSize = (lambda: number) => Math.max(GRID, Math.ceil(lambda + 8 * Math.sqrt(lambda) + 12));

// ---------------- Poisson ----------------

export function poissonPmf(lambda: number, max = GRID - 1): number[] {
  if (!(lambda >= 0) || !Number.isFinite(lambda)) throw new RangeError("lambda must be a finite number >= 0");
  const out = new Array<number>(max + 1);
  out[0] = Math.exp(-lambda);
  for (let k = 1; k <= max; k++) out[k] = (out[k - 1] * lambda) / k;
  return out;
}

/** Dixon-Coles low-score correction. rho = 0 gives independent Poisson. */
function tau(h: number, a: number, lh: number, la: number, rho: number): number {
  if (h === 0 && a === 0) return 1 - lh * la * rho;
  if (h === 0 && a === 1) return 1 + lh * rho;
  if (h === 1 && a === 0) return 1 + la * rho;
  if (h === 1 && a === 1) return 1 - rho;
  return 1;
}

export type Grid = number[][]; // grid[home][away], sums to 1

/** Score grid normalised to sum to exactly 1 (fix 1: tail is spread proportionally, never dumped into the draw). */
export function scoreGrid(lambdaHome: number, lambdaAway: number, rho = 0): Grid {
  const n = gridSize(Math.max(lambdaHome, lambdaAway)) - 1;
  const ph = poissonPmf(lambdaHome, n);
  const pa = poissonPmf(lambdaAway, n);
  const g: Grid = ph.map((x, h) => pa.map((y, a) => Math.max(0, x * y * tau(h, a, lambdaHome, lambdaAway, rho))));
  const total = g.flat().reduce((s, v) => s + v, 0);
  return g.map((row) => row.map((v) => v / total));
}

export const sumWhere = (g: Grid, f: (h: number, a: number) => boolean) =>
  g.reduce((s, row, h) => s + row.reduce((t, v, a) => (f(h, a) ? t + v : t), 0), 0);

// ---------------- Markets ----------------

export type Markets = {
  home: number; draw: number; away: number;
  doubleChance: { "1X": number; X2: number; "12": number };
  drawNoBet: { home: number; away: number };
  bttsYes: number; bttsNo: number;
  over: Record<string, number>; under: Record<string, number>;
  resultBtts: { homeYes: number; homeNo: number; drawYes: number; drawNo: number; awayYes: number; awayNo: number };
  resultOver25: { homeOver: number; homeUnder: number; drawOver: number; drawUnder: number; awayOver: number; awayUnder: number };
  topScores: { home: number; away: number; p: number }[];
};

const LINES = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5];

export function markets(g: Grid): Markets {
  const home = sumWhere(g, (h, a) => h > a);
  const draw = sumWhere(g, (h, a) => h === a); // fix 1: diagonal sum, not 1 - H - A
  const away = sumWhere(g, (h, a) => h < a);
  const both = (h: number, a: number) => h > 0 && a > 0;
  const over: Record<string, number> = {};
  const under: Record<string, number> = {};
  for (const l of LINES) {
    over[l.toFixed(1)] = sumWhere(g, (h, a) => h + a > l);
    under[l.toFixed(1)] = 1 - over[l.toFixed(1)];
  }
  const scores = g.flatMap((row, h) => row.map((p, a) => ({ home: h, away: a, p })));
  scores.sort((x, y) => y.p - x.p);
  return {
    home, draw, away,
    doubleChance: { "1X": home + draw, X2: draw + away, "12": home + away },
    drawNoBet: { home: home / (home + away), away: away / (home + away) }, // fix 3: stake returned on a draw
    bttsYes: sumWhere(g, both), bttsNo: 1 - sumWhere(g, both),
    over, under,
    resultBtts: { // fix 2: 0-0 is a draw with BTTS No, never BTTS Yes
      homeYes: sumWhere(g, (h, a) => h > a && both(h, a)), homeNo: sumWhere(g, (h, a) => h > a && !both(h, a)),
      drawYes: sumWhere(g, (h, a) => h === a && h > 0), drawNo: g[0][0],
      awayYes: sumWhere(g, (h, a) => h < a && both(h, a)), awayNo: sumWhere(g, (h, a) => h < a && !both(h, a)),
    },
    resultOver25: {
      homeOver: sumWhere(g, (h, a) => h > a && h + a > 2.5), homeUnder: sumWhere(g, (h, a) => h > a && h + a < 2.5),
      drawOver: sumWhere(g, (h, a) => h === a && h + a > 2.5), drawUnder: sumWhere(g, (h, a) => h === a && h + a < 2.5),
      awayOver: sumWhere(g, (h, a) => h < a && h + a > 2.5), awayUnder: sumWhere(g, (h, a) => h < a && h + a < 2.5),
    },
    topScores: scores.slice(0, 3),
  };
}

/** Under/exactly/over probabilities for a count market (corners, cards) from a single Poisson total. */
export function countLines(lambdaTotal: number, start: number, n = 5, max = 40) {
  const p = poissonPmf(lambdaTotal, max);
  const total = p.reduce((s, v) => s + v, 0);
  const cdf = (k: number) => p.slice(0, k + 1).reduce((s, v) => s + v, 0) / total;
  return Array.from({ length: n }, (_, i) => {
    const k = start + i;
    const under = k === 0 ? 0 : cdf(k - 1);
    const exactly = p[k] / total;
    return { line: k, under, exactly, over: 1 - under - exactly };
  });
}

// ---------------- Strengths and goal expectancy ----------------

export type Match = { date: string; home: string; away: string; hg: number | null; ag: number | null };

export type Options = {
  /** Half-life in days for exponential time decay. Infinity = all games weigh the same. */
  halfLifeDays: number;
  /** Bayesian shrinkage: pseudo-games at league-average strength added to each team. 0 = none. */
  priorGames: number;
  /** Fewer weighted venue games than this and no prediction is made. */
  minGames: number;
};
export const DEFAULTS: Options = { halfLifeDays: 180, priorGames: 4, minGames: 3 };

export type Expectancy = {
  lambdaHome: number; lambdaAway: number;
  inputs: { homeAttack: number; homeDefence: number; awayAttack: number; awayDefence: number; leagueHomeGoals: number; leagueAwayGoals: number; homeGames: number; awayGames: number };
};

/** Any per-team count (goals, corners, cards) for each side of a match; null when not recorded. */
export type Stat = (m: Match) => [number | null, number | null];
const goals: Stat = (m) => [m.hg, m.ag];

/**
 * Venue-specific model, as the workbook used, but with time decay and shrinkage instead of a fixed 30/70 blend.
 * Home team's home attack vs away team's away defence; away team's away attack vs home team's home defence.
 * Works for goals by default, or any count via `stat`. Returns null when either team lacks enough venue games.
 */
export function expectancy(history: Match[], homeTeam: string, awayTeam: string, asOf: string, opt: Options = DEFAULTS, stat: Stat = goals): Expectancy | null {
  const t0 = Date.parse(asOf);
  const w = (d: string) => {
    const age = (t0 - Date.parse(d)) / 86400000;
    if (age <= 0) return 0; // never use the match itself or anything after it
    return Number.isFinite(opt.halfLifeDays) ? Math.pow(0.5, age / opt.halfLifeDays) : 1;
  };
  let W = 0, HG = 0, AG = 0, countH = 0, countA = 0;
  const hh = { w: 0, gf: 0, ga: 0 }; // home team at home
  const aa = { w: 0, gf: 0, ga: 0 }; // away team away
  for (const m of history) {
    const [h, a] = stat(m);
    if (h === null || a === null) continue;
    const x = w(m.date);
    if (!x) continue;
    W += x; HG += x * h; AG += x * a;
    if (m.home === homeTeam) { hh.w += x; hh.gf += x * h; hh.ga += x * a; countH++; }
    if (m.away === awayTeam) { aa.w += x; aa.gf += x * a; aa.ga += x * h; countA++; }
  }
  if (!W) return null;
  const lh = HG / W, la = AG / W; // league average home and away per game
  if (countH < opt.minGames || countA < opt.minGames || lh <= 0 || la <= 0) return null;
  // Shrink each rate towards the league average with `priorGames` pseudo-games, then turn into a ratio.
  const k = opt.priorGames;
  const homeAttack = (hh.gf + k * lh) / (hh.w + k) / lh;
  const homeDefence = (hh.ga + k * la) / (hh.w + k) / la;
  const awayAttack = (aa.gf + k * la) / (aa.w + k) / la;
  const awayDefence = (aa.ga + k * lh) / (aa.w + k) / lh;
  return {
    lambdaHome: homeAttack * awayDefence * lh,
    lambdaAway: awayAttack * homeDefence * la,
    inputs: { homeAttack, homeDefence, awayAttack, awayDefence, leagueHomeGoals: lh, leagueAwayGoals: la, homeGames: countH, awayGames: countA },
  };
}

// ---------------- Value ----------------

/** Bookmaker margin, e.g. 0.05 for 5%. */
export const overround = (odds: number[]) => odds.reduce((s, o) => s + 1 / o, 0) - 1;
/** Fair probabilities implied by a market, margin removed proportionally. */
export const fairProbs = (odds: number[]) => {
  const inv = odds.map((o) => 1 / o);
  const s = inv.reduce((a, b) => a + b, 0);
  return inv.map((x) => x / s);
};
export const fairOdds = (p: number) => (p > 0 ? 1 / p : Infinity);
/** Expected return per unit staked. Positive = value. */
export const ev = (p: number, odds: number) => p * odds - 1;
/** Fractional Kelly stake as a share of bankroll; 0 when there is no edge. */
export function kelly(p: number, odds: number, fraction = 0.25) {
  const b = odds - 1;
  if (b <= 0) return 0;
  return Math.max(0, ((b * p - (1 - p)) / b) * fraction);
}
