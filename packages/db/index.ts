import { drizzle } from "drizzle-orm/node-postgres";
import { sql } from "drizzle-orm";
import pg from "pg";
import { readFileSync } from "node:fs";
import argon2 from "argon2";
import { DateTime } from "luxon";
import { zone } from "../domain/stats.ts";
import { delta } from "../domain/delta.js";
export function secret(name: string) {
  const file = process.env[name + "_FILE"];
  return file ? readFileSync(file, "utf8").trim() : "";
}
const connection = new URL(process.env.DATABASE_URL!);
if (process.env.DB_PASSWORD_FILE)
  connection.password = encodeURIComponent(secret("DB_PASSWORD"));
export const pool = new pg.Pool({ connectionString: connection.href });
pool.on("error", () => console.error("数据库连接中断"));
export const db = drizzle(pool);
export type Tx = Pick<typeof db, "execute">;
export const demo = process.env.DEMO === "true";
export async function game(tx: Tx, p: string, id: string, name: string) {
  await tx.execute(
    sql`insert into accounts(provider) values(${p}) on conflict do nothing`,
  );
  return (
    await tx.execute(
      sql`insert into games(provider,external_id,name) values(${p},${id},${name}) on conflict(provider,external_id) do update set name=games.name returning *`,
    )
  ).rows[0];
}
export async function capture(
  tx: Tx,
  id: string,
  name: string,
  value: number,
  time: Date,
  recent: number | null = null,
  last: Date | null = null,
  platform: "psn" | "steam" = "steam",
) {
  const g = await game(tx, platform, id, name);
  if (g.observed && Date.parse(String(g.observed)) >= +time) return g.id;
  const d = delta(g.high === null ? null : Number(g.high), value);
  await tx.execute(
    sql`insert into snapshots(game,captured,lifetime,recent,review) values(${g.id},${time},${value},${recent},${d.review})`,
  );
  if (d.added)
    await tx.execute(
      sql`insert into activities(game,started,ended,seconds,kind,source) values(${g.id},${g.observed},${time},${d.added},'interval',${platform})`,
    );
  await tx.execute(
    sql`update games set name=${name},observed=${time},high=${d.high},lifetime=${value},last_played=coalesce(${last},last_played) where id=${g.id}`,
  );
  return g.id;
}
export async function init() {
  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(81200)`);
    await tx.execute(
      sql.raw(readFileSync(new URL("./001.sql", import.meta.url), "utf8")),
    );
    await tx.execute(
      sql.raw(readFileSync(new URL("./002.sql", import.meta.url), "utf8")),
    );
    const user = (await tx.execute(sql`select demo from users limit 1`))
      .rows[0];
    if (user) {
      if (user.demo !== demo) throw Error("Use a separate database");
      if (demo)
        await tx.execute(
          sql`update games set name=case external_id when '0' then '星轨远征' when '1' then '余烬之城' when '2' then '紫雾边境' when '3' then '潮汐航线' when '4' then '流沙之海' when '5' then '林间微光' else name end where exists(select 1 from activities where game=games.id and source='demo')`,
        );
      return;
    }
    const pwd = secret("ADMIN_PASSWORD");
    if (pwd.length < 12)
      throw Error("Set ADMIN_PASSWORD_FILE, minimum 12 characters");
    await tx.execute(
      sql`insert into users(login,password,demo) values('admin',${await argon2.hash(pwd, { type: argon2.argon2id })},${demo})`,
    );
    if (!demo) return;
    const today = DateTime.now().setZone(zone).startOf("day");
    for (const [i, name] of [
      "星轨远征",
      "余烬之城",
      "紫雾边境",
      "潮汐航线",
      "流沙之海",
      "林间微光",
    ].entries()) {
      const p = ["steam", "psn", "nintendo", "epic", "xbox", "android"][i];
      const g = await game(tx, p, String(i), name);
      for (let j = i + 1; j < 28; j += i + 2) {
        const t = today.minus({ days: j }).plus({ hours: 18 }),
          s = 900 * (1 + ((j * 3 + i) % 8));
        await tx.execute(
          sql`insert into activities(game,started,ended,seconds,kind,source) values(${g.id},${t.toJSDate()},${t.plus({ seconds: s }).toJSDate()},${s},'session','demo')`,
        );
      }
      if ([0, 1, 4].includes(i))
        await tx.execute(
          sql`insert into achievements(game,code,name,earned,unlocked) values(${g.id},'1','初次启程',true,${today.minus({ days: i + 1 }).toJSDate()}),(${g.id},'2','抵达终点',false,null)`,
        );
    }
    await capture(
      tx,
      "0",
      "星轨远征",
      360000,
      today.minus({ hours: 5 }).toJSDate(),
    );
    await capture(
      tx,
      "0",
      "星轨远征",
      367200,
      today.minus({ hours: 1 }).toJSDate(),
    );
  });

  if (demo)
    await db.execute(
      sql`update achievements a set grade=case when a.code='1' then 'bronze' else 'platinum' end,rarity=case when a.code='1' then 42.7 else 2.1 end,group_id='default' from games g where g.id=a.game and g.provider='psn' and g.external_id='1' and a.code in ('1','2') and a.grade is null`,
    );
}
