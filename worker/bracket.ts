// Single-elimination bracket rules. Pure, so it's easy to test.

/** Smallest power of two that fits n entrants (at least 2). */
export function bracketSize(n: number): number {
  let s = 2;
  while (s < n) s *= 2;
  return s;
}

/**
 * Standard seeding order for a bracket of `size`: seed 1 meets the lowest seed, and 1 and 2 can only meet in the final.
 * Returns seeds (1-based) in slot order, so pairs are [0,1], [2,3] ...
 */
export function seedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const n = order.length * 2;
    order = order.flatMap((s) => [s, n + 1 - s]);
  }
  return order;
}

export type M = { round: number; slot: number; a: string | null; b: string | null; winner: string | null; aScore: number | null; bScore: number | null };

export const rounds = (size: number) => Math.log2(size);

/**
 * Builds every match for `entrants` (in seed order). Seeds beyond the entrant count are byes; a player with a bye
 * goes straight through. With size = the next power of two, no first-round match is bye v bye.
 */
export function build(entrants: string[]): M[] {
  const size = bracketSize(entrants.length);
  const order = seedOrder(size);
  const out: M[] = [];
  for (let r = 1; r <= rounds(size); r++)
    for (let s = 0; s < size >> r; s++) out.push({ round: r, slot: s, a: null, b: null, winner: null, aScore: null, bScore: null });
  const first = out.filter((m) => m.round === 1);
  first.forEach((m, s) => {
    m.a = entrants[order[2 * s] - 1] ?? null;
    m.b = entrants[order[2 * s + 1] - 1] ?? null;
  });
  for (const m of first) if (!m.a !== !m.b) setWinner(out, m.round, m.slot, m.a ?? m.b, null, null);
  return out;
}

const at = (ms: M[], round: number, slot: number) => ms.find((m) => m.round === round && m.slot === slot);

/**
 * Sets (or clears, with null) a match's winner and moves them on. If an earlier result changes, anything later that
 * depended on the old winner is cleared. Returns the matches that changed. Throws if the winner isn't in the match.
 */
export function setWinner(ms: M[], round: number, slot: number, winner: string | null, aScore: number | null, bScore: number | null): M[] {
  const m = at(ms, round, slot);
  if (!m) throw new Error("No such match");
  if (winner !== null && winner !== m.a && winner !== m.b) throw new Error("The winner must be one of the two in the match");
  const changed = new Set<M>([m]);
  const old = m.winner;
  m.winner = winner;
  m.aScore = aScore;
  m.bScore = bScore;
  if (old === winner) return [...changed];
  // Walk forward: put the new winner in the next match, and clear the old one from everything after.
  let r = round, s = slot, incoming: string | null = winner;
  while (true) {
    const next = at(ms, r + 1, s >> 1);
    if (!next) break;
    const side = s % 2 === 0 ? "a" : "b";
    const was = next[side];
    next[side] = incoming;
    changed.add(next);
    if (next.winner === null || next.winner !== was) break;
    // The next match had been won by the person now removed, so undo that too.
    next.winner = null;
    next.aScore = null;
    next.bScore = null;
    incoming = null;
    r = next.round;
    s = next.slot;
  }
  return [...changed];
}

/** Name for a round counted from the end: Final, Semi-finals, Quarter-finals, else "Round n". */
export function roundName(round: number, total: number): string {
  const fromEnd = total - round;
  return fromEnd === 0 ? "Final" : fromEnd === 1 ? "Semi-finals" : fromEnd === 2 ? "Quarter-finals" : `Round ${round}`;
}
