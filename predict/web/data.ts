// Loads match data from the API and turns it into model output.
import { countLines, DEFAULTS, ev, expectancy, fairOdds, kelly, markets, overround, scoreGrid, type Match, type Options } from "../engine";

export type Game = Match & {
  league: string; season: string; time?: string;
  hht: number | null; aht: number | null; hc: number | null; ac: number | null;
  hy: number | null; ay: number | null; hr: number | null; ar: number | null;
  oddH: number | null; oddD: number | null; oddA: number | null; oddOver: number | null; oddUnder: number | null;
};
export type League = { code: string; country: string; name: string; matches: number; lastResult: string | null; fixtures: number };

async function get<T>(path: string): Promise<T> {
  const r = await fetch(path, { credentials: "include" });
  if (!r.ok) throw new Error(r.status === 403 ? "Not signed in. Reload the page to sign in." : `Couldn't load data (${r.status})`);
  return r.json();
}
export const loadLeagues = () => get<League[]>("/api/leagues");
export const loadStatus = () => get<{ loads: { at: string; note: string }[]; unmapped: { country: string; name: string; league: string; firstSeen: string }[] }>("/api/status");
export async function loadGames(league: string): Promise<Game[]> {
  const rows = await get<(string | number | null)[][]>(`/api/matches/${league}`);
  return rows.map((r) => ({
    league, date: r[0] as string, home: r[1] as string, away: r[2] as string,
    hg: r[3] as number | null, ag: r[4] as number | null, hht: r[5] as number | null, aht: r[6] as number | null,
    hc: r[7] as number | null, ac: r[8] as number | null, hy: r[9] as number | null, ay: r[10] as number | null,
    hr: r[11] as number | null, ar: r[12] as number | null,
    oddH: r[13] as number | null, oddD: r[14] as number | null, oddA: r[15] as number | null,
    oddOver: r[16] as number | null, oddUnder: r[17] as number | null, season: r[18] as string,
  }));
}

// ---------------- settings ----------------

export type Settings = Options & { rho: number; kellyFraction: number; minEdge: number };
export const DEFAULT_SETTINGS: Settings = { ...DEFAULTS, rho: 0, kellyFraction: 0.25, minEdge: 0.03 };
export function loadSettings(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem("fp:settings") ?? "{}") };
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
export function predict(history: Game[], home: string, away: string, date: string, s: Settings, odds?: { h?: number | null; d?: number | null; a?: number | null; over?: number | null; under?: number | null }) {
  const played = history.filter((g) => g.hg !== null);
  const e = expectancy(played, home, away, date, s);
  if (!e) return null;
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
  const prices = [
    price("Home", m.home, o.h ?? null, s), price("Draw", m.draw, o.d ?? null, s), price("Away", m.away, o.a ?? null, s),
    price("Over 2.5", m.over["2.5"], o.over ?? null, s), price("Under 2.5", m.under["2.5"], o.under ?? null, s),
  ];
  const value = prices.filter((p) => p.ev !== null && p.ev >= s.minEdge).sort((a, b) => b.ev! - a.ev!);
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
