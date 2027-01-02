import { describe, expect, it } from "vitest";
import { RANGE_PRESETS, presetRange } from "@/lib/stats/rangePresets";

const JAN_2_2027 = new Date(2027, 0, 2, 9);
const LEAP_DAY_2028 = new Date(2028, 1, 29, 23);

describe("presetRange", () => {
  it.each([
    ["thisYear", JAN_2_2027, { from: "2027-01-01", to: "2027-01-02" }], // to today: see the header comment
    ["lastYear", JAN_2_2027, { from: "2026-01-01", to: "2026-12-31" }],
    ["thisMonth", JAN_2_2027, { from: "2027-01-01", to: "2027-01-02" }],
    ["last30Days", JAN_2_2027, { from: "2026-12-04", to: "2027-01-02" }],
    ["thisMonth", LEAP_DAY_2028, { from: "2028-02-01", to: "2028-02-29" }],
    ["thisYear", LEAP_DAY_2028, { from: "2028-01-01", to: "2028-02-29" }],
    ["lastYear", LEAP_DAY_2028, { from: "2027-01-01", to: "2027-12-31" }],
  ] as const)("%s on %s", (preset, today, expected) => {
    expect(presetRange(preset, today)).toEqual(expected);
  });

  it("has a range for every preset offered", () => {
    for (const { id } of RANGE_PRESETS) expect(presetRange(id, JAN_2_2027).from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
