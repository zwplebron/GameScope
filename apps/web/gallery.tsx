import React, { useState, useEffect } from "react";
export const platforms: Record<string, string> = {
  steam: "Steam",
  psn: "PlayStation",
  nintendo: "Nintendo Switch",
  epic: "Epic Games",
  xbox: "Xbox",
  android: "Android",
};
const sample: Record<string, string> = {
  星轨远征: "1245620",
  "余烬之城": "1817070",
  紫雾边境: "1145360",
  "潮汐航线": "1085660",
  "流沙之海": "1551360",
  林间微光: "413150",
};
export function url(g: any, k: string) {
  if (!g) return "";
  if (g.art?.[k])
    return "/api/v1/games/" + g.id + "/art?kind=" + k + "&v=" + g.art[k];
  if (g.cached?.[k])
    return "/api/v1/media/" + g.id + "/" + k + "?v=" + g.cached[k];
  if (k === "poster" && g.cached?.backdrop)
    return "/api/v1/media/" + g.id + "/backdrop?v=" + g.cached.backdrop;
  const local = g.sample && !g.artwork_app;
  const app =
    g.artwork_app ||
    g.sample ||
    (g.provider === "steam" && /^[1-9]\d{0,9}$/.test(g.external_id)
      ? g.external_id
      : "");
  if (!app) return k === "poster" && g.cover ? g.cover : "";
  const file = k === "poster" ? "library_600x900.jpg" : "library_hero.jpg";
  return local
    ? "/art/" + app + "-" + file
    : "https://cdn.cloudflare.steamstatic.com/steam/apps/" + app + "/" + file;
}
export function decorate(d: any) {
  if (d.demo)
    for (const g of d.library)
      if (sample[g.name] && +g.external_id < 6) g.sample = sample[g.name];
  return d;
}
export function Picture({ g, kind = "poster", cls = "cover" }: any) {
  const src = url(g, kind);
  const [bad, fail] = useState("");
  if (!src || bad === src)
    return (
      <div className={cls + " blank"}>
        {kind === "poster" ? g.name.slice(0, 2) : ""}
      </div>
    );
  return (
    <img
      className={cls}
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      loading="eager"
      onError={() => fail(src)}
    />
  );
}
export function useSetting(key: string, initial: string) {
  const [val, set] = useState(
    () => localStorage.getItem("gs-" + key) || initial,
  );
  return [
    val,
    (x: string) => {
      localStorage.setItem("gs-" + key, x);
      set(x);
    },
  ] as const;
}
export function Scene({ games, current, mode, delay, fixed }: any) {
  const [n, step] = useState(0);
  const [failed, skip] = useState<string[]>([]);
  const available = games.filter(
    (g: any) => url(g, "backdrop") && !failed.includes(url(g, "backdrop")),
  );
  const chosen =
    mode === "fixed"
      ? games.find((g: any) => g.id === fixed)
      : available[n % available.length];
  const source = url(current || chosen, "backdrop");
  useEffect(() => {
    if (current || mode !== "rotate" || available.length < 2) return;
    const t = setInterval(() => step((x) => x + 1), Number(delay) * 1000);
    return () => clearInterval(t);
  }, [current, mode, delay, available.length]);
  return (
    <div className="scene">
      {mode !== "solid" && source && !failed.includes(source) && (
        <img
          key={source}
          referrerPolicy="no-referrer"
          src={source}
          alt=""
          onError={() => skip((x) => [...x, source])}
        />
      )}
    </div>
  );
}
const auth: Record<string, string> = {
  nintendo: "nintendo_token（本人 Nintendo Account 访问令牌，实验性）",
  android: "android_token（可选 Google Play 游戏资料，不代表游戏角色）",
  steam: "steam_id、steam_key",
  psn: "psn_token（本人授权的访问令牌）",
  xbox: "xbox_key（OpenXBL）",
  epic: "epic_id、epic_token（Epic Account Services，仅昵称）",
};
export function Badge({ p, profiles, demo }: any) {
  const x = profiles.find((r: any) => r.provider === p);
  const name =
    x?.nickname ||
    (demo
      ? ["Orion", "Rin", "Mori", "Nova", "Atlas", "小星"][
          Object.keys(platforms).indexOf(p)
        ]
      : "未绑定");
  return (
    <span className="badge">
      {x?.avatar ? (
        <img
          src={x.avatar}
          referrerPolicy="no-referrer"
          alt=""
          onError={(e) => {
            e.currentTarget.style.display = "none";
          }}
        />
      ) : (
        <i
          style={{
            background: [
              "#8ccfff",
              "#9ba8ff",
              "#ff9286",
              "#e8d4ff",
              "#9deba5",
              "#ffdb95",
            ][Object.keys(platforms).indexOf(p)],
          }}
        >
          {name[0]}
        </i>
      )}
      <span>
        {platforms[p]}
        <small>
          {name}
          {!x && demo ? " · 示例" : ""}
        </small>
      </span>
    </span>
  );
}
async function icon(file: File) {
  if (
    file.size > 8388608 ||
    !["image/webp", "image/png", "image/jpeg"].includes(file.type)
  )
    throw Error("头像格式或大小不符合要求");
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 160;
  const side = Math.min(bitmap.width, bitmap.height);
  canvas
    .getContext("2d")!
    .drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      160,
      160,
    );
  bitmap.close();
  return canvas.toDataURL("image/webp", 0.87);
}
export function Settings({
  profiles,
  demo,
  mode,
  setMode,
  delay,
  setDelay,
  fixed,
  setFixed,
  games,
  save,
}: any) {
  return (
    <div className="settings">
      <section>
        <h3>页面背景</h3>
        <div className="choices">
          {[
            ["rotate", "游玩背景轮换"],
            ["fixed", "固定游戏"],
            ["solid", "纯色背景"],
          ].map(([k, v]) => (
            <button
              key={k}
              className={mode === k ? "active" : ""}
              onClick={() => {
                if (k === "fixed" && !games.some((x: any) => x.id === fixed))
                  setFixed(games[0]?.id || "");
                setMode(k);
              }}
            >
              {v}
            </button>
          ))}
        </div>
        {mode === "rotate" && (
          <label>
            每隔　
            <select value={delay} onChange={(e) => setDelay(e.target.value)}>
              {[10, 30, 60, 300].map((t) => (
                <option key={t} value={t}>
                  {t} 秒
                </option>
              ))}
            </select>
            　切换
          </label>
        )}
        {mode === "fixed" && (
          <select value={fixed} onChange={(e) => setFixed(e.target.value)}>
            {games.map((g: any) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}
        <p>
          偏好保存在此浏览器。仅轮换有游玩证据的游戏，缺图自动跳过。详情页保留该游戏的横幅。
        </p>
      </section>
      <h3>平台账号</h3>
      <p>
        {demo
          ? "演示环境仅保存本地资料，不会发送授权请求。"
          : "自动读取需要先在服务器 secrets 目录配置本人授权文件。每 6 小时更新，解除资料绑定不会删除历史或停用独立的游戏同步。"}
      </p>
      <div className="accounts">
        {Object.keys(platforms).map((p) => {
          const r = profiles.find((x: any) => x.provider === p);
          return (
            <section key={p}>
              <Badge {...{ profiles, demo, p }} />
              <p>
                {r?.handle && (
                  <>
                    账号 · {r.handle}
                    <br />
                  </>
                )}
                {r?.status || "未绑定"}{" "}
                {r?.refreshed && " · " + new Date(r.refreshed).toLocaleString()}
              </p>
              {p === "psn" ? (
                <p>完整的 PSN 会话由上方 PlayStation Network 管理。</p>
              ) : auth[p] ? (
                <>
                  <p>授权文件 · {auth[p]}</p>
                  {!demo && (
                    <button
                      disabled={r?.pending}
                      onClick={() =>
                        save(async () => ({ platform: p, mode: "auto" }))
                      }
                    >
                      {r?.pending
                        ? "正在读取…"
                        : r?.mode === "auto"
                          ? "刷新平台资料"
                          : "绑定并读取平台资料"}
                    </button>
                  )}
                </>
              ) : (
                <p>暂无已验证的账号接口，可绑定本地资料。</p>
              )}
              <details>
                <summary>绑定本地资料</summary>
                <form
                  key={r?.handle}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    save(async () => {
                      const file = f.get("avatar") as File;
                      return {
                        platform: p,
                        mode: "local",
                        nickname: f.get("nickname"),
                        handle: f.get("handle"),
                        avatar: file.size
                          ? await icon(file)
                          : r?.mode === "local"
                            ? r.avatar || ""
                            : "",
                      };
                    });
                  }}
                >
                  <input
                    name="handle"
                    placeholder="账号 ID 或本地别名"
                    maxLength={96}
                    required
                    defaultValue={r?.handle}
                  />
                  <input
                    name="nickname"
                    placeholder="昵称"
                    maxLength={80}
                    required
                    defaultValue={r?.nickname}
                  />
                  <label>
                    头像 · 建议 320 × 320，JPG / PNG / WebP，最大 8 MB
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      name="avatar"
                    />
                  </label>
                  <button className="active">保存资料</button>
                </form>
              </details>
              {r && (
                <button
                  onClick={() =>
                    save(async () => ({ platform: p, mode: "remove" }))
                  }
                >
                  解除资料绑定
                </button>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
export function Editor({ game: g, save, search }: any) {
  const [results, set] = useState<any[]>(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const [term, change] = useState(g.name);

  return (
    <details className="editor">
      <summary>管理图片 · 上传或更换在线配图</summary>
      <p>
        静态 JPG、PNG、WebP · 最大 8 MB、4000 万像素。上传后优先使用本地图片。
      </p>
      <div className="accounts">
        {["poster", "backdrop"].map((k) => (
          <div key={k}>
            <b>{k === "poster" ? "缩略图 · 竖版封面" : "详情与轮换背景"}</b>
            <p>
              {k === "poster"
                ? "建议 600 × 900，至少 300 × 450，居中裁切"
                : "建议 2560 × 1440，至少 1280 × 600，横图，主体靠中间"}
            </p>
            <input
              aria-label={k}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file)
                  save("", async () => {
                    if (file.size > 8388608) throw Error("图片超过 8 MB");
                    const data = await new Promise<string>((ok, no) => {
                      const reader = new FileReader();
                      reader.onload = () =>
                        ok(String(reader.result).split(",")[1]);
                      reader.onerror = no;
                      reader.readAsDataURL(file);
                    });
                    return { kind: k, data };
                  });
              }}
            />
            {g.art?.[k] && (
              <button
                onClick={() => save("", async () => ({ kind: k, data: null }))}
              >
                恢复在线图片
              </button>
            )}
          </div>
        ))}
      </div>
      <p>
        可为其他平台版本指定同一作品的 Steam 商店
        AppID，仅匹配图片，不合并时长。在线图片由浏览器访问 Steam CDN。
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          wait(true);
          fail("");
          try {
            set(await search(term));
          } catch (e: any) {
            fail(e.message);
          } finally {
            wait(false);
          }
        }}
      >
        <input
          value={term}
          onChange={(e) => change(e.target.value)}
          required
          maxLength={200}
        />
        <button disabled={busy}>{busy ? "搜索中…" : "在线查找配图"}</button>
      </form>
      {error && <p>{error}</p>}
      {results?.length === 0 && <p>未找到匹配作品</p>}
      {results?.map((x) => (
        <button
          className="row"
          key={x.id}
          onClick={() => {
            save("/match", async () => ({ app: String(x.id) }));
            set(undefined);
          }}
        >
          <Picture g={{ name: x.name, artwork_app: x.id }} />
          <span>{x.name}</span>使用这套图
        </button>
      ))}
      <form
        key={g.artwork_app}
        onSubmit={(e) => {
          e.preventDefault();
          const app = new FormData(e.currentTarget).get("app");
          save("/match", async () => ({ app: app || null }));
        }}
      >
        <a
          target="_blank"
          rel="noreferrer"
          href={
            "https://store.steampowered.com/search/?term=" +
            encodeURIComponent(g.name)
          }
        >
          搜索游戏 ↗　
        </a>
        <input
          name="app"
          placeholder="Steam AppID"
          pattern="[1-9][0-9]{0,9}"
          defaultValue={g.artwork_app || ""}
        />
        <button>保存配图关联</button>
      </form>
    </details>
  );
}
