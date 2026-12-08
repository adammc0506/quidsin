// Turns football-data.co.uk CSV files into rows, and rows into SQL for D1.

export type Row = {
  league: string; date: string; time: string | null; home: string; away: string;
  fthg: number | null; ftag: number | null; hthg: number | null; htag: number | null;
  hc: number | null; ac: number | null; hy: number | null; ay: number | null; hr: number | null; ar: number | null; hf: number | null; af: number | null;
  hs?: number | null; as?: number | null; hst?: number | null; ast?: number | null;
  oddH: number | null; oddD: number | null; oddA: number | null; oddOver25: number | null; oddUnder25: number | null;
  /** Closing prices (results files only, 2019/20 on). */
  closeH?: number | null; closeD?: number | null; closeA?: number | null; closeOver25?: number | null; closeUnder25?: number | null;
};

/** RFC 4180-ish CSV: quoted fields, commas and doubled quotes inside quotes, CRLF or LF, optional BOM. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^(\uFEFF|\u00EF\u00BB\u00BF)/, ""); // BOM, or a BOM misread as Windows-1252
  const rows: string[][] = [];
  let row: string[] = [], field = "", q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

/** dd/mm/yy or dd/mm/yyyy -> YYYY-MM-DD, or null. */
export function isoDate(d: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/.exec(d.trim());
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const dd = Number(m[1]), mm = Number(m[2]);
  if (mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  return `${y}-${String(mm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

const int = (v: string | undefined) => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isInteger(n) && n >= 0 ? n : null;
};
const odd = (v: string | undefined) => {
  if (v === undefined || v.trim() === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 1 ? n : null;
};

/**
 * Parses a results file or fixtures.csv. Prefers market-average odds, then older Betbrain averages, then Bet365.
 * `onlyLeagues` filters fixtures.csv, which holds every league.
 */
export function parseMatches(text: string, onlyLeagues?: Set<string>): { rows: Row[]; skipped: number } {
  const table = parseCsv(text);
  if (!table.length) return { rows: [], skipped: 0 };
  const head = table[0].map((h) => h.trim());
  const col = (name: string) => head.indexOf(name);
  const get = (r: string[], ...names: string[]) => {
    for (const n of names) {
      const i = col(n);
      if (i >= 0 && r[i] !== undefined && r[i].trim() !== "") return r[i].trim();
    }
    return undefined;
  };
  const rows: Row[] = [];
  let skipped = 0;
  for (const r of table.slice(1)) {
    const league = get(r, "Div");
    const date = isoDate(get(r, "Date") ?? "");
    const home = get(r, "HomeTeam", "HT");
    const away = get(r, "AwayTeam", "AT");
    if (!league || !date || !home || !away || (onlyLeagues && !onlyLeagues.has(league))) {
      skipped++;
      continue;
    }
    const pickOdd = (...names: string[]) => {
      for (const n of names) {
        const v = odd(get(r, n));
        if (v) return v;
      }
      return null;
    };
    rows.push({
      league, date, time: get(r, "Time") ?? null, home, away,
      fthg: int(get(r, "FTHG", "HG")), ftag: int(get(r, "FTAG", "AG")), hthg: int(get(r, "HTHG")), htag: int(get(r, "HTAG")),
      hc: int(get(r, "HC")), ac: int(get(r, "AC")), hy: int(get(r, "HY")), ay: int(get(r, "AY")), hr: int(get(r, "HR")), ar: int(get(r, "AR")),
      hf: int(get(r, "HF")), af: int(get(r, "AF")),
      hs: int(get(r, "HS")), as: int(get(r, "AS")), hst: int(get(r, "HST")), ast: int(get(r, "AST")),
      oddH: pickOdd("AvgH", "BbAvH", "B365H"), oddD: pickOdd("AvgD", "BbAvD", "B365D"), oddA: pickOdd("AvgA", "BbAvA", "B365A"),
      oddOver25: pickOdd("Avg>2.5", "BbAv>2.5", "B365>2.5"), oddUnder25: pickOdd("Avg<2.5", "BbAv<2.5", "B365<2.5"),
      closeH: pickOdd("AvgCH", "B365CH"), closeD: pickOdd("AvgCD", "B365CD"), closeA: pickOdd("AvgCA", "B365CA"),
      closeOver25: pickOdd("AvgC>2.5", "B365C>2.5"), closeUnder25: pickOdd("AvgC<2.5", "B365C<2.5"),
    });
  }
  return { rows, skipped };
}

// ---------------- SQL ----------------

const q = (v: string | number | null) => (v === null ? "NULL" : typeof v === "number" ? String(v) : `'${v.replace(/'/g, "''")}'`);
const teamId = (country: string, name: string) => `(SELECT team_id FROM team_aliases WHERE country = ${q(country)} AND alias = ${q(name)})`;
const COLS = ["fthg", "ftag", "hthg", "htag", "hc", "ac", "hy", "ay", "hr", "ar", "hf", "af", "odd_h", "odd_d", "odd_a", "odd_over25", "odd_under25",
  "close_h", "close_d", "close_a", "close_over25", "close_under25", "hs", "as_", "hst", "ast"] as const;
const vals = (r: Row) => [r.fthg, r.ftag, r.hthg, r.htag, r.hc, r.ac, r.hy, r.ay, r.hr, r.ar, r.hf, r.af, r.oddH, r.oddD, r.oddA, r.oddOver25, r.oddUnder25,
  r.closeH ?? null, r.closeD ?? null, r.closeA ?? null, r.closeOver25 ?? null, r.closeUnder25 ?? null, r.hs ?? null, r.as ?? null, r.hst ?? null, r.ast ?? null];

/**
 * SQL for played results. New team names become teams (results files are the source of truth for names).
 * Upserts only write when something changed, to stay well inside the free D1 write allowance.
 */
export function resultsSql(rows: Row[], country: string, season: string): string[] {
  const out: string[] = [];
  const names = new Set<string>();
  for (const r of rows) names.add(r.home).add(r.away);
  for (const n of names) {
    out.push(`INSERT OR IGNORE INTO teams (country, name) VALUES (${q(country)}, ${q(n)});`);
    out.push(`INSERT OR IGNORE INTO team_aliases (country, alias, team_id) SELECT ${q(country)}, ${q(n)}, id FROM teams WHERE country = ${q(country)} AND name = ${q(n)};`);
    out.push(`DELETE FROM unmapped_names WHERE country = ${q(country)} AND name = ${q(n)};`);
  }
  for (const r of rows) {
    if (r.fthg === null || r.ftag === null) continue;
    const changed = COLS.map((c) => `matches.${c} IS NOT excluded.${c}`).join(" OR ");
    out.push(
      `INSERT INTO matches (league, season, date, time, home_id, away_id, ${COLS.join(", ")}) VALUES (${q(r.league)}, ${q(season)}, ${q(r.date)}, ${q(r.time)}, ${teamId(country, r.home)}, ${teamId(country, r.away)}, ${vals(r).map(q).join(", ")}) ` +
        `ON CONFLICT (league, date, home_id, away_id) DO UPDATE SET ${COLS.map((c) => `${c} = excluded.${c}`).join(", ")} WHERE ${changed};`,
    );
  }
  return out;
}

/**
 * SQL for upcoming fixtures. Fixtures never create teams: a name we don't know is recorded in unmapped_names
 * and that fixture is skipped, so a spelling difference can't silently create a duplicate team.
 */
export function fixturesSql(rows: Row[], countryOf: (league: string) => string, season: (date: string) => string): string[] {
  const out = ["DELETE FROM matches WHERE fthg IS NULL;"];
  const today = new Date().toISOString().slice(0, 10);
  for (const r of rows) {
    const c = countryOf(r.league);
    for (const n of [r.home, r.away])
      out.push(`INSERT OR IGNORE INTO unmapped_names (country, name, league, first_seen) SELECT ${q(c)}, ${q(n)}, ${q(r.league)}, ${q(today)} WHERE ${teamId(c, n)} IS NULL;`);
    out.push(
      `INSERT OR IGNORE INTO matches (league, season, date, time, home_id, away_id, odd_h, odd_d, odd_a, odd_over25, odd_under25) ` +
        `SELECT ${q(r.league)}, ${q(season(r.date))}, ${q(r.date)}, ${q(r.time)}, h, a, ${[r.oddH, r.oddD, r.oddA, r.oddOver25, r.oddUnder25].map(q).join(", ")} ` +
        `FROM (SELECT ${teamId(c, r.home)} AS h, ${teamId(c, r.away)} AS a) WHERE h IS NOT NULL AND a IS NOT NULL;`,
    );
  }
  return out;
}

/** SQL that maps extra spellings onto existing teams and clears them from the unmapped list. */
export function aliasesSql(aliases: [string, string, string][]): string[] {
  return aliases.flatMap(([country, alias, name]) => [
    `INSERT OR IGNORE INTO team_aliases (country, alias, team_id) SELECT ${q(country)}, ${q(alias)}, id FROM teams WHERE country = ${q(country)} AND name = ${q(name)};`,
    `DELETE FROM unmapped_names WHERE country = ${q(country)} AND name = ${q(alias)} AND EXISTS (SELECT 1 FROM team_aliases WHERE country = ${q(country)} AND alias = ${q(alias)});`,
  ]);
}
