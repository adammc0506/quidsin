// One app for Sign-up sheet, Find a date and Gift list. Each page passes its kind; the words and controls follow it.
import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { QrToggle, FundPromo, Another } from "../lib/Qr";
import { KeepTick, Loading, Problem, Shell, ToolHome, go, niceDate, useFlash, useLoad, useRoute } from "../lib/kit";
import {
  TOOLS, adminLink, api, copy, dayName, icsFor, isUrl, listLink, meLink, mineFor, refFor, shareOrCopy,
  type AnswerIn, type Item, type Kind, type List,
} from "./api";

// ---------- words per tool ----------

const NOUN: Record<Kind, string> = { signup: "sign-up sheet", dates: "date poll", gifts: "gift list" };

const WORDS: Record<Kind, {
  title: string; lede: string; start: string; steps: [string, string][]; yours: string; fund: string;
  item: string; items: string; join: string; joined: string; fine: string;
}> = {
  signup: {
    title: "A sign-up sheet everyone can fill in",
    lede: "Five-a-side, bring a dish, a rota or volunteers. Set the slots and places, share one link, and see who's in. When a slot is full, extra names go on the reserve list.",
    start: "Make a sign-up sheet",
    steps: [["Add the slots", "Set how many places each has, or leave it open."], ["Share the link", "People add their name. No app or sign-up."], ["See who's in", "Reserves move up when someone drops out."]],
    yours: "Your sign-up sheets", fund: "Organising for a club?", item: "slot", items: "slots",
    join: "Put my name down", joined: "You're on the list", fine: "Sheets are deleted after 30 days, or 3 months if you choose.",
  },
  dates: {
    title: "Find a date that works for everyone",
    lede: "Pick some dates, share one link, and everyone ticks yes, maybe or no. The best date rises to the top. No accounts, no emails.",
    start: "Find a date",
    steps: [["Pick a few dates", "Add a time or note if it helps."], ["Share the link", "Everyone ticks yes, maybe or no."], ["Choose the winner", "Then add it to your calendar."]],
    yours: "Your date polls", fund: "Planning a club do?", item: "date", items: "dates",
    join: "Send my answers", joined: "Your answers are in", fine: "Polls are deleted after 30 days, or 3 months if you choose.",
  },
  gifts: {
    title: "A gift list nobody doubles up on",
    lede: "Add what you'd like, share one link, and people quietly claim a gift. Others see it's taken. You don't, so it stays a surprise.",
    start: "Make a gift list",
    steps: [["Add the gifts", "A link or price helps people choose."], ["Share the link", "Family and friends claim what they'll buy."], ["No doubles", "Claimed gifts are taken off for everyone else."]],
    yours: "Your gift lists", fund: "Collecting for a club?", item: "gift", items: "gifts",
    join: "Claim", joined: "You've claimed", fine: "Lists are deleted after 30 days, or 3 months if you choose.",
  },
};

// ---------- reading a list ----------

type Picks = Map<string, number>;
const picksOf = (l: List, personId?: string): Picks => new Map(l.answers.filter((a) => a.personId === personId).map((a) => [a.itemId, a.value]));
const asAnswers = (p: Picks): AnswerIn[] => [...p].map(([itemId, value]) => ({ itemId, value }));

function useNames(l: List) {
  return useMemo(() => new Map(l.people.map((p) => [p.id, p.name])), [l.people]);
}

/** Sign-ups: who's in and who's on reserve, in joining order. */
function placed(l: List, it: Item) {
  const ids = l.answers.filter((a) => a.itemId === it.id).map((a) => a.personId);
  return it.capacity === null ? { inn: ids, reserve: [] as string[] } : { inn: ids.slice(0, it.capacity), reserve: ids.slice(it.capacity) };
}

function bestDate(l: List): string | null {
  const score = (id: string, v: number) => l.answers.filter((a) => a.itemId === id && a.value === v).length;
  const ranked = [...l.items].sort((a, b) => score(b.id, 2) - score(a.id, 2) || score(b.id, 1) - score(a.id, 1));
  return ranked.length && score(ranked[0].id, 2) + score(ranked[0].id, 1) > 0 ? ranked[0].id : null;
}

const Detail = ({ text }: { text: string }) =>
  !text ? null : isUrl(text) ? (
    <a className="small detail" href={text} target="_blank" rel="noopener noreferrer nofollow">
      {new URL(text).hostname.replace(/^www\./, "")}
    </a>
  ) : (
    <span className="muted small detail">{text}</span>
  );

// ---------- the list, with optional controls ----------

type Controls = {
  picks?: Picks;
  setPick?: (itemId: string, value: number | null) => void;
  meId?: string;
  admin?: { remove: (it: Item) => void; choose?: (it: Item | null) => void };
};

function Items({ l, c }: { l: List; c: Controls }) {
  const names = useNames(l);
  const nameList = (ids: string[]) => ids.map((id) => (id === c.meId ? "You" : names.get(id) ?? "?")).join(", ");
  const best = l.kind === "dates" ? bestDate(l) : null;
  return (
    <ul className={`items ${l.kind}`}>
      {l.items.map((it) => {
        const pick = c.picks?.get(it.id) ?? 0;
        const remove = c.admin && (
          <button className="link quiet small" onClick={() => c.admin!.remove(it)} aria-label={`Remove ${it.day ? dayName(it.day) : it.label}`}>
            Remove
          </button>
        );
        if (l.kind === "signup") {
          const { inn, reserve } = placed(l, it);
          const mineIn = c.meId && (inn.includes(c.meId) || reserve.includes(c.meId));
          const full = it.capacity !== null && inn.length >= it.capacity;
          return (
            <li key={it.id} className={full ? "full" : ""}>
              <div className="row">
                <div className="what">
                  <strong>{it.label}</strong>
                  <Detail text={it.detail} />
                </div>
                <span className="count">{it.capacity === null ? `${inn.length} in` : `${inn.length} of ${it.capacity}`}</span>
              </div>
              {inn.length > 0 && <p className="names">{nameList(inn)}</p>}
              {reserve.length > 0 && <p className="names reserve">Reserves: {nameList(reserve)}</p>}
              {c.setPick && (
                <label className="tick pickme">
                  <input type="checkbox" checked={pick === 1} onChange={(e) => c.setPick!(it.id, e.target.checked ? 1 : null)} />
                  <span>{pick === 1 ? (mineIn ? "You're down" : "Put me down") : full && !mineIn ? "Full: join the reserves" : "Put me down"}</span>
                </label>
              )}
              {remove}
            </li>
          );
        }
        if (l.kind === "dates") {
          const yes = l.answers.filter((a) => a.itemId === it.id && a.value === 2).map((a) => a.personId);
          const maybe = l.answers.filter((a) => a.itemId === it.id && a.value === 1).map((a) => a.personId);
          const chosen = l.chosenId === it.id;
          return (
            <li key={it.id} className={chosen ? "chosen" : !l.chosenId && best === it.id ? "best" : ""}>
              <div className="row">
                <div className="what">
                  <strong>{dayName(it.day!)}</strong>
                  {it.label && <span className="muted small">{it.label}</span>}
                </div>
                <span className="count" aria-label={`${yes.length} yes, ${maybe.length} maybe`}>
                  <span className="yes">{yes.length}</span> <span className="maybe">{maybe.length}</span>
                </span>
              </div>
              {chosen && <p className="tag">Chosen</p>}
              {!chosen && !l.chosenId && best === it.id && <p className="tag">Best so far</p>}
              {(yes.length > 0 || maybe.length > 0) && (
                <p className="names">
                  {yes.length > 0 && <>Yes: {nameList(yes)}</>}
                  {yes.length > 0 && maybe.length > 0 && <br />}
                  {maybe.length > 0 && <>Maybe: {nameList(maybe)}</>}
                </p>
              )}
              {c.setPick && (
                <div className="seg three" role="radiogroup" aria-label={`Can you do ${dayName(it.day!)}?`}>
                  {([[2, "Yes"], [1, "Maybe"], [0, "No"]] as const).map(([v, w]) => (
                    <label key={v} className={pick === v ? `on v${v}` : ""}>
                      <input type="radio" name={`d-${it.id}`} checked={pick === v} onChange={() => c.setPick!(it.id, v === 0 ? null : v)} />
                      {w}
                    </label>
                  ))}
                </div>
              )}
              {c.admin?.choose && (
                <button className="link small" onClick={() => c.admin!.choose!(chosen ? null : it)}>
                  {chosen ? "Unchoose" : "Choose this date"}
                </button>
              )}
              {remove}
            </li>
          );
        }
        // gifts
        const claim = l.answers.find((a) => a.itemId === it.id);
        const mine = claim && claim.personId === c.meId;
        const taken = claim && !mine;
        return (
          <li key={it.id} className={taken ? "taken" : mine ? "mine" : ""}>
            <div className="row">
              <div className="what">
                <strong>{it.label}</strong>
                <Detail text={it.detail} />
              </div>
              {!l.hidden && <span className="count">{mine ? "Yours" : taken ? "Taken" : ""}</span>}
            </div>
            {taken && !c.admin && <p className="names">Claimed by {names.get(claim.personId) ?? "someone"}</p>}
            {c.setPick && !taken && (
              <label className="tick pickme">
                <input type="checkbox" checked={pick === 3} onChange={(e) => c.setPick!(it.id, e.target.checked ? 3 : null)} />
                <span>{pick === 3 ? "I'll get this" : "Claim this"}</span>
              </label>
            )}
            {remove}
          </li>
        );
      })}
    </ul>
  );
}

function Head({ l }: { l: List }) {
  const chosen = l.kind === "dates" && l.chosenId ? l.items.find((i) => i.id === l.chosenId) : null;
  return (
    <header className="list-head">
      <h1>{l.title}</h1>
      {l.about && <p className="wrap">{l.about}</p>}
      {chosen && (
        <div className="decided">
          <p>
            It's <strong>{dayName(chosen.day!)}</strong>
            {chosen.label && ` (${chosen.label})`}.
          </p>
          <button
            className="btn"
            onClick={() => {
              const blob = new Blob([icsFor(l.title, chosen.day!, chosen.label, listLink(l.kind, l.reference))], { type: "text/calendar" });
              const a = document.createElement("a");
              a.href = URL.createObjectURL(blob);
              a.download = `${l.title.replace(/[^\w ]+/g, "").trim() || "event"}.ics`;
              a.click();
              setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            }}
          >
            Add to calendar
          </button>
        </div>
      )}
    </header>
  );
}

function usePicks(initial: Picks) {
  const [picks, setPicks] = useState(initial);
  const setPick = useCallback((itemId: string, value: number | null) => {
    setPicks((p) => {
      const n = new Map(p);
      if (value === null) n.delete(itemId);
      else n.set(itemId, value);
      return n;
    });
  }, []);
  return { picks, setPicks, setPick };
}

// ---------- screens ----------

function Home({ kind }: { kind: Kind }) {
  const w = WORDS[kind];
  const t = TOOLS[kind];
  return (
    <ToolHome
      name={t.name}
      title={w.title}
      lede={w.lede}
      start={w.start}
      placeholder={`${t.prefix}-XXXX-XXXX`}
      normalise={refFor(kind)}
      watchRoute="l"
      joinLabel="Got a code?"
      steps={w.steps}
      yours={w.yours}
      adminLabel="You're the organiser"
      saved={mineFor(kind).all()}
      fund={w.fund}
      fine={w.fine}
    />
  );
}

type Row = { label: string; detail: string; capacity: string };

function NewList({ kind }: { kind: Kind }) {
  const t = TOOLS[kind];
  const [title, setTitle] = useState("");
  const [about, setAbout] = useState("");
  const [rows, setRows] = useState<Row[]>([{ label: "", detail: "", capacity: "" }, { label: "", detail: "", capacity: "" }]);
  const [days, setDays] = useState<{ day: string; label: string }[]>([]);
  const [day, setDay] = useState("");
  const [time, setTime] = useState("");
  const [paid, setPaid] = useState(false);
  const [surprise, setSurprise] = useState(true);
  const [long, setLong] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const addDay = () => {
    if (!day) return setErr("Pick a date first.");
    if (days.some((d) => d.day === day && d.label === time.trim())) return setErr("That date is already in.");
    setErr("");
    setDays([...days, { day, label: time.trim() }].sort((a, b) => (a.day + a.label).localeCompare(b.day + b.label)));
    setTime("");
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!title.trim()) return setErr("Give it a title.");
    const items =
      kind === "dates"
        ? days.map((d) => ({ day: d.day, label: d.label }))
        : rows.filter((r) => r.label.trim()).map((r) => ({ label: r.label.trim(), detail: r.detail.trim(), capacity: r.capacity ? Number(r.capacity) : null }));
    if (!items.length) return setErr(kind === "dates" ? "Add at least one date." : `Add at least one ${WORDS[kind].item}.`);
    setBusy(true);
    try {
      const r = await api.create({ kind, title: title.trim(), about: about.trim(), items, options: kind === "signup" ? { paid } : kind === "gifts" ? { surprise } : {}, retentionDays: long ? 90 : 30 });
      mineFor(kind).save({ ref: r.reference, name: title.trim(), admin: r.adminToken });
      go(`/admin/${r.adminToken}?new`);
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  return (
    <Shell name={t.name} back="/">
      <form className="stack" onSubmit={submit}>
        <h1 className="plain">{kind === "signup" ? "New sign-up sheet" : kind === "dates" ? "New date poll" : "New gift list"}</h1>
        <label className="field">
          <span>{kind === "gifts" ? "Whose list is it?" : "What's it for?"}</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80}
            placeholder={kind === "signup" ? "Tuesday five-a-side" : kind === "dates" ? "Christmas night out" : "Sam's birthday list"} />
        </label>
        <label className="field">
          <span>Notes (optional)</span>
          <textarea rows={2} value={about} onChange={(e) => setAbout(e.target.value)} maxLength={400}
            placeholder={kind === "signup" ? "£5 each, pay on the night" : kind === "dates" ? "Somewhere in town, about 7pm" : "Sizes: medium, shoe 9"} />
        </label>

        {kind === "dates" ? (
          <fieldset className="field">
            <legend>Dates to choose from</legend>
            <div className="pair">
              <input type="date" value={day} min={today} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
              <input value={time} onChange={(e) => setTime(e.target.value)} maxLength={80} placeholder="Time (optional)" aria-label="Time or note" />
            </div>
            <button type="button" className="btn" onClick={addDay}>Add this date</button>
            {days.length > 0 && (
              <ul className="daylist">
                {days.map((d, i) => (
                  <li key={d.day + d.label}>
                    <span>{dayName(d.day)}{d.label && <span className="muted"> · {d.label}</span>}</span>
                    <button type="button" className="link quiet small" onClick={() => setDays(days.filter((_, j) => j !== i))}>Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>
        ) : (
          <fieldset className="field">
            <legend>{kind === "signup" ? "Slots" : "Gifts"}</legend>
            {rows.map((r, i) => {
              const set = (k: keyof Row, v: string) => setRows(rows.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
              return (
                <div key={i} className="itemrow">
                  <input value={r.label} onChange={(e) => set("label", e.target.value)} maxLength={80}
                    aria-label={`${kind === "signup" ? "Slot" : "Gift"} ${i + 1}`}
                    placeholder={kind === "signup" ? (i === 0 ? "Playing" : "Bringing the bibs") : i === 0 ? "Lego set" : "Cosy socks"} />
                  {kind === "signup" ? (
                    <input className="places" inputMode="numeric" value={r.capacity} onChange={(e) => set("capacity", e.target.value.replace(/\D/g, "").slice(0, 3))}
                      aria-label={`Places for slot ${i + 1}`} placeholder="Places" />
                  ) : (
                    <input className="gdetail" value={r.detail} onChange={(e) => set("detail", e.target.value)} maxLength={200}
                      aria-label={`Link or price for gift ${i + 1}`} placeholder="Link or price (optional)" />
                  )}
                </div>
              );
            })}
            <button type="button" className="link" onClick={() => setRows([...rows, { label: "", detail: "", capacity: "" }])} disabled={rows.length >= (kind === "signup" ? 100 : 150)}>
              Add another {WORDS[kind].item}
            </button>
            {kind === "signup" && <small className="muted">Leave places empty for no limit. Once a slot is full, extra names go on the reserve list.</small>}
          </fieldset>
        )}

        {kind === "signup" && (
          <label className="check">
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
            <span>
              <strong>Track who's paid</strong>
              <small className="muted">Just a tick for you. Only you see it, and no money goes through Tab &amp; Tally.</small>
            </span>
          </label>
        )}
        {kind === "gifts" && (
          <label className="check">
            <input type="checkbox" checked={surprise} onChange={(e) => setSurprise(e.target.checked)} />
            <span>
              <strong>Keep it a surprise</strong>
              <small className="muted">Your organiser page won't show what's been claimed. Avoid opening the shared link too.</small>
            </span>
          </label>
        )}
        <KeepTick long={long} setLong={setLong} what={kind === "gifts" ? "The list is" : kind === "dates" ? "The poll is" : "The sheet is"} />
        {err && <p className="error" role="alert">{err}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Making it…" : WORDS[kind].start}</button>
      </form>
    </Shell>
  );
}

/** Public page: see the list and add your name. Sends you to your own page if this phone has already answered. */
function Watch({ kind, refCode }: { kind: Kind; refCode: string }) {
  const t = TOOLS[kind];
  const saved = mineFor(kind).all().find((s) => s.ref === refCode);
  useEffect(() => {
    if (saved?.token) go(`/me/${saved.token}`);
  }, [saved?.token]);
  const fetcher = useCallback(() => api.get(refCode), [refCode]);
  const { data: l, setData, err } = useLoad(fetcher, 20000);
  const { picks, setPick } = usePicks(new Map());
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [e2, setE2] = useState("");
  useEffect(() => {
    if (l) mineFor(kind).save({ ref: l.reference, name: l.title });
  }, [l?.reference]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={t.name} back="/"><Problem name={t.name} msg={err} /></Shell>;
  if (!l) return <Shell name={t.name} back="/"><Loading /></Shell>;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setE2("");
    if (!name.trim()) return setE2("Add your name.");
    if (kind !== "dates" && picks.size === 0) return setE2(kind === "gifts" ? "Tick a gift to claim." : "Tick at least one slot.");
    setBusy(true);
    try {
      const r = await api.join(refCode, name.trim(), asAnswers(picks));
      mineFor(kind).save({ ref: l.reference, name: l.title, token: r.token });
      go(`/me/${r.token}?new`);
    } catch (x) {
      setE2((x as Error).message);
      setBusy(false);
      api.get(refCode).then(setData, () => undefined);
    }
  };

  return (
    <Shell name={t.name} back="/">
      <form className="stack" onSubmit={submit}>
        <Head l={l} />
        <p className="muted small">{kind === "signup" ? "Tick what you're in for, then add your name." : kind === "dates" ? "Say yes, maybe or no to each date, then add your name." : "Tick what you'll buy, then add your name. The person whose list it is won't see."}</p>
        <Items l={l} c={{ picks, setPick }} />
        <label className="field">
          <span>Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} autoComplete="given-name" placeholder="First name" />
        </label>
        {e2 && <p className="error" role="alert">{e2}</p>}
        <button className="btn primary big" disabled={busy}>{busy ? "Saving…" : WORDS[kind].join}</button>
        <p className="muted small live">Updates by itself while you have this page open.</p>
      </form>
      <Another label={`Make your own ${NOUN[kind]}`} visitor />
    </Shell>
  );
}

/** Your own answers: change or remove them. */
function Me({ kind, token, fresh }: { kind: Kind; token: string; fresh: boolean }) {
  const t = TOOLS[kind];
  const fetcher = useCallback(() => api.me(token), [token]);
  const { data: l, setData, err, load } = useLoad(fetcher, 20000);
  const { picks, setPicks, setPick } = usePicks(new Map());
  const [dirty, setDirty] = useState(false);
  const { note, flash } = useFlash();
  useEffect(() => {
    if (l && !dirty) setPicks(picksOf(l, l.meId));
  }, [l, dirty, setPicks]);
  useEffect(() => {
    if (l) mineFor(kind).save({ ref: l.reference, name: l.title, token });
  }, [l?.reference]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={t.name} back="/"><Problem name={t.name} msg={err} /></Shell>;
  if (!l) return <Shell name={t.name} back="/"><Loading /></Shell>;

  const save = async () => {
    try {
      setData(await api.update(token, asAnswers(picks)));
      setDirty(false);
      flash("Saved");
    } catch (x) {
      flash((x as Error).message);
      setDirty(false);
      load();
    }
  };
  const myName = l.people.find((p) => p.id === l.meId)?.name ?? "you";

  return (
    <Shell name={t.name} back="/">
      <div className="stack">
        <Head l={l} />
        {fresh && (
          <div className="card thanks">
            <strong>{WORDS[kind].joined}, {myName}.</strong>
            <p className="small">This phone remembers you. To change your answers on another phone, keep this link.</p>
            <button className="btn" onClick={async () => flash((await copy(meLink(kind, token))) === "copied" ? "Your link is copied" : "Couldn't copy")}>Copy my link</button>
          </div>
        )}
        <Items l={l} c={{ picks, setPick: (i, v) => { setDirty(true); setPick(i, v); }, meId: l.meId }} />
        {dirty && <button className="btn primary big" onClick={save}>Save changes</button>}
        {note && <p className="toast" role="status">{note}</p>}
        <button
          className="link danger"
          onClick={async () => {
            if (!confirm(`Take ${myName} off this list?`)) return;
            try {
              await api.leave(token);
              const m = mineFor(kind);
              m.save({ ref: l.reference, name: l.title, token: undefined });
              go(`/l/${l.reference}`);
            } catch (x) {
              flash((x as Error).message);
            }
          }}
        >
          Take me off the list
        </button>
        <InviteCard l={l} flash={flash} />
        <Another label={`Make your own ${NOUN[kind]}`} visitor />
      </div>
    </Shell>
  );
}

function InviteCard({ l, flash }: { l: List; flash: (m: string) => void }) {
  const url = listLink(l.kind, l.reference);
  return (
    <div className="card invite">
      <p>{l.kind === "gifts" ? "Share it with the people buying." : "Share it with everyone who needs to answer."}</p>
      <p className="ref">{l.reference}</p>
      <button className="btn primary" onClick={async () => { if ((await shareOrCopy(l.title, `${l.title}:`, url)) === "copied") flash("Link copied"); }}>
        Share the link
      </button>
      <QrToggle url={url} />
    </div>
  );
}

/** Organiser page. */
function Runner({ kind, token, fresh }: { kind: Kind; token: string; fresh: boolean }) {
  const t = TOOLS[kind];
  const fetcher = useCallback(() => api.admin(token), [token]);
  const { data: l, setData, err, load } = useLoad(fetcher, 30000);
  const { note, flash } = useFlash();
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    if (l) mineFor(kind).save({ ref: l.reference, name: l.title, admin: token });
  }, [l?.reference, l?.title, token]); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <Shell name={t.name} back="/"><Problem name={t.name} msg={err} /></Shell>;
  if (!l) return <Shell name={t.name} back="/"><Loading /></Shell>;

  const run = async (f: () => Promise<List>, done?: string) => {
    try {
      setData(await f());
      if (done) flash(done);
    } catch (x) {
      flash((x as Error).message);
      load();
    }
  };
  const answered = new Set(l.answers.map((a) => a.personId));

  return (
    <Shell name={t.name} back="/">
      <div className="stack">
        <Head l={l} />
        {fresh && (
          <div className="card warn">
            <strong>Save this page.</strong>
            <p>This is your organiser link. It's the only way to change the list. Don't share it; share the code below instead.</p>
            <button className="btn" onClick={async () => flash((await copy(adminLink(kind, token))) === "copied" ? "Organiser link copied" : "Couldn't copy")}>
              Copy organiser link
            </button>
          </div>
        )}
        {l.hidden && <p className="card quiet-card small">Claims are hidden from you so it stays a surprise. People who open the shared link see what's taken.</p>}
        <Items
          l={l}
          c={{
            admin: {
              remove: (it) => {
                const n = l.answers.filter((a) => a.itemId === it.id).length;
                if (n && !confirm(`Remove it? ${n} answer${n === 1 ? "" : "s"} on it will go too.`)) return;
                run(() => api.removeItem(token, it.id), "Removed");
              },
              choose: kind === "dates" ? (it) => run(() => api.choose(token, it ? it.id : null), it ? "Date chosen" : "Unchosen") : undefined,
            },
          }}
        />
        <AddItem kind={kind} onAdd={(item) => run(() => api.addItem(token, item), "Added")} />

        {kind !== "gifts" && l.people.length > 0 && (
          <section className="card">
            <h2 className="h2">People ({l.people.length})</h2>
            <ul className="people">
              {l.people.map((p) => (
                <li key={p.id}>
                  {l.options.paid ? (
                    <label className="tick">
                      <input type="checkbox" checked={!!p.paid} onChange={(e) => { const v = e.target.checked; setData({ ...l, people: l.people.map((x) => (x.id === p.id ? { ...x, paid: v } : x)) }); run(() => api.paid(token, p.id, v)); }} />
                      <span>
                        {p.name}
                        <small className="muted">{p.paid ? "Paid" : "Not paid yet"}{!answered.has(p.id) && " · no answers"}</small>
                      </span>
                    </label>
                  ) : (
                    <span>
                      {p.name}
                      {!answered.has(p.id) && <small className="muted"> · {kind === "dates" ? "can't do any" : "no slots"}</small>}
                    </span>
                  )}
                  <button className="link quiet small" onClick={() => confirm(`Take ${p.name} off?`) && run(() => api.removePerson(token, p.id), "Taken off")}>
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        {kind === "signup" && (adding ? <AddSomeone l={l} onDone={(nl) => { setData(nl); setAdding(false); flash("Added"); }} token={token} /> : (
          <button className="link" onClick={() => setAdding(true)}>Add someone who isn't on their phone</button>
        ))}

        {note && <p className="toast" role="status">{note}</p>}
        <InviteCard l={l} flash={flash} />
        <Another label={`Start another ${NOUN[kind]}`} />
        <FundPromo line={WORDS[kind].fund} />
        <p className="muted small">
          Deletes on {niceDate(l.expiresAt)}.{" "}
          {l.canExtend && (
            <button className="link" onClick={async () => { try { await api.extend(token); flash("Kept for another month"); load(); } catch (x) { flash((x as Error).message); } }}>
              Keep another month
            </button>
          )}
        </p>
      </div>
    </Shell>
  );
}

function AddItem({ kind, onAdd }: { kind: Kind; onAdd: (i: { label?: string; detail?: string; capacity?: number | null; day?: string }) => Promise<void> }) {
  const [label, setLabel] = useState("");
  const [extra, setExtra] = useState("");
  const [day, setDay] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (kind === "dates" ? !day : !label.trim()) return;
    await onAdd(kind === "dates" ? { day, label: label.trim() } : kind === "signup" ? { label: label.trim(), capacity: extra ? Number(extra) : null } : { label: label.trim(), detail: extra.trim() });
    setLabel("");
    setExtra("");
    setDay("");
  };
  return (
    <form className="card add" onSubmit={submit}>
      <strong>Add a {WORDS[kind].item}</strong>
      {kind === "dates" ? (
        <div className="pair">
          <input type="date" value={day} onChange={(e) => setDay(e.target.value)} aria-label="Date" />
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Time (optional)" aria-label="Time or note" />
        </div>
      ) : (
        <div className="itemrow">
          <input value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder={kind === "signup" ? "Slot" : "Gift"} aria-label={kind === "signup" ? "Slot" : "Gift"} />
          {kind === "signup" ? (
            <input className="places" inputMode="numeric" value={extra} onChange={(e) => setExtra(e.target.value.replace(/\D/g, "").slice(0, 3))} placeholder="Places" aria-label="Places" />
          ) : (
            <input className="gdetail" value={extra} onChange={(e) => setExtra(e.target.value)} maxLength={200} placeholder="Link or price" aria-label="Link or price" />
          )}
        </div>
      )}
      <button className="btn">Add</button>
    </form>
  );
}

function AddSomeone({ l, token, onDone }: { l: List; token: string; onDone: (l: List) => void }) {
  const { picks, setPick } = usePicks(new Map());
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErr("");
    if (!name.trim()) return setErr("Add their name.");
    if (!picks.size) return setErr("Tick at least one slot.");
    try {
      onDone(await api.addPerson(token, name.trim(), asAnswers(picks)));
    } catch (x) {
      setErr((x as Error).message);
    }
  };
  return (
    <form className="card add" onSubmit={submit}>
      <strong>Add someone</strong>
      <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Their name" aria-label="Their name" />
      <ul className="people">
        {l.items.map((it) => (
          <li key={it.id}>
            <label className="tick">
              <input type="checkbox" checked={picks.has(it.id)} onChange={(e) => setPick(it.id, e.target.checked ? 1 : null)} />
              <span>{it.label}</span>
            </label>
          </li>
        ))}
      </ul>
      {err && <p className="error">{err}</p>}
      <button className="btn">Add them</button>
    </form>
  );
}

export function ListsApp({ kind }: { kind: Kind }) {
  const route = useRoute();
  const [path, query] = route.split("?");
  const parts = path.split("/").filter(Boolean);
  let screen: ReactNode = <Home kind={kind} />;
  if (parts[0] === "new") screen = <NewList kind={kind} />;
  else if (parts[0] === "admin" && parts[1]) screen = <Runner key={parts[1]} kind={kind} token={parts[1]} fresh={query === "new"} />;
  else if (parts[0] === "me" && parts[1]) screen = <Me key={parts[1]} kind={kind} token={parts[1]} fresh={query === "new"} />;
  else if (parts[0] === "l" && parts[1]) {
    const ref = refFor(kind)(parts[1]);
    if (ref) screen = <Watch key={ref} kind={kind} refCode={ref} />;
  }
  return screen;
}
