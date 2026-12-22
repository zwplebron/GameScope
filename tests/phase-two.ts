import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import sharp from "sharp";
import type { Page } from "playwright";
export async function testPSN(dir: string) {
  const { db } = await import("../packages/db/index.ts");
  const { syncPSN, storeSession, psnTick } =
    await import("../apps/worker/psn.ts");
  const auth = dir + "/test-key";
  writeFileSync(auth, "a".repeat(64), { mode: 0o600 });
  process.env.ENCRYPTION_KEY_FILE = auth;
  await storeSession({
    accessToken: "mock_access",
    refreshToken: "mock_refresh",
    expiresIn: 1,
  });
  assert.ok(
    !String(
      (await db.execute(sql`select ciphertext from psn_sessions`)).rows[0]
        .ciphertext,
    ).includes("mock"),
  );
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json({
        access_token: "updated",
        refresh_token: "renewed",
        expires_in: 3600,
      });
    await psnTick();
    assert.ok(
      (
        await db.execute(
          sql`select 1 from psn_sessions where expires>now()+interval '30 minutes'`,
        )
      ).rowCount,
    );
    await storeSession({
      accessToken: "mock_access",
      refreshToken: "mock_refresh",
      expiresIn: 1,
    });
    globalThis.fetch = async () => Response.json({ error: "invalid_grant" });
    await db.execute(
      sql`insert into sync_runs(provider,status) values('psn','queued')`,
    );
    await psnTick();
    assert.ok(
      (await db.execute(sql`select 1 from psn_sessions where reauth`)).rowCount,
    );
  } finally {
    globalThis.fetch = old;
  }
  let duration = "PT100H",
    version = "1",
    fail = false;
  const api: any = {
    identity: async () => ({ id: "test-psn", name: "测试", avatar: null }),
    games: async () => [
      { name: "同名", titleId: "10", playDuration: duration },
      { name: "同名", titleId: "11" },
    ],
    titles: async () => [
      { npCommunicationId: "set", trophySetVersion: version },
    ],
    links: async () => [
      { npTitleId: "10", trophyTitles: [{ npCommunicationId: "set" }] },
    ],
    trophies: async () => {
      if (fail) throw Error();
      return [
        {
          code: "set:1",
          group: "001",
          name: "测试",
          earned: true,
          unlocked: null,
          grade: "gold",
          rarity: 1.5,
          icon: null,
          description: null,
        },
      ];
    },
  };
  for (const [i, t] of ["PT100H", "PT102H", "PT102H"].entries()) {
    duration = t;
    version = String(i);
    assert.equal(
      (await syncPSN(api, new Date(1700000000000 + 3600000 * i))).status,
      "success",
    );
  }
  await syncPSN({
    ...api,
    identity: async () => ({ id: "test-psn", name: null, avatar: null }),
  });
  assert.equal(
    (await db.execute(sql`select nickname from profiles where provider='psn'`))
      .rows[0].nickname,
    "测试",
  );
  fail = true;
  version = "4";
  assert.equal((await syncPSN(api)).status, "partial");
  assert.equal(
    (await db.execute(sql`select * from achievements where grade='gold'`))
      .rowCount,
    1,
  );
  assert.equal(
    (await db.execute(sql`select * from games where external_id='10'`))
      .rowCount,
    2,
  );
  assert.equal(
    (
      await db.execute(
        sql`select * from games where external_id='11' and lifetime is null`,
      )
    ).rowCount,
    1,
  );
  assert.equal(
    (
      await db.execute(
        sql`select sum(seconds)::int n from activities where source='psn'`,
      )
    ).rows[0].n,
    7200,
  );
  await assert.rejects(
    syncPSN({ ...api, identity: async () => ({ id: "other" }) }),
  );
  console.log(
    "PSN encrypted session refresh, expiry, duplicate replay, source isolation, partial failure OK",
  );
}
export async function testReports(page: Page) {
  const { reportTick } = await import("../apps/report-worker/index.ts");
  const { db } = await import("../packages/db/index.ts");
  const path = "http://localhost:5187/api/v1/";
  const post = (url: string, data: any) =>
    page.request.post(path + url, { headers: { "x-gamescope": "1" }, data });
  const dashboard = await (
    await page.request.get(path + "dashboard?period=14")
  ).json();
  const [a, b] = dashboard.library;
  await post("games/" + a.id + "/work", { target: b.id });
  const merged = await (
    await page.request.get(path + "dashboard?period=14")
  ).json();
  assert.equal(merged.library.filter((x: any) => x.work_id).length, 2);
  assert.equal(merged.value, dashboard.value);
  assert.equal(merged.ranking.length, 5);
  await post("games/" + a.id + "/work", { target: null });
  assert.equal(
    (await db.execute(sql`select id from games where work_id is not null`))
      .rowCount,
    0,
  );
  const scoped = await (
    await page.request.get(path + "dashboard?period=14&provider=psn")
  ).json();
  assert.equal(scoped.value, dashboard.platforms.psn);
  assert.equal(scoped.library.length, 1);
  assert.equal(
    (
      await post("reports", {
        format: "3:4",
        pages: ["summary"],
        from: "2000-01-01",
        to: "2000-01-02",
      })
    ).status(),
    422,
  );
  const original = a.name;
  await db.execute(
    sql`update games set name=${"长标题验收测试".repeat(30)} where id=${a.id}`,
  );
  for (const [format, width, height] of [
    ["3:4", 1080, 1440],
    ["9:16", 1080, 1920],
    ["16:9", 1920, 1080],
    ["长图", 1080, 3600],
  ] as const) {
    const data = await (
      await post("reports", {
        period: "14",
        format,
        pages: ["summary", "trend", "trophies"],
        nickname: "演示",
        mark: "@GameScope",
      })
    ).json();
    assert.equal(data.value, dashboard.value);
    assert.equal(data.ids.length, 1);
    await reportTick();
    for (const [index, id] of data.ids.entries()) {
      const r = await page.request.get(path + "reports/" + id + "/download");
      assert.equal(r.status(), 200, format + " #" + index);
      const buf = await r.body(),
        meta = await sharp(buf).metadata();
      assert.equal(meta.width, width);
      assert.equal(meta.height, height);
      writeFileSync("docs/phase2-" + format.replace(":", "x") + ".png", buf);
    }
  }
  await db.execute(sql`update games set name=${original} where id=${a.id}`);
  if (process.env.GAMESCOPE_SHOWCASE === "1") {
    for (const [format, name] of [
      ["3:4", "portrait"],
      ["长图", "long"],
    ]) {
      const data = await (
        await post("reports", {
          period: "14",
          format,
          pages: ["summary"],
          mark: "@GameScope",
        })
      ).json();
      await reportTick();
      const response = await page.request.get(
        path + "reports/" + data.ids[0] + "/download",
      );
      assert.equal(response.status(), 200);
      writeFileSync("docs/showcase/" + name + ".png", await response.body());
    }
  }
  await page.locator("nav").getByText("报告中心").click();
  assert.equal(await page.getByLabel("报告内容").count(), 0);
  await page.locator(".studio").getByLabel("统计平台").selectOption("steam");
  await page.locator(".studio").getByLabel("统计周期").selectOption("30");
  await page.locator(".studio [name=mark]").fill("样本水印");
  await page
    .locator(".studio [name=avatar]")
    .setInputFiles("apps/web/public/art/1145360-library_600x900.jpg");
  await page.getByText("生成报告", { exact: true }).click();

  await page.getByText("正在渲染高清图片…").waitFor();
  const result = (
    await db.execute(
      sql`select payload from reports order by created desc limit 1`,
    )
  ).rows[0].payload as any;
  assert.equal(result.scope, "steam");
  assert.equal(result.period, "30");
  assert.equal(result.mark, "样本水印");
  assert.ok(result.avatar.startsWith("data:image/png;base64,"));
  await reportTick();
  await page.getByText("下载 PNG ↓").waitFor();
  await page.locator(".proof img").evaluate((el: any) => el.decode());
  const dl = page.waitForEvent("download");
  await page.getByText("下载 PNG ↓").click();
  await (await dl).saveAs("docs/phase2-demo.png");
  console.log(
    "merge/split, platform scope, four single-image layouts, empty data, API totals and download OK",
  );
}
