import "@fontsource/young-serif/400.css";
import "@fontsource-variable/schibsted-grotesk";
import "./darts.css";
import { StrictMode, useCallback, useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { QrToggle, FundPromo, Another } from "../lib/Qr";
import { KeepTick, Loading, Problem, Shell, ToolHome, go, niceDate, parseLines, useFlash, useLoad, useRoute } from "../lib/kit";
import { adminLink, api, copy, gameLink, isCheckout, mine, normaliseRef, shareOrCopy, type Game } from "./api";

const NAME = "Darts";

function Home() {
  return (
    <ToolHome
      name={NAME}
      title="A darts scorer for the pub and the shed"
      lede="501, 301 or 701 with double out. Type each visit and it does the maths: busts, checkouts to aim for, legs, averages and 180s. Everyone else can follow the scores live."
      start="Start a match"
      placeholder="DT-XXXX-XXXX"
      normalise={normaliseRef}
      watchRoute="g"
      joinLabel="Got a code?"
      steps={[
        ["Add the players", "One to eight players or teams, first to however many legs."],
        ["Score each visit", "Tap the total. Busts and checkouts are worked out for you."],
        ["Share the code", "Everyone follows the board on their own phone."],
      ]}
      yours="Your matches"
      adminLabel="You're scoring"
      saved={mine.all()}
      fund="Running a club league?"
      fine="Matches are deleted after 30 days, or 3 months if you choose."
    />
  );
}

function NewGame() {
  const [name, setName] = useState("");
  const [people, setPeople] = useState("");
  const [start, setStart] = useState(501);
  const [doubleOut, setDoubleOut] = useState(true);
  const [legs, setLegs] = useState(1);
  const [long, setLong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const list = parseLines(people);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (list.length < 1) return setErr("Add at least one player, one per line.");
    if (list.length > 8) return setErr("Up to 8 players or teams.");
    setBusy(true);
    try {
      const r = await api.create({ name: name.trim() || `${start}`, players: list, start, doubleOut, legsToWin: legs, retentionDays: long ? 90 : 30 });
      mine.save({ ref: r.reference, name: name.trim() || `${start}`, admin: r.adminToken });
      go(`/admin/${r.adminToken}?new`);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Shell name={NAME} back="/">
      <form className="stack" onSubmit={submit}>
        <h1 className="plain">New darts match</h1>
        <label className="field">
          <span>Who's playing?</span>
          <textarea rows={4} value={people} onChange={(e) => setPeople(e.target.value)} placeholder={"One per line, in throwing order:\nAdam\nJohn"} />
        </label>
        <div className="seg three" role="radiogroup" aria-label="Game">
          {[301, 501, 701].map((n) => (
            <label key={n} className={start === n ? "on" : ""}><input type="radio" checked={start === n} onChange={() => setStart(n)} />{n}</label>
          ))}
        </div>
        <label className="field">
          <span>First to</span>
          <select value={legs} onChange={(e) => setLegs(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6, 7, 9, 11].map((n) => <option key={n} value={n}>{n} leg{n === 1 ? "" : "s"}</option>)}
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={doubleOut} onChange={(e) => setDoubleOut(e.target.checked)} />
          <span><strong>Double out</strong><small className="muted">Finish on a double or the bull. Untick for straight out.</small></span>
        </label>
        <label className="field">
          <span>Name (optional)</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Friday night 501" />
        </label>
        <KeepTick long={long} setLong={setLong} what="The match is" />
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Setting up…" : "Game on"}</button>
      </form>
    </Shell>
  );
}

/** The board: each player's score, legs, average and what to aim for. */
function Board({ g }: { g: Game }) {
  const names = new Map(g.players.map((p) => [p.id, p.name]));
  return (
    <section className="board" aria-live="polite">
      <p className="meta small">
        {g.start}{g.doubleOut ? ", double out" : ""} · first to {g.legsToWin} · {g.winner ? "match over" : `leg ${g.leg}`}
      </p>
      {g.winner && <p className="champ">Game shot and the match: <strong>{names.get(g.winner)}</strong></p>}
      <ul className="players">
        {g.players.map((p) => (
          <li key={p.id} className={p.id === g.toThrow ? "throwing" : ""} aria-current={p.id === g.toThrow ? "true" : undefined}>
            <div className="who">
              <strong>{p.name}</strong>
              {g.legsToWin > 1 && <span className="legs" aria-label={`${p.legs} legs`}>{"●".repeat(p.legs)}<span className="muted">{"○".repeat(Math.max(0, g.legsToWin - p.legs))}</span></span>}
            </div>
            <div className="rem">{p.remaining}</div>
            <div className="nums small">
              <span>Avg {p.average.toFixed(1)}</span>
              {p.lastScore !== null && <span>Last {p.lastScore}</span>}
              {p.oneEighties > 0 && <span>180s {p.oneEighties}</span>}
              {p.bestCheckout > 0 && <span>Best out {p.bestCheckout}</span>}
            </div>
            {p.checkout && !g.winner && <p className="route">{p.checkout.join("  ")}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

function Recent({ g }: { g: Game }) {
  if (!g.recent.length) return null;
  const names = new Map(g.players.map((p) => [p.id, p.name]));
  return (
    <details className="card recent">
      <summary>Last visits</summary>
      <ul>
        {g.recent.map((v) => (
          <li key={v.id}><span>{names.get(v.playerId)}</span><span className={v.bust ? "bust" : ""}>{v.bust ? `Bust (${v.score})` : v.score}</span></li>
        ))}
      </ul>
    </details>
  );
}

const QUICK = [26, 41, 45, 60, 81, 85, 100, 140, 180];

function Keypad({ g, onScore, busy }: { g: Game; onScore: (score: number, darts?: number) => void; busy: boolean }) {
  const [entry, setEntry] = useState("");
  const [askDarts, setAskDarts] = useState<number | null>(null);
  const me = g.players.find((p) => p.id === g.toThrow);
  useEffect(() => { setEntry(""); setAskDarts(null); }, [g.toThrow, g.visits]);
  if (!me) return null;
  const n = entry === "" ? null : Number(entry);
  const tooBig = n !== null && n > 180;
  const enter = (score: number) => {
    if (busy) return;
    if (isCheckout(me.remaining, score, g.doubleOut)) return setAskDarts(score);
    onScore(score);
  };
  const press = (d: string) => setEntry((e) => (e.length >= 3 ? e : e === "0" ? d : e + d));
  if (askDarts !== null) {
    return (
      <div className="keypad card">
        <p className="ask"><strong>{me.name} checks out {askDarts}.</strong> How many darts?</p>
        <div className="seg three">
          {[1, 2, 3].map((d) => <button key={d} className="btn primary" disabled={busy || (d === 1 && askDarts > (g.doubleOut ? 50 : 60))} onClick={() => onScore(askDarts, d)}>{d}</button>)}
        </div>
        <button className="link small" onClick={() => setAskDarts(null)}>Back</button>
      </div>
    );
  }
  return (
    <div className="keypad card">
      <p className="entry" aria-live="polite">
        <span className="muted small">{me.name} to throw</span>
        <span className={`big ${tooBig ? "bad" : ""}`}>{entry || "0"}</span>
      </p>
      <div className="quick" aria-label="Common scores">
        {QUICK.map((q) => <button key={q} className="chip" disabled={busy} onClick={() => enter(q)}>{q}</button>)}
      </div>
      <div className="keys">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => <button key={d} onClick={() => press(d)}>{d}</button>)}
        <button aria-label="Delete" onClick={() => setEntry((e) => e.slice(0, -1))}>⌫</button>
        <button onClick={() => press("0")}>0</button>
        <button className="go" disabled={busy || tooBig} onClick={() => enter(n ?? 0)} aria-label={`Score ${n ?? 0}`}>
          {n === null ? "No score" : "Enter"}
        </button>
      </div>
    </div>
  );
}

function Watch({ refCode }: { refCode: string }) {
  const fetcher = useCallback(() => api.get(refCode), [refCode]);
  const { data: g, err } = useLoad(fetcher, 5000);
  useEffect(() => { if (g) mine.save({ ref: g.reference, name: g.name }); }, [g?.reference]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!g) return <Shell name={NAME} back="/"><Loading /></Shell>;
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <h1>{g.name}</h1>
        <Board g={g} />
        <Recent g={g} />
        <p className="muted small live">Updates by itself every few seconds.</p>
        <Another label="Make your own match" visitor />
      </div>
    </Shell>
  );
}

function Scorer({ token, fresh }: { token: string; fresh: boolean }) {
  const fetcher = useCallback(() => api.admin(token), [token]);
  const { data: g, setData, err, load } = useLoad(fetcher);
  const { note, flash } = useFlash();
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (g) mine.save({ ref: g.reference, name: g.name, admin: token }); }, [g?.reference, token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!g) return <Shell name={NAME} back="/"><Loading /></Shell>;
  const act = async (f: () => Promise<Game>, done?: (r: Game) => string | undefined) => {
    setBusy(true);
    try {
      const r = await f();
      setData(r);
      const m = done?.(r);
      if (m) flash(m);
    } catch (x) {
      flash((x as Error).message);
      load();
    } finally {
      setBusy(false);
    }
  };
  const url = gameLink(g.reference);
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <h1>{g.name}</h1>
        {fresh && (
          <div className="card warn">
            <strong>This is the scorer's page.</strong>
            <p>Only this link can enter scores. Share the code below so others can follow.</p>
            <button className="btn" onClick={async () => flash((await copy(adminLink(token))) === "copied" ? "Scorer link copied" : "Couldn't copy")}>Copy scorer link</button>
          </div>
        )}
        <Board g={g} />
        {g.winner ? (
          <button className="btn primary big" disabled={busy} onClick={() => act(() => api.rematch(token), () => "New match. Game on")}>Rematch</button>
        ) : (
          <Keypad g={g} busy={busy} onScore={(score, darts) => act(() => api.visit(token, g.toThrow!, score, darts), (r) => {
            const o = (r as Game & { outcome: string }).outcome;
            return o === "bust" ? "Bust" : o === "out" ? (r.winner ? "Game shot and the match!" : "Game shot") : score === 180 ? "One hundred and eighty!" : undefined;
          })} />
        )}
        {note && <p className="toast" role="status">{note}</p>}
        {g.visits > 0 && <button className="btn" disabled={busy} onClick={() => act(() => api.undo(token), () => "Last visit undone")}>Undo last visit</button>}
        <Recent g={g} />
        <div className="card invite">
          <p>Let everyone follow the scores.</p>
          <p className="ref">{g.reference}</p>
          <button className="btn primary" onClick={async () => { if ((await shareOrCopy(g.name, `Follow the darts: ${g.name}`, url)) === "copied") flash("Link copied"); }}>Share the board</button>
          <QrToggle url={url} />
        </div>
        <Another label="Start another match" />
        <FundPromo line="Running a club league?" />
        <p className="muted small">
          Deletes on {niceDate(g.expiresAt)}.{" "}
          {g.canExtend && <button className="link" onClick={async () => { try { await api.extend(token); flash("Kept for another month"); load(); } catch (x) { flash((x as Error).message); } }}>Keep another month</button>}
        </p>
      </div>
    </Shell>
  );
}

function App() {
  const route = useRoute();
  const [path, query] = route.split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "new") return <NewGame />;
  if (parts[0] === "admin" && parts[1]) return <Scorer key={parts[1]} token={parts[1]} fresh={query === "new"} />;
  if (parts[0] === "g" && parts[1]) {
    const ref = normaliseRef(parts[1]);
    if (ref) return <Watch key={ref} refCode={ref} />;
  }
  return <Home />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
