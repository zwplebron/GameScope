import { periodTotals, fortnight } from "../../packages/domain/period.ts";
import { DateTime } from "luxon";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { db, demo } from "../../packages/db/index.ts";
import { range, zone, type Activity } from "../../packages/domain/stats.ts";
export async function dashboard(q: Record<string, string>, detail = false) {
  const rolling = !q.from && q.period === "rolling14";
  let { from, to } = range(rolling ? { period: "14" } : q);
  if (rolling) {
    // Anchor the common window to a fresh Steam sync, even when filtering platforms.
    const latest = (
      await db.execute<{ at: Date | null }>(
        sql`select max(observed) as at from games where provider='steam'`,
      )
    ).rows[0]?.at;
    if (latest && +new Date(latest) <= to && +new Date(latest) >= to - 86400000)
      to = +new Date(latest);
    from = to - fortnight;
  }
  if (from >= to) throw Error();
  const rows = (
    await db.execute<{
      started: Date;
      ended: Date;
      game: string;
      seconds: number;
      kind: string;
      source: string;
    }>(sql`select game,started,ended,seconds,kind,source from activities`)
  ).rows.map((r) => ({
    ...r,
    start: new Date(r.started).getTime(),
    end: new Date(r.ended).getTime(),
  })) as Activity[];

  const games = (
    await db.execute<{
      id: string;
      provider: string;
      name: string;
      work_id: string | null;
      lifetime: string | null;
      high: string | null;
      observed: Date | null;
      first_played: Date | null;
      last_played: Date | null;
    }>(
      sql`select g.*,(select json_object_agg(kind,version) from media_cache where ref=g.id and origin=coalesce(g.artwork_app::text,case when g.provider='steam' then g.external_id else g.cover end)) cached,(select json_object_agg(kind,version) from artwork where game=g.id) as art,exists(select from snapshots s where s.game=g.id and review) as review from games g`,
    )
  ).rows;
  const scoped = q.provider
    ? games.filter((g) => g.provider === q.provider)
    : games;
  const ids = new Set(scoped.map((g) => g.id));
  const selected = rows.filter((r) => ids.has(r.game));
  // The earliest complete window can backfill pre-sync play. Later increments
  // are already recorded as intervals. Never sum overlapping rolling snapshots.
  const windows =
    to - from >= fortnight && scoped.some((g) => g.provider === "steam")
      ? (
          await db.execute<{
            game: string;
            captured: Date;
            recent: string;
          }>(sql`
        select distinct on (game) game,captured,recent from snapshots
        where captured>=${new Date(from + fortnight)} and captured<=${new Date(to)}
          and recent>0 and recent<=lifetime and review is not true
        order by game,captured asc`)
        ).rows
      : [];
  const stats = periodTotals(
    selected,
    scoped,
    windows,
    from,
    to,
    !q.from && q.period === "all",
  );
  const awards = (
    await db.execute(
      sql`select a.*,c.version cached from achievements a left join media_cache c on c.ref=a.id and c.kind='icon' order by a.unlocked desc nulls last`,
    )
  ).rows.filter((a) => ids.has(String(a.game)));
  const summary = new Map<
    string,
    { awardCount: number; earnedCount: number; platinum: boolean }
  >();
  for (const a of awards) {
    const id = String(a.game),
      s = summary.get(id) ?? { awardCount: 0, earnedCount: 0, platinum: false };
    s.awardCount++;
    if (a.earned) {
      s.earnedCount++;
      if (a.grade === "platinum") s.platinum = true;
    }
    summary.set(id, s);
  }
  for (const g of scoped) {
    const count = summary.get(g.id);
    if (count)
      Object.assign(g, count, {
        perfect: count.earnedCount === count.awardCount,
      });
  }
  const platforms: Record<string, number> = {};
  for (const g of games)
    if (g.id in stats.games)
      platforms[g.provider] = (platforms[g.provider] || 0) + stats.games[g.id];
  if (!q.provider || q.provider === "nintendo") platforms.nintendo ??= 0;
  const grouped: Record<string, number> = {};
  const unit = z
    .enum(["day", "week", "month", "year", "platform", "game"])
    .parse(q.groupBy || "day");
  if (unit === "game" || unit === "platform")
    Object.assign(grouped, unit === "game" ? stats.games : platforms);
  else if (unit === "month" || unit === "year") {
    for (const [month, seconds] of Object.entries(stats.monthly)) {
      const key =
        unit === "month" ? month + "-01" : month.slice(0, 4) + "-01-01";
      grouped[key] = (grouped[key] ?? 0) + seconds;
    }
  } else
    for (const [k, v] of Object.entries(stats.daily)) {
      const label = DateTime.fromISO(k, { zone }).startOf(unit).toISODate()!;
      grouped[label] = (grouped[label] || 0) + v;
    }
  const last: Record<string, number> = {};
  for (const r of selected)
    if (
      (r.kind === "session" || r.kind === "day") &&
      r.end > from &&
      r.start < to
    )
      last[r.game] = Math.max(last[r.game] || 0, Math.min(to, r.end));
  const works = new Map<
    string,
    { id: string; name: string; value: number; versions: number }
  >();
  for (const g of [...scoped].sort((a, b) =>
    a.name.localeCompare(b.name, "zh"),
  )) {
    if (!(g.id in stats.games)) continue;
    const k = g.work_id || g.id,
      w = works.get(k) || { id: g.id, name: g.name, value: 0, versions: 0 };
    w.value += stats.games[g.id];
    w.versions++;
    works.set(k, w);
  }
  const ranking = [...works.values()].sort((a, b) => b.value - a.value);
  const gameMonths: Record<string, Record<string, number>> = {};
  const gameDays: typeof gameMonths = {};
  if (detail)
    for (const item of ranking.slice(0, 5)) {
      const work = scoped.find((g) => g.id === item.id)!.work_id;
      const versions = scoped.filter((g) =>
        work ? g.work_id === work : g.id === item.id,
      );
      const keys = new Set(versions.map((g) => g.id));
      const series = periodTotals(
        selected.filter((r) => keys.has(r.game)),
        versions,
        windows.filter((r) => keys.has(r.game)),
        from,
        to,
        !q.from && q.period === "all",
      );
      gameMonths[item.id] = series.monthly;
      gameDays[item.id] = series.daily;
    }
  return {
    ...(detail ? { gameMonths, gameDays } : {}),
    ...stats,
    ranking,
    last,
    grouped,
    demo,
    zone,
    platforms,
    library: scoped,
    awards,
    unlocks: awards.filter(
      (a) =>
        a.earned &&
        a.unlocked &&
        Date.parse(String(a.unlocked)) >= from &&
        Date.parse(String(a.unlocked)) < to,
    ),
    first: selected.length
      ? selected.reduce((a, b) => Math.min(a, b.start), Infinity)
      : null,
  };
}
