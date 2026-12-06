import { describe, expect, it } from "vitest";
import { assign, similarity } from "./match";

describe("team name matching", () => {
  const pairs: [string, string][] = [
    ["Manchester United", "Man United"], ["Manchester City", "Man City"], ["Nottingham Forest", "Nott'm Forest"],
    ["Wolves", "Wolves"], ["Brighton", "Brighton"], ["West Brom", "West Brom"], ["Sheffield Wednesday", "Sheffield Weds"],
    ["Paris Saint Germain", "Paris SG"], ["Saint Etienne", "St Etienne"], ["Atletico Madrid", "Ath Madrid"], ["Real Betis", "Betis"],
    ["Real Sociedad", "Sociedad"], ["Celta Vigo", "Celta"], ["Borussia Dortmund", "Dortmund"], ["Borussia Mönchengladbach", "M'gladbach"],
    ["Eintracht Frankfurt", "Ein Frankfurt"], ["1. FC Köln", "FC Koln"], ["Bayern München", "Bayern Munich"], ["Bayer Leverkusen", "Leverkusen"],
    ["AC Milan", "Milan"], ["Inter", "Inter"], ["Hellas Verona", "Verona"], ["AS Roma", "Roma"], ["Queens Park Rangers", "QPR"],
  ];
  it("scores real pairs highly", () => {
    for (const [a, b] of pairs) expect(similarity(a, b), `${a} / ${b}`).toBeGreaterThanOrEqual(0.6);
  });
  it("assigns a whole league correctly, including look-alikes", () => {
    const api = [
      { id: 1, name: "Manchester United" }, { id: 2, name: "Manchester City" }, { id: 3, name: "Nottingham Forest" },
      { id: 4, name: "Newcastle" }, { id: 5, name: "Tottenham" }, { id: 6, name: "West Ham" }, { id: 7, name: "Wolves" }, { id: 8, name: "Unknown Rovers" },
    ];
    const ours = ["Man United", "Man City", "Nott'm Forest", "Newcastle", "Tottenham", "West Ham", "Wolves", "Fulham"];
    const r = assign(api, ours);
    expect(Object.fromEntries(r.mapped)).toEqual({ 1: "Man United", 2: "Man City", 3: "Nott'm Forest", 4: "Newcastle", 5: "Tottenham", 6: "West Ham", 7: "Wolves" });
    expect(r.unmatched).toEqual(["Unknown Rovers"]);
  });
  it("uses fixed names where words differ", () => {
    expect(Object.fromEntries(assign([{ id: 531, name: "Athletic Club" }], ["Ath Madrid", "Ath Bilbao"]).mapped)).toEqual({ 531: "Ath Bilbao" });
  });
});
