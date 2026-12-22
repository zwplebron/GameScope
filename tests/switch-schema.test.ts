import test from "node:test";
import assert from "node:assert/strict";
import { parse } from "csv-parse/sync";
import { manual } from "../packages/domain/stats.js";
import { csv, foreground, daily } from "../tools/switch-import.mjs";
test("Switch previews validate using the server CSV schema", () => {
  const pkg = "com.xih.fysg";
  const android = foreground(
    ["ACTIVITY_RESUMED", "ACTIVITY_PAUSED"]
      .map((t, i) => `time="2025-10-01 12:0${i}:00" type=${t} package=${pkg}`)
      .join("\n"),
    pkg,
    "Asia/Shanghai",
  );
  const ns = daily(
    [
      {
        date: "2025-10-01",
        result: "ACHIEVED",
        timeZoneUtcOffsetSeconds: 28800,
        playedApps: [{ applicationId: "test", title: "Game, Test" }],
        devicePlayers: [
          {
            playerId: "p",
            playedApps: [{ applicationId: "test", playingTime: 400 }],
          },
        ],
      },
    ],
    "p",
  );
  const rows = parse(csv([...android, ...ns]), { columns: true }).map(
    (r: unknown) => manual.parse(r),
  );
  assert.equal(rows.length, 2);
  assert.equal(rows[0].duration_seconds, 60);
  assert.equal(rows[1].name, "Game, Test");
});
