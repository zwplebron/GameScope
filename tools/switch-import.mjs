import { DateTime } from "luxon";
const zone = "Asia/Shanghai";
export function foreground(lines, pkg, deviceZone) {
  if (!/^com\.xih\.fysg(?:\.pad)?$/.test(pkg)) throw Error("包名未确认");
  const events = new Map();
  for (const l of lines.split("\n")) {
    const t = l.match(/time="?([0-9-]+ [0-9:]+(?:\.\d+)?)/)?.[1],
      type = l.match(/type=(\w+)/)?.[1];
    if (!t || !type) continue;
    const system = [
      "SCREEN_NON_INTERACTIVE",
      "KEYGUARD_SHOWN",
      "DEVICE_SHUTDOWN",
      "DEVICE_STARTUP",
    ].includes(type);
    if (!system && l.match(/package=([^\s]+)/)?.[1] !== pkg) continue;
    const at = DateTime.fromSQL(t, { zone: deviceZone }).toMillis();
    if (!Number.isFinite(at)) throw Error("设备时间无法解析");
    events.set(at + "-" + type, { at, type, system });
  }
  let start;
  const rows = [];
  for (const { at, type, system } of [...events.values()].sort(
    (a, b) => a.at - b.at,
  )) {
    if (["ACTIVITY_RESUMED", "MOVE_TO_FOREGROUND"].includes(type)) {
      start = at;
      continue;
    }
    if (
      system ||
      ["ACTIVITY_PAUSED", "MOVE_TO_BACKGROUND", "ACTIVITY_STOPPED"].includes(
        type,
      )
    ) {
      if (start != null && type !== "DEVICE_STARTUP" && at <= Date.now()) {
        const seconds = Math.floor(at / 1000) - Math.floor(start / 1000);
        if (seconds > 0 && seconds <= 86400)
          rows.push([
            "android",
            pkg,
            "封叶三国",
            "",
            new Date(Math.floor(start / 1000) * 1000).toISOString(),
            new Date(Math.floor(at / 1000) * 1000).toISOString(),
            seconds,
            "session",
            "android-usage",
            "",
          ]);
      }
      start = undefined;
    }
  }
  return rows;
}
export function daily(items, id) {
  if (!id) throw Error("请选择玩家");
  const rows = new Map();
  for (const d of items) {
    const date = DateTime.fromISO(d.date, { zone });
    if (
      !date.isValid ||
      date.plus({ days: 1 }).toMillis() > Date.now() ||
      d.result === "CALCULATING" ||
      d.timeZoneUtcOffsetSeconds !== date.offset * 60
    )
      continue;
    const player = d.devicePlayers?.find((p) => p.playerId === id);
    for (const a of player?.playedApps ?? []) {
      const name = d.playedApps?.find(
        (g) => g.applicationId === a.applicationId,
      )?.title;
      if (
        !name ||
        !a.applicationId ||
        !Number.isInteger(a.playingTime) ||
        a.playingTime <= 0 ||
        a.playingTime > 86400
      )
        continue;
      rows.set(d.date + "/" + a.applicationId, [
        "nintendo",
        a.applicationId,
        name,
        d.date,
        "",
        "",
        a.playingTime,
        "day",
        "ns-parental",
        "",
      ]);
    }
  }
  return [...rows.values()];
}
export function csv(rows) {
  return [
    "provider,external_game_id,name,date,start,end,duration_seconds,granularity,source,notes",
    ...rows.map((row) =>
      row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","),
    ),
  ].join("\n");
}

export function normalizeDays(days) {
  return days.map((d) => {
    const titles = new Map();
    function app(game) {
      const applicationId = game.applicationId ?? game.meta?.applicationId;
      const title = game.title ?? game.meta?.title;
      if (applicationId && title) titles.set(applicationId, title);
      return { applicationId, playingTime: game.playingTime };
    }
    (d.playedGames ?? []).forEach(app);
    const devicePlayers = (d.players ?? []).map((p) => ({
      playerId: p.profile?.playerId,
      nickname: p.profile?.nickname,
      playedApps: (p.playedGames ?? []).map(app),
    }));
    return {
      ...d,
      timeZoneUtcOffsetSeconds:
        d.timeZoneUtcOffsetSeconds ??
        (d.timeZone && d.timeZone !== "Asia/Shanghai" ? null : 28800),
      devicePlayers,
      playedApps: [...titles].map(([applicationId, title]) => ({
        applicationId,
        title,
      })),
    };
  });
}

export function combinedForeground(events, packages, zone) {
  const rows = packages
    .flatMap((pkg) => foreground(events, pkg, zone))
    .sort((a, b) => a[4].localeCompare(b[4]));
  const result = [];
  for (const row of rows) {
    const prev = result.at(-1);
    if (prev && row[4] < prev[5]) {
      if (row[5] <= prev[5]) continue;
      row[4] = prev[5];
      row[6] = (Date.parse(row[5]) - Date.parse(row[4])) / 1000;
    }
    row[9] = row[1];
    row[1] = "com.xih.fysg";
    result.push(row);
  }
  return result;
}
