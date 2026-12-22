import test from "node:test";
import assert from "node:assert/strict";
import { foreground, daily, csv } from "../tools/switch-import.mjs";
test("Android filters packages, ignores orphan events, stops at lock and deduplicates", () => {
  const pkg = "com.xih.fysg.pad",
    lines = [
      "ACTIVITY_PAUSED",
      "ACTIVITY_RESUMED",
      "SCREEN_NON_INTERACTIVE",
      "ACTIVITY_PAUSED",
      "ACTIVITY_RESUMED",
    ]
      .map((v, i) => `time="2025-05-01 12:00:0${i}" type=${v} package=${pkg}`)
      .join("\n");
  const rows = foreground(lines + "\n" + lines, pkg, "Asia/Shanghai");
  assert.equal(rows.length, 1);
  assert.equal(rows[0][6], 1);
  assert.equal(rows[0][4], "2025-05-01T04:00:01.000Z");
  assert.equal(foreground(lines, "com.xih.fysg", "Asia/Shanghai").length, 0);
});
test("NS isolates player and completed local dates", () => {
  const d = {
    date: "2025-05-01",
    timeZoneUtcOffsetSeconds: 28800,
    result: "ACHIEVED",
    playedApps: [{ applicationId: "a", title: 'A,"B"' }],
    devicePlayers: ["x", "y"].map((playerId, i) => ({
      playerId,
      playedApps: [{ applicationId: "a", playingTime: 60 + i }],
    })),
  };
  const rows = daily(
    [
      d,
      d,
      { ...d, date: "2025-05-02", result: "CALCULATING" },
      { ...d, date: "2025-05-03", timeZoneUtcOffsetSeconds: 0 },
    ],
    "y",
  );
  assert.equal(rows.length, 1);
  assert.equal(rows[0][6], 61);
  assert.ok(csv(rows).includes('"A,""B"""'));
});
import { normalizeDays } from "../tools/switch-import.mjs";
test("NS v2 maps profile and nested game metadata without merging players", () => {
  const days = normalizeDays([
    {
      date: "2025-02-02",
      players: ["a", "b"].map((playerId, i) => ({
        profile: { playerId },
        playedGames: [
          { meta: { applicationId: "1", title: "Test" }, playingTime: 60 + i },
        ],
      })),
    },
  ]);
  assert.deepEqual(
    daily(days, "b").map((r) => r[6]),
    [61],
  );
});
import { combinedForeground } from "../tools/switch-import.mjs";
test("Android package overlap counted once", () => {
  const pkgs = ["com.xih.fysg", "com.xih.fysg.pad"];
  const rows = combinedForeground(
    pkgs
      .flatMap((pkg, i) =>
        ["ACTIVITY_RESUMED", "ACTIVITY_PAUSED"].map(
          (t, j) =>
            `time="2025-02-01 12:00:0${i + 3 * j}" type=${t} package=${pkg}`,
        ),
      )
      .join("\n"),
    pkgs,
    "Asia/Shanghai",
  );
  assert.deepEqual(
    rows.map((r) => r[6]),
    [3, 1],
  );
  assert.deepEqual(
    rows.map((r) => r[9]),
    pkgs,
  );
});
