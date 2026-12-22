import { execFileSync } from "node:child_process";
import EmbeddedPostgres from "embedded-postgres";
import { mkdtempSync, writeFileSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
import { sql } from "drizzle-orm";
const dir = mkdtempSync(tmpdir() + "/gs-");
const password = randomBytes(20).toString("hex");
const port = 48000 + Math.floor(Math.random() * 10000);
process.umask(0o077);
const pg = new EmbeddedPostgres({
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", "127.0.0.1"],
  databaseDir: dir + "/pg",
  user: "postgres",
  password,
  port,
  persistent: false,
  onLog: () => {},
});
writeFileSync(dir + "/admin", password, { mode: 0o600 });
Object.assign(process.env, {
  DATABASE_URL: "postgres://postgres@127.0.0.1:" + port + "/postgres",
  ADMIN_PASSWORD_FILE: dir + "/admin",
  DB_PASSWORD_FILE: dir + "/admin",
  DEMO: "true",
  APP_TZ: "Asia/Shanghai",
});
await pg.initialise();
await pg.start();
const { pool, db, init, capture } = await import("../packages/db/index.ts");
const { build } = await import("../apps/api/index.ts");
const { tick } = await import("../apps/worker/index.ts");
const api = build();
let web, browser;
try {
  await pg.createDatabase("personal");
  execFileSync(
    process.execPath,
    ["--import", "tsx", "tests/personal.ts", dir],
    {
      stdio: "inherit",
      env: {
        ...process.env,
        GS_TEST_CHILD: "synthetic",
        DEMO: "false",
        DATABASE_URL: process.env.DATABASE_URL!.replace(
          /postgres$/,
          "personal",
        ),
      },
    },
  );
  await init();
  await init();
  assert.equal((await db.execute(sql`select id from games`)).rowCount, 6);
  await db.transaction(async (tx) => {
    await tx.execute(sql`savepoint before_test`);
    for (const [i, s] of [360000, 367200, 367200, 360000, 367200].entries())
      await capture(
        tx,
        "test",
        "差分",
        s,
        new Date(1700000000000 + i * 3600000),
      );
    assert.equal(
      (
        await tx.execute(
          sql`select sum(seconds)::int s from activities join games on game=games.id where external_id='test'`,
        )
      ).rows[0].s,
      7200,
    );
    await tx.execute(sql`rollback to before_test`);
  });
  console.log("migration x2, seed, snapshot replay OK");
  assert.equal((await api.inject("/api/v1/dashboard")).statusCode, 401);
  assert.equal(
    (
      await api.inject({
        method: "POST",
        url: "/api/v1/login",
        payload: { password },
      })
    ).statusCode,
    403,
  );
  await api.listen({ host: "127.0.0.1", port: 35187 });
  web = await createServer({
    root: "apps/web",
    server: {
      host: "127.0.0.1",
      port: 5187,
      proxy: { "/api": "http://127.0.0.1:35187" },
      strictPort: true,
    },
  });
  await web.listen();
  browser = await chromium.launch({
    channel: process.env.CHROME_CHANNEL || "chrome",
  });
  const page = await browser.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => console.error(e.message));
  const trophyIcon = await (
    await import("sharp")
  )
    .default("apps/web/public/art/1145360-library_600x900.jpg")
    .resize(64, 64)
    .webp()
    .toBuffer();
  await db.execute(
    sql`insert into media_cache(ref,kind,origin,content) select id,'icon','fixture',${trophyIcon} from achievements`,
  );
  await db.execute(
    sql`update achievements set earned=true where grade='platinum'`,
  );
  await page.goto("http://localhost:5187");
  await page.getByPlaceholder("管理员密码").fill(password);
  await page.getByText("登录", { exact: true }).click();
  await page.getByText("平台占比").waitFor();
  const stats = await (
    await page.request.get("http://localhost:5187/api/v1/dashboard?period=14")
  ).json();
  assert.ok(stats.value > 7200 && stats.first > 0);
  assert.equal(stats.unlocks.length, 3);
  assert.equal(stats.estimated, 7200);
  assert.equal(Object.keys(stats.platforms).length, 6);
  await page.locator("canvas").first().waitFor();
  await page.waitForTimeout(1000);
  await page.locator("nav").getByText("成就", { exact: true }).click();
  await page.locator(".showcase .platinum").waitFor();
  await page.locator(".showcase .perfect").waitFor();
  await page
    .locator(".award-wall .award-icon img")
    .first()
    .evaluate((img: HTMLImageElement) => img.decode());
  await page
    .locator(".award-wall .award-cover")
    .first()
    .evaluate((img: HTMLImageElement) => img.decode());
  assert.doesNotMatch(
    await page.locator(".award-wall").innerText(),
    /本体|获得率|未分组/,
  );
  await page.getByLabel("解锁状态").selectOption("locked");
  await page.locator(".award-icon.locked").first().waitFor();
  await page.locator("nav").getByText("总览", { exact: true }).click();
  await db.execute(
    sql`update achievements set earned=false where grade='platinum'`,
  );
  // A period before the first Steam observation must not inherit the baseline.
  await db.execute(
    sql`update games set last_played=now()-interval '1 day' where provider='steam' and external_id='0'`,
  );
  await page.getByLabel("统计平台").selectOption("steam");
  await page.getByLabel("统计周期").selectOption("lastYear");
  await page.getByText("游玩排行 · 去年 TOP 5").waitFor();
  await page.getByText(/平台累计 102h 0m/).waitFor();
  await page.locator(".spot").getByText("星轨远征").waitFor();
  const shelf = page.locator(".overview-games");
  await shelf.getByText("最近游玩 · 全部时间").waitFor();
  await shelf.getByText("去年 · 暂无记录").waitFor();
  await shelf.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  await page.getByText("暂无可验证的周期时长").waitFor();
  await shelf.locator(".wall button").click();
  await page.getByText("活动证据", { exact: false }).waitFor();
  await page.locator("nav").getByText("总览", { exact: true }).click();
  await db.execute(
    sql`update games set last_played=null where provider='steam' and external_id='0'`,
  );
  await page
    .locator("section")
    .filter({ hasText: "去年 · 已记录时长" })
    .getByText("暂无记录")
    .waitFor();
  await page.getByText("游戏库", { exact: true }).click();
  await page.locator(".wall").getByText("累计 102h 0m").waitFor();
  assert.ok(
    await page
      .locator(".library .wall button")
      .evaluateAll(
        (cards) =>
          cards.length > 0 &&
          cards.every(
            (card) =>
              Math.abs(
                card.getBoundingClientRect().top -
                  card.querySelector(".cover")!.getBoundingClientRect().top,
              ) < 3,
          ),
      ),
  );
  await page.getByText("总览", { exact: true }).click();
  await page.getByLabel("统计平台").selectOption("");
  await page.getByLabel("统计周期").selectOption("14");
  await page.getByText("游玩排行 · 近 14 个自然日 TOP 5").waitFor();
  await page.locator("canvas").first().waitFor();
  await page.screenshot({ path: "docs/demo.png", fullPage: true });
  await (await import("./phase-two.ts")).testReports(page);
  await page.getByText("游戏库", { exact: true }).click();
  await page.waitForFunction(
    () =>
      document.querySelectorAll(".wall img").length >= 6 &&
      [...document.querySelectorAll<HTMLImageElement>(".wall img")].every(
        (im) => im.naturalWidth > 0,
      ),
  );
  await page.screenshot({ path: "docs/library.png", fullPage: true });
  await page.getByText("星轨远征", { exact: false }).first().click();
  await page.getByText("活动证据", { exact: false }).waitFor();
  await page.locator(".detail img.wide").evaluate((img: any) => img.decode());
  await page.screenshot({ path: "docs/detail.png" });
  await page.getByText(/管理图片 · 上传/).click();
  const poster = page.locator("[aria-label=poster]");
  await poster.setInputFiles("apps/web/public/art/1145360-library_hero.jpg");
  await page.getByText(/需竖图/).waitFor();
  await poster.setInputFiles("apps/web/public/art/1145360-library_600x900.jpg");
  await page.waitForFunction(
    () =>
      document.querySelector<HTMLImageElement>(".detail img.cover")
        ?.naturalWidth === 600 &&
      document
        .querySelector<HTMLImageElement>(".detail img.cover")
        ?.src.includes("/api/"),
  );
  await page
    .locator("[aria-label=backdrop]")
    .setInputFiles("apps/web/public/art/1145360-library_hero.jpg");
  await page.waitForFunction(
    () =>
      document
        .querySelector<HTMLImageElement>(".detail img.wide")
        ?.src.includes("/api/") &&
      document.querySelector<HTMLImageElement>(".detail img.wide")!
        .naturalWidth >= 1280,
  );
  await page.getByText("恢复在线图片").first().click();
  await page.locator('.detail img.cover[src^="/art"]').waitFor();
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByText("纯色背景").click();
  assert.equal(await page.locator(".scene img").count(), 0);
  await page.reload();
  await page.getByText("平台占比").waitFor();
  assert.equal(await page.locator(".scene img").count(), 0);
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByText("固定游戏").click();
  await page.locator(".scene img").waitFor();
  await page.getByText("游玩背景轮换").click();
  await page.locator(".settings select").selectOption("10");
  const firstScene = await page.locator(".scene img").getAttribute("src");
  await page.waitForFunction(
    (src) => document.querySelector(".scene img")?.getAttribute("src") !== src,
    firstScene,
    { timeout: 16000 },
  );
  const card = page.locator(".settings .accounts section").first();
  await card.locator("summary").click();
  await card.locator("[name=nickname]").fill("测试玩家");
  await card.locator("[name=handle]").fill("sample");
  await card
    .locator("[name=avatar]")
    .setInputFiles("apps/web/public/art/1145360-library_600x900.jpg");
  await card.getByText("保存资料").click();
  await card.getByText("测试玩家").waitFor();
  await card.locator(".badge img").waitFor();
  await card.getByText("解除资料绑定").click();
  await card.getByText("未绑定").waitFor();
  console.log(
    "gallery, detail, image validation, uploads, background preferences, account and avatar OK",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  for (const label of ["设置", "游戏库"]) {
    await page.getByRole("button", { name: label, exact: true }).click();
    assert.ok(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      label,
    );
  }
  await page.locator(".wall button").first().click();
  await page.locator(".detail").waitFor();
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    "手机详情",
  );
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await page.getByText("同步与导入", { exact: true }).click();
  await page.getByText("立即同步").click();
  await page
    .getByText(/排队中/)
    .first()
    .waitFor();
  await tick();
  await page.getByText(/成功/).first().waitFor();
  console.log("auth, dashboard, game, worker OK");
  const csv =
    "provider,external_game_id,name,date,duration_seconds,granularity\nepic,xyz,测试,2024-01-01,3600,day";
  for (const n of [1, 0]) {
    await page.locator("[type=file]").setInputFiles({
      name: "a" + n + ".csv",
      mimeType: "text/csv",
      buffer: Buffer.from(csv),
    });
    await page.getByText("确认导入").click();
    await page.getByText("新增 " + n, { exact: false }).waitFor();
  }
  assert.equal(
    (await db.execute(sql`select * from activities where batch is not null`))
      .rowCount,
    1,
  );
  await page.getByText("撤销本批").click();
  await page.getByText("已撤销").waitFor();
  assert.equal(
    (await db.execute(sql`select * from activities where batch is not null`))
      .rowCount,
    1,
  );
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  const result = await page.request.get(
    "http://localhost:5187/api/v1/openapi.json",
  );
  assert.ok((await result.json()).paths["/api/v1/dashboard"]);
  await page.getByText("管理员", { exact: true }).click();
  const next = randomBytes(20).toString("hex");
  await page.locator(".admin [name=login]").fill("新管理员");
  await page.locator(".admin [name=current]").fill("wrong");
  await page.locator(".admin [name=password]").fill(next);
  await page.locator(".admin [name=repeat]").fill(next);
  await page.getByText("保存并重新登录").click();
  await page.getByText("当前密码不正确").waitFor();
  await page.locator(".admin [name=current]").fill(password);
  await page.getByText("保存并重新登录").click();
  await page.getByPlaceholder("管理员密码").waitFor();
  assert.equal(
    (await page.request.get("http://localhost:5187/api/v1/dashboard")).status(),
    401,
  );
  assert.equal(
    (
      await api.inject({
        method: "POST",
        url: "/api/v1/login",
        headers: { "x-gamescope": "1" },
        payload: { password },
      })
    ).statusCode,
    401,
  );
  await page.getByPlaceholder("管理员密码").fill(next);
  await page.getByText("登录", { exact: true }).click();
  await page.getByText("平台占比").waitFor();
  console.log(
    "admin rename, password verification, invalidation and re-login OK",
  );
  await page.getByText("退出").click();
  await page.getByPlaceholder("管理员密码").waitFor();
  assert.equal(
    (await page.request.get("http://localhost:5187/api/v1/dashboard")).status(),
    401,
  );
  console.log(
    "CSV preview, commit, duplicate, rollback isolation, mobile width OK",
  );
} finally {
  await browser?.close();
  await web?.close();
  await api.close();
  await pool.end();
  await pg.stop();
  unlinkSync(dir + "/admin");
}
