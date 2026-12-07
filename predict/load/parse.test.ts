import { describe, expect, it } from "vitest";
import { currentSeasonStart, seasonCode, seasonLabel } from "./leagues";
import { fixturesSql, isoDate, parseCsv, parseMatches, resultsSql } from "./parse";

const RESULTS = "﻿Div,Date,Time,HomeTeam,AwayTeam,FTHG,FTAG,FTR,HTHG,HTAG,HTR,Referee,HS,AS,HST,AST,HF,AF,HC,AC,HY,AY,HR,AR,B365H,B365D,B365A,AvgH,AvgD,AvgA,B365>2.5,B365<2.5,Avg>2.5,Avg<2.5\r\n" +
  "E0,16/08/2025,20:00,Liverpool,Bournemouth,4,2,H,1,0,H,A Taylor,19,10,10,3,7,10,6,7,1,2,0,0,1.3,6,9.5,1.31,5.9,9.1,1.4,3,1.42,2.9\r\n" +
  "E0,17/08/2025,14:00,Nott'm Forest,Brentford,3,1,H,2,0,H,\"Smith, J\",12,9,6,4,9,8,4,3,2,1,0,0,2.2,3.4,3.3,,,,1.9,1.9,,\r\n" +
  ",,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,,\r\n";
const OLD = "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,BbAvH,BbAvD,BbAvA\nE0,13/08/05,Aston Villa,Bolton,2,2,2.4,3.2,2.9\n";
const FIX = "Div,Date,Time,HomeTeam,AwayTeam,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5\nE0,06/12/2026,15:00,Liverpool,Nottm Forest,1.5,4.5,6,1.6,2.3\nI1,06/12/2026,17:00,Inter,Milan,2,3.4,3.8,1.9,1.9\n";

describe("csv and dates", () => {
  it("handles BOM, CRLF, quoted commas and blank rows", () => {
    const t = parseCsv(RESULTS);
    expect(t.length).toBe(3);
    expect(t[0][0]).toBe("Div");
    expect(t[2][11]).toBe("Smith, J");
  });
  it("strips a BOM even if it was decoded as Windows-1252", () => {
    expect(parseMatches("\u00EF\u00BB\u00BF" + OLD).rows).toHaveLength(1);
  });
  it("parses two- and four-digit years", () => {
    expect(isoDate("13/08/05")).toBe("2005-08-13");
    expect(isoDate("06/12/2026")).toBe("2026-12-06");
    expect(isoDate("31/13/2026")).toBeNull();
  });
  it("season helpers", () => {
    expect(seasonCode(2026)).toBe("2627");
    expect(seasonLabel(1999)).toBe("1999/00");
    expect(currentSeasonStart(new Date("2026-12-02"))).toBe(2026);
    expect(currentSeasonStart(new Date("2027-03-01"))).toBe(2026);
    expect(currentSeasonStart(new Date("2027-07-01"))).toBe(2027);
  });
});

describe("matches", () => {
  it("reads results, preferring market-average odds and falling back to Bet365", () => {
    const { rows, skipped } = parseMatches(RESULTS);
    expect(skipped).toBe(0);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ league: "E0", date: "2025-08-16", home: "Liverpool", fthg: 4, ftag: 2, hthg: 1, hc: 6, ay: 2, oddH: 1.31, oddOver25: 1.42 });
    expect(rows[1]).toMatchObject({ home: "Nott'm Forest", oddH: 2.2, oddOver25: 1.9 });
  });
  it("reads closing prices when the file has them", () => {
    const csv = "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,AvgH,AvgD,AvgA,AvgCH,AvgCD,AvgCA,AvgC>2.5,AvgC<2.5\nE0,06/12/2026,A,B,2,1,2.0,3.4,3.8,1.9,3.5,4.1,1.8,2.05\n";
    const { rows } = parseMatches(csv);
    expect(rows[0]).toMatchObject({ closeH: 1.9, closeD: 3.5, closeA: 4.1, closeOver25: 1.8, closeUnder25: 2.05 });
    expect(resultsSql(rows, "England", "2026-27").at(-1)).toContain("close_under25 = excluded.close_under25");
  });
  it("reads old files with Betbrain odds and no time", () => {
    const { rows } = parseMatches(OLD);
    expect(rows[0]).toMatchObject({ date: "2005-08-13", time: null, oddD: 3.2, hthg: null });
  });
  it("filters fixtures by league and leaves goals empty", () => {
    const { rows, skipped } = parseMatches(FIX, new Set(["E0"]));
    expect(rows).toHaveLength(1);
    expect(skipped).toBe(1);
    expect(rows[0].fthg).toBeNull();
  });
});

describe("sql", () => {
  it("escapes quotes in names", () => {
    const s = resultsSql(parseMatches(RESULTS).rows, "England", "2025/26").join("\n");
    expect(s).toContain("'Nott''m Forest'");
    expect(s).not.toMatch(/'Nott'm/);
  });
  it("fixtures never create teams", () => {
    const s = fixturesSql(parseMatches(FIX).rows, () => "England", () => "2026/27").join("\n");
    expect(s).not.toContain("INSERT OR IGNORE INTO teams");
    expect(s).toContain("unmapped_names");
  });
});
