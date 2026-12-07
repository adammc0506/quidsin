import "@fontsource/young-serif/400.css";
import "@fontsource-variable/schibsted-grotesk";
import "./santa.css";
import { StrictMode, useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { formatPence, parsePounds } from "../lib/money";
import { QrToggle, Another } from "../lib/Qr";
import {
  adminLink,
  api,
  ApiError,
  copy,
  groupLink,
  mine,
  normaliseRef,
  privateLink,
  shareOrCopy,
  type Draw,
  type Me,
} from "./api";

// ---------- tiny hash router ----------

const useRoute = () => {
  const [hash, setHash] = useState(location.hash.slice(1) || "/");
  useEffect(() => {
    const on = () => setHash(location.hash.slice(1) || "/");
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return hash;
};
const go = (path: string) => {
  location.hash = path;
  scrollTo(0, 0);
};

const dateText = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "long" });

function Details({ d }: { d: Draw }) {
  if (!d.budgetPence && !d.exchangeDate) return null;
  return (
    <dl className="details">
      {d.budgetPence ? (
        <div>
          <dt>Spend up to</dt>
          <dd className="money">{formatPence(d.budgetPence)}</dd>
        </div>
      ) : null}
      {d.exchangeDate ? (
        <div>
          <dt>Swap presents</dt>
          <dd>{dateText(d.exchangeDate)}</dd>
        </div>
      ) : null}
    </dl>
  );
}

function Shell({ children, back }: { children: ReactNode; back?: string }) {
  return (
    <div className="shell">
      <header className="bar">
        {back ? (
          <a className="back" href={`#${back}`}>
            Back
          </a>
        ) : (
          <a className="brand" href="#/">
            Secret Santa
          </a>
        )}
        <a className="family" href="/">
          Tab &amp; Tally
        </a>
      </header>
      <main className="main">{children}</main>
    </div>
  );
}

function Loading() {
  return <p className="muted pad">Loading…</p>;
}

function Problem({ msg }: { msg: string }) {
  return (
    <div className="card">
      <h1 className="h2">That didn't work</h1>
      <p>{msg}</p>
      <a className="btn" href="#/">
        Go to Secret Santa home
      </a>
    </div>
  );
}

// ---------- home ----------

function Home() {
  const [code, setCode] = useState("");
  const [err, setErr] = useState("");
  const saved = mine.all();
  const join = (e: FormEvent) => {
    e.preventDefault();
    const ref = normaliseRef(code);
    if (!ref) return setErr("That doesn't look like a code. It's on the invite, like SS-7KQ4-M9X2.");
    go(`/d/${ref}`);
  };
  return (
    <Shell>
      <section className="hero">
        <div className="hat" aria-hidden="true">
          <span className="slip s1" />
          <span className="slip s2" />
          <span className="slip s3" />
        </div>
        <h1>Draw names for Secret Santa</h1>
        <p className="lede">
          Add everyone, share one link, and each person sees only who they're buying for. Nobody else can see the
          draw, not even you.
        </p>
        <button className="btn primary big" onClick={() => go("/new")}>
          Start a draw
        </button>
      </section>

      <form className="join" onSubmit={join}>
        <label htmlFor="code">Got an invite code?</label>
        <div className="row">
          <input
            id="code"
            value={code}
            onChange={(e) => {
              setCode(e.target.value);
              setErr("");
            }}
            placeholder="SS-XXXX-XXXX"
            autoCapitalize="characters"
            autoComplete="off"
          />
          <button className="btn">Open</button>
        </div>
        {err && <p className="error">{err}</p>}
      </form>

      {saved.length > 0 && (
        <section>
          <h2 className="h2">Your draws</h2>
          <ul className="list">
            {saved.map((s) => (
              <li key={s.ref}>
                <a href={s.token ? `#/me/${s.token}` : s.admin ? `#/admin/${s.admin}` : `#/d/${s.ref}`}>
                  <strong>{s.name}</strong>
                  <span className="muted small">
                    {s.me ? `You're ${s.me}` : "Not picked your name yet"}
                    {s.admin ? " · organiser" : ""}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="fine">
        Free, from <a href="/">Tab &amp; Tally</a>. Draws are deleted after 30 days, or 3 months if you choose.{" "}
        <a href="/privacy/">Privacy</a>
      </p>
    </Shell>
  );
}

// ---------- organiser creates ----------

function NewDraw() {
  const [name, setName] = useState("");
  const [people, setPeople] = useState(["", "", ""]);
  const [budget, setBudget] = useState("");
  const [date, setDate] = useState("");
  const [long, setLong] = useState(false);
  const [wishlists, setWishlists] = useState(true);
  const [organiserSees, setOrganiserSees] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pairs, setPairs] = useState<[string, string][]>([]);
  const clean = people.map((p) => p.trim()).filter(Boolean);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Give the draw a name.");
    if (clean.length < 3) return setErr("Add at least 3 people.");
    if (new Set(clean.map((p) => p.toLowerCase())).size !== clean.length)
      return setErr("Two people have the same name. Add a surname initial to tell them apart.");
    const exclusions: [number, number][] = [];
    for (const [a, b] of pairs) {
      if (!a && !b) continue;
      const i = clean.indexOf(a);
      const j = clean.indexOf(b);
      if (i < 0 || j < 0 || i === j) return setErr("Choose two different people for each pair, or remove the pair.");
      exclusions.push([i, j]);
    }
    let budgetPence: number | undefined;
    if (budget.trim()) {
      const p = parsePounds(budget);
      if (!p) return setErr("Budget should be an amount, like 20 or 15.50.");
      budgetPence = p;
    }
    setBusy(true);
    try {
      const r = await api.create({
        name: name.trim(),
        members: clean,
        budgetPence,
        exchangeDate: date || undefined,
        wishlists,
        organiserSees,
        exclusions: exclusions.length ? exclusions : undefined,
        retentionDays: long ? 90 : 30,
      });
      mine.save({ ref: r.reference, name: name.trim(), admin: r.adminToken });
      go(`/admin/${r.adminToken}?new`);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  return (
    <Shell back="/">
      <form className="stack" onSubmit={submit}>
        <h1>New draw</h1>
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Office Christmas 2026" maxLength={60} />
        </label>

        <fieldset className="field">
          <legend>Who's in? Include yourself if you're taking part.</legend>
          {people.map((p, i) => (
            <input
              key={i}
              value={p}
              aria-label={`Person ${i + 1}`}
              placeholder={`Person ${i + 1}`}
              maxLength={40}
              onChange={(e) => setPeople(people.map((x, j) => (j === i ? e.target.value : x)))}
            />
          ))}
          <button type="button" className="link" onClick={() => setPeople([...people, ""])} disabled={people.length >= 50}>
            Add another person
          </button>
        </fieldset>

        {clean.length >= 3 && (
          <fieldset className="field">
            <legend>Keep some people apart (optional)</legend>
            <small className="muted">For couples or housemates who shouldn't draw each other. Neither will get the other.</small>
            {pairs.map(([a, b], i) => (
              <div className="pair-row" key={i}>
                <select aria-label={`Pair ${i + 1}, first person`} value={a} onChange={(e) => setPairs(pairs.map((p, j) => (j === i ? [e.target.value, p[1]] : p)))}>
                  <option value="">Choose…</option>
                  {clean.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">and</span>
                <select aria-label={`Pair ${i + 1}, second person`} value={b} onChange={(e) => setPairs(pairs.map((p, j) => (j === i ? [p[0], e.target.value] : p)))}>
                  <option value="">Choose…</option>
                  {clean.filter((n) => n !== a).map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <button type="button" className="link quiet small" aria-label={`Remove pair ${i + 1}`} onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>
                  Remove
                </button>
              </div>
            ))}
            <button type="button" className="link" onClick={() => setPairs([...pairs, ["", ""]])} disabled={pairs.length >= 25}>
              Add a pair to keep apart
            </button>
          </fieldset>
        )}

        <div className="pair">
          <label className="field">
            <span>Budget (optional)</span>
            <div className="prefix">
              <span aria-hidden="true">£</span>
              <input value={budget} onChange={(e) => setBudget(e.target.value)} inputMode="decimal" placeholder="20" />
            </div>
          </label>
          <label className="field">
            <span>Swap date (optional)</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <label className="check">
          <input type="checkbox" checked={wishlists} onChange={(e) => setWishlists(e.target.checked)} />
          <span>
            <strong>Let people add a wishlist</strong>
            <small className="muted">
              {wishlists
                ? "Each person can jot down gift ideas. Only their Secret Santa sees them."
                : "Off: nobody can add a wishlist in this draw."}
            </small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={organiserSees} onChange={(e) => setOrganiserSees(e.target.checked)} />
          <span>
            <strong>Let me see who got who</strong>
            <small className="muted">
              {organiserSees
                ? "You'll see every match on your organiser page, and the group will be told. Leave this off if you're taking part."
                : "Off: nobody, including you, can see the matches."}
            </small>
          </span>
        </label>
        <label className="check">
          <input type="checkbox" checked={long} onChange={(e) => setLong(e.target.checked)} />
          <span>
            <strong>Keep for 3 months</strong>
            <small className="muted">The draw is deleted after {long ? "3 months" : "30 days"}, with everything in it.</small>
          </span>
        </label>

        <p className="muted small">
          Names are drawn as soon as you create it. Everyone gets someone else, and no two people simply swap. The pairs you keep apart are used for the draw and not saved.
        </p>
        {err && <p className="error">{err}</p>}
        <button className="btn primary big" disabled={busy}>
          {busy ? "Drawing names…" : `Draw names for ${clean.length || "…"} people`}
        </button>
      </form>
    </Shell>
  );
}

// ---------- organiser page ----------

function Admin({ token, fresh }: { token: string; fresh: boolean }) {
  const [d, setD] = useState<Draw | null>(null);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const noteTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const load = useCallback(() => api.admin(token).then(setD, (e) => setErr(e.message)), [token]);
  useEffect(() => {
    load();
    const t = setInterval(() => document.visibilityState === "visible" && load(), 20000);
    return () => clearInterval(t);
  }, [load]);
  useEffect(() => {
    if (d) mine.save({ ref: d.reference, name: d.name, admin: token });
  }, [d, token]);

  if (err) return <Shell back="/"><Problem msg={err} /></Shell>;
  if (!d) return <Shell back="/"><Loading /></Shell>;
  const opened = d.people.filter((p) => p.claimed).length;
  const me = mine.get(d.reference);

  const flash = (m: string) => {
    // A newer message restarts the clock, so it isn't cleared by an older message's timer.
    clearTimeout(noteTimer.current);
    setNote(m);
    noteTimer.current = setTimeout(() => setNote(""), m.length > 60 ? 6000 : 2500);
  };

  return (
    <Shell back="/">
      <div className="stack">
        <div>
          <p className="kicker">You're organising</p>
          <h1>{d.name}</h1>
        </div>

        {fresh && (
          <div className="card warn">
            <strong>Names are drawn. Save this page.</strong>
            <p>
              This organiser link is the only way back here on another phone. It lets you add, remove or rename people,
              free a name tapped by mistake, or redo the draw.{d.organiserSees ? " It also shows who got who." : " It never shows who got who."}
            </p>
            <button className="btn" onClick={async () => flash((await copy(adminLink(token))) === "copied" ? "Organiser link copied" : "Couldn't copy")}>
              Copy organiser link
            </button>
          </div>
        )}

        <div className="card invite">
          <p>Send this link to the group. Each person taps their own name to see who they're buying for.</p>
          <p className="ref">{d.reference}</p>
          <button
            className="btn primary"
            onClick={async () => {
              const r = await shareOrCopy(d.name, `Secret Santa for ${d.name}: tap your name to see who you're buying for.`, groupLink(d.reference));
              if (r === "copied") flash("Invite copied");
            }}
          >
            Share the invite
          </button>
          <QrToggle url={groupLink(d.reference)} />
          {!me?.token && (
            <a className="btn" href={`#/d/${d.reference}`}>
              Taking part? Pick your name
            </a>
          )}
          {me?.token && (
            <a className="btn" href={`#/me/${me.token}`}>
              See who you're buying for
            </a>
          )}
        </div>
        {note && <p className="toast" role="status">{note}</p>}

        <Details d={d} />

        <Organise d={d} token={token} load={load} flash={flash} opened={opened} />

        <p className="muted small">
          Deletes on {new Date(d.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}.{" "}
          {d.canExtend && (
            <button
              className="link"
              onClick={async () => {
                try {
                  await api.extend(token);
                  flash("Kept for another month");
                  load();
                } catch (x) {
                  flash((x as Error).message);
                }
              }}
            >
              Keep another month
            </button>
          )}
        </p>
        <Another label="Start another Secret Santa" />
      </div>
    </Shell>
  );
}

// ---------- organiser: people, edits and (optionally) the draw ----------

function Organise({ d, token, load, flash, opened }: { d: Draw; token: string; load: () => void; flash: (m: string) => void; opened: number }) {
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState("");
  const [reveal, setReveal] = useState(false);
  const [pairs, setPairs] = useState<[string, string][]>([]);
  const told = (n: number) => (n ? ` ${n} ${n === 1 ? "person who'd" : "people who'd"} already looked will see a note that their match changed.` : "");
  const run = async (fn: () => Promise<unknown>, done: (r: unknown) => string) => {
    try {
      flash(done(await fn()));
      load();
    } catch (x) {
      flash((x as Error).message);
    }
  };
  const ids = new Map(d.people.map((p) => [p.name, p.id]));
  return (
    <>
      <section>
        <h2 className="h2">{opened} of {d.people.length} have opened their name</h2>
        <ul className="people">
          {d.people.map((p) => (
            <li key={p.id} className="editable">
              {editing === p.id ? (
                <form className="custom" onSubmit={(e) => { e.preventDefault(); const n = newName.trim(); setEditing(null); if (n && n !== p.name) run(() => api.renamePerson(token, p.id, n), () => `Renamed to ${n}`); }}>
                  <input value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} aria-label={`New name for ${p.name}`} autoFocus />
                  <button className="btn">Save</button>
                </form>
              ) : (
                <>
                  <span>{p.name} <small className="muted">{p.claimed ? "· opened" : "· not yet"}</small></span>
                  <span className="acts">
                    <button className="link quiet small" onClick={() => { setEditing(p.id); setNewName(p.name); }} aria-label={`Rename ${p.name}`}>Rename</button>
                    {p.claimed && (
                      <button className={`link small ${confirm === "free" + p.id ? "danger" : "quiet"}`} aria-label={`Free ${p.name}'s name`}
                        onClick={() => { if (confirm !== "free" + p.id) return setConfirm("free" + p.id); setConfirm(null); run(() => api.release(token, p.id), () => `${p.name} can pick their name again`); }}>
                        {confirm === "free" + p.id ? "Tap to free" : "Free"}
                      </button>
                    )}
                    <button className={`link small ${confirm === "rm" + p.id ? "danger" : "quiet"}`} aria-label={`Remove ${p.name}`}
                      onClick={() => { if (confirm !== "rm" + p.id) return setConfirm("rm" + p.id); setConfirm(null); run(() => api.removePerson(token, p.id), (r) => `${p.name} removed. Whoever was buying for them now buys for their person.${told((r as { changedOpened: number }).changedOpened)}`); }}>
                      {confirm === "rm" + p.id ? "Tap to remove" : "Remove"}
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        <form className="custom" onSubmit={(e) => { e.preventDefault(); const n = adding.trim(); if (!n) return; setAdding(""); run(() => api.addPerson(token, n), (r) => `${n} added to the draw.${told((r as { changedOpened: number }).changedOpened)}`); }}>
          <input value={adding} onChange={(e) => setAdding(e.target.value)} placeholder="Add someone late" maxLength={40} aria-label="Name to add" />
          <button className="btn">Add</button>
        </form>
        <p className="muted small">A late addition is slotted in next to someone who hasn't opened their name yet, so nobody who's already looked is changed if it can be helped. "Free" is for a name tapped by mistake.</p>
      </section>

      {d.pairs && (
        <section className="card">
          <h2 className="h2">Who's buying for who</h2>
          {!reveal ? <button className="btn" onClick={() => setReveal(true)}>Show the draw</button> : (
            <>
              <ul className="people">{d.pairs.map((x) => <li key={x.giver}><span>{x.giver}</span><span className="muted">buys for <strong>{x.receiver}</strong></span></li>)}</ul>
              <button className="link quiet small" onClick={() => setReveal(false)}>Hide</button>
            </>
          )}
        </section>
      )}

      <details className="card redo">
        <summary>Redo the whole draw</summary>
        <p className="small">Everyone gets a new person. {opened ? `${opened} ${opened === 1 ? "person has" : "people have"} already looked and will see a note that their match changed.` : "Nobody has looked yet."}</p>
        {pairs.map(([a, b], i) => (
          <div className="pair-row" key={i}>
            <select aria-label={`Pair ${i + 1}, first person`} value={a} onChange={(e) => setPairs(pairs.map((p, j) => (j === i ? [e.target.value, p[1]] : p)))}>
              <option value="">Choose…</option>{d.people.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
            <span aria-hidden="true">and</span>
            <select aria-label={`Pair ${i + 1}, second person`} value={b} onChange={(e) => setPairs(pairs.map((p, j) => (j === i ? [p[0], e.target.value] : p)))}>
              <option value="">Choose…</option>{d.people.filter((p) => p.name !== a).map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
            </select>
            <button type="button" className="link quiet small" onClick={() => setPairs(pairs.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="link" onClick={() => setPairs([...pairs, ["", ""]])}>Add a pair to keep apart</button>
        <button className={`btn ${confirm === "redo" ? "danger-btn" : ""}`} onClick={() => {
          if (confirm !== "redo") return setConfirm("redo");
          setConfirm(null);
          const ex = pairs.filter(([a, b]) => a && b && a !== b).map(([a, b]) => [ids.get(a)!, ids.get(b)!] as [string, string]);
          run(() => api.redraw(token, ex), (r) => `Names drawn again.${told((r as { changedOpened: number }).changedOpened)}`);
        }}>{confirm === "redo" ? "Tap again to redo the draw" : "Redo the draw"}</button>
      </details>
    </>
  );
}

// ---------- pick your name ----------

function Pick({ refCode }: { refCode: string }) {
  const [d, setD] = useState<Draw | null>(null);
  const [err, setErr] = useState("");
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const saved = mine.get(refCode);
  const load = useCallback(() => api.draw(refCode).then(setD, (e) => setErr(e.message)), [refCode]);
  useEffect(() => {
    if (saved?.token) go(`/me/${saved.token}`);
    else load();
  }, [load, saved?.token]);

  if (err) return <Shell back="/"><Problem msg={err} /></Shell>;
  if (!d) return <Shell back="/"><Loading /></Shell>;
  const person = d.people.find((p) => p.id === chosen);

  const confirm = async () => {
    if (!person) return;
    setBusy(true);
    try {
      const r = await api.claim(d.reference, person.id);
      mine.save({ ref: d.reference, name: d.name, token: r.token, me: person.name });
      go(`/me/${r.token}?new`);
    } catch (x) {
      setErr((x as Error).message);
      if (x instanceof ApiError && x.status === 409) {
        setErr("");
        setChosen(null);
        load();
        alertLater(`${person.name} has just been opened on another phone. If that's you, ask the organiser to free it.`);
      }
      setBusy(false);
    }
  };

  return (
    <Shell back="/">
      <div className="stack">
        <div>
          <p className="kicker">Secret Santa</p>
          <h1>{d.name}</h1>
        </div>
        <Details d={d} />
        {d.organiserSees && <p className="muted small">The organiser can see who got who.</p>}
        <h2 className="h2">Which one is you?</h2>
        <p className="muted small">Tap your own name. Once it's opened, it's locked to this phone.</p>
        <ul className="names">
          {d.people.map((p) => (
            <li key={p.id}>
              <button
                className={`name${chosen === p.id ? " on" : ""}`}
                disabled={p.claimed}
                aria-pressed={chosen === p.id}
                onClick={() => setChosen(p.id)}
              >
                {p.name}
                {p.claimed && <small>Taken</small>}
              </button>
            </li>
          ))}
        </ul>
        <Later />
        {person && (
          <div className="confirm">
            <p>
              Only tap if you are <strong>{person.name}</strong>. You'll see who you're buying for.
            </p>
            <button className="btn primary big" disabled={busy} onClick={confirm}>
              {busy ? "Opening…" : `Yes, I'm ${person.name}`}
            </button>
          </div>
        )}
      </div>
    </Shell>
  );
}

let laterMsg = "";
const alertLater = (m: string) => {
  laterMsg = m;
  dispatchEvent(new Event("santa-msg"));
};
function Later() {
  const [m, setM] = useState(laterMsg);
  useEffect(() => {
    const on = () => setM(laterMsg);
    addEventListener("santa-msg", on);
    return () => removeEventListener("santa-msg", on);
  }, []);
  return m ? <p className="error" role="alert">{m}</p> : null;
}

// ---------- your private page ----------

function MePage({ token, fresh }: { token: string; fresh: boolean }) {
  const [data, setData] = useState<Me | null>(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(!fresh);
  const [wish, setWish] = useState("");
  const [saving, setSaving] = useState<"" | "saving" | "saved">("");
  const [note, setNote] = useState("");
  useEffect(() => {
    api.me(token).then(
      (m) => {
        setData(m);
        setWish(m.me.wishlist);
        mine.save({ ref: m.draw.reference, name: m.draw.name, token, me: m.me.name });
      },
      (e) => {
        setErr(e.message);
        if (e instanceof ApiError && e.status === 404) {
          const s = mine.all().find((x) => x.token === token);
          if (s) mine.save({ ...s, token: undefined, me: undefined });
        }
      },
    );
  }, [token]);

  if (err) return <Shell back="/"><Problem msg={err} /></Shell>;
  if (!data) return <Shell back="/"><Loading /></Shell>;
  const { draw: d, me, recipient } = data;

  const save = async () => {
    setSaving("saving");
    try {
      await api.wishlist(token, wish);
      setSaving("saved");
    } catch (x) {
      setNote((x as Error).message);
      setSaving("");
    }
  };

  return (
    <Shell back="/">
      <div className="stack">
        <div>
          <p className="kicker">{d.name}</p>
          <h1>Hi {me.name}</h1>
        </div>
        {data.matchChanged && <p className="card warn" role="status"><strong>Your person has changed.</strong> The organiser updated the draw since you last looked.</p>}

        <button
          className={`reveal${open ? " open" : ""}`}
          onClick={() => setOpen(true)}
          aria-expanded={open}
          aria-label={open ? `You're buying for ${recipient.name}` : "Unfold your slip"}
        >
          <span className="fold top">
            <span className="hint">{open ? "" : "Tap to unfold"}</span>
          </span>
          <span className="fold bottom">
            <span className="for">You're buying for</span>
            <span className="who">{recipient.name}</span>
          </span>
        </button>

        <Details d={d} />

        {open && d.wishlists && (
          <section className="card">
            <h2 className="h2">{recipient.name}'s wishlist</h2>
            {recipient.wishlist ? (
              <p className="wish">{recipient.wishlist}</p>
            ) : (
              <p className="muted">Nothing yet. Check back later, they may add ideas.</p>
            )}
          </section>
        )}

        {d.wishlists && (
        <section className="card">
          <h2 className="h2">Your wishlist</h2>
          <p className="muted small">Only your Secret Santa sees this. Sizes, likes, things to avoid.</p>
          <textarea
            value={wish}
            maxLength={1000}
            rows={4}
            placeholder="Books, dark chocolate, nothing with glitter…"
            onChange={(e) => {
              setWish(e.target.value);
              setSaving("");
            }}
          />
          <button className="btn" onClick={save} disabled={saving === "saving" || wish.trim() === me.wishlist}>
            {saving === "saving" ? "Saving…" : saving === "saved" ? "Wishlist saved" : "Save wishlist"}
          </button>
        </section>
        )}

        <section className="card quiet-card">
          <h2 className="h2">Open this on another phone</h2>
          <p className="muted small">This is your private link. Don't share it, it shows who you're buying for.</p>
          <button
            className="btn"
            onClick={async () => setNote((await copy(privateLink(token))) === "copied" ? "Private link copied" : "Couldn't copy")}
          >
            Copy my private link
          </button>
        </section>
        {note && <p className="toast" role="status">{note}</p>}
        <Another label="Make your own Secret Santa" visitor />
      </div>
    </Shell>
  );
}

// ---------- app ----------

function App() {
  const route = useRoute();
  const [path, query] = route.split("?");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "new") return <NewDraw />;
  if (parts[0] === "admin" && parts[1]) return <Admin key={parts[1]} token={parts[1]} fresh={query === "new"} />;
  if (parts[0] === "me" && parts[1]) return <MePage key={parts[1]} token={parts[1]} fresh={query === "new"} />;
  if (parts[0] === "d" && parts[1]) {
    const ref = normaliseRef(parts[1]);
    if (ref) return <Pick key={ref} refCode={ref} />;
  }
  return <Home />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
