import { DateTime } from "luxon";

import type { Browser } from "playwright-core";
export const sizes: Record<string, [number, number]> = {
  "3:4": [1080, 1440],
  长图: [1080, 3600],
  "9:16": [1080, 1920],
  "16:9": [1920, 1080],
};
const palette = [
  "#c2ff72",
  "#98adff",
  "#ffbc79",
  "#70e7dc",
  "#ea8db3",
  "#b095ff",
];
const labels: Record<string, string> = {
  steam: "Steam",
  psn: "PlayStation",
  nintendo: "Nintendo Switch",
  android: "Android",
  xbox: "Xbox",
  epic: "Epic Games",
};
const esc = (s: unknown) =>
  String(s ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
const time = (s: number | null) =>
  s === null
    ? "—"
    : s < 60
      ? s + " 秒"
      : Math.floor(s / 3600) + "h " + Math.floor((s % 3600) / 60) + "m";
function dimensions(d: any): [number, number] {
  if (d.format === "长图")
    return [1080, 3600 - (5 - Math.max(1, d.top.length)) * 300];
  return sizes[d.format];
}
export function html(d: any) {
  const [w, h] = dimensions(d),
    long = d.format === "长图",
    wide = w > h,
    tall = h === 1920;
  const local = (v: number) => DateTime.fromMillis(v, { zone: d.zone });
  const from = local(d.range.from),
    to = local(d.range.to - 1);
  const title = ["year", "lastYear"].includes(d.period)
    ? from.year + " 年游戏回顾"
    : "我的游戏回顾";
  const range =
    from.year === 1970
      ? "全部历史 · 截至 " + to.toFormat("yyyy.MM.dd")
      : from.toFormat("yyyy.MM.dd") + "  —  " + to.toFormat("yyyy.MM.dd");
  const img = (id: string, k: string) => d.images?.[id + k] || "";
  const photo = (src: string, cls = "") =>
    src ? '<img class="' + cls + '" src="' + esc(src) + '">' : "";
  const hero = d.top[0]?.id || d.awards[0]?.gameId;
  const pct = (s: number) =>
    d.value ? +((100 * s) / d.value).toFixed(1) + "%" : "—";
  const badges = (g: any) =>
    (g.platinum ? "<em>♛ 白金</em>" : "") +
    (g.perfect ? "<em>★ 全成就</em>" : "");
  const totals = Object.entries<number>(d.platforms).sort(
    (a, b) => b[1] - a[1],
  );
  const daily =
    d.range.to - d.range.from <= 15 * 86400000 &&
    Object.keys(d.daily || {}).length > 0;
  const interval = daily ? "每日" : "月度";
  const month = Object.entries<number>((daily ? d.daily : d.monthly) || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(daily ? -16 : -12);
  const peak = Math.max(1, ...month.map((x) => x[1]));
  const best = month.find((x) => x[1] === peak);
  const days = Object.entries<number>(d.daily || {}).sort(
    (a, b) => b[1] - a[1],
  );
  const cards = d.top
    .map((g: any, i: number) => {
      const landscape = long || (!wide && i >= 3) || d.top.length < 3;
      const src =
        img(g.id, landscape ? "backdrop" : "poster") ||
        img(g.id, landscape ? "poster" : "backdrop");
      const monthly = month.map(
        ([k]) => [k, (daily ? g.days : g.months)?.[k] || 0] as const,
      );
      const highest = Math.max(...monthly.map(([, v]) => v), 0);
      const spark =
        long && highest
          ? `<div class="spark"><small>${interval}峰值　${time(highest)}</small><div class="mini">${monthly.map(([k, v]) => `<div><i style="height:${Math.round((v / highest) * 64)}px"></i>${k.slice(-2)}</div>`).join("")}</div></div>`
          : "";
      return `<article class="g${i}">${photo(src, "bg")}<div class="veil"></div><strong>0${i + 1}</strong>
 <div class="info"><div class="platform">${g.versions > 1 ? g.versions + " 个版本" : labels[g.provider] || ""}</div>
 <div class="name">${esc(g.name)}</div><div class="hours">${time(g.value)} <b>${pct(g.value)}</b></div>
 <div class="badges">${badges(g)}${long ? "<span>解锁 " + g.unlocks + " 项</span>" : ""}</div></div>${spark}</article>`;
    })
    .join("");
  const awards = d.awards
    .filter((a: any) => img(a.id, "icon"))
    .slice(0, long ? 12 : 8);
  const metrics = [
    ["总游玩时长", time(d.value)],
    ["玩过的游戏", d.count],
    ["解锁成就", d.unlocks],
    ["白金游戏", d.platinumCount ?? 0],
    ["全成就游戏", d.perfectCount ?? 0],
  ];
  const extra = long || tall;
  return `<!doctype html><meta charset=utf-8><style>
 *{box-sizing:border-box}body{margin:0;background:#071914;color:#f5fffa;font:24px/1.3 "Noto Sans CJK SC","PingFang SC",sans-serif;font-variant-numeric:tabular-nums}
 body>img{width:100%;height:${long ? 730 : 500}px;position:absolute;object-fit:cover;opacity:.69;mask-image:linear-gradient(black,transparent)}
 main{position:relative;height:100vh;padding:${wide ? "34px 60px" : long ? "64px 48px" : "40px 44px"};display:grid;gap:${long ? 32 : 20}px;grid-template-rows:${wide ? "150px 112px 1fr 260px 42px" : long ? "310px 162px 1fr 440px 530px 64px" : tall ? "242px 146px 1fr 360px 252px 60px" : "202px 128px 1fr 312px 54px"};background:linear-gradient(105deg,#041511dc,transparent 90%)}
 header,.bar,.row,footer,.hours,.badges,.brand{display:flex;align-items:center;justify-content:space-between;gap:12px}
 header{align-items:flex-start;flex-direction:column;gap:0}
 .brand{color:#c3ff81;letter-spacing:2px;font-weight:800;width:100%}
 .profile{display:flex;align-items:center;gap:14px;color:white;letter-spacing:0;max-width:65%}
 .profile img{height:54px;width:54px;border-radius:50%;border:2px solid #ccff8c}
 .clip,.row>span,footer b{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
 h1,h2,h3,p{margin:0}h1{font-size:${long ? 90 : wide ? 60 : 72}px;line-height:1.15;letter-spacing:-2px}header p{color:#e4f5ef;font-size:23px}
 .metrics,.graphs,.cards,.extra{display:grid;gap:14px;min-height:0;min-width:0}
 .metrics{grid-template-columns:1.7fr repeat(4,1fr)}
 .metrics div,.box,.extra{background:#142e26;border:1px solid #ffffff16;border-radius:21px}
 .metrics div{display:flex;flex-direction:column;justify-content:center;padding:0 18px;color:#bcd2c9;font-size:22px;white-space:nowrap}
 .metrics div:first-child{background:#baff78;color:#103924}
 .metrics b{color:white;font-size:${wide ? 43 : 39}px;line-height:1.45}
 .metrics div:first-child b{color:inherit;font-size:${String(time(d.value)).length > 9 ? 32 : 40}px}
 .empty{grid-column:1/-1;align-self:center;text-align:center}.rank{display:flex;flex-direction:column;min-height:0;gap:14px}
 h2{font-size:30px;letter-spacing:1px}.bar small,small{font-size:21px;color:#b7d1c6}
 .cards{flex:1;grid-template-columns:repeat(${long ? 1 : wide ? Math.max(1, d.top.length) : 6},minmax(0,1fr));grid-template-rows:${long ? "repeat(" + Math.max(1, d.top.length) + ",1fr)" : wide ? "1fr" : d.top.length > 3 ? "1fr 162px" : "1fr"}}
 article{position:relative;overflow:hidden;border-radius:21px;background:linear-gradient(125deg,#31584a,#143645);border:1px solid #ffffff24;min-width:0}
 article:nth-child(even){background:linear-gradient(145deg,#705961,#293442)}
 .bg,.veil{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
 .veil{background:linear-gradient(transparent 15%,#0513118c 47%,#04100ffa 96%)}
 strong{position:absolute;left:16px;top:16px;padding:6px 12px;border-radius:12px;background:#051710df;color:#c0ff84;font-size:26px}
 .info{position:absolute;inset:auto 18px 17px}
 .platform{font-size:19px;color:#d2ebdd;margin-bottom:4px}
 .name{font-size:28px;line-height:1.24;font-weight:800;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
 .hours{justify-content:flex-start;font-weight:700;font-size:26px;white-space:nowrap;flex-wrap:wrap;margin-top:8px}.hours b{color:#bcff80}
 .badges{justify-content:flex-start;gap:9px;flex-wrap:wrap;font-size:19px}
 .badges:not(:empty){margin-top:10px}em{background:#f5dc9630;border:1px solid #f5dc9675;border-radius:8px;padding:2px 9px;color:#ffdf92;font-style:normal;white-space:nowrap;font-weight:700}
 ${
   !long && !wide
     ? `
 article{grid-column:span ${d.top.length === 1 ? 6 : d.top.length === 2 ? 3 : 2}}
 article:nth-child(n+4){grid-column:span ${d.top.length === 4 ? 6 : 3}}
 article:nth-child(n+4) .info{left:82px;bottom:14px}
 article:nth-child(n+4) .veil{background:linear-gradient(90deg,#061715eb 20%,#06171580)}
 article:nth-child(n+4) .name{font-size:24px}
 article:nth-child(n+4) .platform{display:none}
 article:nth-child(n+4) .hours{margin-top:4px;font-size:23px}
 article:nth-child(n+4) .badges:not(:empty){margin-top:4px}
 `
     : ""
 }
 ${
   long
     ? `
 article .veil{background:linear-gradient(90deg,#051510f7,#051510bd 40%,transparent 95%),linear-gradient(transparent,#03110b66)}
 article .info{left:32px;bottom:30px;right:39%}
 .spark{position:absolute;right:24px;bottom:24px;width:340px;background:#041510d9;border-radius:16px;padding:14px}
 .mini{display:flex;gap:2px;align-items:end;margin-top:12px}
 .mini div{font-size:14px;flex:1;text-align:center}
 .mini i{display:block;width:100%;max-width:34px;background:#baff78;margin:0 auto 6px;border-radius:4px}

 strong{font-size:31px;left:32px;top:22px}.name{font-size:38px}.hours{font-size:38px;gap:30px}
 .badges{font-size:22px;gap:14px}.platform{font-size:22px}
 `
     : ""
 }
 .info{text-shadow:0 2px 8px #0009}
 .graphs{grid-template-columns:${wide ? "1fr 1.25fr" : "1fr 1.1fr"}}
 .box,.extra{padding:${long ? 30 : 20}px 23px;min-width:0}
 h3{font-size:27px;margin-bottom:12px}
 .box{display:flex;flex-direction:column}
 .stack{display:flex;height:13px;overflow:hidden;border-radius:9px;background:#ffffff16;margin-bottom:12px}
 .legend{display:grid;grid-template-columns:${wide ? "1fr 1fr" : "1fr"};gap:5px 28px;align-content:space-evenly;flex:1}
 .row{font-size:${wide ? 22 : 20}px;line-height:1.25;gap:8px}.row b{width:78px;text-align:right}.row span{flex:1}.row i{width:13px;height:13px;border-radius:50%}
 .chart{display:flex;align-items:stretch;gap:6px;flex:1;margin:14px 0 0}
 .tick{flex:1;display:flex;flex-direction:column;text-align:center;font-size:17px;color:#bad1c7;gap:7px}
 .rail{flex:1;display:flex;align-items:flex-end;justify-content:center}
 .rail i{width:100%;max-width:58px;background:#53b894;border-radius:6px 6px 0 0}
 .extra{display:flex;flex-direction:column;justify-content:space-evenly}
 .award-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
 .award-item{display:flex;align-items:center;gap:14px;padding:8px;background:#061f196b;border-radius:12px}
 .award-item img{width:66px;height:66px;border-radius:12px}
 .award-item .game{width:44px;object-fit:cover;border-radius:6px;margin-left:auto}
 .award-item small{display:block}
 .award-icons{display:grid;grid-template-columns:repeat(${long ? 6 : 8},1fr);gap:14px}
 .award-icons img{width:100%;aspect-ratio:1;max-height:${long ? 116 : 90}px;object-fit:contain;border-radius:14px}
 .honor{display:flex;gap:10px;align-items:center;font-size:22px}.honor b{flex:1}
 footer{border-top:1px solid #ffffff36;padding-top:10px;font-size:19px;color:#adc7bd}
 footer b{color:#c4ff8c;max-width:46%;white-space:normal;overflow-wrap:anywhere;font-size:${d.mark?.length > 22 ? 15 : 20}px;text-align:right}
 </style>${photo(img(hero, "backdrop") || img(hero, "poster"))}<main>
 <header><div class="brand">◉　GameScope<div class="profile"><span class="clip">${esc(d.nickname)}</span>${photo(d.avatar)}</div></div>
 <h1>${title}</h1><p>${labels[d.scope] || "全部平台"}　 /　 ${range}</p></header>
 <div class="metrics">${metrics.map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join("")}</div>
 <div class="rank"><div class="bar"><h2>游玩时长 TOP 5</h2><small>白金或全成就 · 共 ${d.honorCount ?? 0} 款</small></div>
 <div class="cards">${cards || '<p class="empty">暂无可排名的游玩时长</p>'}</div></div>
 <div class="graphs"><div class="box"><h3>${interval}游玩</h3><small>${best ? best[0] + "　峰值 " + time(best[1]) : "暂无可归入月份的记录"}</small>
 <div class="chart">${month.map(([k, v]) => `<div class="tick"><div class="rail"><i style="height:${(100 * v) / peak}%;background:${v === peak ? palette[0] : ""}"></i></div>${k.slice(-2)}</div>`).join("")}</div></div>
 <div class="box"><h3>游戏平台占比</h3><div class="stack">${totals.map(([, v], i) => `<div style="width:${d.value ? (v / d.value) * 100 : 0}%;background:${palette[i]}"></div>`).join("")}</div>
 <div class="legend">${totals.map(([p, v], i) => `<div class="row"><i style="background:${palette[i]}"></i><span>${labels[p]}</span>${time(v)}<b>${pct(v)}</b></div>`).join("")}</div></div></div>
 ${
   extra
     ? `<div class="extra"><div class="bar"><h2>成就与荣誉</h2><small>解锁 ${d.unlocks} 项</small></div>
 ${(d.honors || [])
   .slice(0, long ? 3 : 1)
   .map(
     (g: any) =>
       `<div class="honor"><b class="clip">${esc(g.name)}</b>${badges(g)}</div>`,
   )
   .join("")}
 ${
   long && awards.length
     ? `<div class="award-list">${awards
         .slice(0, 6)
         .map(
           (a: any) =>
             `<div class="award-item">${photo(img(a.id, "icon"))}<div class="clip">${esc(a.name)}<small class="clip">${esc(a.game)}</small></div>${photo(img(a.gameId, "poster"), "game")}</div>`,
         )
         .join("")}</div>`
     : awards.length
       ? `<div class="award-icons">${awards.map((a: any) => photo(img(a.id, "icon"))).join("")}</div>`
       : `<p>已知活跃日　${days.length || "—"}　　${days[0] ? days[0][0] + "　" + time(days[0][1]) : "暂无逐日记录"}</p>`
 }
 </div>`
     : ""
 }
 <footer><span>${d.demo ? "演示数据 · " : ""}${esc(d.zone)} · ${d.uncertain ? "部分时长未分配至单日" : "按已记录时长统计"} </span><b>${esc(d.mark)}</b></footer></main>`;
}
export async function render(browser: Browser, d: any) {
  const [width, height] = dimensions(d);
  const page = await browser.newPage({
    viewport: { width, height },
    javaScriptEnabled: false,
  });
  try {
    await page.route("**/*", (r) => r.abort());
    await page.setContent(html(d), { waitUntil: "load" });
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    if (
      await page.evaluate(
        () =>
          document.body.scrollHeight > innerHeight ||
          document.body.scrollWidth > innerWidth ||
          [...document.querySelectorAll("main,aside,section")].some(
            (el) =>
              el.scrollHeight > el.clientHeight + 2 ||
              el.scrollWidth > el.clientWidth + 2,
          ),
      )
    )
      throw Error("overflow");
    return await page.screenshot({ type: "png" });
  } finally {
    await page.close();
  }
}
