import { sql } from "drizzle-orm";
import assert from "node:assert/strict";
import { writeFileSync, unlinkSync } from "node:fs";
import { randomBytes } from "node:crypto";
export async function personal(dir: string) {
  const { init, db, pool } = await import("../packages/db/index.ts");
  const { tick } = await import("../apps/worker/index.ts");
  const original = globalThis.fetch;
  const key = dir + "/synthetic-key",
    id = dir + "/synthetic-id";
  writeFileSync(key, randomBytes(16).toString("hex"), { mode: 0o600 });
  writeFileSync(id, "00000000000000000", { mode: 0o600 });
  Object.assign(process.env, { STEAM_KEY_FILE: key, STEAM_ID_FILE: id });
  try {
    await init();
    assert.equal((await db.execute(sql`select id from games`)).rowCount, 0);
    const { refreshProfiles } = await import("../apps/worker/profiles.ts");
    globalThis.fetch = async () =>
      Response.json({
        response: {
          players: [
            {
              steamid: "00000000000000000",
              personaname: "演示玩家",
              avatarfull: "https://example.org/test",
            },
          ],
        },
      });
    await db.execute(
      sql`insert into profiles(provider,mode,pending) values('steam','auto',true)`,
    );
    await refreshProfiles();
    const player = (await db.execute(sql`select nickname,status from profiles`))
      .rows[0];
    assert.equal(player.nickname, "演示玩家");
    assert.equal(player.status, "平台读取");
    let value = 6000;
    globalThis.fetch = async (url) =>
      String(url).includes("GetOwnedGames")
        ? Response.json({
            response: {
              game_count: 1,
              games: [
                {
                  appid: 10,
                  name: "合成样本",
                  playtime_forever: value,
                  playtime_2weeks: value - 5940,
                },
              ],
            },
          })
        : Response.json({
            playerstats: {
              success: true,
              achievements: [{ apiname: "a", achieved: 1, unlocktime: 0 }],
            },
          });
    await Promise.all([tick(), tick()]);
    assert.equal(
      (await db.execute(sql`select id from activities`)).rowCount,
      0,
    );
    const { dashboard } = await import("../apps/api/dashboard.ts");
    const recent = await dashboard({ provider: "steam", period: "rolling14" });
    assert.equal(recent.value, 3600);
    assert.equal(recent.ranking[0].value, 3600);
    assert.equal(recent.platforms.steam, 3600);
    assert.equal((await dashboard({ period: "7" })).value, null);
    assert.equal((await dashboard({ period: "all" })).value, 360000);
    value = 6120;
    for (let i = 0; i < 2; i++) {
      await db.execute(sql`insert into sync_runs(status) values('queued')`);
      await tick();
    }
    assert.equal(
      (await db.execute(sql`select sum(seconds)::int s from activities`))
        .rows[0].s,
      7200,
    );
    assert.equal(
      (
        await db.execute(
          sql`select id from achievements where unlocked is null`,
        )
      ).rowCount,
      1,
    );
    for (const period of ["rolling14", "30"]) {
      const updated = await dashboard({ period });
      assert.equal(updated.value, 10800);
      assert.equal(updated.games[updated.library[0].id], 10800);
    }
    globalThis.fetch = async () =>
      new Response(null, { status: 429, headers: { "Retry-After": "300" } });
    await db.execute(sql`insert into sync_runs(status) values('queued')`);
    await tick();
    assert.equal(
      (
        await db.execute(
          sql`select id from sync_runs where status='failed' and retry_at>now()`,
        )
      ).rowCount,
      1,
    );
    await (await import("./phase-two.ts")).testPSN(dir);
    await (await import("./pad.ts")).padTest();
    console.log(
      "personal empty seed, mock worker lock, increment, achievement replay and 429 OK",
    );
  } finally {
    globalThis.fetch = original;
    unlinkSync(key);
    unlinkSync(id);
    await pool.end();
  }
}
if (process.env.GS_TEST_CHILD === "synthetic") await personal(process.argv[2]);
