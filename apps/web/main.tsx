import { Medals, Honors, AwardWall } from "./awards";
import { lifetimeStats } from "./lifetime";
import { Reports, PSN, Works } from "./phase-two";
import {
  Scene,
  Picture,
  Settings,
  Editor,
  Badge,
  decorate,
  useSetting,
  platforms,
  url,
} from "./gallery";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import * as ec from "echarts/core";
import { BarChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import "./style.css";
ec.use([BarChart, GridComponent, TooltipComponent, CanvasRenderer]);
async function api(path: string, body?: unknown) {
  const r = await fetch(
    "/api/v1/" + path,
    body
      ? {
          method: "POST",
          headers: { "content-type": "application/json", "x-gamescope": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const data = await r.json();
  if (!r.ok) throw Error(data.error || "服务不可用");
  return data;
}
function PadPair() {
  const [msg, set] = useState("");
  return (
    <section>
      <h3>安卓 Switch · 封叶三国手柄版</h3>
      <p>在采集端输入一次性配对码，5 分钟内有效。配对成功后替换原设备。</p>
      <button
        onClick={async () => {
          try {
            set((await api("devices/code", {})).code);
          } catch {
            set("生成失败");
          }
        }}
      >
        生成配对码
      </button>{" "}
      <button
        onClick={async () => {
          if (confirm("撤销手柄版设备授权？"))
            try {
              await api("devices/revoke", {});
              set("已撤销");
            } catch {
              set("撤销失败");
            }
        }}
      >
        撤销授权
      </button>
      <p>{msg}</p>
    </section>
  );
}
const duration = (s: any) =>
  s == null
    ? "—"
    : s < 60
      ? s + " 秒"
      : Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
const periods = {
  week: "本周",
  7: "近 7 日",
  rolling14: "近 14 日",
  14: "近 14 个自然日",
  lastWeek: "上周",
  month: "本月",
  30: "近 30 日",
  lastMonth: "上月",
  year: "本年",
  lastYear: "去年",
  all: "全部历史",
  custom: "自定义",
};
const colors = [
  "#bbfb74",
  "#a599ff",
  "#6bd8fc",
  "#ffa76f",
  "#fc83a0",
  "#f2e27d",
];
function Chart({ data }: { data: Record<string, number> }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const chart = ec.init(el.current!);
    const keys = Object.keys(data).sort();
    chart.setOption({
      grid: { left: 40, right: 12, top: 15, bottom: 28 },
      tooltip: { trigger: "axis", valueFormatter: (v: number) => duration(v) },
      xAxis: {
        type: "category",
        data: keys,
        axisLabel: {
          color: "#9097aa",
          formatter: (s: string) =>
            s.length === 7 ? s.slice(2).replace("-", "/") : s.slice(5),
        },
      },
      yAxis: {
        type: "value",
        axisLabel: {
          color: "#9097aa",
          formatter: (s: number) => +(s / 3600).toFixed(1) + "h",
        },
        splitLine: { lineStyle: { color: "#8993ae22" } },
      },
      series: [
        {
          type: "bar",
          barMaxWidth: 30,
          itemStyle: { color: colors[0], borderRadius: [6, 6, 0, 0] },
          data: keys.map((k) => data[k]),
        },
      ],
    });
    const obs = new ResizeObserver(() => chart.resize());
    obs.observe(el.current!);
    return () => {
      obs.disconnect();
      chart.dispose();
    };
  }, [data]);
  return <div ref={el} style={{ height: 220 }} />;
}
function Admin() {
  const [login, setLogin] = useState(""),
    [error, setError] = useState(""),
    [saving, save] = useState(false);
  useEffect(() => {
    api("admin")
      .then((x) => setLogin(x.login))
      .catch(() => setError("请重新登录"));
  }, []);
  return (
    <section>
      <h3>管理员账号与密码</h3>
      <p>
        修改后所有设备将退出登录。请妥善保存新凭据，初始密码文件不会同步更新。
      </p>
      <form
        className="studio admin"
        onSubmit={async (e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          if (data.get("password") !== data.get("repeat"))
            return setError("两次新密码不一致");
          save(true);
          try {
            await api("admin", {
              login,
              current: data.get("current"),
              password: data.get("password"),
            });
            sessionStorage.setItem("newLogin", login);
            location.reload();
          } catch (e: any) {
            setError(e.message);
            save(false);
          }
        }}
      >
        <label>
          管理员账号
          <input
            name="login"
            required
            maxLength={64}
            autoComplete="username"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
          />
        </label>
        <p>支持中文、字母、数字和 . _ @ -</p>
        <label>
          当前密码
          <input
            name="current"
            required
            type="password"
            autoComplete="current-password"
            maxLength={256}
          />
        </label>
        <label>
          新密码
          <input
            name="password"
            type="password"
            minLength={12}
            maxLength={256}
            autoComplete="new-password"
            placeholder="至少 12 个字符，仅改账号时留空"
          />
        </label>
        <label>
          确认新密码
          <input
            name="repeat"
            type="password"
            autoComplete="new-password"
            maxLength={256}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={saving} className="active">
          保存并重新登录
        </button>
      </form>
    </section>
  );
}
function App() {
  const [tab, tabTo] = useState("外观与账号");
  const [d, set] = useState<any>(),
    [page, go] = useState("总览"),
    [msg, say] = useState(""),
    [id, select] = useState(""),
    [logs, log] = useState<any[]>([]),
    [runs, run] = useState<any[]>([]),
    [batch, stage] = useState<any>(),
    [filter, filterBy] = useState("");
  const [profiles, updateProfiles] = useState<any[]>([]);
  const [mode, setMode] = useSetting("mode", "rotate"),
    [delay, setDelay] = useSetting("delay", "30"),
    [fixed, setFixed] = useSetting("fixed", "");
  const [theme, setTheme] = useSetting("theme", "dark");
  useEffect(() => {
    document.body.classList.toggle("light", theme === "light");
  }, [theme]);
  useEffect(() => {
    if (!profiles.some((x) => x.pending)) return;
    const timer = setTimeout(() => act(load), 3500);
    return () => clearTimeout(timer);
  }, [profiles]);
  const [overview, setOverview] = useState({
    scope: "",
    period: "rolling14",
    dates: ["", ""],
  });
  const [report, setReport] = useState(overview);
  const { scope, period, dates } = page === "报告中心" ? report : overview;
  const updateFilters = page === "报告中心" ? setReport : setOverview;
  const query =
    (period === "custom"
      ? "from=" + dates[0] + "&to=" + dates[1]
      : "period=" + period) + (scope ? "&provider=" + scope : "");
  const seq = useRef(0);
  async function load() {
    const version = ++seq.current;
    const [dashboard, sync, accounts] = await Promise.all([
      api("dashboard?" + query),
      api("sync-runs"),
      api("profiles"),
    ]);
    if (seq.current === version) {
      set({ ...decorate(dashboard), period, query });
      updateProfiles(accounts);
      run(sync);
    }
  }
  async function act(fn: () => Promise<void>) {
    say("");
    try {
      await fn();
    } catch (e: any) {
      say(e.message);
      if (e.message === "请登录") set(null);
    }
  }
  useEffect(() => {
    seq.current++;
    if (period !== "custom" || dates.every(Boolean)) void act(load);
    else say("请选取起止日期，当前仍显示上次查询范围");
  }, [query]);
  useEffect(() => {
    if (runs.some((r) => r.status === "queued")) {
      const t = setTimeout(() => act(load), 4000);
      return () => clearTimeout(t);
    }
  }, [runs]);
  const brand = (
    <b className="flex items-center gap-3 text-xl">
      <img width="34" src="/logo.svg" />
      GameScope
    </b>
  );
  if (!d)
    return (
      <form
        className="login"
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget);
          act(async () => {
            await api("login", {
              login: form.get("login"),
              password: form.get("password"),
            });
            sessionStorage.removeItem("newLogin");
            await load();
          });
        }}
      >
        {brand}
        <h1>个人游戏中心</h1>
        {sessionStorage.getItem("newLogin") && (
          <p>管理员信息已更新，请重新登录。</p>
        )}
        <input
          required
          name="login"
          placeholder="管理员账号"
          defaultValue={sessionStorage.getItem("newLogin") || "admin"}
          autoComplete="username"
          maxLength={64}
        />
        <input
          required
          type="password"
          name="password"
          placeholder="管理员密码"
          autoComplete="current-password"
        />
        <button className="active">登录</button>
        <p>{msg}</p>
      </form>
    );
  const status: Record<string, string> = {
    queued: "排队中",
    failed: "失败",
    success: "成功",
    partial: "部分成功",
  };
  const fmt = (t: any) =>
    t ? new Date(t).toLocaleString("zh-CN", { timeZone: d.zone }) : "—";
  const cumulative = lifetimeStats(d.library);
  const hasLifetime = cumulative.value != null;
  const periodName = periods[d.period as keyof typeof periods];
  const zeros = new Set(d.knownZero);
  const gameTime = (id: string) => d.games[id] ?? (zeros.has(id) ? 0 : null);
  const timeLabel = (game: any) =>
    periodName +
    " · " +
    (gameTime(game.id) == null ? "暂无记录" : duration(gameTime(game.id)));
  const inPeriod = (ms: number) => ms >= d.coverage.from && ms < d.coverage.to;
  const latest = (g: any) =>
    Math.max(
      inPeriod(+new Date(g.last_played)) ? +new Date(g.last_played) : 0,
      d.last[g.id] || 0,
    );
  const list = d.library
    .filter((g: any) => !filter || g.provider === filter)
    .sort(
      (a: any, b: any) =>
        (d.games[b.id] ?? -1) - (d.games[a.id] ?? -1) ||
        (b.lifetime ?? -1) - (a.lifetime ?? -1),
    );
  const current = d.library.find((g: any) => id === g.id);
  const recent = d.library
    .filter((g: any) => latest(g) > 0)
    .sort((a: any, b: any) => latest(b) - latest(a));
  // Keep historical discovery separate from period totals and rankings.
  const historical = d.library
    .filter((g: any) => +new Date(g.last_played) > 0)
    .sort(
      (a: any, b: any) => +new Date(b.last_played) - +new Date(a.last_played),
    );
  const preview = recent.length
    ? recent
    : historical.length
      ? historical
      : [...d.library].sort(
          (a: any, b: any) =>
            (d.games[b.id] ?? -1) - (d.games[a.id] ?? -1) ||
            (b.lifetime ?? -1) - (a.lifetime ?? -1),
        );
  const previewTitle = recent.length
    ? "最近游玩 · " + periodName
    : historical.length
      ? "最近游玩 · 全部时间"
      : "游戏库精选";
  const playable = d.library
    .filter(
      (g: any) =>
        g.last_played || g.lifetime > 0 || d.last[g.id] || g.id in d.games,
    )
    .sort((a: any, b: any) => a.name.localeCompare(b.name));
  const openGame = (g: any) =>
    act(async () => {
      log(await api("games/" + g.id + "/activity"));
      select(g.id);
      go("游戏库");
      window.scrollTo(0, 0);
    });
  const focus = preview.find((g: any) => url(g, "backdrop")) ?? preview[0];
  const badge = (p: string) => (
    <Badge p={p} profiles={profiles} demo={d.demo} />
  );
  const titleAwards = d.awards.filter((a: any) => a.game === id);
  const save = (path: string, body: () => Promise<unknown>) =>
    act(async () => {
      await api(path, await body());
      await load();
      say("已保存");
    });
  const cards = (games: any[]) =>
    games.map((g, i) => (
      <button className="row" key={g.id} onClick={() => openGame(g)}>
        <Picture g={g} />
        <span>
          {g.name} <Honors g={g} />
          <small>
            {g.versions > 1 ? g.versions + " 个版本" : platforms[g.provider]}
          </small>
        </span>
        <strong>{g.total != null ? duration(g.total) : timeLabel(g)}</strong>
      </button>
    ));
  const filters = (
    <div className="flex gap-2 flex-wrap">
      <select
        aria-label="统计平台"
        value={scope}
        onChange={(e) => {
          updateFilters({ scope: e.target.value, period, dates });
          select("");
          filterBy("");
        }}
      >
        <option value="">全部平台</option>
        {Object.keys(platforms).map((p) => (
          <option key={p} value={p}>
            {platforms[p]}
          </option>
        ))}
      </select>
      <select
        aria-label="统计周期"
        value={period}
        onChange={(e) =>
          updateFilters({ scope, period: e.target.value, dates })
        }
      >
        {Object.entries(periods).map(([k, v]) => (
          <option key={k} value={k}>
            {v}
          </option>
        ))}
      </select>
      {period === "custom" &&
        ["开始", "截止（不含）"].map((x, i) => (
          <label key={x}>
            {x}
            <input
              type="date"
              value={dates[i]}
              onChange={(e) =>
                updateFilters({
                  scope,
                  period,
                  dates: dates.map((v, j) => (i === j ? e.target.value : v)),
                })
              }
            />
          </label>
        ))}
    </div>
  );
  const medals = (rows: any[]) => (
    <Medals rows={rows} library={d.library} {...{ openGame, fmt }} />
  );
  return (
    <main>
      <Scene
        games={playable}
        current={current}
        mode={mode}
        delay={delay}
        fixed={fixed}
      />
      <header>
        {brand}
        <nav>
          {["总览", "游戏库", "成就", "报告中心"].map((p) => (
            <button
              key={p}
              className={page === p ? "active" : ""}
              onClick={() => {
                if (p === "报告中心" && p !== page) setReport(overview);
                go(p);
                say("");
                select("");
                filterBy("");
              }}
            >
              {p}
            </button>
          ))}
        </nav>
        <button
          aria-label="设置"
          title="设置"
          className={"gear " + (page === "设置" ? "active" : "")}
          onClick={() => {
            go("设置");
            tabTo("外观与账号");
            select("");
            say("");
          }}
        >
          <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          >
            <path d="M10 2h4l.7 2.5 2 .9 2.4-1.1 2.6 3.8-1.8 2 .2 2.6 1.8 1.8-2.4 4-2.6-.7-2 1.2-.7 3H10l-.9-2.9-2-1.1-2.6.6-2.4-4.1 1.9-2v-2.2l-1.8-2 2.5-4 2.6 1 2-.9Z" />
            <circle cx="12" cy="12" r="3.4" />
          </svg>
        </button>
        <button onClick={() => setTheme(theme === "light" ? "dark" : "light")}>
          ◐ 主题
        </button>
        <button
          onClick={() =>
            act(async () => {
              await api("logout", {});
              location.reload();
            })
          }
        >
          退出
        </button>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1>
          {current ? "游戏详情" : page} {d.demo && <em>演示数据</em>}
        </h1>
        {page !== "设置" && page !== "报告中心" && filters}
      </div>
      {page !== "设置" && (
        <details className="info">
          <summary>
            统计覆盖与同步状态 · {d.zone}　{status[runs[0]?.status]}
          </summary>
          <p>
            {d.zone} · {fmt(d.coverage.from)} 至 {fmt(d.coverage.to)} · 最早活动{" "}
            {fmt(d.first)} · 最近同步 {fmt(runs[0]?.created)}{" "}
            {status[runs[0]?.status]}
          </p>
          <p>
            部分覆盖 · 缺失显示 — · 估算 {duration(d.estimated)}（跨日未分配{" "}
            {duration(d.uncertain)}）· 边界未计 {d.unknown_intervals} 条 ·
            重叠跳过 {d.suppressed} 条
          </p>
        </details>
      )}
      {page === "报告中心" && (
        <Reports {...{ api, d, query, act, duration, filters }} />
      )}
      {page === "设置" && (
        <div className="choices prefs">
          {["外观与账号", "同步与导入", "管理员"].map((t) => (
            <button
              key={t}
              className={t === tab ? "active" : ""}
              onClick={() => {
                tabTo(t);
                say("");
              }}
            >
              {t}
            </button>
          ))}
        </div>
      )}
      {page === "设置" && tab === "管理员" && <Admin />}
      {page === "设置" && tab === "外观与账号" && (
        <PSN api={api} demo={d.demo} act={act} reload={load} runs={runs} />
      )}
      {page === "设置" && tab === "外观与账号" && (
        <Settings
          {...{
            profiles,
            demo: d.demo,
            mode,
            setMode,
            delay,
            setDelay,
            fixed,
            setFixed,
            games: playable,
            save: (body: any) => save("profiles", body),
          }}
        />
      )}
      {msg && <aside>{msg}</aside>}
      {page === "总览" && (
        <>
          {focus && (
            <button className="spot" onClick={() => openGame(focus)}>
              <Picture
                g={focus}
                kind={url(focus, "backdrop") ? "backdrop" : "poster"}
                cls="wide"
              />
              <div>
                <small>
                  {previewTitle}　 /　 {platforms[focus.provider]}
                </small>
                <h2>{focus.name}</h2>
                <Honors g={focus} />
                <span>
                  {timeLabel(focus)}
                  {!recent.length &&
                    focus.lifetime != null &&
                    d.period !== "all" && (
                      <>　·　累计 {duration(focus.lifetime)}</>
                    )}
                  　 ·　 查看详情　↗
                </span>
              </div>
            </button>
          )}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 my-6">
            {[
              [
                periodName + " · 已记录时长",
                d.value == null ? "暂无记录" : duration(d.value),
              ],
              ["游玩作品", d.ranking.length || (d.value === 0 ? 0 : "—")],
              ["已知活跃日", Object.keys(d.daily).length || "—"],
              ["新增成就", d.unlocks.length || "—"],
            ].map(([label, value], i) => (
              <section key={label} className={i === 0 ? "hero" : ""}>
                {label}
                <h2>{value}</h2>
              </section>
            ))}
          </div>
          {preview.length > 0 && (
            <section className="overview-games mb-6">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3>{previewTitle}</h3>
                <button
                  onClick={() => {
                    filterBy("");
                    select("");
                    go("游戏库");
                    window.scrollTo(0, 0);
                  }}
                >
                  查看游戏库 ↗
                </button>
              </div>
              {!recent.length && (
                <p>
                  所选时段没有可定位到日期的游玩记录。下方展示
                  {historical.length ? "历史最近游玩" : "库中游戏"}
                  。排行仍按所选时段计算。
                </p>
              )}
              <div className="wall">
                {preview.slice(0, 6).map((g: any) => (
                  <button key={g.id} onClick={() => openGame(g)}>
                    <Picture g={g} />
                    <b title={g.name}>{g.name}</b>
                    <Honors g={g} />
                    <small>
                      {platforms[g.provider]}
                      {!recent.length &&
                        g.last_played &&
                        " · " +
                          new Date(g.last_played).toLocaleDateString("zh-CN", {
                            timeZone: d.zone,
                          })}
                    </small>
                    <small>{timeLabel(g)}</small>
                    {!recent.length &&
                      g.lifetime != null &&
                      d.period !== "all" && (
                        <small>累计 {duration(g.lifetime)}</small>
                      )}
                  </button>
                ))}
              </div>
            </section>
          )}
          <div className="mb-4">
            <p>
              {fmt(d.coverage.from)} 至 {fmt(d.coverage.to)} · {d.zone} ·
              部分覆盖
            </p>
            {d.period === "rolling14" && (
              <p>
                滚动 14 天，按最近 24 小时内的 Steam
                同步时间截止。若无近期同步则截至当前时间。
              </p>
            )}
            {hasLifetime && (
              <p>
                平台累计 {duration(cumulative.value)} · 累计玩过{" "}
                {cumulative.ranking.length}{" "}
                款。无法确定日期的历史时长不计入所选周期。
              </p>
            )}
            {Object.values(d.sources).includes("steam14") && (
              <p>
                包含 Steam
                报告的完整两周时长，与同步新增时长重叠的部分只计算一次。
              </p>
            )}
            {Object.values(d.sources).includes("firstLast") && (
              <p>
                首次和最近游玩都在所选周期内的游戏，按平台记录的总时长计算。
              </p>
            )}
          </div>
          <div className="grid md:grid-cols-[1.6fr_1fr] gap-4">
            <section>
              {d.hasMonthly && (
                <>
                  <h3>每月游玩 · 可归入月份的时长</h3>
                  <Chart data={d.monthly} />
                </>
              )}
              {(!d.hasMonthly || Object.keys(d.daily).length > 0) && (
                <h3>每日游玩 · 仅有记录的日期</h3>
              )}
              {Object.keys(d.daily).length ? (
                <Chart data={d.daily} />
              ) : d.hasMonthly ? (
                <p>月度汇总只计入覆盖整月的时间范围，不拆分到单日。</p>
              ) : (
                <p>
                  {hasLifetime
                    ? "平台累计时长无法按日期拆分。后续同步时，能确定发生在同一天的新增时长会显示在这里。"
                    : "暂无日级数据"}
                </p>
              )}
              <div className="flex flex-wrap gap-1">
                {Object.keys(d.daily)
                  .sort()
                  .map((k) => (
                    <div
                      key={k}
                      title={k + " " + duration(d.daily[k])}
                      style={{
                        width: 14,
                        height: 14,
                        borderRadius: 3,
                        background: colors[0],
                        opacity: Math.min(1, 0.2 + d.daily[k] / 10800),
                      }}
                    />
                  ))}
              </div>
            </section>
            <section>
              <h3>平台占比 · {periodName}</h3>
              {Object.entries<number>(d.platforms).map(([p, s], i) => (
                <div key={p} className="my-3">
                  <div className="flex justify-between">
                    {badge(p)}
                    {duration(s)} · {Math.round((s / (d.value || 1)) * 100)}%
                  </div>
                  <div
                    style={{
                      background: colors[i % 6],
                      height: 5,
                      width: (s / (d.value || 1)) * 100 + "%",
                      borderRadius: 5,
                    }}
                  />
                </div>
              ))}
              {!d.value && "暂无记录"}
            </section>
            <section>
              <h3>游玩排行 · {periodName} TOP 5</h3>
              {!d.ranking.length && "暂无可验证的周期时长"}
              {cards(
                d.ranking.slice(0, 5).map((r: any) => ({
                  ...d.library.find((g: any) => g.id === r.id),
                  total: r.value,
                  versions: r.versions,
                })),
              )}
            </section>
            <section>
              <h3>最近解锁</h3>
              {medals(d.unlocks.slice(0, 5))}
            </section>
            <section className="md:col-span-2">
              <h3>统计说明</h3>
              <p>
                首次同步的累计时长用于后续比较。跨日记录只计入能完整覆盖该记录的周期，不拆分到每天。没有日期依据的游玩时长显示为暂无记录。
              </p>
              <p>
                周期内有时长记录的平台{" "}
                {Object.values(d.platforms).filter(Boolean).length || "—"} 个
              </p>
              <p>解锁时间未知的成就仅计入游戏详情。</p>
            </section>
          </div>
        </>
      )}
      {page === "游戏库" &&
        (current ? (
          <>
            <div className="spot detail">
              <Picture g={current} kind="backdrop" cls="wide" />
              <button className="back" onClick={() => select("")}>
                ← 返回游戏库
              </button>
              <div className="identity">
                <Picture g={current} />
                <div>
                  {badge(current.provider)}
                  <h2>{current.name}</h2>
                  <Honors g={current} />
                  <span>
                    最近游玩　{fmt(current.last_played || d.last[id])}
                  </span>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4 my-6">
              {[
                [periodName + "时长", duration(gameTime(id))],
                ["平台累计", duration(current.lifetime)],
                [
                  "有记录的会话",
                  logs.filter((l) => l.kind === "session").length || "—",
                ],
                [
                  "成就解锁",
                  titleAwards.length
                    ? titleAwards.filter((a: any) => a.earned).length +
                      " / " +
                      titleAwards.length
                    : "—",
                ],
              ].map(([label, val]) => (
                <section key={label}>
                  {label}
                  <h2>{val}</h2>
                </section>
              ))}
            </div>
            <section>
              {current.provider === "psn" && (
                <p>
                  {current.edition || "PlayStation"} · 首次游玩{" "}
                  {fmt(current.first_played)} · 游玩次数 {current.plays ?? "—"}
                </p>
              )}
              <Works
                key={"work" + id}
                g={current}
                {...{ d, openGame, save, duration }}
              />
              <Editor
                key={id}
                game={current}
                search={(name: string) =>
                  api("games/" + id + "/art/search", { name })
                }
                save={(suffix: string, body: any) =>
                  save("games/" + id + "/art" + suffix, body)
                }
              />
              {current.review && <p>累计曾下降，请复核</p>}
            </section>
            <div className="accounts">
              <section>
                <h3>活动证据 · 全部</h3>
                {logs.map((l) => (
                  <p key={l.id}>
                    {l.kind === "month"
                      ? new Date(l.started).toLocaleDateString("zh-CN", {
                          timeZone: d.zone,
                          year: "numeric",
                          month: "long",
                        })
                      : fmt(l.started) + " — " + fmt(l.ended)}{" "}
                    · {duration(l.seconds)} ·{" "}
                    {l.kind === "month"
                      ? "月度汇总"
                      : l.kind === "interval"
                        ? "估算区间"
                        : l.kind === "day"
                          ? "日记录"
                          : "会话"}{" "}
                    · {l.source} {l.notes}
                  </p>
                ))}
              </section>
              <section>
                <h3>成就</h3>
                {medals(d.awards.filter((a: any) => a.game === id))}
              </section>
            </div>
          </>
        ) : (
          <section className="library">
            <select onChange={(e) => filterBy(e.target.value)} value={filter}>
              <option value="">全部平台</option>
              {Array.from(
                new Set<string>([
                  ...d.library.map((g: any) => g.provider),
                  ...Object.keys(d.platforms),
                ]),
              ).map((p) => (
                <option key={p} value={p}>
                  {platforms[p]}
                </option>
              ))}
            </select>
            {filter && badge(filter)}
            <h3 className="my-4">
              {periodName} · 已记录时长{" "}
              {duration(filter ? d.platforms[filter] : d.value)}
            </h3>
            <div className="wall">
              {list.map((g: any) => (
                <button key={g.id} onClick={() => openGame(g)}>
                  <Picture g={g} />
                  <b>{g.name}</b>
                  <Honors g={g} />
                  <small>{platforms[g.provider]}</small>
                  <small style={{ whiteSpace: "normal" }}>{timeLabel(g)}</small>
                  {g.lifetime != null && d.period !== "all" && (
                    <small>累计 {duration(g.lifetime)}</small>
                  )}
                </button>
              ))}
            </div>
            {!list.length && "暂无游戏"}
          </section>
        ))}
      {page === "成就" && <AwardWall {...{ d, openGame, fmt }} />}
      {page === "设置" && tab === "同步与导入" && (
        <div className="grid md:grid-cols-2 gap-4 my-6">
          {!d.demo && <PadPair />}
          <section>
            <h3>Steam</h3>
            <p>
              {d.demo
                ? "演示库不会访问真实账户"
                : "授权文件仅在 worker 本地读取"}
            </p>
            <button
              className="active"
              onClick={() =>
                act(async () => {
                  await api("accounts/steam/sync", {});
                  await load();
                })
              }
            >
              立即同步
            </button>
            {runs
              .filter((r) => r.provider === "steam")
              .map((r) => (
                <p key={r.id}>
                  {fmt(r.created)} · {status[r.status]} {r.detail}
                </p>
              ))}
          </section>
          <section>
            <h3>手工活动 · UTF-8 CSV</h3>
            <a href="/template.csv" download>
              下载模板 ↓
            </a>
            <p>仅导入已结束的完整自然日或带时区的会话，跳过重叠记录。</p>
            <input
              type="file"
              accept=".csv"
              onChange={(e) => {
                const file = e.target.files?.[0];
                stage(null);
                if (file)
                  act(async () =>
                    stage(
                      await api("imports/preview", { csv: await file.text() }),
                    ),
                  );
              }}
            />
            {batch?.errors && <p>错误行 {batch.errors.join("、")}</p>}
            {batch?.id && (
              <>
                <p>共 {batch.count} 行</p>
                {batch.preview.map((r: any, i: number) => (
                  <p key={i}>
                    {r.name} · {fmt(r.start)} · {duration(r.duration_seconds)}
                  </p>
                ))}
                {["commit", "rollback"].map((a, i) => (
                  <button
                    key={a}
                    onClick={() =>
                      act(async () => {
                        const r = await api(
                          "imports/" + batch.id + "/" + a,
                          {},
                        );
                        say(
                          i
                            ? "已撤销"
                            : "新增 " +
                                r.added +
                                "，跳过 " +
                                (batch.count - r.added),
                        );
                        await load();
                      })
                    }
                  >
                    {i ? "撤销本批" : "确认导入"}
                  </button>
                ))}
              </>
            )}
          </section>
          <PSN api={api} demo={d.demo} act={act} reload={load} runs={runs} />
        </div>
      )}
    </main>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
