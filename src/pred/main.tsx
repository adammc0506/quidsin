import "@fontsource/young-serif/400.css";
import "@fontsource-variable/schibsted-grotesk";
import "./pred.css";
import { StrictMode, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { QrToggle, FundPromo } from "../lib/Qr";
import { Loading, Problem, Shell, ToolHome, go, niceDate, useFlash, useLoad, useRoute } from "../lib/kit";
import { COMPETITIONS, adminLink, api, copy, kickoffText, leagueLink, meLink, mine, normaliseRef, shareOrCopy, type League, type Match } from "./api";

const NAME = "Predictions";

function Home() {
  return (
    <ToolHome
      name={NAME}
      title="Predict the scores with your mates"
      lede="Add the fixtures, share one link, and everyone predicts the scores before kick-off. Points for the right result, more for the exact score, and a table that keeps itself. Points only, no betting."
      start="Start a prediction league"
      placeholder="PL-XXXX-XXXX"
      normalise={normaliseRef}
      watchRoute="l"
      joinLabel="Got a code?"
      steps={[
        ["Add the fixtures", "Any competition: Premier League, World Cup, Six Nations, darts."],
        ["Share the link", "Everyone joins with their name and predicts before kick-off."],
        ["Enter the results", "The table works itself out."],
      ]}
      yours="Your prediction leagues"
      adminLabel="You're the organiser"
      saved={mine.all()}
      fund="Running it for a club?"
      fine="Leagues are deleted after 30 days, or 3 months if you choose."
    />
  );
}

type Row = { home: string; away: string; when: string };
const blank = (when = ""): Row => ({ home: "", away: "", when });

function FixtureRows({ rows, setRows }: { rows: Row[]; setRows: (r: Row[]) => void }) {
  return (
    <fieldset className="field">
      <legend>Fixtures</legend>
      {rows.map((r, i) => {
        const set = (k: keyof Row, v: string) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
        return (
          <div key={i} className="fixture-row">
            <input value={r.home} onChange={(e) => set("home", e.target.value)} maxLength={40} placeholder="Home" aria-label={`Home team ${i + 1}`} />
            <span className="v" aria-hidden="true">v</span>
            <input value={r.away} onChange={(e) => set("away", e.target.value)} maxLength={40} placeholder="Away" aria-label={`Away team ${i + 1}`} />
            <input type="datetime-local" value={r.when} onChange={(e) => set("when", e.target.value)} aria-label={`Kick-off ${i + 1}`} />
          </div>
        );
      })}
      <button type="button" className="link" onClick={() => setRows([...rows, blank(rows.at(-1)?.when ?? "")])}>
        Add another fixture
      </button>
      <small className="muted">New rows copy the last kick-off time. Predictions lock at kick-off.</small>
    </fieldset>
  );
}

const toMatches = (rows: Row[]) =>
  rows.filter((r) => r.home.trim() || r.away.trim()).map((r) => ({ home: r.home.trim(), away: r.away.trim(), kickoff: r.when ? new Date(r.when).toISOString() : "" }));

function NewLeague() {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [rows, setRows] = useState<Row[]>([blank(), blank()]);
  const [comp, setComp] = useState("PL");
  const [auto, setAuto] = useState(true);
  const [exact, setExact] = useState(3);
  const [result, setResult] = useState(1);
  const [keep, setKeep] = useState<30 | 90 | 180 | 300>(90);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Give the league a name.");
    const ms = auto ? [] : toMatches(rows);
    if (ms.some((m) => !m.home || !m.away)) return setErr("Each fixture needs both teams.");
    if (ms.some((m) => !m.kickoff)) return setErr("Each fixture needs a kick-off date and time.");
    setBusy(true);
    try {
      const r = await api.create({ name: name.trim(), about: about.trim(), exactPoints: exact, resultPoints: result, matches: ms, comp: auto ? comp : null, retentionDays: keep });
      mine.save({ ref: r.reference, name: name.trim(), admin: r.adminToken });
      go(`/admin/${r.adminToken}?new`);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Shell name={NAME} back="/">
      <form className="stack" onSubmit={submit}>
        <h1 className="plain">New prediction league</h1>
        <label className="field">
          <span>What's it called?</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Office Premier League predictions" />
        </label>
        <label className="field">
          <span>Notes (optional)</span>
          <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={400} placeholder="Bragging rights only" />
        </label>
        <fieldset className="field">
          <legend>Fixtures</legend>
          <div className="seg" role="radiogroup" aria-label="Fixtures">
            <label className={auto ? "on" : ""}><input type="radio" checked={auto} onChange={() => setAuto(true)} />Fill automatically</label>
            <label className={!auto ? "on" : ""}><input type="radio" checked={!auto} onChange={() => setAuto(false)} />Add my own</label>
          </div>
        </fieldset>
        {auto ? (
          <label className="field">
            <span>Competition</span>
            <select value={comp} onChange={(e) => setComp(e.target.value)}>
              {COMPETITIONS.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
            </select>
            <small className="muted">Fixtures for the coming week or so are added as they come up, kick-off changes are followed, and results fill in shortly after full time. You can still add your own or correct a score.</small>
          </label>
        ) : (
          <>
            <FixtureRows rows={rows} setRows={setRows} />
            <small className="muted">You can add more fixtures later, round by round.</small>
          </>
        )}
        <div className="pair">
          <label className="field">
            <span>Exact score</span>
            <input inputMode="numeric" value={exact} onChange={(e) => setExact(Math.min(10, Number(e.target.value.replace(/\D/g, "")) || 0))} aria-describedby="pts" />
          </label>
          <label className="field">
            <span>Right result</span>
            <input inputMode="numeric" value={result} onChange={(e) => setResult(Math.min(10, Number(e.target.value.replace(/\D/g, "")) || 0))} aria-describedby="pts" />
          </label>
        </div>
        <small id="pts" className="muted">Points for each correct prediction. Right result means the right winner, or a draw.</small>
        <label className="field">
          <span>How long should it run?</span>
          <select value={keep} onChange={(e) => setKeep(Number(e.target.value) as 30 | 90 | 180 | 300)}>
            <option value={30}>30 days</option>
            <option value={90}>3 months</option>
            <option value={180}>6 months</option>
            <option value={300}>10 months (a whole season)</option>
          </select>
          <small className="muted">The league and everything in it is deleted after this. You can end it sooner yourself, and it stays on view until it is deleted.</small>
        </label>
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Making it…" : "Start the league"}</button>
      </form>
    </Shell>
  );
}

function Table({ l }: { l: League }) {
  if (!l.players.length) return <p className="muted">Nobody has joined yet.</p>;
  return (
    <section className="stack tight">
    <h2 className="h2">{l.endedAt ? "Final table" : "Table"}</h2>
    <table className="ptable" aria-label="Table">
      <thead><tr><th>#</th><th className="l">Name</th><th title="Exact scores">Exact</th><th>Pts</th></tr></thead>
      <tbody>
        {l.table.map((r, i) => (
          <tr key={r.playerId} className={r.playerId === l.meId ? "me" : ""}>
            <td>{i > 0 && l.table[i - 1].points === r.points && l.table[i - 1].exact === r.exact ? "" : i + 1}</td>
            <th scope="row" className="l">{r.playerId === l.meId ? `${r.name} (you)` : r.name}</th>
            <td>{r.exact}</td>
            <td className="pts">{r.points}</td>
          </tr>
        ))}
      </tbody>
    </table>
    </section>
  );
}

type Guess = Record<string, { home: string; away: string }>;

/** Fixtures grouped by day: your prediction box, the result, and everyone's picks once it has kicked off. */
function Fixtures({ l, guess, setGuess, admin }: { l: League; guess?: Guess; setGuess?: (g: Guess) => void; admin?: { save: (m: Match, h: number | null, a: number | null) => void; remove: (m: Match) => void } }) {
  const names = useMemo(() => new Map(l.players.map((p) => [p.id, p.name])), [l.players]);
  const [showPast, setShowPast] = useState(false);
  const upcoming = l.matches.filter((m) => m.homeGoals === null);
  const done = l.matches.filter((m) => m.homeGoals !== null).reverse();
  const list = [...upcoming, ...(showPast || admin ? done : done.slice(0, 3))];
  return (
    <section className="stack">
      <h2 className="h2">Fixtures</h2>
      {!l.matches.length && <p className="muted">{l.comp ? "No fixtures in the next week or so yet. They appear here by themselves." : "No fixtures yet."}</p>}
      <ul className="fixtures">
        {list.map((m) => {
          const mineP = l.picks.find((k) => k.matchId === m.id && k.playerId === l.meId);
          const others = l.picks.filter((k) => k.matchId === m.id && k.playerId !== l.meId);
          const g = guess?.[m.id];
          return (
            <li key={m.id} className={m.homeGoals !== null ? "done" : m.locked ? "live" : ""}>
              <p className="when muted small">{kickoffText(m.kickoff)}{m.locked && m.homeGoals === null ? " · kicked off" : ""}</p>
              <div className="teams">
                <span className="home">{m.home}</span>
                {m.homeGoals !== null ? (
                  <span className="score">{m.homeGoals}–{m.awayGoals}</span>
                ) : setGuess && !m.locked ? (
                  <span className="guess">
                    <input inputMode="numeric" aria-label={`${m.home} goals`} value={g?.home ?? ""} onChange={(e) => setGuess({ ...guess, [m.id]: { home: e.target.value.replace(/\D/g, "").slice(0, 2), away: g?.away ?? "" } })} />
                    <input inputMode="numeric" aria-label={`${m.away} goals`} value={g?.away ?? ""} onChange={(e) => setGuess({ ...guess, [m.id]: { home: g?.home ?? "", away: e.target.value.replace(/\D/g, "").slice(0, 2) } })} />
                  </span>
                ) : (
                  <span className="score muted">v</span>
                )}
                <span className="away">{m.away}</span>
              </div>
              {mineP && (m.locked || !setGuess) && <p className="small">Your pick: {mineP.home}–{mineP.away}</p>}
              {!m.locked && <p className="muted small">{l.pickCounts[m.id] ?? 0} predicted. Picks show at kick-off.</p>}
              {m.locked && others.length > 0 && (
                <details className="small">
                  <summary>Everyone's picks ({others.length + (mineP ? 1 : 0)})</summary>
                  <p>{others.map((k) => `${names.get(k.playerId) ?? "?"} ${k.home}–${k.away}`).join(" · ")}</p>
                </details>
              )}
              {admin && <ResultEntry m={m} onSave={admin.save} onRemove={admin.remove} />}
            </li>
          );
        })}
      </ul>
      {l.comp && <p className="muted small">Football data provided by the Football-Data.org API.</p>}
      {!admin && done.length > 3 && (
        <button className="link" onClick={() => setShowPast(!showPast)}>{showPast ? "Hide older results" : `Show all ${done.length} results`}</button>
      )}
    </section>
  );
}

function ResultEntry({ m, onSave, onRemove }: { m: Match; onSave: (m: Match, h: number | null, a: number | null) => void; onRemove: (m: Match) => void }) {
  const [h, setH] = useState(m.homeGoals === null ? "" : String(m.homeGoals));
  const [a, setA] = useState(m.awayGoals === null ? "" : String(m.awayGoals));
  useEffect(() => { setH(m.homeGoals === null ? "" : String(m.homeGoals)); setA(m.awayGoals === null ? "" : String(m.awayGoals)); }, [m.homeGoals, m.awayGoals]);
  return (
    <div className="result-entry">
      <span className="guess">
        <input inputMode="numeric" aria-label={`${m.home} final goals`} value={h} onChange={(e) => setH(e.target.value.replace(/\D/g, "").slice(0, 2))} />
        <input inputMode="numeric" aria-label={`${m.away} final goals`} value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, "").slice(0, 2))} />
      </span>
      <button className="btn" disabled={h === "" || a === ""} onClick={() => onSave(m, Number(h), Number(a))}>{m.homeGoals === null ? "Save result" : "Update"}</button>
      {m.homeGoals !== null && <button className="link quiet small" onClick={() => onSave(m, null, null)}>Clear</button>}
      <button className="link quiet small" onClick={() => onRemove(m)}>Remove</button>
    </div>
  );
}

const guessFrom = (l: League): Guess =>
  Object.fromEntries(l.picks.filter((k) => k.playerId === l.meId).map((k) => [k.matchId, { home: String(k.home), away: String(k.away) }]));

function Watch({ refCode }: { refCode: string }) {
  const saved = mine.all().find((s) => s.ref === refCode);
  useEffect(() => { if (saved?.token) go(`/me/${saved.token}`); }, [saved?.token]);
  const fetcher = useCallback(() => api.get(refCode), [refCode]);
  const { data: l, err } = useLoad(fetcher, 30000);
  const [name, setName] = useState("");
  const [e2, setE2] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (l) mine.save({ ref: l.reference, name: l.name }); }, [l?.reference]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!l) return <Shell name={NAME} back="/"><Loading /></Shell>;
  const join = async (e: FormEvent) => {
    e.preventDefault();
    setE2("");
    if (!name.trim()) return setE2("Add your name.");
    setBusy(true);
    try {
      const r = await api.join(refCode, name.trim());
      mine.save({ ref: l.reference, name: l.name, token: r.token });
      go(`/me/${r.token}?new`);
    } catch (x) {
      setE2((x as Error).message);
      setBusy(false);
    }
  };
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <Head l={l} />
        {!l.endedAt && (
          <form className="card add" onSubmit={join}>
            <strong>Join to predict</strong>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Your name" aria-label="Your name" autoComplete="given-name" />
            {e2 && <p className="error" role="alert">{e2}</p>}
            <button className="btn primary" disabled={busy}>{busy ? "Joining…" : "Join the league"}</button>
          </form>
        )}
        <Table l={l} />
        <Fixtures l={l} />
      </div>
    </Shell>
  );
}

function Head({ l }: { l: League }) {
  return (
    <header className="pl-head">
      <h1>{l.name}</h1>
      {l.about && <p>{l.about}</p>}
      {l.endedAt && <p className="card warn"><strong>This league has ended.</strong> Predictions are closed. Here is the final table.</p>}
      <p className="small">{l.compName ? `${l.compName}, fixtures and results filled automatically. ` : ""}{l.exactPoints} points for an exact score, {l.resultPoints} for the right result.</p>
    </header>
  );
}

function Me({ token, fresh }: { token: string; fresh: boolean }) {
  const fetcher = useCallback(() => api.me(token), [token]);
  const { data: l, setData, err, load } = useLoad(fetcher, 30000);
  const [guess, setGuess] = useState<Guess>({});
  const [dirty, setDirty] = useState(false);
  const { note, flash } = useFlash();
  useEffect(() => { if (l && !dirty) setGuess(guessFrom(l)); }, [l, dirty]);
  useEffect(() => { if (l) mine.save({ ref: l.reference, name: l.name, token }); }, [l?.reference]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!l) return <Shell name={NAME} back="/"><Loading /></Shell>;
  const me = l.players.find((p) => p.id === l.meId);
  const save = async () => {
    const open = l.matches.filter((m) => !m.locked && m.homeGoals === null);
    type P = { matchId: string; home: number | null; away: number | null };
    const picks = open.flatMap((m): P[] => {
      const g = guess[m.id];
      if (!g || (g.home === "" && g.away === "")) return l.picks.some((k) => k.matchId === m.id && k.playerId === l.meId) ? [{ matchId: m.id, home: null, away: null }] : [];
      if (g.home === "" || g.away === "") return [];
      return [{ matchId: m.id, home: Number(g.home), away: Number(g.away) }];
    });
    const half = open.filter((m) => { const g = guess[m.id]; return g && (g.home === "") !== (g.away === ""); });
    try {
      const r = await api.picks(token, picks);
      setData(r);
      setDirty(false);
      flash(r.late ? `Saved. ${r.late} had already kicked off.` : half.length ? `Saved. ${half.length} need both scores.` : "Predictions saved");
    } catch (x) {
      flash((x as Error).message);
      load();
    }
  };
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <Head l={l} />
        {fresh && (
          <div className="card thanks">
            <strong>You're in, {me?.name}.</strong>
            <p className="small">This phone remembers you. To predict from another phone, keep your link.</p>
            <button className="btn" onClick={async () => flash((await copy(meLink(token))) === "copied" ? "Your link is copied" : "Couldn't copy")}>Copy my link</button>
          </div>
        )}
        <Table l={l} />
        <Fixtures l={l} guess={guess} setGuess={(g) => { setDirty(true); setGuess(g); }} />
        {dirty && <button className="btn primary big sticky-save" onClick={save}>Save predictions</button>}
        {note && <p className="toast" role="status">{note}</p>}
        <InviteCard l={l} flash={flash} />
        <button className="link danger" onClick={async () => {
          if (!confirm("Leave this league? Your predictions go too.")) return;
          try { await api.leave(token); mine.save({ ref: l.reference, name: l.name, token: undefined }); go(`/l/${l.reference}`); } catch (x) { flash((x as Error).message); }
        }}>Leave the league</button>
      </div>
    </Shell>
  );
}

function InviteCard({ l, flash }: { l: League; flash: (m: string) => void }) {
  const url = leagueLink(l.reference);
  return (
    <div className="card invite">
      <p>Invite people to predict.</p>
      <p className="ref">{l.reference}</p>
      <button className="btn primary" onClick={async () => { if ((await shareOrCopy(l.name, `Join ${l.name} and predict the scores:`, url)) === "copied") flash("Link copied"); }}>Share the link</button>
      <QrToggle url={url} />
    </div>
  );
}

function Runner({ token, fresh }: { token: string; fresh: boolean }) {
  const fetcher = useCallback(() => api.admin(token), [token]);
  const { data: l, setData, err, load } = useLoad(fetcher, 60000);
  const { note, flash } = useFlash();
  const [rows, setRows] = useState<Row[]>([blank()]);
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (l) mine.save({ ref: l.reference, name: l.name, admin: token }); }, [l?.reference, token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!l) return <Shell name={NAME} back="/"><Loading /></Shell>;
  const run = async (f: () => Promise<League>, done?: string) => {
    try { setData(await f()); if (done) flash(done); } catch (x) { flash((x as Error).message); load(); }
  };
  const addFixtures = async () => {
    const ms = toMatches(rows);
    if (!ms.length) return;
    if (ms.some((m) => !m.home || !m.away || !m.kickoff)) return flash("Each fixture needs both teams and a kick-off.");
    await run(() => api.addMatches(token, ms), `${ms.length} added`);
    setRows([blank(rows.at(-1)?.when ?? "")]);
    setAdding(false);
  };
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <Head l={l} />
        {fresh && (
          <div className="card warn">
            <strong>Save this page.</strong>
            <p>This is your organiser link, for adding fixtures and results. To play yourself, open the shared link and join with your name.</p>
            <button className="btn" onClick={async () => flash((await copy(adminLink(token))) === "copied" ? "Organiser link copied" : "Couldn't copy")}>Copy organiser link</button>
          </div>
        )}
        <InviteCard l={l} flash={flash} />
        <Table l={l} />
        {l.endedAt ? null : adding ? (
          <div className="card add">
            <FixtureRows rows={rows} setRows={setRows} />
            <button className="btn primary" onClick={addFixtures}>Add fixtures</button>
          </div>
        ) : (
          <button className="btn" onClick={() => setAdding(true)}>{l.comp ? "Add your own fixture" : "Add fixtures"}</button>
        )}
        <Fixtures
          l={l}
          admin={{
            save: (m, h, a) => run(() => api.result(token, m.id, h, a), h === null ? "Result cleared" : "Result saved"),
            remove: (m) => confirm(`Remove ${m.home} v ${m.away}? Predictions for it go too.`) && run(() => api.removeMatch(token, m.id), "Removed"),
          }}
        />
        {l.players.length > 0 && (
          <section className="card">
            <h2 className="h2">Players ({l.players.length})</h2>
            <ul className="people">
              {l.players.map((p) => (
                <li key={p.id}>
                  <span>{p.name}</span>
                  <button className="link quiet small" onClick={() => confirm(`Remove ${p.name} and their predictions?`) && run(() => api.removePlayer(token, p.id), "Removed")}>Remove</button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {note && <p className="toast" role="status">{note}</p>}
        <section className="card">
          {l.endedAt ? (
            <>
              <p className="small">You ended this league on {niceDate(l.endedAt)}. Nobody can predict or join, and the final table stays on view.</p>
              <button className="btn" onClick={() => run(() => api.end(token, false), "League reopened")}>Reopen the league</button>
            </>
          ) : (
            <>
              <p className="small">Finished early, or the season is over? End the league to close predictions and lock in the final table.</p>
              <button className="btn" onClick={() => confirm("End this league? Predictions close for everyone and the table becomes final. You can reopen it later.") && run(() => api.end(token, true), "League ended")}>End the league</button>
            </>
          )}
        </section>
        <FundPromo line="Running it for a club?" />
        <p className="muted small">
          Deletes on {niceDate(l.expiresAt)}.{" "}
          {l.canExtend && <button className="link" onClick={async () => { try { await api.extend(token); flash("Kept for another month"); load(); } catch (x) { flash((x as Error).message); } }}>Keep another month</button>}
        </p>
      </div>
    </Shell>
  );
}

function App() {
  const route = useRoute();
  const [path, query] = route.split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "new") return <NewLeague />;
  if (parts[0] === "admin" && parts[1]) return <Runner key={parts[1]} token={parts[1]} fresh={query === "new"} />;
  if (parts[0] === "me" && parts[1]) return <Me key={parts[1]} token={parts[1]} fresh={query === "new"} />;
  if (parts[0] === "l" && parts[1]) {
    const ref = normaliseRef(parts[1]);
    if (ref) return <Watch key={ref} refCode={ref} />;
  }
  return <Home />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
