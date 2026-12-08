import "./app.css";
import { createContext, StrictMode, useContext, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Grid } from "../engine.ts";
import { fractional, parseOdds } from "./odds";
import { accaBacktest, replay, score, type BtParams, type BtRow } from "../backtest.ts";
import {
  DEFAULT_SETTINGS, MODEL_V2, NO_ADJ, accaSet, closingFor, closingSummary, fixtureKey, form, loadAdj, loadNews, loadParams, saveAdj, suggestCut, gradePick, legKey, loadPicks, pickKey, savePicks, isValue, legs, loadGames, loadLeagues, loadSettings, loadStatus, predict, result, saveSettings, tables,
  type Acca, type Adj, type Game, type News, type TunedParams, type TunedReport, type Pick, type PickLeg, type League, type Prediction, type Price, type Settings,
} from "./data";

const pct = (p: number) => `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`;
// Set by App on every render from the user's setting, so every price on screen uses the same format.
let oddsFormat: "decimal" | "fractional" = "decimal";
const odds2 = (o: number | null | undefined) => (o && Number.isFinite(o) ? (oddsFormat === "fractional" ? fractional(o) : o.toFixed(2)) : "–");
const evText = (e: number | null) => (e === null ? "–" : `${e > 0 ? "+" : ""}${(e * 100).toFixed(1)}%`);
const day = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
const today = () => new Date().toISOString().slice(0, 10);

function useHash() {
  const [h, setH] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => { setH(location.hash.slice(1) || "/"); scrollTo(0, 0); };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return h;
}
const matchLink = (g: { league: string; date: string; home: string; away: string }) =>
  `#/m/${g.league}/${g.date}/${encodeURIComponent(g.home)}/${encodeURIComponent(g.away)}`;

// ---------------- saved picks ----------------

type PicksApi = { picks: Pick[]; toggle: (legs: PickLeg[]) => void; has: (legs: PickLeg[]) => boolean; update: (id: string, change: Partial<Pick> | null) => void };
const PicksCtx = createContext<PicksApi>({ picks: [], toggle: () => {}, has: () => false, update: () => {} });
function usePicksState(): PicksApi {
  const [picks, setPicks] = useState<Pick[]>(loadPicks);
  const set = (list: Pick[]) => { setPicks(list); savePicks(list); };
  const keyOf = (legs: PickLeg[]) => legs.map(legKey).sort().join("+");
  return {
    picks,
    has: (legs) => picks.some((p) => pickKey(p) === keyOf(legs)),
    toggle: (legs) => {
      const k = keyOf(legs);
      if (picks.some((p) => pickKey(p) === k)) set(picks.filter((p) => pickKey(p) !== k));
      else set([{ id: crypto.randomUUID(), savedAt: new Date().toISOString(), stake: 1, legs }, ...picks]);
    },
    update: (id, change) => set(change === null ? picks.filter((p) => p.id !== id) : picks.map((p) => (p.id === id ? { ...p, ...change } : p))),
  };
}
function SaveBtn({ legs, label = "Save" }: { legs: PickLeg[]; label?: string }) {
  const { has, toggle } = useContext(PicksCtx);
  const on = has(legs);
  return (
    <button className={`save${on ? " on" : ""}`} aria-pressed={on} aria-label={on ? "Remove from my picks" : "Save to my picks"} onClick={(e) => { e.preventDefault(); toggle(legs); }}>
      {on ? "Saved" : label}
    </button>
  );
}
type Fixture = { league: string; date: string; home: string; away: string };

type AdjApi = { all: Record<string, Adj>; get: (f: Fixture) => Adj | undefined; set: (f: Fixture, a: Adj) => void };
const AdjCtx = createContext<AdjApi>({ all: {}, get: () => undefined, set: () => {} });
function useAdjState(): AdjApi {
  const [all, setAll] = useState<Record<string, Adj>>(loadAdj);
  return {
    all,
    get: (f) => all[fixtureKey(f)],
    set: (f, a) => { const next = { ...all, [fixtureKey(f)]: a }; setAll(next); saveAdj(next); },
  };
}
const adjusted = (a?: Adj) => !!a && Object.values(a).some((x) => x !== 0);

function useNews(league: string | undefined) {
  const [n, setN] = useState<News | null>(null);
  useEffect(() => { if (league) loadNews(league).then(setN, () => setN(null)); }, [league]);
  return n;
}

function TeamNews({ f, games }: { f: Fixture; games: Game[] }) {
  const news = useNews(f.league);
  const { get, set } = useContext(AdjCtx);
  const a = get(f) ?? NO_ADJ;
  if (!news) return null;
  const side = (team: string) => news.absences.filter((x) => x.team === team && x.date === f.date);
  const key = new Map(news.keyPlayers.map((k) => [k.apiPlayer, k]));
  const sh = suggestCut(f.home, news, games, f.date), sa = suggestCut(f.away, news, games, f.date);
  const slider = (k: keyof Adj, label: string) => (
    <label className="adj"><span>{label}</span>
      <input type="range" min={-30} max={30} step={5} value={a[k]} onChange={(e) => set(f, { ...a, [k]: Number(e.target.value) })} />
      <output>{a[k] > 0 ? "+" : ""}{a[k]}%</output></label>
  );
  return (
    <section className="card"><h2>Team news</h2>
      {[f.home, f.away].map((team) => {
        const list = side(team);
        return (
          <div key={team}>
            <h3>{team}</h3>
            {!list.length ? <p className="muted small">No reported absences.</p> : (
              <ul className="news">{list.map((x) => {
                const k = key.get(x.apiPlayer);
                return <li key={x.apiPlayer}><span className={`tag ${x.type === "Missing Fixture" ? "out" : "doubt"}`}>{x.type === "Missing Fixture" ? "Out" : "Doubt"}</span>
                  <span>{x.player}{k ? <strong className="key"> {k.goals} goals, {k.assists} assists</strong> : null}<small className="muted"> {x.reason}</small></span></li>;
              })}</ul>
            )}
          </div>
        );
      })}
      {(sh.cut > 0 || sa.cut > 0) && (
        <div className="suggest">
          <p className="small">Key players missing: {[...sh.who, ...sa.who].join(", ")}. Suggested: {sh.cut ? `${f.home} attack −${sh.cut}%` : ""}{sh.cut && sa.cut ? ", " : ""}{sa.cut ? `${f.away} attack −${sa.cut}%` : ""}.</p>
          <button className="btn" onClick={() => set(f, { ...a, ha: -sh.cut, aa: -sa.cut })}>Apply suggestion</button>
        </div>
      )}
      <details className="adjs" open={adjusted(a)}>
        <summary>Adjust for team news{adjusted(a) ? " (on)" : ""}</summary>
        {slider("ha", `${f.home} attack`)}{slider("hd", `${f.home} defence (+ = leakier)`)}
        {slider("aa", `${f.away} attack`)}{slider("ad", `${f.away} defence (+ = leakier)`)}
        <button className="link-btn" onClick={() => set(f, NO_ADJ)}>Reset</button>
        <p className="muted small">Changes apply to this match everywhere, including accas, on this phone.</p>
      </details>
    </section>
  );
}

// ---------------- shared pieces ----------------

function Bars({ m }: { m: { home: number; draw: number; away: number } }) {
  return (
    <div className="bars" aria-label={`Home ${pct(m.home)}, draw ${pct(m.draw)}, away ${pct(m.away)}`}>
      <span className="b h" style={{ flexGrow: m.home }}>{pct(m.home)}</span>
      <span className="b d" style={{ flexGrow: m.draw }}>{pct(m.draw)}</span>
      <span className="b a" style={{ flexGrow: m.away }}>{pct(m.away)}</span>
    </div>
  );
}

function PriceTable({ rows, s, fixture }: { rows: Price[]; s: Settings; fixture?: Fixture }) {
  return (
    <table className="t">
      <thead><tr><th>Market</th><th>Model</th><th>Fair</th><th>Odds</th><th>EV</th><th>Stake</th>{fixture && <th><span className="sr">Save</span></th>}</tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className={isValue(r, s) ? "value" : ""}>
            <th scope="row">{r.label}</th><td>{pct(r.p)}</td><td>{odds2(r.fair)}</td><td>{odds2(r.odds)}</td>
            <td>{evText(r.ev)}</td><td>{r.stake ? `${(r.stake * 100).toFixed(1)}%` : "–"}</td>
            {fixture && <td>{r.odds ? <SaveBtn legs={[{ ...fixture, label: r.label, odds: r.odds, p: r.p }]} label="+" /> : null}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ProbTable({ rows }: { rows: [string, number][] }) {
  return (
    <table className="t">
      <tbody>{rows.map(([k, v]) => <tr key={k}><th scope="row">{k}</th><td>{pct(v)}</td><td>{odds2(1 / v)}</td></tr>)}</tbody>
    </table>
  );
}

function Heatmap({ grid }: { grid: Grid }) {
  const n = 6;
  const max = Math.max(...grid.slice(0, n).flatMap((r) => r.slice(0, n)));
  return (
    <div className="heat" role="table" aria-label="Score probabilities, home goals down, away goals across">
      <div role="row" className="hr"><span />{Array.from({ length: n }, (_, a) => <span key={a} role="columnheader">{a}</span>)}</div>
      {grid.slice(0, n).map((row, h) => (
        <div role="row" className="hr" key={h}>
          <span role="rowheader">{h}</span>
          {row.slice(0, n).map((p, a) => (
            <span key={a} role="cell" style={{ background: `rgba(34,197,94,${(p / max) * 0.85})` }} title={`${h}-${a}: ${pct(p)}`}>{(p * 100).toFixed(1)}</span>
          ))}
        </div>
      ))}
    </div>
  );
}

function Form({ games, team }: { games: Game[]; team: string }) {
  if (!games.length) return <p className="muted">No games yet.</p>;
  return (
    <ul className="form">
      {games.map((g) => (
        <li key={g.date + g.home}>
          <span className={`r ${result(g, team)}`}>{result(g, team)}</span>
          <span className="fx">{g.home} {g.hg}–{g.ag} {g.away}</span>
          <span className="muted small">{day(g.date)}</span>
        </li>
      ))}
    </ul>
  );
}

// ---------------- screens ----------------

function Fixtures({ sets, leagues, s }: { sets: { league: string; games: Game[] }[]; leagues: League[]; s: Settings }) {
  const [valueOnly, setValueOnly] = useState(false);
  const { all: adjs } = useContext(AdjCtx);
  const [news, setNews] = useState(new Map<string, News>());
  const codes = sets.map((x) => x.league).join(",");
  useEffect(() => {
    Promise.all(sets.map((x) => loadNews(x.league).then((n) => [x.league, n] as const).catch(() => null)))
      .then((r) => setNews(new Map(r.filter((x): x is readonly [string, News] => !!x))));
  }, [codes]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = (c: string) => leagues.find((l) => l.code === c)?.name ?? c;
  const rows = useMemo(() => {
    const t = today();
    return sets
      .flatMap(({ league, games }) => games.filter((g) => g.hg === null && g.date >= t).map((g) => {
        const f = { ...g, league };
        return { g: f, p: predict(games, g.home, g.away, g.date, s, { h: g.oddH, d: g.oddD, a: g.oddA, over: g.oddOver, under: g.oddUnder }, adjs[fixtureKey(f)]) };
      }))
      .sort((x, y) => (x.g.date + (x.g.time ?? "")).localeCompare(y.g.date + (y.g.time ?? "")) || x.g.league.localeCompare(y.g.league));
  }, [sets, s, adjs]);
  const keyOut = (g: Game) => {
    const n = news.get(g.league);
    if (!n) return 0;
    const key = new Set(n.keyPlayers.map((k) => k.apiPlayer));
    return n.absences.filter((x) => x.date === g.date && (x.team === g.home || x.team === g.away) && key.has(x.apiPlayer) && x.type === "Missing Fixture").length;
  };
  const outCount = (g: Game) => news.get(g.league)?.absences.filter((x) => x.date === g.date && (x.team === g.home || x.team === g.away)).length ?? 0;
  const shown = valueOnly ? rows.filter((r) => r.p && r.p.value.length) : rows;
  if (!sets.length) return <p className="card muted">Choose at least one league with the Leagues button.</p>;
  if (!rows.length) return <p className="card muted">No upcoming fixtures in your leagues yet. They appear after football-data's Tuesday and Friday updates.</p>;
  let last = "";
  return (
    <>
      <label className="toggle">
        <input type="checkbox" checked={valueOnly} onChange={(e) => setValueOnly(e.target.checked)} />
        Only fixtures with value ({rows.filter((r) => r.p && r.p.value.length).length} of {rows.length})
      </label>
      {valueOnly && !shown.length && <p className="card muted">No value bets in these fixtures at your current settings.</p>}
      <ul className="fixtures">
        {shown.map(({ g, p }) => {
          const head = g.date !== last ? <li className="day" key={"d" + g.date}>{day(g.date)}</li> : null;
          last = g.date;
          return [
            head,
            <li key={g.league + g.date + g.home}>
              <a className="card fixture" href={matchLink(g)}>
                <span className="muted small">{name(g.league)}{g.time ? ` · ${g.time}` : ""}</span>
                <div className="teams"><span>{g.home}</span><span className="muted">v</span><span>{g.away}</span></div>
                {p ? (
                  <>
                    <Bars m={p.m} />
                    <div className="chips">
                      <span>O2.5 {pct(p.m.over["2.5"])}</span><span>BTTS {pct(p.m.bttsYes)}</span>
                      <span>xG {p.e.lambdaHome.toFixed(2)}–{p.e.lambdaAway.toFixed(2)}</span>
                      {keyOut(g) > 0 ? <span className="newschip">{keyOut(g)} key player{keyOut(g) > 1 ? "s" : ""} out</span>
                        : outCount(g) > 0 ? <span>{outCount(g)} absent</span> : null}
                      {adjusted(adjs[fixtureKey(g)]) && <span className="newschip">Adjusted</span>}
                      {p.value.map((v) => <span key={v.label} className="val">{v.label} @ {odds2(v.odds)} {evText(v.ev)}</span>)}
                    </div>
                  </>
                ) : <p className="muted small">Not enough games yet to predict.</p>}
              </a>
            </li>,
          ];
        })}
      </ul>
    </>
  );
}

function MatchView({ games, home, away, date, s, odds, fixture }: { games: Game[]; home: string; away: string; date: string; s: Settings; odds?: Parameters<typeof predict>[5]; fixture?: Fixture }) {
  const { get } = useContext(AdjCtx);
  const adj = fixture ? get(fixture) : undefined;
  const p: Prediction | null = useMemo(() => predict(games, home, away, date, s, odds, adj), [games, home, away, date, s, odds, adj]);
  const f = useMemo(() => form(games, home, away, date), [games, home, away, date]);
  if (!p) return <p className="card">Not enough venue games for one of these teams yet (needs {s.minGames}).</p>;
  const { m, e } = p;
  const r = m.resultBtts, ro = m.resultOver25;
  return (
    <div className="stack">
      {fixture && <TeamNews f={fixture} games={games} />}
      <section className="card">
        <Bars m={m} />
        {adjusted(adj) && <p className="small warn">Adjusted for team news.</p>}
        <p className="muted small">Expected goals {e.lambdaHome.toFixed(2)} – {e.lambdaAway.toFixed(2)}. Most likely scores: {m.topScores.map((x) => `${x.home}-${x.away} (${pct(x.p)})`).join(", ")}.</p>
      </section>
      <section className="card"><h2>Prices and value</h2><PriceTable rows={p.prices} s={s} fixture={fixture} />
        {s.blend > 0 && <p className="muted small">"Model" here is {Math.round((1 - s.blend) * 100)}% model, {Math.round(s.blend * 100)}% bookmaker prices (Settings).</p>}
        <p className="muted small">Bookmaker margin: 1X2 {p.overround1x2 === null ? "–" : pct(p.overround1x2)}, O/U {p.overroundOU === null ? "–" : pct(p.overroundOU)}. Stake is {s.kellyFraction * 100}% Kelly, as a share of your bank.</p>
      </section>
      <section className="card"><h2>Score probabilities</h2><Heatmap grid={p.grid} /></section>
      <section className="card"><h2>Result markets</h2>
        <ProbTable rows={[["Double chance 1X", m.doubleChance["1X"]], ["Double chance X2", m.doubleChance.X2], ["Double chance 12", m.doubleChance["12"]],
          ["Draw no bet: home", m.drawNoBet.home], ["Draw no bet: away", m.drawNoBet.away], ["Both teams score", m.bttsYes], ["Not both to score", m.bttsNo]]} />
      </section>
      <section className="card"><h2>Result and both to score</h2>
        <ProbTable rows={[["Home & yes", r.homeYes], ["Home & no", r.homeNo], ["Draw & yes", r.drawYes], ["Draw & no (0-0)", r.drawNo], ["Away & yes", r.awayYes], ["Away & no", r.awayNo]]} />
      </section>
      <section className="card"><h2>Result and goals</h2>
        <ProbTable rows={[["Home & over 2.5", ro.homeOver], ["Home & under 2.5", ro.homeUnder], ["Draw & over 2.5", ro.drawOver], ["Draw & under 2.5", ro.drawUnder], ["Away & over 2.5", ro.awayOver], ["Away & under 2.5", ro.awayUnder]]} />
      </section>
      <section className="card"><h2>Goals by half</h2>
        <table className="t">
          <thead><tr><th>Over</th><th>Full time</th><th>1st half</th><th>2nd half</th></tr></thead>
          <tbody>{["0.5", "1.5", "2.5", "3.5"].map((l) => <tr key={l}><th scope="row">{l}</th><td>{pct(m.over[l])}</td><td>{pct(p.half1.over[l])}</td><td>{pct(p.half2.over[l])}</td></tr>)}</tbody>
        </table>
        <p className="muted small">{pct(p.share)} of goals in this league come before half-time.</p>
      </section>
      {(p.corners || p.cards) && (
        <section className="card"><h2>Corners and cards</h2>
          {[["Corners", p.corners], ["Cards", p.cards]].map(([name, c]) => c && typeof c !== "string" && (
            <div key={name as string}>
              <p className="small"><strong>{name as string}</strong>, expected {c.total.toFixed(1)}</p>
              <table className="t"><thead><tr><th>Line</th><th>Under</th><th>Exactly</th><th>Over</th></tr></thead>
                <tbody>{c.lines.map((x) => <tr key={x.line}><th scope="row">{x.line}</th><td>{pct(x.under)}</td><td>{pct(x.exactly)}</td><td>{pct(x.over)}</td></tr>)}</tbody></table>
            </div>
          ))}
        </section>
      )}
      <section className="card"><h2>Form</h2>
        <h3>{home} at home</h3><Form games={f.homeAtHome} team={home} />
        <h3>{away} away</h3><Form games={f.awayAway} team={away} />
        <h3>Head to head</h3><Form games={f.h2h} team={home} />
      </section>
      <section className="card"><h2>Model inputs</h2>
        <table className="t"><tbody>
          <tr><th scope="row">{home} home attack</th><td>{e.inputs.homeAttack.toFixed(2)}</td></tr>
          <tr><th scope="row">{home} home defence</th><td>{e.inputs.homeDefence.toFixed(2)}</td></tr>
          <tr><th scope="row">{away} away attack</th><td>{e.inputs.awayAttack.toFixed(2)}</td></tr>
          <tr><th scope="row">{away} away defence</th><td>{e.inputs.awayDefence.toFixed(2)}</td></tr>
          <tr><th scope="row">League home / away goals</th><td>{e.inputs.leagueHomeGoals.toFixed(2)} / {e.inputs.leagueAwayGoals.toFixed(2)}</td></tr>
          <tr><th scope="row">Venue games used</th><td>{e.inputs.homeGames} / {e.inputs.awayGames}</td></tr>
        </tbody></table>
        <p className="muted small">Strength 1.00 is league average. Above 1 attacks better or defends worse.</p>
      </section>
    </div>
  );
}

function AccaCard({ a, title, leagues }: { a: Acca | null; title: string; leagues: League[] }) {
  const name = (c: string) => leagues.find((l) => l.code === c)?.name ?? c;
  return (
    <section className="card acca">
      <h2>{title}</h2>
      {!a ? <p className="muted small">Not enough suitable selections in this window.</p> : (
        <>
          <ul className="legs">
            {a.legs.map((l) => (
              <li key={l.league + l.game.date + l.game.home + l.label}>
                <a href={matchLink(l.game)}>
                  <span className="sel">{l.label === "Home" ? l.game.home : l.label === "Away" ? l.game.away : l.label}</span>
                  <span className="muted small">{l.game.home} v {l.game.away} · {name(l.league)} · {day(l.game.date)}</span>
                </a>
                <span className="lo">{odds2(l.odds)}<small className="muted">{pct(l.p)}</small></span>
              </li>
            ))}
          </ul>
          <SaveBtn legs={a.legs.map((l) => ({ league: l.league, date: l.game.date, home: l.game.home, away: l.game.away, label: l.label, odds: l.odds, p: l.p }))} label="Save acca" />
          <p className="sum">Odds <strong>{odds2(a.odds)}</strong> · model chance <strong>{pct(a.p)}</strong> · EV <strong className={a.ev > 0 ? "pos" : "neg"}>{evText(a.ev)}</strong>{a.stake > 0 ? <> · stake {(a.stake * 100).toFixed(1)}%</> : null}</p>
        </>
      )}
    </section>
  );
}

function Accas({ all, leagues, chosen, s }: { all: Game[][] | null; leagues: League[]; chosen: string[]; s: Settings }) {
  const [scope, setScope] = useState("MINE");
  const [size, setSize] = useState(3);
  const [skipOpen, setSkipOpen] = useState(true);
  const { picks } = useContext(PicksCtx);
  // Matches in saved picks that haven't been played yet.
  const today = new Date().toISOString().slice(0, 10);
  const openFixtures = useMemo(() => new Set(picks.flatMap((p) => p.legs.filter((l) => l.date >= today).map((l) => fixtureKey(l)))), [picks, today]);
  const pool = useMemo(() => (all ? legs(all, s) : []), [all, s]);
  if (!all) return <p className="muted pad">Loading every league…</p>;
  const scoped = scope === "ALL" ? pool : scope === "MINE" ? pool.filter((l) => chosen.includes(l.league)) : pool.filter((l) => l.league === scope);
  const set = accaSet(scoped, s, skipOpen ? openFixtures : new Set());
  return (
    <div className="stack">
      <section className="card">
        <div className="pair">
          <label>Leagues<select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="MINE">Your leagues ({chosen.length})</option>
            <option value="ALL">All leagues</option>
            {leagues.map((l) => <option key={l.code} value={l.code}>{l.country} – {l.name} only</option>)}
          </select></label>
          <label>Size<select value={size} onChange={(e) => setSize(Number(e.target.value))}><option value={3}>3 legs</option><option value={5}>5 legs</option></select></label>
        </div>
        <p className="muted small">{new Set(scoped.map((l) => l.game.date + l.game.home)).size} fixtures in the next {s.accaDays} days. One leg per match; markets with bookmaker odds only (1X2 and over/under 2.5).</p>
      </section>
      <label className="tick small"><input type="checkbox" checked={skipOpen} onChange={(e) => setSkipOpen(e.target.checked)} /> Leave out matches already in my open picks{openFixtures.size ? ` (${openFixtures.size})` : ""}</label>
      <AccaCard a={set[`value${size}` as "value3"]} title={`${size}-fold value acca`} leagues={leagues} />
      <AccaCard a={set[`likely${size}` as "likely3"]} title={`${size}-fold most likely`} leagues={leagues} />
      <p className="muted small">No match appears in more than one of these accas (3 and 5 legs, value and most likely), so one result can't sink two.</p>
      <p className="muted small">Each leg's bookmaker margin multiplies in an acca, so a "most likely" acca usually has negative EV. The value acca only uses legs the model rates as value, and is still a long shot.</p>
    </div>
  );
}

const STATUS = { won: "Won", lost: "Lost", pending: "Waiting", missing: "No result" } as const;
function Picks({ leagues }: { leagues: League[] }) {
  const { picks, update } = useContext(PicksCtx);
  const [games, setGames] = useState(new Map<string, Game[]>());
  const [view, setView] = useState<"open" | "settled">("open");
  const codes = useMemo(() => [...new Set(picks.flatMap((p) => p.legs.map((l) => l.league)))], [picks]);
  useEffect(() => {
    const go = () => Promise.all(codes.map((c) => loadGames(c).then((g) => [c, g] as const).catch(() => [c, [] as Game[]] as const))).then((r) => setGames(new Map(r)));
    go();
    const t = setInterval(go, 5 * 60_000);
    const back = () => { if (document.visibilityState === "visible") go(); };
    document.addEventListener("visibilitychange", back);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", back); };
  }, [codes]);
  const graded = picks.map((p) => ({ p, g: gradePick(p, games) }));
  const settled = graded.filter((x) => x.g.status === "won" || x.g.status === "lost");
  const staked = settled.reduce((t, x) => t + x.p.stake, 0);
  const profit = settled.reduce((t, x) => t + x.g.profit, 0);
  const name = (c: string) => leagues.find((l) => l.code === c)?.name ?? c;
  const clv = closingSummary(picks, games);
  const shown = graded.filter((x) => (view === "settled") === (x.g.status === "won" || x.g.status === "lost"));
  if (!picks.length) return <p className="card muted">No saved picks yet. Tap + next to a price in a match, or Save acca on the Accas tab.</p>;
  return (
    <div className="stack">
      <section className="card">
        <p className="sum">Settled {settled.length} · won {settled.filter((x) => x.g.status === "won").length} · profit <strong className={profit >= 0 ? "pos" : "neg"}>{profit >= 0 ? "+" : ""}{profit.toFixed(2)}</strong> units{staked ? <> · return {((profit / staked) * 100).toFixed(1)}%</> : null}</p>
        {clv.n > 0 && (
          <p className="sum">Beat the closing price on <strong>{clv.beat} of {clv.n}</strong> legs, average <strong className={clv.avg >= 0 ? "pos" : "neg"}>{clv.avg >= 0 ? "+" : ""}{(clv.avg * 100).toFixed(1)}%</strong></p>
        )}
        <p className="muted small">Saved on this phone only. Results update after each data load. Closing prices arrive with the results file, usually a few days after the match{clv.n < 30 ? "; it takes 50 or more legs before beating the close means much" : ""}.</p>
        <div className="seg" role="tablist">
          <button role="tab" aria-selected={view === "open"} className={view === "open" ? "on" : ""} onClick={() => setView("open")}>Open ({graded.length - settled.length})</button>
          <button role="tab" aria-selected={view === "settled"} className={view === "settled" ? "on" : ""} onClick={() => setView("settled")}>Settled ({settled.length})</button>
        </div>
      </section>
      {shown.map(({ p, g }) => (
        <section className={`card pick ${g.status}`} key={p.id}>
          <div className="pick-head">
            <strong>{p.legs.length === 1 ? "Single" : `${p.legs.length}-fold acca`}</strong>
            <span className={`badge ${g.status}`}>{STATUS[g.status]}</span>
          </div>
          <ul className="legs">
            {p.legs.map((l, i) => (
              <li key={legKey(l)}>
                <a href={matchLink(l)}>
                  <span className="sel">{l.label === "Home" ? l.home : l.label === "Away" ? l.away : l.label}</span>
                  <span className="muted small">{l.home} v {l.away} · {name(l.league)} · {day(l.date)}</span>
                </a>
                <span className="lo">{odds2(l.odds)}<small className={`st ${g.legs[i]}`}>{STATUS[g.legs[i]]}</small>
                  {(() => { const c = closingFor(l, games.get(l.league)); return c ? <small className={l.odds > c ? "pos" : l.odds < c ? "neg" : "muted"} title="Closing price">closed {odds2(c)}</small> : null; })()}
                </span>
              </li>
            ))}
          </ul>
          <div className="pick-foot">
            <label>Stake <input inputMode="decimal" value={p.stake} onChange={(e) => update(p.id, { stake: Math.max(0, Number(e.target.value) || 0) })} /></label>
            <span>Odds <strong>{odds2(g.odds)}</strong>{g.status !== "pending" && g.status !== "missing" ? <> · <strong className={g.profit >= 0 ? "pos" : "neg"}>{g.profit >= 0 ? "+" : ""}{g.profit.toFixed(2)}</strong></> : null}</span>
            <button className="link-btn" onClick={() => update(p.id, null)}>Delete</button>
          </div>
        </section>
      ))}
    </div>
  );
}

const pp = (x: number) => `${(x * 100).toFixed(1)}%`;
const toSettings = (s: Settings, p: TunedParams): Settings => ({ ...s, halfLifeDays: p.halfLifeDays ?? Infinity, priorGames: p.priorGames, minGames: p.minGames, rho: p.rho, blend: p.blend, venue: p.venue ?? s.venue, sot: p.sot ?? s.sot });

function Tuned({ s, setS }: { s: Settings; setS: (s: Settings) => void }) {
  const [r, setR] = useState<TunedReport | null | undefined>(undefined);
  useEffect(() => { loadParams().then(setR, () => setR(null)); }, []);
  if (r === undefined) return null;
  if (!r) return <section className="card"><h2>Tuned settings</h2><p className="muted small">Not tuned yet. It runs after each data load.</p></section>;
  const rows: [string, TunedReport["tuned"] | null][] = [["Starting settings", r.defaults], ["Tuned", r.tuned], ["Tuned + blend", r.blended]];
  const desc = (p: TunedParams) => `form ${p.halfLifeDays ?? "∞"} days, shrink ${p.priorGames}, rho ${p.rho}${p.blend ? `, blend ${p.blend}` : ""}`;
  return (
    <section className="card"><h2>Tuned settings</h2>
      <p className="muted small">Chosen on older seasons, then tested on {r.holdoutSeasons.join(" and ")}, which tuning never saw. Lower log loss is better. Updated {new Date(r.at).toLocaleDateString("en-GB")}.</p>
      <div className="scroll"><table className="t">
        <thead><tr><th className="l">Version</th><th>Log loss</th><th>Right result</th><th>Value bets</th><th>Profit</th></tr></thead>
        <tbody>
          {rows.filter((x) => x[1]).map(([name, x]) => (
            <tr key={name}><th scope="row" className="l">{name}<br /><small className="muted">{desc(x!.params)}</small></th>
              <td>{x!.holdout.logLoss.toFixed(4)}</td><td>{pp(x!.holdout.accuracy)}</td><td>{x!.holdout.value.bets}</td>
              <td className={x!.holdout.value.profit >= 0 ? "pos" : "neg"}>{x!.holdout.value.profit.toFixed(1)}</td></tr>
          ))}
          <tr><th scope="row" className="l">Bookmakers</th><td>{r.tuned.holdout.vsMarket.market.toFixed(4)}</td><td colSpan={3} className="muted small">on the {r.tuned.holdout.vsMarket.matches} matches with prices</td></tr>
        </tbody>
      </table></div>
      <div className="rowbtns">
        <button className="btn" onClick={() => setS(toSettings(s, r.tuned.params))}>Use tuned</button>
        {r.blended && <button className="btn" onClick={() => setS(toSettings(s, r.blended!.params))}>Use tuned + blend</button>}
      </div>
    </section>
  );
}

function AccaTrack({ games, leagues, s }: { games: Game[]; leagues: League[]; s: Settings }) {
  const [scope, setScope] = useState<"one" | "all">("all");
  const [size, setSize] = useState(3);
  const [all, setAll] = useState<Game[][] | null>(null);
  useEffect(() => {
    if (scope !== "all" || all || !leagues.length) return;
    Promise.all(leagues.map((l) => loadGames(l.code))).then(setAll, () => setAll([]));
  }, [scope, all, leagues]);
  const prm: BtParams = { halfLifeDays: s.halfLifeDays, priorGames: s.priorGames, minGames: s.minGames, rho: s.rho, blend: s.blend, venue: s.venue, sot: s.sot };
  const rows = useMemo<BtRow[] | null>(() => {
    if (scope === "one") return replay(games, prm);
    return all ? all.flatMap((g) => replay(g, prm)) : null;
  }, [scope, games, all, s]); // eslint-disable-line react-hooks/exhaustive-deps
  const rule = { minEdge: s.minEdge, maxEdge: s.maxEdge, minProb: s.minProb, skip: s.skip };
  const res = useMemo(() => rows && (["value", "likely"] as const).map((mode) => [mode, accaBacktest(rows, { size, mode, rule, minOdds: s.accaMinOdds })] as const), [rows, size, s]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <section className="card"><h2>Accas</h2>
      <p className="muted small">One acca a week, 1 unit each, picked exactly as the Accas tab does, using only what was known before each game.</p>
      <div className="pair">
        <label>Leagues<select value={scope} onChange={(e) => setScope(e.target.value as "one" | "all")}><option value="all">Across all leagues</option><option value="one">This league only</option></select></label>
        <label>Size<select value={size} onChange={(e) => setSize(Number(e.target.value))}><option value={3}>3 legs</option><option value={5}>5 legs</option></select></label>
      </div>
      {!res ? <p className="muted small">Loading every league…</p> : res.map(([mode, r]) => (
        <div key={mode}>
          <h3>{mode === "value" ? "Value acca" : "Most likely acca"}</h3>
          <div className="scroll"><table className="t">
            <thead><tr><th className="l">Season</th><th>Accas</th><th>Landed</th><th>One leg short</th><th>Avg odds</th><th>Profit</th></tr></thead>
            <tbody>{[["All", r.total] as const, ...r.bySeason].map(([name, x]) => (
              <tr key={name}><th scope="row" className="l">{name}</th><td>{x.accas}</td><td>{x.landed}{x.accas ? <small className="muted"> ({pp(x.landed / x.accas)})</small> : null}</td>
                <td>{x.oneShort}</td><td>{odds2(x.avgOdds)}</td>
                <td className={x.profit >= 0 ? "pos" : "neg"}>{x.profit.toFixed(1)}{x.accas ? <small className="muted"> ({pp(x.profit / x.accas)})</small> : null}</td></tr>
            ))}</tbody>
          </table></div>
        </div>
      ))}
    </section>
  );
}

function Track({ games, leagues, s, setS }: { games: Game[]; leagues: League[]; s: Settings; setS: (s: Settings) => void }) {
  const res = useMemo(() => {
    const prm: BtParams = { halfLifeDays: s.halfLifeDays, priorGames: s.priorGames, minGames: s.minGames, rho: s.rho, blend: s.blend, venue: s.venue, sot: s.sot };
    const rows = replay(games, prm);
    const rule = { minEdge: s.minEdge, maxEdge: s.maxEdge, minProb: s.minProb, skip: s.skip };
    const seasons = [...new Set(rows.map((r) => r.game.season))].sort().reverse();
    return { all: score(rows, rule), seasons: seasons.map((x) => [x, score(rows.filter((r) => r.game.season === x), rule)] as const) };
  }, [games, s]);
  const { all } = res;
  return (
    <div className="stack">
      <section className="card"><h2>How these settings would have done</h2>
        <p className="muted small">Every past match in this league, predicted only from the games before it, with your current settings. Value bets are 1 unit each at the prices available before kick-off.</p>
        <div className="scroll"><table className="t">
          <thead><tr><th className="l">Season</th><th>Games</th><th>Right result</th><th>Log loss</th><th>Bookies</th><th>Value bets</th><th>Profit</th></tr></thead>
          <tbody>{[["All", all] as const, ...res.seasons].map(([name, x]) => (
            <tr key={name}><th scope="row" className="l">{name}</th><td>{x.matches}</td><td>{pp(x.accuracy)}</td><td>{x.logLoss.toFixed(3)}</td>
              <td>{Number.isFinite(x.vsMarket.market) ? x.vsMarket.market.toFixed(3) : "–"}</td><td>{x.value.bets}</td>
              <td className={x.value.profit >= 0 ? "pos" : "neg"}>{x.value.profit.toFixed(1)}{x.value.bets ? <small className="muted"> ({pp(x.value.profit / x.value.bets)})</small> : null}</td></tr>
          ))}</tbody>
        </table></div>
        <p className="muted small">Log loss: lower is better; "Bookies" is the same score for the bookmakers' own prices. Guessing every result at a third scores 1.099.</p>
      </section>
      <section className="card"><h2>Did the value bets beat the closing price?</h2>
        {all.value.clvN ? (
          <>
            <p className="sum">Beat the close on <strong>{pp(all.value.beatClose / all.value.clvN)}</strong> of {all.value.clvN} bets, average <strong className={all.value.clv >= 0 ? "pos" : "neg"}>{all.value.clv >= 0 ? "+" : ""}{pp(all.value.clv / all.value.clvN)}</strong></p>
            <p className="muted small">The closing price is the market's last word before kick-off and the best single guess at the true chance. Taking better prices than the close, on average, is the clearest sign of a real edge, and it shows long before profit does. Around zero or below means no edge, whatever the profit says.</p>
          </>
        ) : <p className="muted small">No closing prices loaded for this league yet. They come with results files from 2019/20 on.</p>}
      </section>
      <section className="card"><h2>Value bets by market</h2>
        <table className="t"><thead><tr><th className="l">Market</th><th>Bets</th><th>Profit</th><th>Return</th><th>vs close</th></tr></thead>
          <tbody>{Object.entries(all.value.byMarket).map(([k, v]) => <tr key={k}><th scope="row" className="l">{k}</th><td>{v.bets}</td><td className={v.profit >= 0 ? "pos" : "neg"}>{v.profit.toFixed(1)}</td><td>{pp(v.profit / v.bets)}</td><td className={v.clv >= 0 ? "pos" : "neg"}>{v.clvN ? `${v.clv >= 0 ? "+" : ""}${pp(v.clv / v.clvN)}` : "–"}</td></tr>)}</tbody></table>
      </section>
      <section className="card"><h2>Is it honest?</h2>
        <p className="muted small">When the model says a result has a given chance, how often did it happen? Close numbers mean the model can be trusted.</p>
        <table className="t"><thead><tr><th className="l">Model said</th><th>Times</th><th>Average said</th><th>Happened</th></tr></thead>
          <tbody>{all.calibration.filter((b) => b.n).map((b) => <tr key={b.from}><th scope="row" className="l">{b.from * 100}–{b.from * 100 + 10}%</th><td>{b.n}</td><td>{pp(b.predicted)}</td><td>{pp(b.actual)}</td></tr>)}</tbody></table>
      </section>
      <AccaTrack games={games} leagues={leagues} s={s} />
      <Tuned s={s} setS={setS} />
    </div>
  );
}

function WhatIf({ games, s }: { games: Game[]; s: Settings }) {
  const teams = useMemo(() => [...new Set(games.filter((g) => g.season === games[games.length - 1]?.season).flatMap((g) => [g.home, g.away]))].sort(), [games]);
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [o, setO] = useState({ h: "", d: "", a: "", over: "", under: "" });
  const num = parseOdds;
  const odds = useMemo(() => ({ h: num(o.h), d: num(o.d), a: num(o.a), over: num(o.over), under: num(o.under) }), [o]);
  return (
    <div className="stack">
      <section className="card">
        <div className="pair">
          <label>Home<select value={home} onChange={(e) => setHome(e.target.value)}><option value="">Choose…</option>{teams.map((t) => <option key={t}>{t}</option>)}</select></label>
          <label>Away<select value={away} onChange={(e) => setAway(e.target.value)}><option value="">Choose…</option>{teams.filter((t) => t !== home).map((t) => <option key={t}>{t}</option>)}</select></label>
        </div>
        <div className="odds">
          {(["h", "d", "a", "over", "under"] as const).map((k) => (
            <label key={k}>{{ h: "Home", d: "Draw", a: "Away", over: "Over 2.5", under: "Under 2.5" }[k]}
              <input placeholder={oddsFormat === "fractional" ? "5/2" : "3.50"} value={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.value })} /></label>
          ))}
        </div>
      </section>
      {home && away && <MatchView games={games} home={home} away={away} date={new Date(Date.now() + 86400000).toISOString().slice(0, 10)} s={s} odds={odds} />}
    </div>
  );
}

function Tables({ games }: { games: Game[] }) {
  const seasons = useMemo(() => [...new Set(games.map((g) => g.season))].sort().reverse(), [games]);
  const [season, setSeason] = useState(seasons[0] ?? "");
  const [kind, setKind] = useState<"all" | "home" | "away">("all");
  const t = useMemo(() => tables(games, season || seasons[0]), [games, season, seasons]);
  return (
    <section className="card">
      <div className="pair">
        <label>Season<select value={season} onChange={(e) => setSeason(e.target.value)}>{seasons.map((x) => <option key={x}>{x}</option>)}</select></label>
        <label>Table<select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}><option value="all">Overall</option><option value="home">Home</option><option value="away">Away</option></select></label>
      </div>
      <div className="scroll"><table className="t league">
        <thead><tr><th>#</th><th className="l">Team</th><th>P</th><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th><th>GD</th><th>Pts</th></tr></thead>
        <tbody>{t[kind].map((r, i) => <tr key={r.team}><td>{i + 1}</td><th scope="row" className="l">{r.team}</th><td>{r.p}</td><td>{r.w}</td><td>{r.d}</td><td>{r.l}</td><td>{r.gf}</td><td>{r.ga}</td><td>{r.gf - r.ga}</td><td><strong>{r.pts}</strong></td></tr>)}</tbody>
      </table></div>
    </section>
  );
}

function Status({ s, setS, leagues }: { s: Settings; setS: (s: Settings) => void; leagues: League[] }) {
  const [st, setSt] = useState<Awaited<ReturnType<typeof loadStatus>> | null>(null);
  useEffect(() => { loadStatus().then(setSt, () => setSt(null)); }, []);
  const field = (k: keyof Settings, label: string, step: number, help: string) => (
    <label className="setting"><span>{label}</span>
      <input type="number" step={step} value={Number.isFinite(s[k]) ? s[k] : ""} onChange={(e) => setS({ ...s, [k]: e.target.value === "" ? Infinity : Number(e.target.value) })} />
      <small className="muted">{help}</small></label>
  );
  return (
    <div className="stack">
      <section className="card"><h2>Model settings</h2>
        {field("halfLifeDays", "Form half-life (days)", 10, "A game this old counts half as much. Empty = all games count the same.")}
        {field("priorGames", "Shrinkage (games)", 1, "Pulls teams with few games towards average. 0 = off.")}
        {field("minGames", "Minimum venue games", 1, "Fewer than this and no prediction is made.")}
        {field("rho", "Dixon-Coles rho", 0.01, "Low-score correction, about −0.1 to 0. 0 = off.")}
        {field("blend", "Blend with bookmaker prices", 0.1, "0 = model only. 0.6 (the default) = 40% model, 60% bookmakers. In testing this picked better prices than the close more often.")}
        {field("sot", "Weight on shots on target", 0.1, "0 = goals only. 0.7 (the default) leans on shots on target, a steadier sign of form than goals.")}
        {field("venue", "Home and away games only", 0.1, "0 (the default) = rate teams on all their games, with home advantage. 1 = the original model: home games only for the home side.")}
        <label className="tick small"><input type="checkbox" checked={(s.skip ?? []).includes("Home")} onChange={(e) => setS({ ...s, skip: e.target.checked ? ["Home"] : [] })} /> Leave home wins out of value picks (they lost to the closing price in every test)</label>
        <button className="link small" onClick={() => setS({ ...s, ...MODEL_V2 })}>Reset model to the recommended settings</button>
        {field("kellyFraction", "Kelly fraction", 0.05, "0.25 = quarter Kelly.")}
        {field("minEdge", "Value from (EV)", 0.01, "Minimum edge to flag value. 0.05 = 5%.")}
        {field("maxEdge", "Value up to (EV)", 0.05, "Bigger edges are usually model error, so they aren't flagged. 0.3 = 30%.")}
        {field("minProb", "Ignore chances below", 0.05, "Long shots the model can't price well. 0.2 = 20%.")}
        {field("accaMinOdds", "Acca: minimum odds per leg", 0.05, "Stops accas filling up with near-certainties that add nothing.")}
        {field("accaDays", "Acca: days ahead", 1, "Fixtures from today up to this many days ahead.")}
        <label className="setting"><span>Odds format</span>
          <select value={s.oddsFormat} onChange={(e) => setS({ ...s, oddsFormat: e.target.value as Settings["oddsFormat"] })}>
            <option value="decimal">Decimal (2.50)</option><option value="fractional">Fractional (6/4)</option>
          </select></label>
        <button className="btn" onClick={() => setS({ ...DEFAULT_SETTINGS, oddsFormat: s.oddsFormat })}>Reset to defaults</button>
      </section>
      <section className="card"><h2>Data</h2>
        <table className="t"><thead><tr><th className="l">League</th><th>Matches</th><th>Latest result</th><th>Fixtures</th></tr></thead>
          <tbody>{leagues.map((l) => <tr key={l.code}><th scope="row" className="l">{l.country} {l.name}</th><td>{l.matches}</td><td>{l.lastResult ? day(l.lastResult) : "–"}</td><td>{l.fixtures}</td></tr>)}</tbody></table>
        {st && <>
          <p className="small">Last loads: {st.loads.map((x) => `${new Date(x.at).toLocaleString("en-GB")} (${x.note})`).join("; ") || "none"}</p>
          {st.unmapped.length > 0
            ? <p className="small warn">Team names in fixtures that don't match a team: {st.unmapped.map((u) => `${u.name} (${u.league})`).join(", ")}. Map them in predict/load/aliases.ts.</p>
            : <p className="small muted">All fixture team names matched.</p>}
          {st.newsUnmatched?.length > 0 && <p className="small warn">Team news names not matched yet: {st.newsUnmatched.map((u) => `${u.name} (${u.league})`).join(", ")}.</p>}
        </>}
      </section>
    </div>
  );
}

// ---------------- app ----------------

function LeaguePicker({ leagues, chosen, set }: { leagues: League[]; chosen: string[]; set: (c: string[]) => void }) {
  const [open, setOpen] = useState(false);
  const label = chosen.length === 0 ? "Choose leagues" : chosen.length === 1 ? (leagues.find((l) => l.code === chosen[0])?.name ?? chosen[0]) : `${chosen.length} leagues`;
  return (
    <div className="picker">
      <button className="pick-btn" aria-expanded={open} onClick={() => setOpen(!open)}>{label} ▾</button>
      {open && (
        <div className="pick-panel" role="group" aria-label="Leagues">
          <div className="rowbtns">
            <button className="link-btn" onClick={() => set(leagues.map((l) => l.code))}>All</button>
            <button className="link-btn" onClick={() => set([])}>None</button>
            <button className="btn" onClick={() => setOpen(false)}>Done</button>
          </div>
          {leagues.map((l) => (
            <label key={l.code} className="check">
              <input type="checkbox" checked={chosen.includes(l.code)} onChange={(e) => set(e.target.checked ? [...chosen, l.code] : chosen.filter((c) => c !== l.code))} />
              <span>{l.country} – {l.name}</span>
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

function OneLeague({ leagues, value, set }: { leagues: League[]; value: string; set: (c: string) => void }) {
  return (
    <label className="one-league"><span className="muted small">League</span>
      <select value={value} onChange={(e) => set(e.target.value)}>{leagues.map((l) => <option key={l.code} value={l.code}>{l.country} – {l.name}</option>)}</select>
    </label>
  );
}

function App() {
  const hash = useHash();
  const [leagues, setLeagues] = useState<League[]>([]);
  const [league, setLeague] = useState(() => localStorage.getItem("fp:league") ?? "E0");
  const [chosen, setChosen0] = useState<string[]>(() => {
    try { const v = JSON.parse(localStorage.getItem("fp:leagues") ?? "null"); return Array.isArray(v) ? v : [localStorage.getItem("fp:league") ?? "E0"]; } catch { return ["E0"]; }
  });
  const setChosen = (c: string[]) => { const ordered = leagues.length ? leagues.map((l) => l.code).filter((x) => c.includes(x)) : c; setChosen0(ordered); try { localStorage.setItem("fp:leagues", JSON.stringify(ordered)); } catch { /* ignore */ } };
  const [sets, setSets] = useState<{ league: string; games: Game[] }[] | null>(null);
  const [games, setGames] = useState<Game[] | null>(null);
  const [err, setErr] = useState("");
  const [all, setAll] = useState<Game[][] | null>(null);
  const [s, setS0] = useState<Settings>(loadSettings);
  const picksApi = usePicksState();
  const adjApi = useAdjState();
  const setS = (x: Settings) => { setS0(x); saveSettings(x); };
  oddsFormat = s.oddsFormat;
  const parts = hash.split("/").filter(Boolean);
  const want = parts[0] === "m" ? parts[1] : league;

  useEffect(() => { loadLeagues().then(setLeagues, (e: Error) => setErr(e.message)); }, []);
  useEffect(() => {
    setGames(null);
    loadGames(want).then(setGames, (e: Error) => setErr(e.message));
  }, [want]);
  const tab0 = parts[0] ?? "";
  useEffect(() => {
    if (tab0 !== "") return;
    setSets(null);
    Promise.all(chosen.map((c) => loadGames(c).then((games) => ({ league: c, games })))).then(setSets, (e: Error) => setErr(e.message));
  }, [tab0, chosen.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (tab0 !== "accas" || all || !leagues.length) return;
    Promise.all(leagues.map((l) => loadGames(l.code))).then(setAll, (e: Error) => setErr(e.message));
  }, [tab0, all, leagues]);
  const pick = (c: string) => { setLeague(c); try { localStorage.setItem("fp:league", c); } catch { /* ignore */ } };

  const tab = parts[0] ?? "";
  const lg = leagues.find((l) => l.code === want);
  return (
    <PicksCtx.Provider value={picksApi}><AdjCtx.Provider value={adjApi}>
    <div className="shell">
      <header className="top">
        <a href="#/" className="brand">Football Predict</a>
        <LeaguePicker leagues={leagues} chosen={chosen} set={setChosen} />
      </header>
      <nav className="tabs">
        <a href="#/" className={tab === "" || tab === "m" ? "on" : ""}>Fixtures</a>
        <a href="#/accas" className={tab === "accas" ? "on" : ""}>Accas</a>
        <a href="#/picks" className={tab === "picks" ? "on" : ""}>My picks{picksApi.picks.length ? ` (${picksApi.picks.length})` : ""}</a>
        <a href="#/whatif" className={tab === "whatif" ? "on" : ""}>What-if</a>
        <a href="#/track" className={tab === "track" ? "on" : ""}>Track record</a>
        <a href="#/tables" className={tab === "tables" ? "on" : ""}>Tables</a>
        <a href="#/settings" className={tab === "settings" ? "on" : ""}>Settings</a>
        <button className="fmt" aria-label={`Odds shown as ${s.oddsFormat}. Tap to switch.`} onClick={() => setS({ ...s, oddsFormat: s.oddsFormat === "decimal" ? "fractional" : "decimal" })}>
          {s.oddsFormat === "decimal" ? "2.50" : "6/4"}
        </button>
      </nav>
      <main>
        {err && <p className="card warn">{err}</p>}
        {tab === "settings" ? <Status s={s} setS={setS} leagues={leagues} />
          : tab === "accas" ? <Accas all={all} leagues={leagues} chosen={chosen} s={s} />
          : tab === "" ? (sets ? <Fixtures sets={sets} leagues={leagues} s={s} /> : <p className="muted pad">Loading fixtures…</p>)
          : tab === "picks" ? <Picks leagues={leagues} />
          : !games ? <p className="muted pad">Loading {lg ? lg.name : want}…</p>
          : tab === "m" ? (
            <>
              <h1 className="match">{decodeURIComponent(parts[3])} <span className="muted">v</span> {decodeURIComponent(parts[4])}</h1>
              <p className="muted small">{lg?.name} · {day(parts[2])}</p>
              {(() => {
                const g = games.find((x) => x.date === parts[2] && x.home === decodeURIComponent(parts[3]) && x.away === decodeURIComponent(parts[4]));
                return <MatchView games={games} home={decodeURIComponent(parts[3])} away={decodeURIComponent(parts[4])} date={parts[2]} s={s}
                  fixture={g && g.hg === null ? { league: want, date: g.date, home: g.home, away: g.away } : undefined}
                  odds={g ? { h: g.oddH, d: g.oddD, a: g.oddA, over: g.oddOver, under: g.oddUnder } : undefined} />;
              })()}
            </>
          )
          : (
            <>
              <OneLeague leagues={leagues} value={want} set={pick} />
              {tab === "whatif" ? <WhatIf key={want} games={games} s={s} />
                : tab === "tables" ? <Tables key={want} games={games} />
                : <Track key={want} games={games} leagues={leagues} s={s} setS={setS} />}
            </>
          )}
      </main>
      <footer className="muted small">For your own analysis. Probabilities, not certainties. Only bet what you can afford to lose; help at begambleaware.org.</footer>
    </div>
    </AdjCtx.Provider></PicksCtx.Provider>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
