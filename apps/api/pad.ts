import type { FastifyInstance } from "fastify";
import { createHash, randomBytes } from "node:crypto";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, game, demo } from "../../packages/db/index.ts";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const path = "/api/v1/";
export function pad(api: FastifyInstance) {
  if (demo) return;
  api.post(path + "devices/code", async () => {
    const code = randomBytes(8).toString("hex");
    await db.execute(
      sql`insert into pad_binding(id,code,expires) values(1,${hash(code)},now()+interval '5 minutes') on conflict(id) do update set code=excluded.code,expires=excluded.expires`,
    );
    return { code };
  });
  api.post(path + "devices/revoke", async () => {
    await db.execute(sql`delete from pad_binding`);
    return { ok: true };
  });
  api.post(path + "devices/pair", async (req, res) => {
    const { code } = z
      .object({ code: z.string().regex(/^[a-f0-9]{16}$/) })
      .parse(req.body);
    const token = randomBytes(32).toString("hex");
    const r = await db.execute(
      sql`update pad_binding set token=${hash(token)},code=null,expires=null where id=1 and code=${hash(code)} and expires>now()`,
    );
    if (!r.rowCount) return res.code(401).send({ error: "配对码无效或已过期" });
    return { token };
  });
  api.post(path + "ingest/activities", async (req, res) => {
    const token = req.headers.authorization?.match(
      /^Bearer ([a-f0-9]{64})$/,
    )?.[1];
    if (!token) return res.code(401).send({ error: "请配对" });
    const { rows } = z
      .object({
        rows: z
          .array(
            z
              .object({
                start: z.number().int().positive(),
                end: z.number().int().positive(),
              })
              .strict(),
          )
          .max(100),
      })
      .strict()
      .parse(req.body);
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(81202)`);
      if (
        !(
          await tx.execute(
            sql`select id from pad_binding where token=${hash(token)} for share`,
          )
        ).rowCount
      )
        return res.code(401).send({ error: "设备授权已失效" });
      let added = 0;
      if (!rows.length) return { added, ack: 0 };
      const g = await game(tx, "android", "com.xih.fysg.pad", "封叶三国");
      for (const { start, end } of rows) {
        if (
          start < 1577836800 ||
          end * 1000 > Date.now() ||
          end <= start ||
          end - start > 86400
        )
          throw Error();
        const a = new Date(start * 1000),
          b = new Date(end * 1000);
        const overlap = await tx.execute(
          sql`select started=${a} and ended=${b} as exact from activities where game=${g.id} and source is distinct from 'pad-baseline' and started<${b} and ended>${a}`,
        );
        if (overlap.rows.some((r) => r.exact)) continue;
        if (overlap.rowCount) throw Error();
        await tx.execute(
          sql`insert into activities(game,started,ended,seconds,kind,source) values(${g.id},${a},${b},${end - start},'session','android-usage')`,
        );
        added++;
      }
      await tx.execute(
        sql`update games set last_played=greatest(last_played,${new Date(Math.max(...rows.map((r) => r.end)) * 1000)}) where id=${g.id}`,
      );
      return { added, ack: rows.length };
    });
  });
}
