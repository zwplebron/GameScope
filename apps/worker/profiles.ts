import { sql } from "drizzle-orm";
import { db, demo, secret } from "../../packages/db/index.ts";
import { profile } from "../../packages/providers/profiles.ts";
export async function refreshProfiles() {
  if (demo) return;
  const rows = await db.execute(
    sql`select provider from profiles where mode='auto' and (pending or refreshed is null or refreshed < now()-interval '6 hours')`,
  );
  for (const row of rows.rows) {
    const p = String(row.provider);
    try {
      await db.transaction(async (tx) => {
        const task = await tx.execute(
          sql`select provider from profiles where provider=${p} and mode='auto' and (pending or refreshed is null or refreshed < now()-interval '6 hours') for update skip locked`,
        );
        if (!task.rowCount) return;
        let timer: NodeJS.Timeout | undefined;
        try {
          const x = await Promise.race([
            profile(p, secret),
            new Promise<never>((_, reject) => {
              timer = setTimeout(reject, 15000);
            }),
          ]);
          if (
            p === "steam" &&
            (
              await tx.execute(
                sql`select id from accounts where provider='steam' and external_id<>${x.handle}`,
              )
            ).rowCount
          )
            throw Error();
          await tx.execute(
            sql`update profiles set nickname=${x.nickname},avatar=${x.avatar},handle=${x.handle},status='平台读取',pending=false,refreshed=now() where provider=${p}`,
          );
        } catch {
          await tx.execute(
            sql`update profiles set status='读取失败，请检查授权或网络',pending=false,refreshed=now() where provider=${p}`,
          );
        } finally {
          clearTimeout(timer);
        }
      });
    } catch {
      console.error("账号资料更新失败");
    }
  }
}
