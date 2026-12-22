import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { sql } from "drizzle-orm";
import { db, demo } from "../../packages/db/index.ts";
import { provider } from "../../packages/domain/stats.ts";
import { dashboard } from "./dashboard.ts";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
const base = "/api/v1";
const idOf = (params: unknown) =>
  z.object({ id: z.string().uuid() }).parse(params).id;
export function phaseTwo(api: FastifyInstance) {
  api.get(base + "/psn", async () => {
    const s = (await db.execute(sql`select reauth,expires from psn_sessions`))
      .rows[0];
    const job = (
      await db.execute(
        sql`select status,detail,created from sync_runs where provider='psn' order by created desc limit 1`,
      )
    ).rows[0];
    return {
      state: demo
        ? "演示数据"
        : !s
          ? "尚未授权"
          : s.reauth
            ? "请重新登录"
            : "已授权",
      job,
    };
  });
  api.post(base + "/accounts/psn/sync", async () => {
    await db.execute(
      sql`insert into sync_runs(provider,status) values('psn','queued') on conflict do nothing`,
    );
    return { ok: true };
  });
  api.post(base + "/accounts/psn/disconnect", async () => {
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(81203)`);
      await tx.execute(sql`delete from psn_sessions`);
      await tx.execute(
        sql`delete from profiles where provider='psn' and mode='session'`,
      );
      await tx.execute(
        sql`update sync_runs set status='cancelled' where provider='psn' and status='queued'`,
      );
    });
    return { ok: true };
  });
  api.post(base + "/games/:id/work", async (req, res) => {
    const id = idOf(req.params);
    const { target } = z
      .object({ target: z.string().uuid().nullable() })
      .parse(req.body);
    if (id === target) return res.code(400).send({ error: "请选择另一版本" });
    return db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(81204)`);
      const get = async (key: string) =>
        (
          await tx.execute<{ id: string; work_id: string | null }>(
            sql`select id,work_id from games where id=${key} for update`,
          )
        ).rows[0];
      const a = await get(id);
      if (!a) throw Error();
      if (!target) {
        await tx.execute(sql`update games set work_id=null where id=${id}`);
        if (a.work_id)
          await tx.execute(
            sql`update games set work_id=null where work_id=${a.work_id} and (select count(*) from games where work_id=${a.work_id})=1`,
          );
      } else {
        const b = await get(target);
        if (!b) throw Error();
        const work = b.work_id || a.work_id || randomUUID();
        await tx.execute(
          sql`update games set work_id=${work} where id in (${id},${target}) or work_id=${a.work_id} or work_id=${b.work_id}`,
        );
      }
      return { ok: true };
    });
  });
  api.post(base + "/reports", async (req, res) => {
    const options = z
      .object({
        period: z.string().max(16).optional(),
        from: z.string().optional(),
        to: z.string().optional(),
        provider: provider.optional(),
        format: z.enum(["3:4", "9:16", "16:9", "长图"]),
        nickname: z.string().trim().max(24).default(""),
        mark: z.string().trim().max(32).default(""),
        avatar: z.string().max(300000).default(""),
      })
      .parse(req.body);
    let avatar = "";
    if (options.avatar) {
      const data = await sharp(Buffer.from(options.avatar, "base64"), {
        limitInputPixels: 8000000,
      })
        .resize(128, 128)
        .png()
        .toBuffer();
      avatar = "data:image/png;base64," + data.toString("base64");
    }
    const q: Record<string, string> = {};
    for (const k of ["period", "from", "to", "provider"] as const)
      if (options[k]) q[k] = options[k]!;
    const d = await dashboard(q, options.format === "长图");
    if (d.value === null && !d.unlocks.length)
      return res
        .code(422)
        .send({ error: "此范围没有时长或解锁记录，无法生成报告" });
    const byId = new Map(d.library.map((g) => [g.id, g]));
    const works = new Map<
      string,
      {
        platinum: boolean;
        perfect: boolean;
        unlocks: number;
        name: string;
        id: string;
      }
    >();
    for (const g of d.library) {
      if (!(g.id in d.games) && !d.unlocks.some((a) => a.game === g.id))
        continue;
      const key = g.work_id || g.id;
      const item = works.get(key) ?? {
        platinum: false,
        perfect: false,
        unlocks: 0,
        name: g.name,
        id: g.id,
      };
      item.platinum ||= !!(g as any).platinum;
      item.perfect ||= !!(g as any).perfect;
      works.set(key, item);
    }
    for (const a of d.unlocks) {
      const g = byId.get(String(a.game));
      if (g) works.get(g.work_id || g.id)!.unlocks++;
    }
    const honors = [...works.values()].filter((g) => g.platinum || g.perfect);
    const top = d.ranking.slice(0, 5).map((r) => {
      const game = byId.get(r.id)!;
      const work = works.get(game.work_id || game.id)!;
      return {
        ...r,
        perfect: work.perfect,
        platinum: work.platinum,
        unlocks: work.unlocks,
        months: d.gameMonths?.[r.id],
        days: d.gameDays?.[r.id],
        provider: game.provider,
      };
    });
    const lead = d.library.find((g) => g.id === top[0]?.id);
    const covers: Record<string, string> = {
      "0": "1245620",
      "1": "1817070",
      "2": "1145360",
      "3": "1085660",
      "4": "1551360",
      "5": "413150",
    };
    const artId =
      demo && lead ? covers[String((lead as any).external_id)] || null : null;
    const awards = d.unlocks.map((a) => {
      const g = d.library.find((x) => x.id === a.game)!;
      return {
        id: a.id,
        gameId: a.game,
        name: a.name,
        game: g.name,
        provider: g.provider,
        grade: a.grade,
        rarity: a.rarity,
      };
    });
    const payload = {
      demo,
      avatar,
      mark: options.mark,
      nickname: options.nickname,
      format: options.format,
      zone: d.zone,
      range: d.coverage,
      first: d.first,
      value: d.value,
      platforms: d.platforms,
      top,
      estimated: d.estimated,
      unknown: d.unknown_intervals,
      suppressed: d.suppressed,
      uncertain: d.uncertain,
      daily: d.daily,
      monthly: d.monthly,
      artId,
      demoCovers: demo
        ? Object.fromEntries(
            d.library.map((g: any) => [g.id, covers[g.external_id]]),
          )
        : {},
      period: options.period,
      count: d.ranking.length,
      honors: honors.slice(0, 6),
      honorCount: honors.length,
      platinumCount: honors.filter((g) => g.platinum).length,
      perfectCount: honors.filter((g) => g.perfect).length,
      unlocks: awards.length,
      awards: awards.slice(0, 12),
      scope: options.provider,
    };
    const ids = await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(81205)`);
      if (
        Number(
          (
            await tx.execute(
              sql`select count(*) n from reports where state in ('queued','running')`,
            )
          ).rows[0].n,
        ) >= 12
      )
        throw Error();
      const r = await tx.execute(
        sql`insert into reports(payload) values(${JSON.stringify({ ...payload, page: "summary" })}::jsonb) returning id`,
      );
      return [r.rows[0].id];
    });
    return { id: ids[0], ids, value: d.value, coverage: d.coverage };
  });
  api.get(
    base + "/reports",
    async () =>
      (
        await db.execute(
          sql`select id,created,state,payload->>'page' as page,payload->>'format' as format,payload->'range' as period,payload->'value' as value from reports order by created desc limit 30`,
        )
      ).rows,
  );
  api.get(
    base + "/reports/:id",
    async (req, res) =>
      (
        await db.execute(
          sql`select id,created,state,payload->'value' as value,payload->'range' as coverage from reports where id=${idOf(req.params)}`,
        )
      ).rows[0] ?? res.code(404).send({ error: "未找到报告" }),
  );
  api.get(base + "/reports/:id/download", async (req, res) => {
    const id = idOf(req.params),
      r = (
        await db.execute(
          sql`select image from reports where id=${id} and state='ready'`,
        )
      ).rows[0];
    if (!r) return res.code(404).send({ error: "图片尚未生成" });
    return res
      .type("image/png")
      .header(
        "Content-Disposition",
        ((req.query as any).preview ? "inline" : "attachment") +
          '; filename="GameScope-' +
          id +
          '.png"',
      )
      .send(r.image);
  });
}
