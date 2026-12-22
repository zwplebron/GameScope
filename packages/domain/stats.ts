import { DateTime } from "luxon";
import { z } from "zod";
export const zone = process.env.APP_TZ || "Asia/Shanghai";
export const day = (s: string) => DateTime.fromISO(s, { zone });
export function range(
  q: Record<string, string>,
  now = DateTime.now().setZone(zone),
) {
  const d = now.startOf("day"),
    w = d.startOf("week"),
    m = d.startOf("month"),
    y = d.startOf("year");
  const periods: Record<string, DateTime[]> = {
    week: [w],
    lastWeek: [w.minus({ weeks: 1 }), w],
    month: [m],
    lastMonth: [m.minus({ months: 1 }), m],
    year: [y],
    lastYear: [y.minus({ years: 1 }), y],
    all: [day("1970-01-01")],
    custom: [day(q.from || ""), day(q.to || "")],
  };
  for (const n of [7, 14, 30]) periods[n] = [d.minus({ days: n - 1 })];
  const [a, b = now] = periods[q.from ? "custom" : q.period || "week"] || [];
  if (!a?.isValid || !b.isValid || a >= b) throw Error("range");
  return { from: a.toMillis(), to: Math.min(+b, +now) };
}
export type Activity = {
  game: string;
  start: number;
  end: number;
  seconds: number;
  kind: string;
  source: string;
};
export function aggregate(rows: Activity[], from: number, to: number) {
  const monthly: Record<string, number> = {},
    daily: Record<string, number> = {},
    games: Record<string, number> = {};
  let unknown = 0,
    estimated = 0,
    uncertain = 0,
    suppressed = 0;
  // A spread of a verified counter includes all earlier sessions. Keep the
  // original sessions for audit, and retain the tail of a crossing session.
  const cutoffs = new Map<string, number>();
  for (const r of rows)
    if (r.kind === "day" && r.source === "pad-baseline")
      cutoffs.set(r.game, Math.max(cutoffs.get(r.game) ?? 0, r.end));
  if (cutoffs.size)
    rows = rows.flatMap((r) => {
      const at = cutoffs.get(r.game);
      if (!at || r.kind !== "session" || r.start >= at) return [r];
      return r.end <= at
        ? []
        : [{ ...r, start: at, seconds: (r.end - at) / 1000 }];
    });
  const usable = rows.filter((r) => r.end > from && r.start < to);
  for (const r of usable) {
    const overlap = (x: Activity) =>
      x.game === r.game && x.start < r.end && x.end > r.start;
    if (
      (r.kind === "interval" &&
        rows.some((x) => x.kind !== "interval" && overlap(x))) ||
      (r.kind === "session" && rows.some((x) => x.kind === "day" && overlap(x)))
    ) {
      suppressed++;
      continue;
    }
    let amount = 0;
    if (r.kind === "session") {
      let t = Math.max(from, r.start);
      while (t < Math.min(to, r.end)) {
        const date = DateTime.fromMillis(t, { zone }),
          next = Math.min(to, r.end, +date.plus({ days: 1 }).startOf("day"));
        const k = date.toISODate()!,
          n = (next - t) / 1000;
        daily[k] = (daily[k] ?? 0) + n;
        amount += n;
        t = next;
      }
    } else {
      if (r.start < from || r.end > to) {
        unknown++;
        continue;
      }
      amount = r.seconds;
      const k = DateTime.fromMillis(r.start, { zone }).toISODate()!;
      if (
        r.kind === "month" ||
        (r.kind === "interval" &&
          r.source === "psn" &&
          k !== DateTime.fromMillis(r.end - 1, { zone }).toISODate() &&
          k.slice(0, 7) ===
            DateTime.fromMillis(r.end - 1, { zone }).toFormat("yyyy-MM"))
      ) {
        const month = k.slice(0, 7);
        monthly[month] = (monthly[month] ?? 0) + amount;
      }
      if (r.kind === "interval") estimated += amount;
      if (
        r.kind !== "month" &&
        k === DateTime.fromMillis(r.end - 1, { zone }).toISODate()
      )
        daily[k] = (daily[k] ?? 0) + amount;
      else uncertain += amount;
    }
    games[r.game] = (games[r.game] ?? 0) + amount;
  }
  const hasMonthly = Object.keys(monthly).length > 0;
  for (const [date, seconds] of Object.entries(daily)) {
    const month = date.slice(0, 7);
    monthly[month] = (monthly[month] ?? 0) + seconds;
  }
  return {
    monthly,
    hasMonthly,
    value: Object.keys(games).length
      ? Object.values(games).reduce((a, b) => a + b)
      : null,
    games,
    daily,
    estimated,
    uncertain,
    suppressed,
    unknown_intervals: unknown,
    quality: "partial",
    coverage: { from, to },
  };
}
export const provider = z.enum([
  "steam",
  "psn",
  "nintendo",
  "android",
  "epic",
  "xbox",
]);
export const manual = z
  .object({
    provider,
    external_game_id: z.string().trim().min(1).max(100),
    name: z.string().trim().min(1).max(200),
    granularity: z.enum(["day", "session"]),
    duration_seconds: z.coerce.number().int().positive(),
    source: z.string().max(80).default("manual"),
    notes: z.string().max(500).default(""),
    date: z.string().optional(),
    start: z.string().optional(),
    end: z.string().optional(),
  })
  .transform((r) => {
    const session = r.granularity === "session";
    if (
      session
        ? ![r.start, r.end].every((v) => v && /T.*(Z|[+-]\d\d:\d\d)$/.test(v))
        : !/^\d{4}-\d\d-\d\d$/.test(r.date || "")
    )
      throw Error("date");
    const a = day((session ? r.start : r.date)!),
      b = session ? day(r.end!) : a.plus({ days: 1 });
    if (
      !a.isValid ||
      !b.isValid ||
      +b > Date.now() ||
      a.millisecond ||
      b.millisecond ||
      r.duration_seconds > (+b - +a) / 1000 ||
      (session && r.duration_seconds !== (+b - +a) / 1000)
    )
      throw Error("duration");
    return { ...r, start: +a, end: +b };
  });
