// Prediction league scoring. Pure, so it's easy to test.

export type Pick = { home: number; away: number };
export type Result = { home: number | null; away: number | null };

const sign = (h: number, a: number) => Math.sign(h - a);

/** Points for one prediction: exact score, else the right result (win/draw/loss), else nothing. */
export function points(p: Pick, r: Result, exact: number, result: number): number | null {
  if (r.home === null || r.away === null) return null;
  if (p.home === r.home && p.away === r.away) return exact;
  return sign(p.home, p.away) === sign(r.home, r.away) ? result : 0;
}

export type Row = { playerId: string; name: string; points: number; exact: number; results: number; played: number };

/** League table: points, then exact scores, then name. */
export function table(
  players: { id: string; name: string }[],
  matches: { id: string; home_goals: number | null; away_goals: number | null }[],
  picks: { playerId: string; matchId: string; home: number; away: number }[],
  exact: number,
  result: number,
): Row[] {
  const rows = new Map<string, Row>(players.map((p) => [p.id, { playerId: p.id, name: p.name, points: 0, exact: 0, results: 0, played: 0 }]));
  const byId = new Map(matches.map((m) => [m.id, m]));
  for (const k of picks) {
    const m = byId.get(k.matchId);
    const row = rows.get(k.playerId);
    if (!m || !row) continue;
    const pts = points(k, { home: m.home_goals, away: m.away_goals }, exact, result);
    if (pts === null) continue;
    row.played++;
    row.points += pts;
    if (k.home === m.home_goals && k.away === m.away_goals) row.exact++;
    else if (pts > 0) row.results++;
  }
  return [...rows.values()].sort((a, b) => b.points - a.points || b.exact - a.exact || a.name.localeCompare(b.name));
}

/** A goal count someone might type: 0 to 99. */
export const isGoals = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 99;
