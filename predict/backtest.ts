// Back-test: replays a league in date order, predicting each match from earlier games only, then scores it.
// Uses running time-decayed sums, so a whole league takes milliseconds. Must match engine.expectancy() exactly
// (checked in backtest.test.ts).
import { fairProbs, scoreGrid, type Options } from "./engine.ts";

export type BtGame = {
  date: string; season: string; home: string; away: string; hg: number | null; ag: number | null;
  hst?: number | null; ast?: number | null; // shots on target, when the file has them
  oddH: number | null; oddD: number | null; oddA: number | null; oddOver: number | null; oddUnder: number | null;
  closeH?: number | null; closeD?: number | null; closeA?: number | null; closeOver?: number | null; closeUnder?: number | null;
};
/**
 * venue: 1 = rate a home side on home games only and an away side on away games only (the original model);
 * 0 = rate every team on all its games, with home advantage from the league's home and away averages; between = a mix.
 * sot: weight given to shots on target (0 = goals only). Ratios are mixed geometrically.
 */
export type BtParams = Options & { rho: number; blend: number; venue?: number; sot?: number };
/** skip: markets never picked as value (e.g. ["Home"]). */
export type ValueRule = { minEdge: number; maxEdge: number; minProb: number; skip?: string[] };

export type BtRow = {
  game: BtGame; lh: number; la: number;
  model: [number, number, number]; over: number; // model only
  market: [number, number, number] | null; marketOver: number | null;
  p: [number, number, number]; pOver: number; // after blending with the market
  outcome: 0 | 1 | 2; over25: boolean;
};

type Sums = { w: number; gf: number; ga: number; t: number; n: number };
const DAY = 86400000;

/**
 * Running, time-decayed team strengths. The back-test and the live app both use this, so they can't drift apart.
 * Feed played matches one matchday at a time with addDay(), and ask for expected goals with expected().
 */
export function strengthState(prm: BtParams) {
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
  // All-venue strengths: goals (and shots on target) scored and conceded, divided by the league average for that venue.
  type Norm = { w: number; f: number; a: number; t: number; sw: number; sf: number; sa: number };
  const allV = new Map<string, Norm>();
  const lsot = { w: 0, h: 0, a: 0, t: 0 };
  const norm = (team: string, now: number) => {
    let s = allV.get(team);
    if (!s) { s = { w: 0, f: 0, a: 0, t: now, sw: 0, sf: 0, sa: 0 }; allV.set(team, s); }
    const f = decay(s.t, now);
    s.w *= f; s.f *= f; s.a *= f; s.sw *= f; s.sf *= f; s.sa *= f; s.t = now;
    return s;
  };
  const vW = prm.venue ?? 1, sW = prm.sot ?? 0;
  const mix = (a: number, b: number, wa: number) => (wa >= 1 ? a : wa <= 0 ? b : Math.pow(a, wa) * Math.pow(b, 1 - wa));
  const k = prm.priorGames;
  const advance = (now: number) => {
    const f = decay(league.t, now);
    league.w *= f; league.hg *= f; league.ag *= f; league.t = now;
    const fs = decay(lsot.t, now);
    lsot.w *= fs; lsot.h *= fs; lsot.a *= fs; lsot.t = now;
  };

  /** Expected goals for a match on `now` (ms), from what has been added so far; null if either side has too few games. */
  function expected(homeTeam: string, awayTeam: string, now: number): { eh: number; ea: number } | null {
    advance(now);
    const hh = at(home, homeTeam, now), aa = at(away, awayTeam, now);
    if (!league.w || hh.n < prm.minGames || aa.n < prm.minGames) return null;
    const lh = league.hg / league.w, la = league.ag / league.w;
    if (lh <= 0 || la <= 0) return null;
    let homeAttack = (hh.gf + k * lh) / (hh.w + k) / lh;
    let homeDefence = (hh.ga + k * la) / (hh.w + k) / la;
    let awayAttack = (aa.gf + k * la) / (aa.w + k) / la;
    let awayDefence = (aa.ga + k * lh) / (aa.w + k) / lh;
    if (vW < 1 || sW > 0) {
      const nh = norm(homeTeam, now), na = norm(awayTeam, now);
      const all = (s: Norm) => [(s.f + k) / (s.w + k), (s.a + k) / (s.w + k)];
      const [hA, hD] = all(nh), [aA, aD] = all(na);
      homeAttack = mix(homeAttack, hA, vW); homeDefence = mix(homeDefence, hD, vW);
      awayAttack = mix(awayAttack, aA, vW); awayDefence = mix(awayDefence, aD, vW);
      if (sW > 0 && lsot.w > 0) {
        const st = (s: Norm) => [(s.sf + k) / (s.sw + k), (s.sa + k) / (s.sw + k)];
        const [hSA, hSD] = st(nh), [aSA, aSD] = st(na);
        homeAttack = mix(homeAttack, hSA, 1 - sW); homeDefence = mix(homeDefence, hSD, 1 - sW);
        awayAttack = mix(awayAttack, aSA, 1 - sW); awayDefence = mix(awayDefence, aSD, 1 - sW);
      }
    }
    return { eh: homeAttack * awayDefence * lh, ea: awayAttack * homeDefence * la };
  }

  /** Adds one matchday's played games (all on the same date). */
  function addDay(games: BtGame[], now: number) {
    advance(now);
    for (const g of games) {
      league.w += 1; league.hg += g.hg!; league.ag += g.ag!;
      const hh = at(home, g.home, now), aa = at(away, g.away, now);
      hh.w += 1; hh.gf += g.hg!; hh.ga += g.ag!; hh.n++;
      aa.w += 1; aa.gf += g.ag!; aa.ga += g.hg!; aa.n++;
      if (vW < 1 || sW > 0) {
        // normalise by the league averages as they stood before this match
        const lh = (league.hg - g.hg!) / Math.max(league.w - 1, 1e-9), la = (league.ag - g.ag!) / Math.max(league.w - 1, 1e-9);
        if (lh > 0 && la > 0) {
          const nh = norm(g.home, now), na = norm(g.away, now);
          nh.w += 1; nh.f += g.hg! / lh; nh.a += g.ag! / la;
          na.w += 1; na.f += g.ag! / la; na.a += g.hg! / lh;
          if (g.hst != null && g.ast != null && lsot.w > 0) {
            const sh = lsot.h / lsot.w, sa = lsot.a / lsot.w;
            if (sh > 0 && sa > 0) { nh.sw += 1; nh.sf += g.hst / sh; nh.sa += g.ast / sa; na.sw += 1; na.sf += g.ast / sa; na.sa += g.hst / sh; }
          }
        }
        if (g.hst != null && g.ast != null) { lsot.w += 1; lsot.h += g.hst; lsot.a += g.ast; }
      }
    }
  }
  return { expected, addDay };
}

const byDate = (a: BtGame, b: BtGame) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);

/** Market probabilities and the blended 1X2 and Over 2.5 chances for a match with expected goals eh, ea. */
export function probabilities(g: BtGame, eh: number, ea: number, prm: BtParams) {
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
  return {
    model, over: O, market, marketOver,
    p: market && w ? (model.map((v, n) => (1 - w) * v + w * market[n]) as [number, number, number]) : model,
    pOver: marketOver !== null && w ? (1 - w) * O + w * marketOver : O,
  };
}

/** Predictions for every played match that has enough earlier games, in date order. */
export function replay(games: BtGame[], prm: BtParams): BtRow[] {
  const played = games.filter((g) => g.hg !== null && g.ag !== null).sort(byDate);
  const st = strengthState(prm);
  const out: BtRow[] = [];
  for (let i = 0; i < played.length; ) {
    const day = played[i].date;
    const now = Date.parse(day);
    let j = i;
    while (j < played.length && played[j].date === day) j++;
    // 1. predict today's matches from earlier games only
    for (let x = i; x < j; x++) {
      const g = played[x];
      const e = st.expected(g.home, g.away, now);
      if (!e) continue;
      const pr = probabilities(g, e.eh, e.ea, prm);
      out.push({
        game: g, lh: e.eh, la: e.ea, model: pr.model, over: pr.over, market: pr.market, marketOver: pr.marketOver, p: pr.p, pOver: pr.pOver,
        outcome: g.hg! > g.ag! ? 0 : g.hg === g.ag ? 1 : 2,
        over25: g.hg! + g.ag! > 2,
      });
    }
    // 2. then add them to the history
    st.addDay(played.slice(i, j), now);
    i = j;
  }
  return out;
}

/** Expected goals for upcoming matches, from every played match before each one's date (the live app's path). */
export function expectedFor(history: BtGame[], upcoming: { home: string; away: string; date: string }[], prm: BtParams) {
  const played = history.filter((g) => g.hg !== null && g.ag !== null).sort(byDate);
  const st = strengthState(prm);
  const order = upcoming.map((u, idx) => ({ ...u, idx })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const out: ({ eh: number; ea: number } | null)[] = new Array(upcoming.length).fill(null);
  let i = 0;
  for (const u of order) {
    while (i < played.length && played[i].date < u.date) {
      const day = played[i].date;
      let j = i;
      while (j < played.length && played[j].date === day) j++;
      st.addDay(played.slice(i, j), Date.parse(day));
      i = j;
    }
    out[u.idx] = st.expected(u.home, u.away, Date.parse(u.date));
  }
  return out;
}

const ll = (p: number) => -Math.log(Math.max(p, 1e-12));

/** Scores a set of replayed rows. Market comparisons use only matches that had odds. */
export function score(rows: BtRow[], rule: ValueRule) {
  let n = 0, llModel = 0, hits = 0, brier = 0;
  let nm = 0, llOurs = 0, llMkt = 0;
  const buckets = Array.from({ length: 10 }, () => ({ n: 0, p: 0, won: 0 }));
  // clv: how the price taken compares with the closing price (taken / closing - 1). Positive on average = a real edge.
  const value = { bets: 0, won: 0, profit: 0, clvN: 0, clv: 0, beatClose: 0, byMarket: {} as Record<string, { bets: number; profit: number; clvN: number; clv: number }> };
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
    const bets: [string, number, number | null, boolean, number | null | undefined][] = [
      ["Home", r.p[0], g.oddH, r.outcome === 0, g.closeH], ["Draw", r.p[1], g.oddD, r.outcome === 1, g.closeD], ["Away", r.p[2], g.oddA, r.outcome === 2, g.closeA],
      ["Over 2.5", r.pOver, g.oddOver, r.over25, g.closeOver], ["Under 2.5", 1 - r.pOver, g.oddUnder, !r.over25, g.closeUnder],
    ];
    for (const [label, p, odds, won, close] of bets) {
      if (!odds) continue;
      const ev = p * odds - 1;
      if (ev < rule.minEdge || ev > rule.maxEdge || p < rule.minProb || rule.skip?.includes(label)) continue;
      const profit = won ? odds - 1 : -1;
      value.bets++; value.won += won ? 1 : 0; value.profit += profit;
      const m = (value.byMarket[label] ??= { bets: 0, profit: 0, clvN: 0, clv: 0 });
      m.bets++; m.profit += profit;
      if (close) {
        const c = odds / close - 1;
        value.clvN++; value.clv += c; value.beatClose += c > 0 ? 1 : 0;
        m.clvN++; m.clv += c;
      }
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

// ---------------- accumulators ----------------

export type AccaOpts = { size: number; mode: "value" | "likely"; rule: ValueRule; minOdds: number };
type BtLeg = { row: BtRow; label: string; p: number; odds: number; ev: number; won: boolean };

/** Monday of the week a date falls in, so each week gets one acca, built from that week's matches. */
export function weekOf(date: string) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

function legsOf(r: BtRow, minOdds: number): BtLeg[] {
  const g = r.game;
  const all: [string, number, number | null, boolean][] = [
    ["Home", r.p[0], g.oddH, r.outcome === 0], ["Draw", r.p[1], g.oddD, r.outcome === 1], ["Away", r.p[2], g.oddA, r.outcome === 2],
    ["Over 2.5", r.pOver, g.oddOver, r.over25], ["Under 2.5", 1 - r.pOver, g.oddUnder, !r.over25],
  ];
  return all.filter(([, , o]) => o !== null && o >= minOdds).map(([label, p, o, won]) => ({ row: r, label, p, odds: o!, ev: p * o! - 1, won }));
}

/**
 * One acca a week, 1 unit each, picked the same way as the Accas tab: one leg per match, value legs by best edge
 * or the most likely legs. Rows can come from one league or many.
 */
export function accaBacktest(rows: BtRow[], o: AccaOpts) {
  const weeks = new Map<string, BtRow[]>();
  for (const r of rows) {
    const w = weekOf(r.game.date);
    (weeks.get(w) ?? weeks.set(w, []).get(w)!).push(r);
  }
  const placed: { week: string; season: string; odds: number; won: boolean; legsWon: number }[] = [];
  for (const [week, list] of [...weeks].sort()) {
    let cands = list.flatMap((r) => legsOf(r, o.minOdds));
    cands = o.mode === "value"
      ? cands.filter((l) => l.ev >= o.rule.minEdge && l.ev <= o.rule.maxEdge && l.p >= o.rule.minProb && !o.rule.skip?.includes(l.label)).sort((a, b) => b.ev - a.ev)
      : cands.sort((a, b) => b.p - a.p || b.ev - a.ev);
    const chosen: BtLeg[] = [];
    const used = new Set<BtRow>();
    for (const l of cands) {
      if (used.has(l.row)) continue;
      chosen.push(l);
      used.add(l.row);
      if (chosen.length === o.size) break;
    }
    if (chosen.length < o.size) continue;
    placed.push({
      week, season: chosen[0].row.game.season,
      odds: chosen.reduce((x, l) => x * l.odds, 1),
      won: chosen.every((l) => l.won),
      legsWon: chosen.filter((l) => l.won).length,
    });
  }
  const sum = (list: typeof placed) => ({
    accas: list.length,
    landed: list.filter((a) => a.won).length,
    profit: list.reduce((t, a) => t + (a.won ? a.odds - 1 : -1), 0),
    avgOdds: list.length ? list.reduce((t, a) => t + a.odds, 0) / list.length : 0,
    oneShort: list.filter((a) => !a.won && a.legsWon === o.size - 1).length,
  });
  const seasons = [...new Set(placed.map((a) => a.season))].sort().reverse();
  return { total: sum(placed), bySeason: seasons.map((s) => [s, sum(placed.filter((a) => a.season === s))] as const) };
}
