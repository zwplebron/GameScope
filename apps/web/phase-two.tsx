import { lifetimeStats } from "./lifetime";
import React, { useEffect, useState } from "react";
import { platforms } from "./gallery";
const sections: Record<string, string> = {
  summary: "游戏回顾",
  trend: "活跃轨迹",
  trophies: "解锁时刻",
};
const stamp = (ms: number) =>
  new Date(ms).toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" });
const asset = (id: string) => "/api/v1/reports/" + id + "/download";
export function Reports({ api, d, query, act, duration, filters }: any) {
  const [items, list] = useState<any[]>([]),
    [id, select] = useState(""),
    [busy, setBusy] = useState(false),
    [format, size] = useState("3:4");
  const chosen = items.find((x) => x.id === id) || items[0];
  const pending = items.some((x) => ["queued", "running"].includes(x.state));
  const load = async () => list(await api("reports"));
  useEffect(() => {
    act(load);
  }, []);
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => act(load), 2500);
    return () => clearTimeout(t);
  }, [items]);
  return (
    <div className="report-grid">
      <div>
        <section>
          <h3>制作游戏回顾</h3>
          <p>
            {stamp(d.coverage.from)} — {stamp(d.coverage.to - 1)} ·{" "}
            {duration(d.value)}　{d.demo ? "演示数据" : ""}
          </p>
          <form
            className="studio"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              act(async () => {
                setBusy(true);
                try {
                  let avatar = "";
                  const file = f.get("avatar") as File;
                  if (file?.size) {
                    if (file.size > 8388608) throw Error("头像请小于 8 MB");
                    const img = await createImageBitmap(file),
                      canvas = document.createElement("canvas"),
                      side = Math.min(img.width, img.height);
                    canvas.width = canvas.height = 128;
                    canvas
                      .getContext("2d")!
                      .drawImage(
                        img,
                        (img.width - side) / 2,
                        (img.height - side) / 2,
                        side,
                        side,
                        0,
                        0,
                        128,
                        128,
                      );
                    img.close();
                    avatar = canvas.toDataURL("image/jpeg", 0.9).split(",")[1];
                  }
                  const r = await api("reports", {
                    ...Object.fromEntries(new URLSearchParams(query)),
                    format,
                    nickname: f.get("nickname"),
                    mark: f.get("mark"),
                    avatar,
                  });
                  select(r.id);
                  await load();
                } finally {
                  setBusy(false);
                }
              });
            }}
          >
            <div>平台与统计周期</div>
            {filters}
            <div>图片比例</div>
            <div className="choices">
              {["3:4", "9:16", "16:9", "长图"].map((x, i) => (
                <button
                  className={format === x ? "active" : ""}
                  type="button"
                  key={x}
                  onClick={() => size(x)}
                >
                  {x}
                  <small>
                    {["1080×1440", "1080×1920", "1920×1080", "1080×自适应"][i]}
                  </small>
                </button>
              ))}
            </div>
            <small>
              每次生成一张 PNG，包含时长 TOP
              5、平台占比及荣誉统计。长图另含逐款游戏回顾和成就墙。
            </small>
            <input
              name="nickname"
              maxLength={24}
              placeholder="公开昵称（可留空）"
            />
            <label>
              头像 · 可选，建议正方形，不超过 8 MB
              <input
                type="file"
                name="avatar"
                accept="image/png,image/webp,image/jpeg"
              />
            </label>
            <label>
              水印
              <input
                name="mark"
                placeholder="输入水印，留空则不显示"
                maxLength={32}
              />
            </label>
            <p>不自动带入账号资料。已生成图片保存在本机服务，保留约 30 天。</p>
            <button disabled={busy || d.query !== query} className="active">
              {busy ? "提交中…" : "生成报告"}
            </button>
          </form>
        </section>
        <section className="history">
          <h3>最近生成</h3>
          {items.length === 0 && <p>尚未生成图片</p>}
          {items.map((r) => (
            <button key={r.id} className="row" onClick={() => select(r.id)}>
              <span>
                {sections[r.page]} · {r.format}
                <small>
                  {stamp(r.period.from)} — {stamp(r.period.to - 1)}
                </small>
              </span>
              {r.state === "ready"
                ? duration(r.value)
                : r.state === "failed"
                  ? "失败"
                  : "生成中"}
            </button>
          ))}
        </section>
      </div>
      <section className="proof">
        <h3>图片预览</h3>
        {!chosen ? (
          <p>选择平台、统计周期和图片比例，生成你的游戏回顾。</p>
        ) : chosen.state === "ready" ? (
          <>
            <div
              key={chosen.id}
              className={chosen.format === "长图" ? "scroll-proof" : ""}
            >
              <img src={asset(chosen.id) + "?preview=1"} alt="报告预览" />
            </div>
            <a className="active" href={asset(chosen.id)} download>
              下载 PNG ↓
            </a>
          </>
        ) : (
          <p>
            {chosen.state === "failed"
              ? "生成失败，请检查报告服务后重试"
              : "正在渲染高清图片…"}
          </p>
        )}
      </section>
    </div>
  );
}
export function PSN({ api, demo, act, reload, runs }: any) {
  const [s, set] = useState<any>();
  useEffect(() => {
    act(async () => set(await api("psn")));
  }, [runs]);
  return (
    <section className="psn">
      <h3>
        PlayStation Network　<em>{s?.state}</em>
      </h3>
      <p>
        {demo
          ? "演示模式仅展示模拟奖杯，不会向 Sony 发送请求。"
          : "每 3 小时检查一次，自动刷新会话。仅使用本人授权，服务由非官方 psn-api 提供。"}
      </p>
      {!demo && (
        <details>
          <summary>登录或重新授权</summary>
          <p>
            在本人设备登录 PlayStation，按本地说明获取本人 NPSSO
            后，在服务器项目目录运行 <code>sh docker/psn-login.sh</code>
            。请勿将凭据粘贴到聊天或网页。
          </p>
        </details>
      )}
      <button
        onClick={() =>
          act(async () => {
            await api("accounts/psn/sync", {});
            await reload();
          })
        }
      >
        同步 PSN
      </button>
      {!demo && s?.state !== "尚未授权" && (
        <button
          onClick={() => {
            if (confirm("删除本地 PSN 会话并保留历史记录？"))
              act(async () => {
                await api("accounts/psn/disconnect", {});
                await reload();
              });
          }}
        >
          断开会话
        </button>
      )}
      <p>{s?.job?.status === "queued" ? "排队中" : s?.job?.detail}</p>
    </section>
  );
}
export function Works({ g, d, openGame, save, duration }: any) {
  const versions = d.library.filter(
    (x: any) => x.id === g.id || (g.work_id && x.work_id === g.work_id),
  );
  const lifetime = lifetimeStats(versions).value;
  const timed = versions.filter(
    (x: any) => x.id in d.games || d.knownZero.includes(x.id),
  );
  const choices = d.library.filter((x: any) => !versions.includes(x));
  return (
    <details className="editor">
      <summary>
        跨平台作品 · {versions.length} 个版本　
        {lifetime != null && <>累计 {duration(lifetime)}　</>}周期内
        {duration(
          timed.length
            ? timed.reduce((n: number, x: any) => n + (d.games[x.id] ?? 0), 0)
            : null,
        )}
      </summary>
      <p>
        只合并作品统计。各版本时长与成就独立保留，可随时拆分。请切到全部平台查看完整汇总。
      </p>
      {versions.map((x: any) => (
        <button key={x.id} className="row" onClick={() => openGame(x)}>
          <span>
            {platforms[x.provider]} · {x.name} · {x.external_id}
          </span>
          <span>
            {x.lifetime != null && <>累计 {duration(x.lifetime)}　</>}周期内{" "}
            {duration(d.games[x.id] ?? (d.knownZero.includes(x.id) ? 0 : null))}
          </span>
        </button>
      ))}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const target = new FormData(e.currentTarget).get("target");
          if (confirm("确认同一作品？双方已有的版本组也将一起合并。"))
            save("games/" + g.id + "/work", async () => ({ target }));
        }}
      >
        <select
          name="target"
          aria-label="选择同一作品"
          required
          defaultValue=""
        >
          <option value="">选择同一作品的其他版本</option>
          {choices.map((x: any) => (
            <option key={x.id} value={x.id}>
              {platforms[x.provider]} · {x.name} · {x.external_id}
            </option>
          ))}
        </select>
        <button>确认合并</button>
        {g.work_id && (
          <button
            type="button"
            onClick={() =>
              save("games/" + g.id + "/work", async () => ({ target: null }))
            }
          >
            拆出当前版本
          </button>
        )}
      </form>
    </details>
  );
}
