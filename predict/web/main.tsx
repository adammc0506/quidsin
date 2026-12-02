import "./app.css";
import { StrictMode, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import type { Grid } from "../engine";
import {
  DEFAULT_SETTINGS, form, loadGames, loadLeagues, loadSettings, loadStatus, predict, result, saveSettings, tables,
  type Game, type League, type Prediction, type Price, type Settings,
} from "./data";

const pct = (p: number) => `${(p * 100).toFixed(p < 0.1 ? 1 : 0)}%`;
const odds2 = (o: number | null | undefined) => (o && Number.isFinite(o) ? o.toFixed(2) : "–");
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

function PriceTable({ rows, s }: { rows: Price[]; s: Settings }) {
  return (
    <table className="t">
      <thead><tr><th>Market</th><th>Model</th><th>Fair</th><th>Odds</th><th>EV</th><th>Stake</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.label} className={r.ev !== null && r.ev >= s.minEdge ? "value" : ""}>
            <th scope="row">{r.label}</th><td>{pct(r.p)}</td><td>{odds2(r.fair)}</td><td>{odds2(r.odds)}</td>
            <td>{evText(r.ev)}</td><td>{r.stake ? `${(r.stake * 100).toFixed(1)}%` : "–"}</td>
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

function Fixtures({ games, league, s }: { games: Game[]; league: string; s: Settings }) {
  const [valueOnly, setValueOnly] = useState(false);
  const rows = useMemo(() => {
    const t = today();
    return games
      .filter((g) => g.hg === null && g.date >= t)
      .map((g) => ({ g, p: predict(games, g.home, g.away, g.date, s, { h: g.oddH, d: g.oddD, a: g.oddA, over: g.oddOver, under: g.oddUnder }) }));
  }, [games, s]);
  const shown = valueOnly ? rows.filter((r) => r.p && r.p.value.length) : rows;
  if (!rows.length) return <p className="card muted">No upcoming fixtures for {league}. They appear after the next data load.</p>;
  let last = "";
  return (
    <>
      <label className="toggle"><input type="checkbox" checked={valueOnly} onChange={(e) => setValueOnly(e.target.checked)} /> Only show value</label>
      <ul className="fixtures">
        {shown.map(({ g, p }) => {
          const head = g.date !== last ? <li className="day" key={"d" + g.date}>{day(g.date)}</li> : null;
          last = g.date;
          return [
            head,
            <li key={g.date + g.home}>
              <a className="card fixture" href={matchLink(g)}>
                <div className="teams"><span>{g.home}</span><span className="muted">v</span><span>{g.away}</span></div>
                {p ? (
                  <>
                    <Bars m={p.m} />
                    <div className="chips">
                      <span>O2.5 {pct(p.m.over["2.5"])}</span><span>BTTS {pct(p.m.bttsYes)}</span>
                      <span>xG {p.e.lambdaHome.toFixed(2)}–{p.e.lambdaAway.toFixed(2)}</span>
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

function MatchView({ games, home, away, date, s, odds }: { games: Game[]; home: string; away: string; date: string; s: Settings; odds?: Parameters<typeof predict>[5] }) {
  const p: Prediction | null = useMemo(() => predict(games, home, away, date, s, odds), [games, home, away, date, s, odds]);
  const f = useMemo(() => form(games, home, away, date), [games, home, away, date]);
  if (!p) return <p className="card">Not enough venue games for one of these teams yet (needs {s.minGames}).</p>;
  const { m, e } = p;
  const r = m.resultBtts, ro = m.resultOver25;
  return (
    <div className="stack">
      <section className="card">
        <Bars m={m} />
        <p className="muted small">Expected goals {e.lambdaHome.toFixed(2)} – {e.lambdaAway.toFixed(2)}. Most likely scores: {m.topScores.map((x) => `${x.home}-${x.away} (${pct(x.p)})`).join(", ")}.</p>
      </section>
      <section className="card"><h2>Prices and value</h2><PriceTable rows={p.prices} s={s} />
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

function WhatIf({ games, s }: { games: Game[]; s: Settings }) {
  const teams = useMemo(() => [...new Set(games.filter((g) => g.season === games[games.length - 1]?.season).flatMap((g) => [g.home, g.away]))].sort(), [games]);
  const [home, setHome] = useState("");
  const [away, setAway] = useState("");
  const [o, setO] = useState({ h: "", d: "", a: "", over: "", under: "" });
  const num = (v: string) => (Number(v) > 1 ? Number(v) : null);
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
              <input inputMode="decimal" placeholder="odds" value={o[k]} onChange={(e) => setO({ ...o, [k]: e.target.value })} /></label>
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
        {field("kellyFraction", "Kelly fraction", 0.05, "0.25 = quarter Kelly.")}
        {field("minEdge", "Value threshold", 0.01, "Minimum EV to flag value, e.g. 0.03 = 3%.")}
        <button className="btn" onClick={() => setS(DEFAULT_SETTINGS)}>Reset to defaults</button>
      </section>
      <section className="card"><h2>Data</h2>
        <table className="t"><thead><tr><th className="l">League</th><th>Matches</th><th>Latest result</th><th>Fixtures</th></tr></thead>
          <tbody>{leagues.map((l) => <tr key={l.code}><th scope="row" className="l">{l.country} {l.name}</th><td>{l.matches}</td><td>{l.lastResult ? day(l.lastResult) : "–"}</td><td>{l.fixtures}</td></tr>)}</tbody></table>
        {st && <>
          <p className="small">Last loads: {st.loads.map((x) => `${new Date(x.at).toLocaleString("en-GB")} (${x.note})`).join("; ") || "none"}</p>
          {st.unmapped.length > 0
            ? <p className="small warn">Team names in fixtures that don't match a team: {st.unmapped.map((u) => `${u.name} (${u.league})`).join(", ")}. Map them in predict/load/aliases.ts.</p>
            : <p className="small muted">All fixture team names matched.</p>}
        </>}
      </section>
    </div>
  );
}

// ---------------- app ----------------

function App() {
  const hash = useHash();
  const [leagues, setLeagues] = useState<League[]>([]);
  const [league, setLeague] = useState(() => localStorage.getItem("fp:league") ?? "E0");
  const [games, setGames] = useState<Game[] | null>(null);
  const [err, setErr] = useState("");
  const [s, setS0] = useState<Settings>(loadSettings);
  const setS = (x: Settings) => { setS0(x); saveSettings(x); };
  const parts = hash.split("/").filter(Boolean);
  const want = parts[0] === "m" ? parts[1] : league;

  useEffect(() => { loadLeagues().then(setLeagues, (e: Error) => setErr(e.message)); }, []);
  useEffect(() => {
    setGames(null);
    loadGames(want).then(setGames, (e: Error) => setErr(e.message));
  }, [want]);
  const pick = (c: string) => { setLeague(c); try { localStorage.setItem("fp:league", c); } catch { /* ignore */ } if (parts[0] === "m") location.hash = "#/"; };

  const tab = parts[0] ?? "";
  const lg = leagues.find((l) => l.code === want);
  return (
    <div className="shell">
      <header className="top">
        <a href="#/" className="brand">Football Predict</a>
        <select aria-label="League" value={want} onChange={(e) => pick(e.target.value)}>
          {leagues.length ? leagues.map((l) => <option key={l.code} value={l.code}>{l.country} – {l.name}</option>) : <option value={want}>{want}</option>}
        </select>
      </header>
      <nav className="tabs">
        <a href="#/" className={tab === "" || tab === "m" ? "on" : ""}>Fixtures</a>
        <a href="#/whatif" className={tab === "whatif" ? "on" : ""}>What-if</a>
        <a href="#/tables" className={tab === "tables" ? "on" : ""}>Tables</a>
        <a href="#/settings" className={tab === "settings" ? "on" : ""}>Settings</a>
      </nav>
      <main>
        {err && <p className="card warn">{err}</p>}
        {tab === "settings" ? <Status s={s} setS={setS} leagues={leagues} />
          : !games ? <p className="muted pad">Loading {lg ? lg.name : want}…</p>
          : tab === "m" ? (
            <>
              <h1 className="match">{decodeURIComponent(parts[3])} <span className="muted">v</span> {decodeURIComponent(parts[4])}</h1>
              <p className="muted small">{lg?.name} · {day(parts[2])}</p>
              {(() => {
                const g = games.find((x) => x.date === parts[2] && x.home === decodeURIComponent(parts[3]) && x.away === decodeURIComponent(parts[4]));
                return <MatchView games={games} home={decodeURIComponent(parts[3])} away={decodeURIComponent(parts[4])} date={parts[2]} s={s}
                  odds={g ? { h: g.oddH, d: g.oddD, a: g.oddA, over: g.oddOver, under: g.oddUnder } : undefined} />;
              })()}
            </>
          )
          : tab === "whatif" ? <WhatIf games={games} s={s} />
          : tab === "tables" ? <Tables games={games} />
          : <Fixtures games={games} league={want} s={s} />}
      </main>
      <footer className="muted small">For your own analysis. Probabilities, not certainties. Only bet what you can afford to lose; help at begambleaware.org.</footer>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
