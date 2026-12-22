import { readFileSync } from "node:fs";
import { db } from "../../packages/db/index.ts";
import { sql } from "drizzle-orm";
import sharp from "sharp";

export async function images(d: any) {
  const ids = [
    ...new Set<string>(
      [
        ...d.top.map((x: any) => x.id),
        ...d.awards.flatMap((a: any) => [a.id, a.gameId]),
      ].filter(Boolean),
    ),
  ];
  const data: Record<string, string> = {};
  if (!ids.length) return data;
  const refs = sql.join(
    ids.map((id) => sql`${id}::uuid`),
    sql`,`,
  );
  const rows = await db.execute<{
    ref: string;
    kind: string;
    content: Buffer;
    manual: boolean;
  }>(sql`
 select ref,kind,content,false as manual from media_cache where ref in (${refs})
 union all select game as ref,kind,content,true as manual from artwork where game in (${refs}) order by manual`);
  for (const row of rows.rows) {
    const content = row.manual
      ? await sharp(row.content)
          .resize({
            width: row.kind === "poster" ? 480 : 1280,
            withoutEnlargement: true,
          })
          .webp()
          .toBuffer()
      : row.content;
    data[row.ref + row.kind] =
      "data:image/webp;base64," + content.toString("base64");
  }
  if (d.demo)
    for (const [id, app] of Object.entries<string>(d.demoCovers || {})) {
      if (!ids.includes(id) || !/^\d{5,9}$/.test(app)) continue;
      for (const kind of ["poster", "backdrop"]) {
        const filename = kind === "poster" ? "600x900" : "hero";
        try {
          data[id + kind] ??=
            "data:image/jpeg;base64," +
            readFileSync(
              "apps/web/public/art/" + app + "-library_" + filename + ".jpg",
            ).toString("base64");
        } catch {}
      }
    }
  return data;
}
