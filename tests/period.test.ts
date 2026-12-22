import { test } from "node:test";
import assert from "node:assert/strict";
import { fortnight, periodTotals } from "../packages/domain/period.ts";
const t = Date.UTC(2026, 10, 20);
const steam = {
  id: "a",
  provider: "steam",
  observed: new Date(t),
  first_played: null,
  last_played: new Date(t - 100),
  lifetime: "90000",
  high: "90000",
};
const recent = [{ game: "a", captured: new Date(t), recent: "3600" }];
test("Steam 14 days, annual containment, separate all-time and unknown boundaries", () => {
  const calc = (from: number, to: number, all = false) =>
    periodTotals([], [steam], recent, from, to, all);
  assert.equal(calc(t - fortnight, t).value, 3600);
  assert.equal(calc(t - fortnight + 1, t).value, null);
  assert.equal(calc(t - fortnight, t - 1).value, null);
  assert.equal(calc(Date.UTC(2026, 0), t).value, 3600);
  assert.equal(calc(0, t, true).value, 90000);
  assert.deepEqual(calc(0, t).daily, {});
});
test("per-game evidence replaces overlap, with disjoint increments and PSN first/last", () => {
  const increment = {
    game: "a",
    kind: "interval",
    source: "steam",
    start: t,
    end: t + 60000,
    seconds: 60,
  };
  const psn = {
    ...steam,
    id: "b",
    provider: "psn",
    first_played: new Date(t - 100000000),
  };
  const result = periodTotals(
    [increment, { ...increment, start: t - 60000, end: t }],
    [steam, psn],
    recent,
    t - fortnight,
    t + 60000,
  );
  assert.deepEqual(result.games, { a: 3660, b: 90000 });
  assert.equal(result.value, 93660);
  assert.equal(periodTotals([], [psn], [], t - 1000, t).value, null);
  assert.deepEqual(periodTotals([], [psn], [], t, t + 1).knownZero, ["b"]);
});
test("PSN assigns same-month totals once and leaves cross-month history unknown", () => {
  const start = Date.UTC(2026, 2, 3),
    end = start + 2 * 86400000;
  const g = {
    ...steam,
    provider: "psn",
    first_played: new Date(start),
    last_played: new Date(end),
  };
  const r = {
    game: "a",
    source: "psn",
    kind: "interval",
    start,
    end,
    seconds: 900,
  };
  const calc = (first: number) =>
    periodTotals(
      [r],
      [{ ...g, first_played: new Date(first) }],
      [],
      0,
      t,
      true,
    );
  assert.deepEqual(calc(start).monthly, { "2026-03": 90000 });
  assert.deepEqual(calc(start).daily, {});
  assert.deepEqual(calc(Date.UTC(2026, 1, 1)).monthly, { "2026-03": 900 });
  assert.deepEqual(
    periodTotals([{ ...r, start: Date.UTC(2026, 1, 1) }], [], [], 0, t).monthly,
    {},
  );
});
