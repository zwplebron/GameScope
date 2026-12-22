import { sql } from "drizzle-orm";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import * as sdk from "psn-api";
import { db, demo, secret, capture, game } from "../../packages/db/index.ts";
import { psn, seconds } from "../../packages/providers/psn.ts";
const credentials = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expiresIn: z.number().positive(),
});
function key() {
  return Buffer.from(
    z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .parse(secret("ENCRYPTION_KEY")),
    "hex",
  );
}
export async function storeSession(tokens: unknown) {
  if (demo) throw Error();
  const t = credentials.parse(tokens),
    iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([
    iv,
    c.update(JSON.stringify(t)),
    c.final(),
    c.getAuthTag(),
  ]).toString("base64");
  await db.execute(
    sql`insert into psn_sessions(ciphertext,expires) values(${encrypted},${new Date(Date.now() + t.expiresIn * 1000)}) on conflict(provider) do update set ciphertext=excluded.ciphertext,expires=excluded.expires,reauth=false`,
  );
}
async function access() {
  const r = (
    await db.execute(sql`select * from psn_sessions where provider='psn'`)
  ).rows[0];
  if (!r || r.reauth) throw Error("reauth");
  const buf = Buffer.from(String(r.ciphertext), "base64");
  const c = createDecipheriv("aes-256-gcm", key(), buf.subarray(0, 12));
  c.setAuthTag(buf.subarray(-16));
  const t = credentials.parse(
    JSON.parse(
      Buffer.concat([c.update(buf.subarray(12, -16)), c.final()]).toString(),
    ),
  );
  if (Date.parse(String(r.expires)) > Date.now() + 300000) return t.accessToken;
  const next = await sdk.exchangeRefreshTokenForAuthTokens(t.refreshToken);
  if (!next?.accessToken) {
    await db.execute(sql`update psn_sessions set reauth=true`);
    throw Error("reauth");
  }
  await storeSession(next);
  return next.accessToken;
}
const stamp = (v?: string | null) =>
  v && Number.isFinite(Date.parse(v)) ? new Date(v) : null;
export async function syncPSN(api: ReturnType<typeof psn>, at = new Date()) {
  const who = await api.identity();
  const games = await api.games();
  const ids = new Map<string, string>();
  await db.transaction(async (tx) => {
    const bound = (
      await tx.execute(
        sql`select external_id from accounts where provider='psn' for update`,
      )
    ).rows[0]?.external_id;
    if (bound && bound !== who.id) throw Error("different");
    await tx.execute(
      sql`insert into accounts(provider,external_id) values('psn',${who.id}) on conflict(provider) do update set external_id=excluded.external_id`,
    );
    const status = who.name ? "平台读取" : "已验证账号，资料待更新";
    await tx.execute(
      sql`insert into profiles(provider,handle,nickname,avatar,mode,status,refreshed) values('psn',${who.id},${who.name},${who.avatar},'session',${status},now()) on conflict(provider) do update set handle=excluded.handle,nickname=coalesce(excluded.nickname,case when profiles.handle=excluded.handle then profiles.nickname end),avatar=coalesce(excluded.avatar,case when profiles.handle=excluded.handle then profiles.avatar end),mode='session',pending=false,status=excluded.status,refreshed=now()`,
    );
    for (const g of games) {
      const name = g.localizedName || g.name,
        n = seconds(g.playDuration),
        last = stamp(g.lastPlayedDateTime);
      const id = String(
        n === null
          ? (await game(tx, "psn", g.titleId, name)).id
          : await capture(tx, g.titleId, name, n, at, null, last, "psn"),
      );
      const img = g.localizedImageUrl || g.imageUrl;
      await tx.execute(
        sql`update games set edition=${g.category ?? null},concept=${g.concept ? String(g.concept.id) : null},plays=coalesce(${g.playCount ?? null},plays),first_played=coalesce(${stamp(g.firstPlayedDateTime)},first_played),last_played=coalesce(${last},last_played),cover=coalesce(${img?.startsWith("https://") ? img : null},cover) where id=${id}`,
      );
      ids.set(g.titleId, id);
    }
  });
  let problems = 0,
    updated = 0,
    pending = 0;
  try {
    const sets = await api.titles();
    const links = (await db.execute(sql`select * from trophy_links`)).rows;
    const mapping = new Map(
      links.map((l) => [String(l.set_id), String(l.game)]),
    );
    const missing = sets.filter((t) => !mapping.has(t.npCommunicationId));
    const candidates = games.filter(
      (g) => !links.some((l) => l.game === ids.get(g.titleId)),
    );
    if (missing.length)
      for (let i = 0; i < candidates.length; i += 5) {
        const lookup = await api.links(
          candidates.slice(i, i + 5).map((g) => g.titleId),
        );
        for (const x of lookup) {
          const gid = ids.get(x.npTitleId);
          if (!gid) continue;
          for (const t of x.trophyTitles || [])
            if (!mapping.has(t.npCommunicationId))
              mapping.set(t.npCommunicationId, gid);
        }
        if (missing.every((t) => mapping.has(t.npCommunicationId))) break;
      }
    for (const t of sets) {
      const set = t.npCommunicationId,
        gid = mapping.get(set);
      if (!gid) {
        problems++;
        continue;
      }
      const version = [
        t.trophySetVersion,
        t.lastUpdatedDateTime,
        t.progress,
      ].join("|");
      const prev = links.find((x) => x.set_id === set);
      if (
        prev?.version === version &&
        Date.parse(String(prev.checked)) > +at - 604800000
      )
        continue;
      if (updated >= 20) {
        pending++;
        continue;
      }
      try {
        const list = await api.trophies(t);
        await db.transaction(async (tx) => {
          for (const a of list)
            await tx.execute(
              sql`insert into achievements(game,code,name,earned,unlocked,grade,rarity,group_id,description,icon) values(${gid},${a.code},${a.name},${a.earned},${a.unlocked},${a.grade},${a.rarity},${a.group},${a.description},${a.icon}) on conflict(game,code) do update set name=excluded.name,earned=excluded.earned,unlocked=excluded.unlocked,grade=excluded.grade,rarity=excluded.rarity,group_id=excluded.group_id,description=excluded.description,icon=excluded.icon`,
            );
          await tx.execute(
            sql`insert into trophy_links(set_id,game,version,checked) values(${set},${gid},${version},${at}) on conflict(set_id) do update set version=excluded.version,checked=excluded.checked`,
          );
        });
        updated++;
      } catch {
        problems++;
        if (problems >= 5) break;
      }
    }
  } catch {
    problems++;
  }
  await db.execute(
    sql`update accounts set last_success=${at} where provider='psn'`,
  );
  return {
    status: problems || pending ? "partial" : "success",
    detail:
      "游戏 " +
      games.length +
      " · 更新奖杯组 " +
      updated +
      " · 未关联或失败 " +
      problems +
      " · 待查 " +
      pending,
  };
}
export async function psnTick() {
  await db.transaction(async (tx) => {
    if (
      !(await tx.execute(sql`select pg_try_advisory_xact_lock(81203) ok`))
        .rows[0].ok
    )
      return;
    const job = (
      await tx.execute(
        sql`select id from sync_runs where provider='psn' and status='queued' for update`,
      )
    ).rows[0];
    if (
      !job &&
      (demo ||
        !(
          await tx.execute(
            sql`select 1 from psn_sessions where not reauth and not exists(select from sync_runs where provider='psn' and created>now()-interval '3 hours')`,
          )
        ).rowCount)
    )
      return;
    const id =
      job?.id ??
      (
        await tx.execute(
          sql`insert into sync_runs(provider,status) values('psn','queued') returning id`,
        )
      ).rows[0].id;
    let result = {
      status: "success",
      detail: "演示库 · 仅展示模拟奖杯，未请求 PSN",
    };
    try {
      if (!demo) result = await syncPSN(psn(await access()));
    } catch (e) {
      result = {
        status: "failed",
        detail:
          e instanceof Error && e.message === "different"
            ? "账号与已绑定历史不一致"
            : "请检查 PSN 授权、隐私或网络，令牌失效时重新登录",
      };
    }
    await tx.execute(
      sql`update sync_runs set status=${result.status},detail=${result.detail} where id=${id}`,
    );
  });
}
