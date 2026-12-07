import "@fontsource/young-serif/400.css";
import "@fontsource-variable/schibsted-grotesk";
import "./ko.css";
import { StrictMode, useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { QrToggle, FundPromo, Another } from "../lib/Qr";
import { KeepTick, Loading, Problem, Shell, ToolHome, go, niceDate, parseLines, useFlash, useLoad, useRoute } from "../lib/kit";
import { adminLink, api, copy, cupLink, mine, normaliseRef, roundName, shareOrCopy, type Cup, type KoMatch } from "./api";

const NAME = "Knockout";

function Home() {
  return (
    <ToolHome
      name={NAME}
      title="Draw a knockout and run it from your phone"
      lede="Add the players or teams and get a fair bracket, with byes sorted for you. Tap the winner of each match and they move on. Everyone follows the draw live."
      start="Make a bracket"
      placeholder="KO-XXXX-XXXX"
      normalise={normaliseRef}
      watchRoute="k"
      joinLabel="Got a code?"
      steps={[
        ["Add the players", "Pool, darts, FIFA, table tennis: up to 128."],
        ["Get the draw", "Shuffled, or seeded in the order you typed. Byes go to the top seeds."],
        ["Tap the winners", "They move on by themselves. Share the code to follow along."],
      ]}
      yours="Your brackets"
      adminLabel="You're running it"
      saved={mine.all()}
      fund="Running a club competition?"
      fine="Brackets are deleted after 30 days, or 3 months if you choose."
    />
  );
}

function NewCup() {
  const [name, setName] = useState("");
  const [about, setAbout] = useState("");
  const [people, setPeople] = useState("");
  const [seeded, setSeeded] = useState(false);
  const [long, setLong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const list = parseLines(people);
  let size = 2;
  while (size < list.length) size *= 2;
  const byes = list.length >= 2 ? size - list.length : 0;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Give it a name.");
    if (list.length < 2) return setErr("Add at least two players or teams, one per line.");
    if (list.length > 128) return setErr("That's more than 128. Split it into two brackets.");
    setBusy(true);
    try {
      const r = await api.create({ name: name.trim(), about: about.trim(), entrants: list, shuffle: !seeded, retentionDays: long ? 90 : 30 });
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
        <h1 className="plain">New knockout</h1>
        <label className="field">
          <span>What's it called?</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="Friday pool cup" />
        </label>
        <label className="field">
          <span>Rules or prize (optional)</span>
          <input value={about} onChange={(e) => setAbout(e.target.value)} maxLength={300} placeholder="Best of 3 frames, final best of 5" />
        </label>
        <label className="field">
          <span>Who's playing?</span>
          <textarea rows={7} value={people} onChange={(e) => setPeople(e.target.value)} placeholder={"One per line:\nAnn\nBob\nCat"} />
          <small className="muted">
            {list.length} so far.{list.length >= 2 && ` ${size === 8 ? "An" : "A"} ${size}-player draw${byes ? ` with ${byes} bye${byes === 1 ? "" : "s"}` : ""}.`}
          </small>
        </label>
        <div className="seg" role="radiogroup" aria-label="How to draw">
          <label className={!seeded ? "on" : ""}><input type="radio" checked={!seeded} onChange={() => setSeeded(false)} />Random draw</label>
          <label className={seeded ? "on" : ""}><input type="radio" checked={seeded} onChange={() => setSeeded(true)} />Seeded in order</label>
        </div>
        <small className="muted">{seeded ? "The first name is top seed. Top seeds get the byes and can't meet until late on." : "Everyone is shuffled. Byes fall at random."}</small>
        <KeepTick long={long} setLong={setLong} what="The bracket is" />
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Drawing…" : "Make the draw"}</button>
      </form>
    </Shell>
  );
}

function Bracket({ c, onPick }: { c: Cup; onPick?: (m: KoMatch) => void }) {
  const names = useMemo(() => new Map(c.entrants.map((e) => [e.id, e.name])), [c.entrants]);
  // Open on the earliest round that still has a match to play.
  const current = c.matches.find((m) => m.a && m.b && !m.winner)?.round ?? c.rounds;
  const [round, setRound] = useState(current);
  useEffect(() => setRound(current), [current]);
  const ms = c.matches.filter((m) => m.round === round);
  const nm = (id: string | null, m: KoMatch) => (id ? names.get(id) ?? "?" : m.round === 1 ? "Bye" : "To be decided");
  return (
    <section className="bracket">
      {c.champion && <p className="champ">Winner: <strong>{names.get(c.champion)}</strong></p>}
      <div className="rounds" role="tablist" aria-label="Rounds">
        {Array.from({ length: c.rounds }, (_, i) => i + 1).map((r) => (
          <button key={r} role="tab" aria-selected={r === round} className={r === round ? "on" : ""} onClick={() => setRound(r)}>
            {roundName(r, c.rounds)}
          </button>
        ))}
      </div>
      <ul className="ties">
        {ms.map((m) => {
          const bye = m.round === 1 && (!m.a || !m.b);
          const side = (id: string | null, score: number | null) => (
            <span className={`side ${m.winner && id === m.winner ? "won" : m.winner && id ? "lost" : ""} ${id ? "" : "tbd"}`}>
              <span className="nm">{nm(id, m)}</span>
              {score !== null && <span className="sc">{score}</span>}
            </span>
          );
          return (
            <li key={m.id} className={bye ? "bye" : ""}>
              {side(m.a, m.aScore)}
              {side(m.b, m.bScore)}
              {onPick && m.a && m.b && (
                <button className="link small" onClick={() => onPick(m)}>{m.winner ? "Change result" : "Enter result"}</button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ResultSheet({ c, m, onDone, onClose }: { c: Cup; m: KoMatch; onDone: (winner: string | null, a: number | null, b: number | null) => void; onClose: () => void }) {
  const names = new Map(c.entrants.map((e) => [e.id, e.name]));
  const [a, setA] = useState(m.aScore === null ? "" : String(m.aScore));
  const [b, setB] = useState(m.bScore === null ? "" : String(m.bScore));
  const sc = (v: string) => (v === "" ? null : Number(v));
  const later = c.matches.some((x) => x.round > m.round && x.winner && m.winner && (x.a === m.winner || x.b === m.winner));
  return (
    <div className="card sheet" role="dialog" aria-label="Enter result">
      <strong>{names.get(m.a!)} v {names.get(m.b!)}</strong>
      <div className="pair">
        <label className="field"><span>{names.get(m.a!)}</span><input inputMode="numeric" value={a} onChange={(e) => setA(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Score" /></label>
        <label className="field"><span>{names.get(m.b!)}</span><input inputMode="numeric" value={b} onChange={(e) => setB(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Score" /></label>
      </div>
      <small className="muted">Scores are optional. Tap who won.</small>
      {later && <p className="small warn-text">Changing this clears later results that depended on it.</p>}
      <div className="pair">
        <button className="btn primary" onClick={() => onDone(m.a, sc(a), sc(b))}>{names.get(m.a!)} won</button>
        <button className="btn primary" onClick={() => onDone(m.b, sc(a), sc(b))}>{names.get(m.b!)} won</button>
      </div>
      <div className="row-end">
        {m.winner && <button className="link quiet small" onClick={() => onDone(null, null, null)}>Clear result</button>}
        <button className="link small" onClick={onClose}>Cancel</button>
      </div>
    </div>
  );
}

function Watch({ refCode }: { refCode: string }) {
  const fetcher = useCallback(() => api.get(refCode), [refCode]);
  const { data: c, err } = useLoad(fetcher, 20000);
  useEffect(() => { if (c) mine.save({ ref: c.reference, name: c.name }); }, [c?.reference]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!c) return <Shell name={NAME} back="/"><Loading /></Shell>;
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <Head c={c} />
        <Bracket c={c} />
        <p className="muted small live">Updates by itself while you have this page open.</p>
        <Another label="Make your own knockout" visitor />
      </div>
    </Shell>
  );
}

const Head = ({ c }: { c: Cup }) => (
  <header className="ko-head">
    <h1>{c.name}</h1>
    {c.about && <p>{c.about}</p>}
    <p className="small">{c.entrants.length} in {c.size === 8 ? "an" : "a"} {c.size}-player draw.</p>
  </header>
);

function Runner({ token, fresh }: { token: string; fresh: boolean }) {
  const fetcher = useCallback(() => api.admin(token), [token]);
  const { data: c, setData, err, load } = useLoad(fetcher);
  const { note, flash } = useFlash();
  const [open, setOpen] = useState<KoMatch | null>(null);
  useEffect(() => { if (c) mine.save({ ref: c.reference, name: c.name, admin: token }); }, [c?.reference, token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={NAME} back="/"><Problem name={NAME} msg={err} /></Shell>;
  if (!c) return <Shell name={NAME} back="/"><Loading /></Shell>;
  const url = cupLink(c.reference);
  return (
    <Shell name={NAME} back="/">
      <div className="stack">
        <Head c={c} />
        {fresh && (
          <div className="card warn">
            <strong>Save this page.</strong>
            <p>This is your organiser link. It's the only way to enter results. Share the code below instead.</p>
            <button className="btn" onClick={async () => flash((await copy(adminLink(token))) === "copied" ? "Organiser link copied" : "Couldn't copy")}>Copy organiser link</button>
          </div>
        )}
        {open ? (
          <ResultSheet c={c} m={open} onClose={() => setOpen(null)} onDone={async (w, a, b) => {
            try { setData(await api.result(token, open.id, w, a, b)); setOpen(null); flash(w ? "Result saved" : "Result cleared"); } catch (x) { flash((x as Error).message); load(); }
          }} />
        ) : (
          <Bracket c={c} onPick={setOpen} />
        )}
        {note && <p className="toast" role="status">{note}</p>}
        <div className="card invite">
          <p>Share the draw so everyone can follow it.</p>
          <p className="ref">{c.reference}</p>
          <button className="btn primary" onClick={async () => { if ((await shareOrCopy(c.name, `Follow the draw for ${c.name}:`, url)) === "copied") flash("Link copied"); }}>Share the draw</button>
          <QrToggle url={url} />
        </div>
        <Another label="Start another knockout" />
        <FundPromo line="Running a club competition?" />
        <p className="muted small">
          Deletes on {niceDate(c.expiresAt)}.{" "}
          {c.canExtend && <button className="link" onClick={async () => { try { await api.extend(token); flash("Kept for another month"); load(); } catch (x) { flash((x as Error).message); } }}>Keep another month</button>}
        </p>
      </div>
    </Shell>
  );
}

function App() {
  const route = useRoute();
  const [path, query] = route.split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "new") return <NewCup />;
  if (parts[0] === "admin" && parts[1]) return <Runner key={parts[1]} token={parts[1]} fresh={query === "new"} />;
  if (parts[0] === "k" && parts[1]) {
    const ref = normaliseRef(parts[1]);
    if (ref) return <Watch key={ref} refCode={ref} />;
  }
  return <Home />;
}

createRoot(document.getElementById("root")!).render(<StrictMode><App /></StrictMode>);
