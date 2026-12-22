import { db, init, demo, secret, capture } from "../../packages/db/index.ts";
import { steam, Throttle } from "../../packages/providers/steam.ts";
import { sql } from "drizzle-orm";
import { setTimeout as sleep } from "node:timers/promises";
export async function tick() {
  await db.transaction(async (tx) => {
    if (
      !(await tx.execute(sql`select pg_try_advisory_xact_lock(81201) ok`))
        .rows[0].ok
    )
      return;
    const key = demo ? "" : secret("STEAM_KEY"),
      id = demo ? "" : secret("STEAM_ID");
    const job = (
      await tx.execute(
        sql`select id from sync_runs where provider='steam' and status='queued' limit 1 for update`,
      )
    ).rows[0];
    if (
      !job &&
      (!key ||
        !(
          await tx.execute(
            sql`select 1 where not exists(select from sync_runs where provider='steam' and created>now()-interval '45 minutes')`,
          )
        ).rowCount)
    )
      return;
    if (
      (
        await tx.execute(
          sql`select from sync_runs where provider='steam' and retry_at>now()`,
        )
      ).rowCount
    )
      return;
    const run =
      job?.id ??
      (
        await tx.execute(
          sql`insert into sync_runs(status) values('queued') returning id`,
        )
      ).rows[0].id;
    let status = "success",
      detail = "演示模式，仅检查本地数据",
      retry: Date | null = null;
    try {
      if (!demo) {
        if (!key || !/^\d{17}$/.test(id)) throw Error();
        const api = steam(key, id),
          list = await api.library(),
          at = new Date();
        const previous = (
          await tx.execute(
            sql`select external_id,lifetime,checked from games where provider='steam'`,
          )
        ).rows;
        const bound = (
          await tx.execute(
            sql`select external_id from accounts where provider='steam'`,
          )
        ).rows[0];
        if (bound?.external_id && bound.external_id !== id) throw Error();
        const todo = [];
        for (const g of list) {
          const old = previous.find((x) => x.external_id === g.id);
          const gid = await capture(
            tx,
            g.id,
            g.name,
            g.value,
            at,
            g.recent,
            g.last,
          );
          if (
            g.value &&
            (!old?.checked ||
              Number(old.lifetime) !== g.value ||
              Date.parse(String(old.checked)) < Date.now() - 604800000)
          )
            todo.push({
              ...g,
              gid,
              changed: Number(old?.lifetime) !== g.value,
            });
        }
        await tx.execute(
          sql`insert into accounts(provider,external_id,last_success) values('steam',${id},now()) on conflict(provider) do update set external_id=excluded.external_id,last_success=now()`,
        );
        let failed = 0;
        for (const g of todo
          .sort((a, b) => Number(b.changed) - Number(a.changed))
          .slice(0, 10)) {
          await sleep(1100);
          let rows;
          try {
            rows = await api.achievements(g.id);
          } catch (e) {
            if (e instanceof Throttle) throw e;
            failed++;
          }
          for (const a of rows || [])
            await tx.execute(
              sql`insert into achievements(game,code,name,earned,unlocked) values(${g.gid},${a.apiname},${a.name || a.apiname},${!!a.achieved},${a.achieved && a.unlocktime ? new Date(a.unlocktime * 1000) : null}) on conflict(game,code) do update set name=excluded.name,earned=excluded.earned,unlocked=excluded.unlocked`,
            );
          await tx.execute(
            sql`update games set checked=now() where id=${g.gid}`,
          );
        }
        detail =
          "游戏 " +
          list.length +
          " · 成就不可用 " +
          failed +
          " · 待查 " +
          Math.max(0, todo.length - 10);
        if (failed) status = "partial";
      }
    } catch (e) {
      status = "failed";
      detail = "请检查授权、隐私或网络";
      if (e instanceof Throttle) {
        retry = new Date(Date.now() + e.delay);
        detail = "平台限流，等待重试";
      }
    }
    await tx.execute(
      sql`update sync_runs set status=${status},detail=${detail},retry_at=${retry} where id=${run}`,
    );
  });
}
