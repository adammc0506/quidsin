// Matches API-Football team names to football-data.co.uk names ("Manchester United" -> "Man United").

const ALIAS: Record<string, string> = {
  nottm: "nottingham", wolves: "wolverhampton wanderers", spurs: "tottenham", utd: "united", weds: "wednesday",
  qpr: "queens park rangers", mk: "milton keynes", psg: "paris saint germain", sg: "saint germain", st: "saint",
  ath: "atletico", mgladbach: "monchengladbach", munich: "munchen", espanol: "espanyol", internazionale: "inter",
};

/** Lower case, no accents or punctuation, no club suffixes, abbreviations expanded. */
export function norm(name: string): string[] {
  const s = name
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/ø/g, "o").replace(/ß/g, "ss").replace(/&/g, " and ")
    .replace(/['’.]/g, "").replace(/[^a-z0-9 ]+/g, " ");
  const drop = new Set(["fc", "afc", "cf", "sc", "ac", "as", "ss", "ssc", "us", "cd", "ud", "rc", "rcd", "sd", "sv", "vfb", "vfl", "tsg", "1", "and", "hove", "albion", "the", "club", "de"]);
  return s.split(" ").filter(Boolean).flatMap((t) => (ALIAS[t] ?? t).split(" ")).filter((t) => !drop.has(t));
}

const tokMatch = (a: string, b: string) => a === b || (a.length >= 3 && b.startsWith(a)) || (b.length >= 3 && a.startsWith(b));

/** 0..1: how well the shorter name's words are covered by the longer name's words. */
export function similarity(x: string, y: string): number {
  const a = norm(x), b = norm(y);
  if (!a.length || !b.length) return 0;
  const [s, l] = a.length <= b.length ? [a, b] : [b, a];
  const hit = s.filter((t) => l.some((u) => tokMatch(t, u))).length;
  return (hit / s.length) * Math.pow(hit / l.length, 0.15);
}

/** Names too different to match by words: API-Football name -> football-data name. */
export const FIXED: Record<string, string> = { "Athletic Club": "Ath Bilbao" };

/** Pairs each API team with at most one of ours, best matches first. Returns unmatched API names too. */
export function assign(apiTeams: { id: number; name: string }[], ours: string[], min = 0.6) {
  const pairs: { id: number; name: string; ours: string; score: number }[] = [];
  for (const t of apiTeams) for (const o of ours) pairs.push({ id: t.id, name: t.name, ours: o, score: FIXED[t.name] === o ? 2 : similarity(t.name, o) });
  pairs.sort((p, q) => q.score - p.score);
  const usedApi = new Set<number>(), usedOurs = new Set<string>();
  const out = new Map<number, string>();
  for (const p of pairs) {
    if (p.score < min || usedApi.has(p.id) || usedOurs.has(p.ours)) continue;
    out.set(p.id, p.ours);
    usedApi.add(p.id);
    usedOurs.add(p.ours);
  }
  return { mapped: out, unmatched: apiTeams.filter((t) => !out.has(t.id)).map((t) => t.name) };
}
