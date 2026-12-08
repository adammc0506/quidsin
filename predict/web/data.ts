// Loads match data from the API and turns it into model output.
import { countLines, DEFAULTS, ev, expectancy, fairOdds, fairProbs, kelly, markets, overround, scoreGrid, type Match, type Options } from "../engine.ts";
import { expectedFor } from "../backtest.ts";

export type Game = Match & {
  league: string; season: string; time?: string;
  hht: number | null; aht: number | null; hc: number | null; ac: number | null;
  hy: number | null; ay: number | null; hr: number | null; ar: number | null;
  oddH: number | null; oddD: number | null; oddA: number | null; oddOver: number | null; oddUnder: number | null;
  closeH: number | null; closeD: number | null; closeA: number | null; closeOver: number | null; closeUnder: number | null;
  hst: number | null; ast: number | null; // shots on target
};
export type League = { code: string; country: string; name: string; matches: number; lastResult: string | null; fixtures: number };

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path, { credentials: "include" });
  if (!r.ok) throw new Error(r.status === 403 ? "Not signed in. Reload the page to sign in." : `Couldn't load data (${r.status})`);
  return r.json();
}
export const loadLeagues = () => get<League[]>("/api/leagues");
export type TunedReport = {
  at: string; holdoutSeasons: string[];
  tuned: { params: TunedParams; holdout: HoldoutSummary };
  blended: { params: TunedParams; holdout: HoldoutSummary } | null;
  defaults: { params: TunedParams; holdout: HoldoutSummary };
};
export type TunedParams = { halfLifeDays: number | null; priorGames: number; minGames: number; rho: number; blend: number; venue?: number; sot?: number };
export type HoldoutSummary = { matches: number; logLoss: number; accuracy: number; vsMarket: { matches: number; ours: number; market: number }; value: { bets: number; won: number; profit: number } };
export type News = {
  absences: { date: string; team: string | null; apiPlayer: number; player: string; type: string; reason: string | null }[];
  keyPlayers: { apiPlayer: number; player: string; team: string | null; goals: number; assists: number }[];
};
const newsCache = new Map<string, Promise<News>>();
export function loadNews(league: string) {
  let p = newsCache.get(league);
  if (!p) { p = get<News>(`/api/news/${league}`); newsCache.set(league, p); p.catch(() => newsCache.delete(league)); }
  return p;
}

// ---------------- team news adjustments (kept on this phone) ----------------

/** Percentage changes: attack scales the team's own goals, defence scales goals it concedes (+ = leakier). */
export type Adj = { ha: number; hd: number; aa: number; ad: number };
export const NO_ADJ: Adj = { ha: 0, hd: 0, aa: 0, ad: 0 };
export const fixtureKey = (g: { league: string; date: string; home: string; away: string }) => `${g.league}|${g.date}|${g.home}|${g.away}`;
export function loadAdj(): Record<string, Adj> {
  try { return JSON.parse(localStorage.getItem("fp:adj") ?? "{}"); } catch { return {}; }
}
export function saveAdj(all: Record<string, Adj>) {
  const today = new Date().toISOString().slice(0, 10);
  // Old fixtures are dropped so this never grows.
  const kept = Object.fromEntries(Object.entries(all).filter(([k, v]) => k.split("|")[1] >= today && Object.values(v).some((x) => x !== 0)));
  try { localStorage.setItem("fp:adj", JSON.stringify(kept)); } catch { /* ignore */ }
}

/**
 * Suggested attack cut (%) when scorers are missing: each absent player's share of the team's goal involvement
 * this season (goals + half of assists), counted fully if out and half if doubtful, scaled by 0.6 because teams
 * replace some of it. Capped at 30%.
 */
export function suggestCut(team: string, news: News, games: Game[], date: string): { cut: number; who: string[] } {
  const season = games.filter((g) => g.date < date && g.hg !== null).at(-1)?.season;
  let goals = 0;
  for (const g of games) if (g.season === season && g.hg !== null && g.date < date) goals += g.home === team ? g.hg! : g.away === team ? g.ag! : 0;
  if (!goals) return { cut: 0, who: [] };
  const key = new Map(news.keyPlayers.filter((k) => k.team === team).map((k) => [k.apiPlayer, k]));
  let share = 0;
  const who: string[] = [];
  for (const a of news.absences) {
    if (a.team !== team || a.date !== date) continue;
    const k = key.get(a.apiPlayer);
    if (!k) continue;
    const w = a.type === "Missing Fixture" ? 1 : 0.5;
    share += w * Math.min(1, (k.goals + 0.5 * k.assists) / goals);
    who.push(k.player);
  }
  return { cut: Math.min(30, Math.round(share * 60)), who };
}
export const loadParams = () => get<TunedReport | null>("/api/params");
export const loadStatus = () => get<{ loads: { at: string; note: string }[]; unmapped: { country: string; name: string; league: string; firstSeen: string }[]; newsUnmatched: { league: string; name: string }[] }>("/api/status");
const gameCache = new Map<string, Promise<Game[]>>();
/** Cached per page visit, so switching tabs doesn't fetch the same league twice. */
const loadedAt = new Map<string, number>();
/** Results are kept for 5 minutes, so a page left open still picks up new scores. */
export function loadGames(league: string): Promise<Game[]> {
  let p = gameCache.get(league);
  if (!p || Date.now() - (loadedAt.get(league) ?? 0) > 5 * 60_000) {
    p = fetchGames(league);
    gameCache.set(league, p);
    loadedAt.set(league, Date.now());
    p.catch(() => gameCache.delete(league));
  }
  return p;
}
async function fetchGames(league: string): Promise<Game[]> {
  const rows = await get<(string | number | null)[][]>(`/api/matches/${league}`);
  return rows.map((r) => ({
    league, date: r[0] as string, home: r[1] as string, away: r[2] as string,
    hg: r[3] as number | null, ag: r[4] as number | null, hht: r[5] as number | null, aht: r[6] as number | null,
    hc: r[7] as number | null, ac: r[8] as number | null, hy: r[9] as number | null, ay: r[10] as number | null,
    hr: r[11] as number | null, ar: r[12] as number | null,
    oddH: r[13] as number | null, oddD: r[14] as number | null, oddA: r[15] as number | null,
    oddOver: r[16] as number | null, oddUnder: r[17] as number | null, season: r[18] as string,
    closeH: (r[19] ?? null) as number | null, closeD: (r[20] ?? null) as number | null, closeA: (r[21] ?? null) as number | null,
    closeOver: (r[22] ?? null) as number | null, closeUnder: (r[23] ?? null) as number | null,
    hst: (r[24] ?? null) as number | null, ast: (r[25] ?? null) as number | null,
  }));
}

// ---------------- settings ----------------

export type Settings = Options & {
  oddsFormat: "decimal" | "fractional"; rho: number; blend: number; kellyFraction: number; minEdge: number; maxEdge: number; minProb: number;
  accaMinOdds: number; accaDays: number;
  /** 1 = home side rated on home games only (the first model); 0 = all games with home advantage. */
  venue: number;
  /** Weight on shots on target (0 = goals only). */
  sot: number;
  /** Markets never flagged as value. */
  skip: string[];
  modelVersion: number;
};
/** Model settings from the December 2026 review: all games, 70% shots on target, 60% bookmaker blend, no home-win value picks.
 * On the held-back seasons these beat the closing price 54% of the time (+1.2%), and 52% (+0.2%) on older seasons. */
export const MODEL_V2 = { halfLifeDays: 180, priorGames: 2, minGames: 3, rho: -0.05, blend: 0.6, venue: 0, sot: 0.7, skip: ["Home"] };
export const DEFAULT_SETTINGS: Settings = {
  ...DEFAULTS, ...MODEL_V2, oddsFormat: "decimal", kellyFraction: 0.25, modelVersion: 2,
  minEdge: 0.05, // flag value from 5% EV
  maxEdge: 0.3, // edges above 30% are almost always the model being wrong, not the bookmaker
  minProb: 0.2, // ignore long shots the model can't price well
  accaMinOdds: 1.2, // each acca leg must pay at least this
  accaDays: 4, // accas use fixtures in the next few days
};
/** A price counts as value only inside a believable band. */
export const isValue = (p: { p: number; ev: number | null; label?: string }, s: Settings) =>
  p.ev !== null && p.ev >= s.minEdge && p.ev <= s.maxEdge && p.p >= s.minProb && !(p.label && s.skip?.includes(p.label));
export function loadSettings(): Settings {
  try {
    const stored = JSON.parse(localStorage.getItem("fp:settings") ?? "{}");
    // Settings saved before the model review get the new model settings; personal ones (odds format, staking, edges) stay.
    const v = { ...DEFAULT_SETTINGS, ...stored, ...(stored.modelVersion === 2 ? {} : { ...MODEL_V2, modelVersion: 2 }) };
    if (v.halfLifeDays === null) v.halfLifeDays = Infinity; // JSON can't hold Infinity
    return v;
  } catch {
    return DEFAULT_SETTINGS;
  }
}
export function saveSettings(s: Settings) {
  try {
    localStorage.setItem("fp:settings", JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

// ---------------- predictions ----------------

export type Price = { label: string; p: number; fair: number; odds: number | null; ev: number | null; stake: number | null };
const price = (label: string, p: number, odds: number | null, s: Settings): Price => ({
  label, p, fair: fairOdds(p), odds,
  ev: odds ? ev(p, odds) : null,
  stake: odds ? kelly(p, odds, s.kellyFraction) : null,
});

export type Prediction = NonNullable<ReturnType<typeof predict>>;

/** Everything shown for one match, or null when there isn't enough history. */
export function predict(history: Game[], home: string, away: string, date: string, s: Settings, odds?: { h?: number | null; d?: number | null; a?: number | null; over?: number | null; under?: number | null }, adj?: Adj) {
  const played = history.filter((g) => g.hg !== null);
  const eBase = expectancy(played, home, away, date, s);
  if (!eBase) return null;
  // The reviewed model (all games, shots on target) uses the same code as the back-test.
  let e0 = eBase;
  if ((s.venue ?? 1) < 1 || (s.sot ?? 0) > 0) {
    const x = expectedFor(played, [{ home, away, date }], { ...s, blend: 0 })[0];
    if (x) e0 = { ...eBase, lambdaHome: x.eh, lambdaAway: x.ea };
  }
  const a = adj ?? NO_ADJ;
  const e = { ...e0, lambdaHome: e0.lambdaHome * (1 + a.ha / 100) * (1 + a.ad / 100), lambdaAway: e0.lambdaAway * (1 + a.aa / 100) * (1 + a.hd / 100) };
  const grid = scoreGrid(e.lambdaHome, e.lambdaAway, s.rho);
  const m = markets(grid);

  // Halves: split each side's expectancy by the league's share of goals scored before half-time.
  let ht = 0, ft = 0;
  for (const g of played) if (g.hht !== null && g.aht !== null) { ht += g.hht + g.aht; ft += (g.hg ?? 0) + (g.ag ?? 0); }
  const share = ft > 0 ? ht / ft : 0.45;
  const half1 = markets(scoreGrid(e.lambdaHome * share, e.lambdaAway * share, 0));
  const half2 = markets(scoreGrid(e.lambdaHome * (1 - share), e.lambdaAway * (1 - share), 0));

  const corners = expectancy(played, home, away, date, s, (g) => [(g as Game).hc, (g as Game).ac]);
  const cards = expectancy(played, home, away, date, s, (g) => {
    const x = g as Game;
    return x.hy === null || x.ay === null ? [null, null] : [x.hy + (x.hr ?? 0), x.ay + (x.ar ?? 0)];
  });

  const o = odds ?? {};
  const x12 = [o.h, o.d, o.a].every((v) => v && v > 1) ? overround([o.h!, o.d!, o.a!]) : null;
  const ou = o.over && o.under ? overround([o.over, o.under]) : null;
  // Optional blend with the bookmakers' margin-free prices (Settings), used for value and stakes.
  const w = s.blend;
  const mk = o.h && o.d && o.a && w > 0 ? fairProbs([o.h, o.d, o.a]) : null;
  const mo = o.over && o.under && w > 0 ? fairProbs([o.over, o.under])[0] : null;
  const mix = (ours: number, theirs: number | null | undefined) => (theirs === null || theirs === undefined ? ours : (1 - w) * ours + w * theirs);
  const over = mix(m.over["2.5"], mo);
  const prices = [
    price("Home", mix(m.home, mk?.[0]), o.h ?? null, s), price("Draw", mix(m.draw, mk?.[1]), o.d ?? null, s), price("Away", mix(m.away, mk?.[2]), o.a ?? null, s),
    price("Over 2.5", over, o.over ?? null, s), price("Under 2.5", 1 - over, o.under ?? null, s),
  ];
  const value = prices.filter((p) => isValue(p, s)).sort((a, b) => b.ev! - a.ev!);
  return {
    e, grid, m, share, half1, half2, prices, value, overround1x2: x12, overroundOU: ou,
    corners: corners ? { total: corners.lambdaHome + corners.lambdaAway, lines: countLines(corners.lambdaHome + corners.lambdaAway, 8) } : null,
    cards: cards ? { total: cards.lambdaHome + cards.lambdaAway, lines: countLines(cards.lambdaHome + cards.lambdaAway, 2) } : null,
  };
}

// ---------------- form ----------------

export const result = (g: Game, team: string) => {
  if (g.hg === null || g.ag === null) return "";
  const f = g.home === team ? g.hg : g.ag, a = g.home === team ? g.ag : g.hg;
  return f > a ? "W" : f < a ? "L" : "D";
};
export function form(history: Game[], home: string, away: string, before: string) {
  const played = history.filter((g) => g.hg !== null && g.date < before).reverse();
  return {
    homeAtHome: played.filter((g) => g.home === home).slice(0, 5),
    awayAway: played.filter((g) => g.away === away).slice(0, 5),
    h2h: played.filter((g) => (g.home === home && g.away === away) || (g.home === away && g.away === home)).slice(0, 5),
  };
}

/** Home, away and overall table for one season. */
export function tables(history: Game[], season: string) {
  type T = { team: string; p: number; w: number; d: number; l: number; gf: number; ga: number; pts: number };
  const make = () => new Map<string, T>();
  const all = make(), home = make(), away = make();
  const add = (map: Map<string, T>, team: string, f: number, a: number) => {
    const t = map.get(team) ?? { team, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    t.p++; t.gf += f; t.ga += a;
    if (f > a) { t.w++; t.pts += 3; } else if (f < a) t.l++; else { t.d++; t.pts++; }
    map.set(team, t);
  };
  for (const g of history) {
    if (g.season !== season || g.hg === null || g.ag === null) continue;
    add(all, g.home, g.hg, g.ag); add(all, g.away, g.ag, g.hg);
    add(home, g.home, g.hg, g.ag); add(away, g.away, g.ag, g.hg);
  }
  const sort = (m: Map<string, T>) => [...m.values()].sort((a, b) => b.pts - a.pts || b.gf - b.ga - (a.gf - a.ga) || b.gf - a.gf || a.team.localeCompare(b.team));
  return { all: sort(all), home: sort(home), away: sort(away) };
}

// ---------------- accumulators ----------------

export type Leg = { league: string; game: Game; label: string; p: number; odds: number; ev: number };
export type Acca = { legs: Leg[]; odds: number; p: number; ev: number; stake: number };

/** Every priced selection for upcoming fixtures in the window, one row per market with bookmaker odds. */
export function legs(all: Game[][], s: Settings): Leg[] {
  const from = new Date().toISOString().slice(0, 10);
  const to = new Date(Date.now() + s.accaDays * 86400000).toISOString().slice(0, 10);
  const out: Leg[] = [];
  const adjs = loadAdj();
  for (const games of all) {
    for (const g of games) {
      if (g.hg !== null || g.date < from || g.date > to) continue;
      const pr = predict(games, g.home, g.away, g.date, s, { h: g.oddH, d: g.oddD, a: g.oddA, over: g.oddOver, under: g.oddUnder }, adjs[fixtureKey(g)]);
      if (!pr) continue;
      for (const x of pr.prices) if (x.odds && x.odds >= s.accaMinOdds) out.push({ league: g.league, game: g, label: x.label, p: x.p, odds: x.odds, ev: x.ev! });
    }
  }
  return out;
}

const key = (l: Leg) => fixtureKey(l.game);

/**
 * Picks n legs from different matches. "likely": highest model probability (the safest-looking acca).
 * "value": legs inside the value band, best EV first. Matches are independent, so probabilities multiply.
 */
/** `avoid`: fixtures (league|date|home|away) already used elsewhere, so one result can't sink two accas. */
export function acca(pool: Leg[], n: number, mode: "likely" | "value", s: Settings, avoid: Set<string> = new Set()): Acca | null {
  const cands = mode === "value" ? pool.filter((l) => isValue(l, s)).sort((a, b) => b.ev - a.ev) : [...pool].sort((a, b) => b.p - a.p || b.ev - a.ev);
  const chosen: Leg[] = [];
  const used = new Set<string>(avoid);
  for (const l of cands) {
    if (used.has(key(l))) continue;
    chosen.push(l);
    used.add(key(l));
    if (chosen.length === n) break;
  }
  if (chosen.length < n) return null;
  const odds = chosen.reduce((x, l) => x * l.odds, 1);
  const p = chosen.reduce((x, l) => x * l.p, 1);
  const b = odds - 1;
  const stake = Math.max(0, ((b * p - (1 - p)) / b) * s.kellyFraction);
  return { legs: chosen, odds, p, ev: p * odds - 1, stake };
}

/**
 * The four suggested accas, built in a fixed order so none shares a match with another or with `avoid`
 * (matches already in open picks). The same set comes back whichever size is on screen.
 */
export function accaSet(pool: Leg[], s: Settings, avoid: Set<string>) {
  const taken = new Set(avoid);
  const out: Record<string, Acca | null> = {};
  for (const [mode, n] of [["value", 5], ["value", 3], ["likely", 5], ["likely", 3]] as const) {
    const a = acca(pool, n, mode, s, taken);
    if (a) for (const l of a.legs) taken.add(key(l));
    out[`${mode}${n}`] = a;
  }
  return out as { value5: Acca | null; value3: Acca | null; likely5: Acca | null; likely3: Acca | null };
}

// ---------------- saved picks (kept on this phone only) ----------------

export type PickLeg = { league: string; date: string; home: string; away: string; label: string; odds: number; p: number };
export type Pick = { id: string; savedAt: string; stake: number; legs: PickLeg[] };
export type LegStatus = "won" | "lost" | "pending" | "missing";

const PICKS = "fp:picks";
export function loadPicks(): Pick[] {
  try {
    const v = JSON.parse(localStorage.getItem(PICKS) ?? "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
export function savePicks(list: Pick[]) {
  try {
    localStorage.setItem(PICKS, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}
export const legKey = (l: { league: string; date: string; home: string; away: string; label: string }) => `${l.league}|${l.date}|${l.home}|${l.away}|${l.label}`;
export const pickKey = (p: Pick) => p.legs.map(legKey).sort().join("+");

/** Grades one leg against the stored results. "missing": two days past and no result (postponed or renamed). */
export function gradeLeg(leg: PickLeg, games: Game[] | undefined, today = new Date().toISOString().slice(0, 10)): LegStatus {
  const g = games?.find((x) => x.date === leg.date && x.home === leg.home && x.away === leg.away);
  if (!g || g.hg === null || g.ag === null) {
    const late = new Date(Date.parse(leg.date) + 2 * 86400000).toISOString().slice(0, 10);
    return today > late ? "missing" : "pending";
  }
  const h = g.hg, a = g.ag;
  const won = { Home: h > a, Draw: h === a, Away: h < a, "Over 2.5": h + a > 2.5, "Under 2.5": h + a < 2.5 }[leg.label as "Home"];
  return won === undefined ? "pending" : won ? "won" : "lost";
}

/** The closing price for a saved leg, once the results file has it (2019/20 on, market average). */
export function closingFor(leg: PickLeg, games: Game[] | undefined): number | null {
  const g = games?.find((x) => x.date === leg.date && x.home === leg.home && x.away === leg.away);
  if (!g) return null;
  return ({ Home: g.closeH, Draw: g.closeD, Away: g.closeA, "Over 2.5": g.closeOver, "Under 2.5": g.closeUnder } as Record<string, number | null>)[leg.label] ?? null;
}

/** Across every saved leg with a closing price: how often the price taken beat it, and by how much on average. */
export function closingSummary(picks: Pick[], games: Map<string, Game[]>) {
  const seen = new Set<string>();
  let n = 0, beat = 0, sum = 0;
  for (const p of picks) for (const l of p.legs) {
    const k = legKey(l);
    if (seen.has(k)) continue;
    seen.add(k);
    const c = closingFor(l, games.get(l.league));
    if (!c) continue;
    n++; sum += l.odds / c - 1; beat += l.odds > c ? 1 : 0;
  }
  return { n, beat, avg: n ? sum / n : 0 };
}

/** A single wins if its leg wins; an acca needs every leg. */
export function gradePick(p: Pick, games: Map<string, Game[]>, today?: string) {
  const legs = p.legs.map((l) => gradeLeg(l, games.get(l.league), today));
  const status: LegStatus = legs.includes("lost") ? "lost" : legs.every((x) => x === "won") ? "won" : legs.includes("missing") ? "missing" : "pending";
  const odds = p.legs.reduce((x, l) => x * l.odds, 1);
  const profit = status === "won" ? p.stake * (odds - 1) : status === "lost" ? -p.stake : 0;
  return { legs, status, odds, profit };
}
