import sharp from "sharp";
import { sql } from "drizzle-orm";
import { db, demo, secret } from "../../packages/db/index.ts";
import { setTimeout as pause } from "node:timers/promises";

export function platformImage(value: string) {
  const u = new URL(value);
  if (
    !["https:", "http:"].includes(u.protocol) ||
    u.port ||
    u.username ||
    u.password ||
    !/(^|\.)(steamstatic\.com|steamcontent\.com|playstation\.net|playstation\.com|sonyentertainmentnetwork\.com|akamaihd\.net)$/.test(
      u.hostname,
    )
  )
    throw Error("unsupported image");
  u.protocol = "https:";
  return u.href;
}
export async function steamIcons(app: string, key: string) {
  if (!/^\d+$/.test(app) || !key) return [];
  const u = new URL(
    "https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/",
  );
  u.search = new URLSearchParams({ appid: app, key, l: "schinese" }).toString();
  const res = await fetch(u, {
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  if (res.status === 429) throw Error("limit");
  if (!res.ok) return [];
  const data = await res.json();
  const icons: { code: string; icon: string }[] = [];
  for (const a of data.game?.availableGameStats?.achievements ?? []) {
    if (typeof a.name !== "string" || !a.icon) continue;
    try {
      icons.push({ code: a.name, icon: platformImage(a.icon) });
    } catch {}
  }
  return icons;
}
export function iconUrls(value: string) {
  const u = new URL(platformImage(value));
  if (!u.pathname.startsWith("/steamcommunity/public/images/apps/"))
    return [u.href];
  const modern = u.pathname.replace(
    "/steamcommunity/public/",
    "/community_assets/",
  );
  return [
    ...new Set([
      "https://shared.fastly.steamstatic.com" + modern,
      "https://shared.akamai.steamstatic.com" + modern,
      "https://shared.cloudflare.steamstatic.com" + modern,
      "https://shared.steamstatic.com" + modern,
      "https://cdn.cloudflare.steamstatic.com" + u.pathname,
      "https://shared.fastly.steamstatic.com" + u.pathname,
      "https://cdn.fastly.steamstatic.com" + u.pathname,
      u.href,
    ]),
  ];
}
export async function storeImages(ids: string[]) {
  const paths = new Map<string, string[]>();
  const apps = [...new Set(ids.filter((id) => /^\d+$/.test(id)))];
  for (let start = 0; start < apps.length; start += 25) {
    const chunk = apps.slice(start, start + 25);
    const url = new URL(
      "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/",
    );
    url.searchParams.set(
      "input_json",
      JSON.stringify({
        ids: chunk.map((id) => ({ appid: Number(id) })),
        context: { language: "english", country_code: "US" },
        data_request: { include_assets: true },
      }),
    );
    try {
      const res = await fetch(url, {
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!res.ok) continue;
      for (const item of (await res.json()).response.store_items) {
        const id = String(item.appid ?? item.id);
        if (!chunk.includes(id)) continue;
        for (const kind of ["poster", "backdrop"]) {
          const file =
            kind === "poster"
              ? item.assets?.library_capsule
              : item.assets?.library_hero;
          if (
            !file ||
            !/^([a-f0-9]{40}\/)?[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(file)
          )
            continue;
          paths.set(
            id + kind,
            [
              "shared.fastly.steamstatic.com",
              "shared.cloudflare.steamstatic.com",
              "shared.akamai.steamstatic.com",
              "shared.steamstatic.com",
              "cdn.cloudflare.steamstatic.com",
            ].map(
              (h) =>
                "https://" +
                h +
                "/store_item_assets/steam/apps/" +
                id +
                "/" +
                file,
            ),
          );
        }
      }
    } catch {}
  }
  return paths;
}
export function candidates(app: string, cover: string | null, kind: string) {
  const urls: string[] = [];
  if (/^\d+$/.test(app)) {
    for (const f of kind === "poster"
      ? [
          "library_600x900.jpg",
          "library_600x900_2x.jpg",
          "header.jpg",
          "capsule_616x353.jpg",
        ]
      : ["library_hero.jpg", "page_bg_generated_v6b.jpg", "header.jpg"]) {
      for (const host of [
        "cdn.cloudflare.steamstatic.com",
        "shared.fastly.steamstatic.com",
      ])
        urls.push(
          "https://" + host + "/store_item_assets/steam/apps/" + app + "/" + f,
        );
      urls.push(
        "https://cdn.cloudflare.steamstatic.com/steam/apps/" + app + "/" + f,
      );
    }
  }
  if (cover) urls.push(cover);
  return urls;
}
async function save(id: string, kind: string, urls: string[], origin: string) {
  for (const url of urls) {
    try {
      const response = await fetch(platformImage(url), {
        redirect: "error",
        signal: AbortSignal.timeout(8000),
      });
      const max = kind === "icon" ? 1500000 : 8000000;
      if (
        !response.ok ||
        !response.body ||
        Number(response.headers.get("content-length")) > max
      ) {
        await response.body?.cancel();
        continue;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      for await (const chunk of response.body) {
        size += chunk.length;
        if (size > max) throw Error("large");
        chunks.push(Buffer.from(chunk));
      }
      const image = sharp(Buffer.concat(chunks), {
        limitInputPixels: 24000000,
      });
      const meta = await image.metadata();
      if (
        !["png", "jpeg", "webp", "avif", "heif"].includes(meta.format) ||
        meta.width < 24
      )
        continue;
      const content = await image
        .resize(
          kind === "icon" ? 96 : kind === "poster" ? 480 : 1280,
          kind === "icon" ? 96 : kind === "poster" ? 720 : 720,
          { fit: "inside", withoutEnlargement: true },
        )
        .webp({ quality: 85 })
        .toBuffer();
      await db.execute(
        sql`insert into media_cache(ref,kind,origin,content) values(${id},${kind},${origin},${content}) on conflict(ref,kind) do update set origin=excluded.origin,content=excluded.content,version=gen_random_uuid()`,
      );
      return true;
    } catch {}
  }
  return false;
}
async function parallel<T>(list: T[], job: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (i < list.length) await job(list[i++]);
    }),
  );
}
async function fillIcons() {
  const key = secret("STEAM_KEY");
  const missing = await db.execute<{ id: string; external_id: string }>(
    sql`select id,external_id from games g where provider='steam' and exists(select from achievements a where a.game=g.id and a.icon is null)`,
  );
  for (const g of missing.rows) {
    try {
      const defs = await steamIcons(g.external_id, key);
      if (defs.length)
        await db.execute(
          sql`update achievements a set icon=x.icon from jsonb_to_recordset(${JSON.stringify(defs)}::jsonb) as x(code text,icon text) where a.game=${g.id} and a.code=x.code and a.icon is null`,
        );
    } catch (e) {
      if (e instanceof Error && e.message === "limit") break;
    }
    await pause(600);
  }
  const rows = await db.execute<{ id: string; icon: string }>(
    sql`select a.id,a.icon from achievements a left join media_cache c on c.ref=a.id and c.kind='icon' where a.icon is not null and c.origin is distinct from a.icon order by earned desc,unlocked desc nulls last`,
  );
  await parallel(rows.rows, async (a) => {
    try {
      await save(a.id, "icon", iconUrls(a.icon), a.icon);
    } catch {}
  });
}
export async function refreshAssets() {
  if (demo) return;
  const rows = await db.execute<{
    id: string;
    app: string;
    cover: string | null;
    kind: string;
  }>(
    sql`select g.id,coalesce(g.artwork_app::text,case when provider='steam' then external_id else '' end) as app,g.cover,k.kind from games g cross join (values ('poster'),('backdrop')) k(kind) left join media_cache c on c.ref=g.id and c.kind=k.kind where (provider in ('steam','psn') or artwork_app is not null) and c.origin is distinct from coalesce(g.artwork_app::text,case when provider='steam' then external_id else g.cover end) order by k.kind desc,g.last_played desc nulls last`,
  );
  const official = await storeImages(rows.rows.map((g) => g.app));
  await Promise.all([
    fillIcons(),
    parallel(rows.rows, async (g) => {
      await save(
        g.id,
        g.kind,
        [
          ...(official.get(g.app + g.kind) ?? []),
          ...candidates(g.app, g.cover, g.kind),
        ],
        g.app || g.cover || "",
      );
    }),
  ]);
}
