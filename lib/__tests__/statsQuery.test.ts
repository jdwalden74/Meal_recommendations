import { describe, expect, it } from "vitest";
import { parseStatsQuery } from "@/lib/stats/query";

const SOURCES = ["meals", "ratings", "activity"];
const parse = (query: string) => parseStatsQuery(new URLSearchParams(query), SOURCES);
const DECEMBER = "from=2026-12-01&to=2026-12-31";

describe("parseStatsQuery", () => {
  it.each([
    ["a range, all sources", DECEMBER, { range: { from: "2026-12-01", to: "2026-12-31" }, sources: undefined, comparePrevious: false }],
    ["a single day", "from=2026-12-01&to=2026-12-01", { range: { from: "2026-12-01", to: "2026-12-01" }, sources: undefined, comparePrevious: false }],
    ["366 days (a leap year)", "from=2028-01-01&to=2028-12-31", { range: { from: "2028-01-01", to: "2028-12-31" }, sources: undefined, comparePrevious: false }],
    ["some sources, spaces ignored", `${DECEMBER}&sources=meals, ratings`, { range: { from: "2026-12-01", to: "2026-12-31" }, sources: ["meals", "ratings"], comparePrevious: false }],
    ["an empty sources filter as all", `${DECEMBER}&sources=`, { range: { from: "2026-12-01", to: "2026-12-31" }, sources: undefined, comparePrevious: false }],
    ["compare with the previous period", `${DECEMBER}&compare=previous`, { range: { from: "2026-12-01", to: "2026-12-31" }, sources: undefined, comparePrevious: true }],
  ])("reads %s", (_label, query, expected) => {
    expect(parse(query)).toEqual(expected);
  });

  it.each([
    ["no from", "to=2026-12-31", "from must be a date (YYYY-MM-DD)"],
    ["an impossible from", "from=2026-02-30&to=2026-12-31", "from must be a date (YYYY-MM-DD)"],
    ["a from with a time", "from=2026-12-01T00:00&to=2026-12-31", "from must be a date (YYYY-MM-DD)"],
    ["no to", "from=2026-12-01", "to must be a date (YYYY-MM-DD)"],
    ["a to not in YYYY-MM-DD", "from=2026-12-01&to=12/31/2026", "to must be a date (YYYY-MM-DD)"],
    ["from after to", "from=2026-12-02&to=2026-12-01", "from must not be after to"],
    ["367 days", "from=2026-01-01&to=2027-01-02", "the range can be at most 366 days"],
    ["an unknown source", `${DECEMBER}&sources=meals,secrets`, "sources must be from: meals, ratings, activity"],
    ["a blank source in the list", `${DECEMBER}&sources=meals,`, "sources must be from: meals, ratings, activity"],
    ["another compare", `${DECEMBER}&compare=next`, "compare must be previous"],
  ])("rejects %s", (_label, query, error) => {
    expect(parse(query)).toBe(error);
  });
});
