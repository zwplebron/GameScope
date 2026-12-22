import { pad } from "./pad.ts";
import { dashboard } from "./dashboard.ts";
import { phaseTwo } from "./phase-two.ts";
import { media } from "./media.ts";

import Fastify from "fastify";
import argon2 from "argon2";
import { randomBytes, createHash } from "node:crypto";
import { parse } from "csv-parse/sync";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, demo, game } from "../../packages/db/index.ts";
import { manual } from "../../packages/domain/stats.ts";
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const uuid = (p: unknown) => z.object({ id: z.string().uuid() }).parse(p).id;
const prefix = "/api/v1";
export function build() {
  const api = Fastify({ bodyLimit: 512000 });
  const paths: Record<string, Record<string, unknown>> = {};
  api.addHook("onRoute", (route) => {
    const method = String(route.method).toLowerCase();
    if (method === "head") return;
    const path = route.url.replace(":id", "{id}");
    const auth = path.startsWith(prefix) && !path.endsWith("/login");
    const parameters = [];
    if (path.includes("{id}"))
      parameters.push({
        in: "path",
        name: "id",
        required: true,
        schema: { type: "string", format: "uuid" },
      });
    if (method === "post")
      parameters.push({
        in: "header",
        name: "x-gamescope",
        required: true,
        schema: { type: "string", enum: ["1"] },
      });
    if (/dashboard|playtime|coverage/.test(path))
      for (const name of ["from", "to", "period", "groupBy"])
        parameters.push({ in: "query", name, schema: { type: "string" } });
    const field = path.endsWith("/login")
      ? "password"
      : path.endsWith("/preview")
        ? "csv"
        : null;
    const requestBody = field
      ? {
          required: true,
          content: {
            "application/json": {
              schema: {
                type: "object",
                required: [field],
                properties: { [field]: { type: "string" } },
              },
            },
          },
        }
      : undefined;
    (paths[path] ??= {})[method] = {
      parameters,
      requestBody,
      security: auth ? [{ session: [] }] : [],
      responses: {
        200: { description: "成功" },
        400: { description: "参数或数据冲突" },
        401: { description: "登录失效" },
      },
    };
  });
  api.get(prefix + "/openapi.json", async () => ({
    openapi: "3.0.3",
    info: { title: "GameScope", version: "0.1.0" },
    components: {
      securitySchemes: {
        session: { type: "apiKey", in: "cookie", name: "gs" },
      },
    },
    paths,
  }));
  let attempts = 0,
    reset = 0;
  api.setErrorHandler((e, req, res) => {
    res.code(400).send({ error: "请求失败，请检查参数或数据冲突" });
  });
  api.addHook("onRequest", async (req, res) => {
    res.header("cache-control", "no-store");
    if (req.method === "POST" && req.headers["x-gamescope"] !== "1")
      return res.code(403).send({ error: "请求来源无效" });
    if (
      [
        "/healthz",
        "/readyz",
        prefix + "/login",
        prefix + "/devices/pair",
        prefix + "/ingest/activities",
      ].includes(req.url)
    )
      return;
    const cookie = req.headers.cookie?.match(/(?:^|; )gs=([a-f0-9]{64})/)?.[1];
    if (
      !cookie ||
      !(
        await db.execute(
          sql`select 1 from sessions where hash=${hash(cookie)} and expires>now()`,
        )
      ).rowCount
    )
      return res.code(401).send({ error: "请登录" });
  });
  pad(api);
  media(api);
  api.get("/healthz", async () => ({ ok: true }));
  api.get("/readyz", async () => ({
    ok: !!(await db.execute(sql`select 1 from users`)).rowCount,
  }));
  api.post(prefix + "/login", async (req, res) => {
    if (Date.now() > reset) {
      attempts = 0;
      reset = Date.now() + 60000;
    }
    if (++attempts > 8) return res.code(429).send({ error: "请稍后重试" });
    const { password, login } = z
      .object({
        password: z.string().max(256),
        login: z.string().trim().max(64).default("admin"),
      })
      .parse(req.body);
    const user = (
      await db.execute<{ password: string; login: string }>(
        sql`select login,password from users limit 1`,
      )
    ).rows[0];
    if (!(await argon2.verify(user.password, password)) || user.login !== login)
      return res.code(401).send({ error: "账号或密码错误" });
    const token = randomBytes(32).toString("hex");
    await db.execute(sql`delete from sessions where expires<=now()`);
    const issued = await db.transaction(async (tx) => {
      const lock = await tx.execute(
        sql`select id from users where login=${login} and password=${user.password} for share`,
      );
      if (!lock.rowCount) return false;
      await tx.execute(
        sql`insert into sessions(hash,expires) values(${hash(token)},now()+interval '12 hours')`,
      );
      return true;
    });
    if (!issued) return res.code(401).send({ error: "请重新登录" });
    return res
      .header(
        "Set-Cookie",
        "gs=" +
          token +
          "; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=43200",
      )
      .send({ ok: true });
  });
  api.get(
    prefix + "/admin",
    async () =>
      (await db.execute(sql`select login from users limit 1`)).rows[0],
  );
  let changes = 0,
    windowEnd = 0;
  api.post(prefix + "/admin", async (req, res) => {
    if (Date.now() > windowEnd) {
      changes = 0;
      windowEnd = Date.now() + 60000;
    }
    if (++changes > 6)
      return res.code(429).send({ error: "尝试过多，请稍后再试" });
    const { login, current, password } = z
      .object({
        login: z
          .string()
          .trim()
          .min(1)
          .max(64)
          .regex(/^[\p{L}\p{N}._@-]+$/u),
        current: z.string().min(1).max(256),
        password: z.union([z.literal(""), z.string().min(12).max(256)]),
      })
      .strict()
      .parse(req.body);
    const user = (
      await db.execute<{ password: string; login: string }>(
        sql`select login,password from users limit 1`,
      )
    ).rows[0];
    if (!(await argon2.verify(user.password, current)))
      return res.code(403).send({ error: "当前密码不正确" });
    if (password === current || (!password && login === user.login))
      return res.code(400).send({ error: "请修改账号或使用不同的新密码" });
    const value = password
      ? await argon2.hash(password, { type: argon2.argon2id })
      : user.password;
    await db.transaction(async (tx) => {
      const updated = await tx.execute(
        sql`update users set login=${login},password=${value} where login=${user.login} and password=${user.password}`,
      );
      if (!updated.rowCount) throw Error();
      await tx.execute(sql`delete from sessions`);
    });
    return res
      .header(
        "Set-Cookie",
        "gs=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0",
      )
      .send({ ok: true });
  });
  api.post(prefix + "/logout", async () => {
    await db.execute(sql`delete from sessions`);
    return { ok: true };
  });
  api.get(
    prefix + "/games",
    async () => (await db.execute(sql`select * from games order by name`)).rows,
  );
  api.get(
    prefix + "/games/:id",
    async (req) =>
      (await db.execute(sql`select * from games where id=${uuid(req.params)}`))
        .rows[0] ?? null,
  );
  api.get(
    prefix + "/games/:id/activity",
    async (req) =>
      (
        await db.execute(
          sql`select * from activities where game=${uuid(req.params)} order by started desc`,
        )
      ).rows,
  );
  api.get(
    prefix + "/accounts",
    async () =>
      (await db.execute(sql`select id,provider,last_success from accounts`))
        .rows,
  );
  api.get(
    prefix + "/sync-runs",
    async () =>
      (
        await db.execute(
          sql`select * from sync_runs order by created desc limit 20`,
        )
      ).rows,
  );
  api.post(prefix + "/accounts/steam/sync", async () => {
    await db.execute(
      sql`insert into sync_runs(status) values('queued') on conflict do nothing`,
    );
    return { ok: true };
  });
  api.get(
    prefix + "/achievements",
    async () =>
      (
        await db.execute(
          sql`select * from achievements order by unlocked desc nulls last`,
        )
      ).rows,
  );
  phaseTwo(api);
  for (const route of ["/dashboard", "/stats/playtime", "/coverage"])
    api.get(prefix + route, async (req) =>
      dashboard(req.query as Record<string, string>),
    );

  api.post(prefix + "/imports/preview", async (req) => {
    const csv = z.object({ csv: z.string().min(1) }).parse(req.body).csv;
    const raw = parse(csv, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
      trim: true,
    });
    if (!raw.length || raw.length > 1000) throw Error();
    const errors: number[] = [],
      rows = [];
    for (const [i, r] of raw.entries()) {
      try {
        rows.push(manual.parse(r));
      } catch {
        errors.push(i + 2);
      }
    }
    if (errors.length) return { errors };
    const payload = JSON.stringify(rows);
    const batch = (
      await db.execute(
        sql`insert into imports(payload,state) values(${payload}::jsonb,'preview') returning id`,
      )
    ).rows[0];
    return { id: batch.id, count: rows.length, preview: rows.slice(0, 5) };
  });
  for (const action of ["commit", "rollback"])
    api.post(prefix + "/imports/:id/" + action, async (req) =>
      db.transaction(async (tx) => {
        const id = uuid(req.params);
        await tx.execute(sql`select pg_advisory_xact_lock(81202)`);
        const batch = (
          await tx.execute<{
            payload: z.infer<typeof manual>[];
            state: string;
          }>(sql`select * from imports where id=${id} for update`)
        ).rows[0];
        let added = 0;
        if (action === "rollback") {
          await tx.execute(sql`delete from activities where batch=${id}`);
          await tx.execute(
            sql`update imports set state='rolled' where id=${id}`,
          );
        } else if (batch.state === "preview") {
          for (const r of batch.payload) {
            const g = await game(tx, r.provider, r.external_game_id, r.name);
            const a = new Date(r.start),
              b = new Date(r.end);
            added +=
              (
                await tx.execute(
                  sql`insert into activities(game,started,ended,seconds,kind,source,batch,notes) select ${g.id}::uuid,${a}::timestamptz,${b}::timestamptz,${r.duration_seconds}::int,${r.granularity},${"manual/" + r.source},${id}::uuid,${r.notes} where not exists(select from activities where game=${g.id} and kind!='interval' and started<${b} and ended>${a}) on conflict do nothing`,
                )
              ).rowCount || 0;
          }
          await tx.execute(sql`update imports set state='done' where id=${id}`);
        }
        return { added };
      }),
    );
  return api;
}
