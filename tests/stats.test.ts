import test from "node:test";
import assert from "node:assert/strict";
import { aggregate, day, range, manual } from "../packages/domain/stats.ts";
import { owned, awards } from "../packages/providers/steam.ts";
test("Shanghai calendar boundaries and rolling windows", () => {
  const now = day("2024-03-01T00:30");
  for (const [period, start] of Object.entries({
    week: "2024-02-26",
    month: "2024-03-01",
    year: "2024-01-01",
    lastMonth: "2024-02-01",
    lastWeek: "2024-02-19",
    lastYear: "2023-01-01",
    7: "2024-02-24",
    14: "2024-02-17",
    30: "2024-02-01",
  }))
    assert.equal(range({ period }, now).from, +day(start));
  assert.equal(
    range({ period: "lastMonth" }, now).to,
    Date.parse("2024-02-29T16:00Z"),
  );
});
test("midnight splitting, interval containment, missing data and source precedence", () => {
  const t = +day("2024-01-01");
  const a = {
    game: "g",
    source: "steam",
    start: t - 60000,
    end: t + 60000,
    seconds: 120,
    kind: "interval",
  };
  assert.equal(aggregate([a], t, t + 60000).value, null);
  assert.equal(aggregate([a], t - 60000, t + 60000).uncertain, 120);
  const s = { ...a, kind: "session" };
  assert.deepEqual(aggregate([a, s], t - 60000, t + 60000).daily, {
    "2023-12-31": 60,
    "2024-01-01": 60,
  });
  assert.equal(aggregate([s], t, t + 60000).value, 60);
  assert.equal(aggregate([s], s.end, t + 100000).value, null);
});
test("Steam privacy, incomplete responses and seconds", () => {
  assert.throws(() => owned.parse({ response: {} }));
  assert.throws(() => owned.parse({ response: { game_count: 1 } }));
  const [g] = owned.parse({
    response: { game_count: 1, games: [{ appid: 1, playtime_forever: 6000 }] },
  });
  assert.equal(g.value, 360000);
  assert.equal(g.recent, null);
  assert.throws(() => awards.parse({ playerstats: { success: false } }));
});
test("CSV rejects invalid dates and impossible durations", () => {
  const r = {
    provider: "epic",
    external_game_id: "1",
    name: "测试",
    granularity: "day",
    duration_seconds: "100",
    date: "2024-02-29",
  };
  assert.equal(manual.parse(r).duration_seconds, 100);
  assert.throws(() => manual.parse({ ...r, date: "2023-02-29" }));
  assert.throws(() => manual.parse({ ...r, duration_seconds: 86401 }));
});
import { steam, Throttle } from "../packages/providers/steam.ts";
test("Steam transport, rate limiting and unknown unlock time", async () => {
  const original = globalThis.fetch;
  try {
    const client = steam("fixture", "00000000000000000");
    globalThis.fetch = async (url) => {
      const path = new URL(String(url)).pathname;
      if (path.includes("GetOwnedGames"))
        return Response.json({
          response: {
            game_count: 1,
            games: [{ appid: 7, name: "测试", playtime_forever: 6120 }],
          },
        });
      return Response.json({
        playerstats: {
          success: true,
          achievements: [{ apiname: "a", achieved: 1 }],
        },
      });
    };
    assert.equal((await client.library())[0].value, 367200);
    assert.equal((await client.achievements("7"))[0].unlocktime, undefined);
    globalThis.fetch = async () =>
      new Response(null, { status: 429, headers: { "Retry-After": "120" } });
    await assert.rejects(
      client.library(),
      (e) => e instanceof Throttle && e.delay === 120000,
    );
  } finally {
    globalThis.fetch = original;
  }
});
test("monthly imports stay in whole months, never create days or duplicate deltas", () => {
  const start = +day("2026-01-01"),
    end = +day("2026-02-01");
  const row = {
    kind: "month",
    start,
    end,
    seconds: 9000,
    source: "fixture",
    game: "a",
  };
  assert.equal(aggregate([row], start + 1000, end).value, null);
  assert.equal(aggregate([row], start, end - 1).value, null);
  const result = aggregate(
    [row, { ...row, kind: "interval", seconds: 10 }],
    start,
    end,
  );
  assert.deepEqual(result.daily, {});
  assert.deepEqual(result.monthly, { "2026-01": 9000 });
  assert.equal(result.value, 9000);
  assert.equal(result.suppressed, 1);
});
test("distributed counter keeps only post-anchor time from a crossing session", () => {
  const start = Date.parse("2026-02-01T00:00:00+08:00"),
    end = start + 3600000;
  const row = {
    start,
    end,
    kind: "day",
    seconds: 1500,
    source: "pad-baseline",
    game: "x",
  };
  const rows = [
    row,
    {
      ...row,
      kind: "session",
      source: "android-usage",
      start: end - 50000,
      end: end + 70000,
      seconds: 120,
    },
    {
      ...row,
      kind: "session",
      source: "android-usage",
      end: start + 40000,
      seconds: 40,
    },
  ];
  assert.equal(aggregate(rows, start, end + 90000).value, 1570);
  assert.equal(aggregate(rows, end, end + 90000).value, 70);
  assert.equal(aggregate(rows, start, end).value, 1500);
});
