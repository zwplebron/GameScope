import * as ps from "psn-api";
import { z } from "zod";
import { setTimeout as pause } from "node:timers/promises";

export function seconds(source?: string | null) {
  if (source == null) return null;
  const m =
    /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(
      source,
    );
  if (!m || source === "P" || source.endsWith("T")) throw Error("duration");
  const n = Math.round(
    m
      .slice(1)
      .reduce((sum, v, i) => sum + Number(v || 0) * [86400, 3600, 60, 1][i], 0),
  );
  if (!Number.isSafeInteger(n) || n > 2147483647) throw Error("duration");
  return n;
}
export async function pages<T>(
  read: (
    offset: number,
  ) => Promise<{ items: T[]; totalItemCount: number; nextOffset?: number }>,
) {
  const rows: T[] = [];
  let offset = 0;
  for (let i = 0; i < 500; i++) {
    const page = await read(offset);
    if (
      !Array.isArray(page.items) ||
      !Number.isSafeInteger(page.totalItemCount) ||
      page.totalItemCount < 0
    )
      throw Error("invalid page");
    rows.push(...page.items);
    if (rows.length === page.totalItemCount) return rows;
    const next = page.nextOffset ?? offset + page.items.length;
    if (
      !page.items.length ||
      rows.length > page.totalItemCount ||
      !Number.isSafeInteger(next) ||
      next <= offset
    )
      throw Error("incomplete");
    offset = next;
  }
  throw Error("limit");
}
export const titleSchema = z.object({
  titleId: z.string().min(1),
  name: z.string().min(1),
  localizedName: z.string().nullish(),
  category: z.string().nullish(),
  concept: z.object({ id: z.union([z.number(), z.string()]) }).nullish(),
  playCount: z.number().int().nonnegative().nullish(),
  firstPlayedDateTime: z.string().nullish(),
  lastPlayedDateTime: z.string().nullish(),
  playDuration: z.string().nullish(),
  imageUrl: z.string().nullish(),
  localizedImageUrl: z.string().nullish(),
});
export type Game = z.infer<typeof titleSchema>;
export function psn(accessToken: string, delay = 380) {
  const auth = { accessToken };
  const call = async <T>(fn: () => Promise<T>) => {
    await pause(delay);
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        fn(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(Error("timeout")), 20000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  async function accountId() {
    const summary = await call(() =>
      ps.getUserTrophyProfileSummary(auth, "me"),
    );
    // IDs can exceed Number.MAX_SAFE_INTEGER. Never round or infer an ID.
    return z.string().regex(/^\d+$/).parse(summary?.accountId);
  }
  return {
    accountId,
    async identity() {
      const id = await accountId();
      const profile = await call(() =>
        ps.getProfileFromAccountId(auth, id),
      ).catch(() => null);
      const name = z.string().trim().min(1).safeParse(profile?.onlineId);
      const avatars = z
        .array(z.object({ url: z.string() }))
        .safeParse(profile?.avatars);
      return {
        id,
        name: name.success ? name.data : null,
        avatar: avatars.success ? (avatars.data.at(-1)?.url ?? null) : null,
      };
    },
    async games() {
      const rows = await pages(async (offset) => {
        const r = await call(() =>
          ps.getUserPlayedGames(auth, "me", {
            limit: 100,
            offset,
            categories: "ps4_game,ps5_native_game",
          }),
        );
        return { ...r, items: r.titles };
      });
      return [
        ...new Map(rows.map((x) => [x.titleId, titleSchema.parse(x)])).values(),
      ];
    },
    titles: () =>
      pages(async (offset) => {
        const r = await call(() =>
          ps.getUserTitles(auth, "me", { offset, limit: 100 }),
        );
        return { ...r, items: r.trophyTitles };
      }),
    async links(ids: string[]) {
      if (ids.length > 5) throw Error("batch");
      const r = await call(() =>
        ps.getUserTrophiesForSpecificTitle(auth, "me", {
          npTitleIds: ids.join(","),
        }),
      );
      if (!Array.isArray(r.titles)) throw Error("mapping");
      return r.titles;
    },
    async trophies(t: ps.TrophyTitle) {
      const set = t.npCommunicationId,
        options = { npServiceName: t.npServiceName, limit: 100 };
      const definitions = await pages(async (offset) => {
        const r = await call(() =>
          ps.getTitleTrophies(auth, set, "all", { ...options, offset }),
        );
        return { ...r, items: r.trophies };
      });
      const earned = await pages(async (offset) => {
        const r = await call(() =>
          ps.getUserTrophiesEarnedForTitle(auth, "me", set, "all", {
            ...options,
            offset,
          }),
        );
        return { ...r, items: r.trophies };
      });
      const keyed = new Map(earned.map((x) => [x.trophyId, x]));
      if (
        keyed.size !== definitions.length ||
        new Set(definitions.map((x) => x.trophyId)).size !== definitions.length
      )
        throw Error("mismatch");
      return definitions.map((x) => {
        const a = keyed.get(x.trophyId);
        if (!a || typeof a.earned !== "boolean") throw Error("unknown");
        const pct = a.trophyEarnedRate?.trim();
        return {
          code: set + ":" + x.trophyId,
          group: x.trophyGroupId || "default",
          name: x.trophyName || "隐藏奖杯",
          description: x.trophyDetail || null,
          icon: x.trophyIconUrl || null,
          grade: x.trophyType,
          earned: a.earned,
          unlocked:
            a.earned && a.earnedDateTime ? new Date(a.earnedDateTime) : null,
          rarity: pct && +pct >= 0 && +pct <= 100 ? +pct : null,
        };
      });
    },
  };
}
