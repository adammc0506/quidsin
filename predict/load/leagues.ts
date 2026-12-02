// Leagues to load. Add a line to add a league. Codes are football-data.co.uk file names.
export type League = { code: string; country: string; name: string };
export const LEAGUES: League[] = [
  { code: "E0", country: "England", name: "Premier League" },
  { code: "E1", country: "England", name: "Championship" },
  { code: "E2", country: "England", name: "League One" },
  { code: "E3", country: "England", name: "League Two" },
  { code: "EC", country: "England", name: "National League" },
  { code: "SC0", country: "Scotland", name: "Premiership" },
  { code: "D1", country: "Germany", name: "Bundesliga" },
  { code: "I1", country: "Italy", name: "Serie A" },
  { code: "SP1", country: "Spain", name: "La Liga" },
  { code: "F1", country: "France", name: "Ligue 1" },
];

/** football-data season code, e.g. 2026 -> "2627". Seasons start in July. */
export function seasonCode(startYear: number) {
  return `${String(startYear % 100).padStart(2, "0")}${String((startYear + 1) % 100).padStart(2, "0")}`;
}
export const seasonLabel = (startYear: number) => `${startYear}/${String((startYear + 1) % 100).padStart(2, "0")}`;
export function currentSeasonStart(now = new Date()) {
  return now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}
