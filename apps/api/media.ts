import { sql } from "drizzle-orm";
import sharp from "sharp";
import { z } from "zod";
import type { FastifyInstance } from "fastify";
import { db, demo } from "../../packages/db/index.ts";
import { provider } from "../../packages/domain/stats.ts";
export function media(api: FastifyInstance) {
  api.get("/api/v1/media/:id/:kind", async (req, res) => {
    const { id, kind } = z
      .object({
        id: z.string().uuid(),
        kind: z.enum(["icon", "poster", "backdrop"]),
      })
      .parse(req.params);
    const row = (
      await db.execute(
        sql`select content from media_cache where ref=${id} and kind=${kind}`,
      )
    ).rows[0];
    if (!row) return res.code(404).send({ error: "图片未缓存" });
    return res
      .header("cache-control", "private, max-age=86400")
      .type("image/webp")
      .send(row.content);
  });
  const path = "/api/v1/games/:id/art";
  const game = z.object({ id: z.string().uuid() });
  const kind = z.enum(["poster", "backdrop"]);
  api.get(path, async (req, res) => {
    const id = game.parse(req.params).id,
      k = kind.parse((req.query as any).kind);
    const row = (
      await db.execute(
        sql`select content from artwork where game=${id} and kind=${k}`,
      )
    ).rows[0];
    if (!row) return res.code(404).send({ error: "未上传" });
    return res.type("image/webp").send(row.content);
  });
  api.post(path, { bodyLimit: 12 * 1024 * 1024 }, async (req, res) => {
    const id = game.parse(req.params).id;
    const body = z
      .object({ kind, data: z.string().nullable() })
      .parse(req.body);
    const k = body.kind;
    if (!body.data) {
      await db.execute(sql`delete from artwork where game=${id} and kind=${k}`);
      return { ok: true };
    }
    const bytes = Buffer.from(body.data, "base64");
    if (bytes.length > 8388608)
      return res.code(400).send({ error: "图片超过 8 MB" });
    const img = sharp(bytes, { limitInputPixels: 40000000 });
    const meta = await img.metadata();
    const w = meta.autoOrient.width,
      h = meta.autoOrient.height;
    if (!["png", "jpeg", "webp"].includes(meta.format) || (meta.pages || 1) > 1)
      return res.code(400).send({ error: "仅接受静态 JPG、PNG 或 WebP" });
    if (
      k === "poster"
        ? w < 300 || h < 450 || w >= h
        : w < 1280 || h < 600 || w <= h
    )
      return res.code(400).send({
        error:
          k === "poster" ? "需竖图，至少 300 × 450" : "需横图，至少 1280 × 600",
      });
    const data = await img
      .rotate()
      .resize(
        k === "poster"
          ? { width: 600, height: 900, fit: "cover" }
          : {
              width: 2560,
              height: 1600,
              fit: "inside",
              withoutEnlargement: true,
            },
      )
      .webp({ quality: 87 })
      .toBuffer();
    await db.execute(
      sql`insert into artwork(game,kind,content) values(${id},${k},${data}) on conflict(game,kind) do update set content=excluded.content,version=gen_random_uuid()`,
    );
    return { ok: true };
  });
  api.post(path + "/search", async (req, res) => {
    const name = z
      .object({ name: z.string().trim().min(1).max(200) })
      .parse(req.body).name;
    try {
      const result = await fetch(
        "https://store.steampowered.com/api/storesearch/?" +
          new URLSearchParams({ term: name, l: "schinese", cc: "cn" }),
        { signal: AbortSignal.timeout(9000), redirect: "error" },
      );
      if (!result.ok) throw Error();
      const { items } = await result.json();
      return z
        .array(z.object({ id: z.number().int().positive(), name: z.string() }))
        .parse(items)
        .slice(0, 6);
    } catch {
      return res
        .code(502)
        .send({ error: "商店搜索暂不可用，请输入 AppID 或上传图片" });
    }
  });
  api.post(path + "/match", async (req) => {
    const { app } = z
      .object({
        app: z
          .string()
          .regex(/^[1-9]\d{0,9}$/)
          .nullable(),
      })
      .parse(req.body);
    await db.execute(
      sql`update games set artwork_app=${app} where id=${game.parse(req.params).id}`,
    );
    return { ok: true };
  });
  api.get(
    "/api/v1/profiles",
    async () => (await db.execute(sql`select * from profiles`)).rows,
  );
  api.post("/api/v1/profiles", async (req, res) => {
    const {
      platform: p,
      mode,
      handle,
      nickname,
      avatar,
    } = z
      .object({
        platform: provider,
        mode: z.enum(["local", "auto", "remove"]),
        handle: z.string().trim().max(96).default(""),
        nickname: z.string().trim().max(80).default(""),
        avatar: z.string().max(130000).default(""),
      })
      .parse(req.body);
    if (mode === "remove") {
      await db.execute(sql`delete from profiles where provider=${p}`);
      return { ok: true };
    }
    if (mode === "auto") {
      if (demo) return res.code(400).send({ error: "该环境未开启在线授权" });
      await db.execute(
        sql`insert into profiles(provider,mode,status,pending) values(${p},'auto','等待读取',true) on conflict(provider) do update set mode='auto',pending=true,status='等待读取',nickname=null,avatar=null,handle=null,refreshed=null`,
      );
    } else {
      if (
        !nickname ||
        !handle ||
        (avatar && !/^data:image\/webp;base64,[a-zA-Z0-9+/=]+$/.test(avatar))
      )
        throw Error();
      await db.execute(
        sql`insert into profiles(provider,mode,handle,nickname,avatar,status) values(${p},'local',${handle},${nickname},${avatar},'本地资料') on conflict(provider) do update set mode='local',pending=false,handle=excluded.handle,nickname=excluded.nickname,avatar=excluded.avatar,status='本地资料',refreshed=null`,
      );
    }
    return { ok: true };
  });
}
