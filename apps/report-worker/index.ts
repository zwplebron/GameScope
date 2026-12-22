import { images } from "./images.ts";
import { sql } from "drizzle-orm";
import { db } from "../../packages/db/index.ts";
import { chromium } from "playwright-core";
import { render } from "./render.ts";
async function launch() {
  if (process.platform === "darwin")
    return chromium.launch({ channel: "chrome" });
  return chromium.launch({
    executablePath: "/usr/bin/chromium-headless-shell",
    headless: true,
  });
}
export async function reportTick() {
  return db.transaction(async (tx) => {
    if (
      !(await tx.execute(sql`select pg_try_advisory_xact_lock(81206) ok`))
        .rows[0].ok
    )
      return false;
    const jobs = (
      await tx.execute(
        sql`select id,payload from reports where state='queued' order by created limit 3 for update skip locked`,
      )
    ).rows;
    if (!jobs.length) return false;
    let browser;
    try {
      browser = await launch();
      for (const job of jobs) {
        try {
          const image = await render(browser, {
            ...(job.payload as object),
            images: await images(job.payload),
          });
          await tx.execute(
            sql`update reports set state='ready',image=${image} where id=${job.id}`,
          );
        } catch {
          await tx.execute(
            sql`update reports set state='failed' where id=${job.id}`,
          );
        }
      }
    } catch {
      for (const j of jobs)
        await tx.execute(
          sql`update reports set state='failed' where id=${j.id} and state='queued'`,
        );
      console.error("报告浏览器启动失败");
    } finally {
      await browser?.close();
    }
    await tx.execute(
      sql`delete from reports where created<now()-interval '30 days' and state!='queued'`,
    );
    return true;
  });
}
