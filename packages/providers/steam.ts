import type { Provider } from "../domain/provider.ts";
import { z } from "zod";
const n = z.number().int().nonnegative();
export const owned = z
  .object({
    response: z.object({
      game_count: n,
      games: z
        .array(
          z.object({
            appid: n,
            name: z.string().optional(),
            playtime_forever: n,
            playtime_2weeks: n.optional(),
            rtime_last_played: n.optional(),
          }),
        )
        .default([]),
    }),
  })
  .transform(({ response: r }) => {
    if (r.games.length !== r.game_count) throw Error("incomplete");
    return r.games.map((g) => ({
      id: String(g.appid),
      name: g.name || "App " + g.appid,
      value: g.playtime_forever * 60,
      recent: g.playtime_2weeks == null ? null : g.playtime_2weeks * 60,
      last: g.rtime_last_played ? new Date(g.rtime_last_played * 1000) : null,
    }));
  });
export const awards = z.object({
  playerstats: z.object({
    success: z.literal(true),
    achievements: z.array(
      z.object({
        apiname: z.string(),
        name: z.string().optional(),
        achieved: z.union([z.literal(0), z.literal(1)]),
        unlocktime: n.optional(),
      }),
    ),
  }),
});
export class Throttle extends Error {
  constructor(public delay: number) {
    super("rate limited");
  }
}
export function steam(key: string, steamid: string) {
  async function get(path: string, params: Record<string, string>) {
    const url = new URL("https://api.steampowered.com/" + path + "/v1/");
    url.search = new URLSearchParams({ key, steamid, ...params }).toString();
    const r = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      redirect: "error",
    });
    if (r.status === 429) {
      const v = r.headers.get("retry-after") || "1800";
      throw new Throttle(
        Math.max(
          60000,
          Number(v) * 1000 || Date.parse(v) - Date.now() || 1800000,
        ),
      );
    }
    if (!r.ok) throw Error("Steam unavailable");
    return r.json();
  }
  const library = async () =>
    owned.parse(
      await get("IPlayerService/GetOwnedGames", {
        include_appinfo: "1",
        include_played_free_games: "1",
      }),
    );
  const achievements = async (appid: string) =>
    awards.parse(
      await get("ISteamUserStats/GetPlayerAchievements", {
        appid,
        l: "schinese",
      }),
    ).playerstats.achievements;
  const check = async () => {
    try {
      await library();
      return true;
    } catch {
      return false;
    }
  };
  const adapter: Provider<
    z.infer<typeof owned>[number],
    Awaited<ReturnType<typeof achievements>>[number]
  > = {
    capabilities: () => ["library", "playtime", "achievements"],
    checkAuth: check,
    healthCheck: check,
    syncLibrary: library,
    syncPlaytime: library,
    syncAchievements: achievements,
    normalize: (raw) => owned.parse(raw),
  };
  return { ...adapter, library, achievements };
}
