import { DateTime } from "luxon";
import { zone, aggregate, type Activity } from "./stats.ts";

export const fortnight = 14 * 86400000;
type Game = {
  id: string;
  provider: string;
  observed: Date | null;
  first_played: Date | null;
  last_played: Date | null;
  lifetime: string | null;
  high: string | null;
};
type Window = { game: string; captured: Date; recent: string };

// Use a platform total only for a fully contained span. It replaces overlapping
// evidence, never produces fictional days, and never reduces a better total.
export function periodTotals(
  rows: Activity[],
  library: Game[],
  windows: Window[],
  from: number,
  to: number,
  all = false,
) {
  const stats = aggregate(rows, from, to);
  const sources: Record<string, string> = {};
  const knownZero: string[] = [];
  const byGame = new Map(windows.map((w) => [w.game, w]));
  for (const g of library) {
    const base = stats.games[g.id] ?? 0;
    let total = base;
    const snapshot = byGame.get(g.id);
    if (g.provider === "steam" && snapshot) {
      const end = +new Date(snapshot.captured),
        start = end - fortnight;
      const seconds = Number(snapshot.recent);
      if (start >= from && end <= to && seconds > 0) {
        const outside = rows.filter(
          (r) => r.game === g.id && (r.end <= start || r.start >= end),
        );
        // Do not revive a suppressed interval when a manual session spans the window boundary.
        const crossing = rows.some(
          (r) =>
            r.game === g.id &&
            r.kind !== "interval" &&
            ((r.start < start && r.end > start) ||
              (r.start < end && r.end > end)),
        );
        const candidate =
          seconds + (crossing ? 0 : (aggregate(outside, from, to).value ?? 0));
        if (candidate > total) {
          total = candidate;
          sources[g.id] = "steam14";
        }
      }
    }
    const first = g.first_played && +new Date(g.first_played);
    const last = g.last_played && +new Date(g.last_played);
    const observed = g.observed && +new Date(g.observed);
    if (
      observed &&
      g.lifetime != null &&
      Number(g.lifetime) >= Number(g.high ?? 0)
    ) {
      const seconds = Number(g.lifetime);
      const inside =
        first != null &&
        first >= from &&
        first < to &&
        last != null &&
        last >= first &&
        last < to;
      if ((all || inside) && seconds > total) {
        // Only the residual can be added: sessions and snapshots already contribute to base.
        if (g.provider === "psn" && inside && first && last) {
          const month = DateTime.fromMillis(first, { zone }).toFormat(
            "yyyy-MM",
          );
          if (
            month === DateTime.fromMillis(last, { zone }).toFormat("yyyy-MM")
          ) {
            stats.monthly[month] = (stats.monthly[month] ?? 0) + seconds - base;
            stats.hasMonthly = true;
          }
        }
        total = seconds;
        sources[g.id] = all ? "lifetime" : "firstLast";
      }
      if (
        !total &&
        (seconds === 0 ||
          (first != null && first >= to) ||
          (last != null && last < from && observed >= from))
      )
        knownZero.push(g.id);
    }
    if (total > base) {
      stats.games[g.id] = total;
      stats.uncertain += total - base;
    }
  }
  const values = Object.values(stats.games);
  stats.value = values.length
    ? values.reduce((a, b) => a + b, 0)
    : library.length && knownZero.length === library.length
      ? 0
      : null;
  return { ...stats, sources, knownZero };
}
