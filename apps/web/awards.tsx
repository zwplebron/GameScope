import React, { useState } from "react";
import { Picture, platforms } from "./gallery";
export function Honors({ g }: any) {
  return (
    <>
      {g.platinum && <em className="honor platinum">♛ 白金</em>}
      {g.perfect && <em className="honor perfect">★ 全成就</em>}
    </>
  );
}
export function Icon({ a }: any) {
  const [bad, fail] = useState(false);
  const url = a.cached
    ? "/api/v1/media/" + a.id + "/icon?v=" + a.cached
    : a.icon;
  return (
    <span
      className={"award-icon " + (a.earned ? "" : "locked ") + (a.grade || "")}
      title={a.name}
      aria-label={a.name}
    >
      {url && !bad ? (
        <img
          alt={a.name}
          loading="lazy"
          referrerPolicy="no-referrer"
          src={url}
          onError={() => fail(true)}
        />
      ) : (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
        >
          <path d="M6 3h12v6a6 6 0 0 1-12 0zM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-5 1h10" />
        </svg>
      )}
    </span>
  );
}
export function Medals({ rows, library, openGame, fmt }: any) {
  const [limit, more] = useState(36);
  const lookup = new Map(library.map((g: any) => [g.id, g]));
  if (!rows.length) return <p>暂无可验证记录</p>;
  return (
    <>
      <div className="medals">
        {rows.slice(0, limit).map((a: any) => {
          const g: any = lookup.get(a.game);
          return (
            <button
              className="award-row"
              key={a.id}
              onClick={() => openGame(g)}
            >
              <Icon a={a} />
              <span>
                <b>{a.name}</b>
                <small>{g.name}</small>
                <small>
                  {a.earned
                    ? a.unlocked
                      ? fmt(a.unlocked)
                      : "已解锁"
                    : "未解锁"}
                </small>
              </span>
              <Picture g={g} cls="award-cover" />
            </button>
          );
        })}
      </div>
      {rows.length > limit && (
        <button className="mt-4" onClick={() => more(limit + 60)}>
          显示更多 · 剩余 {rows.length - limit} 项
        </button>
      )}
    </>
  );
}
export function AwardWall({ d, openGame, fmt }: any) {
  const [filter, setFilter] = useState("earned"),
    [id, choose] = useState("");
  const library = d.library
    .filter((g: any) => g.awardCount > 0)
    .sort(
      (a: any, b: any) =>
        b.platinum - a.platinum ||
        b.perfect - a.perfect ||
        b.earnedCount - a.earnedCount,
    );
  const selected = library.find((g: any) => g.id === id);
  const winners = library.filter((g: any) => g.perfect || g.platinum);
  const rows = d.awards.filter(
    (a: any) =>
      (!selected || a.game === id) &&
      (filter === "all" || a.earned === (filter === "earned")),
  );
  return (
    <>
      {!!winners.length && (
        <section className="mb-4">
          <h3>荣誉陈列</h3>
          <div className="showcase">
            {winners.map((g: any) => (
              <button key={g.id} onClick={() => openGame(g)}>
                <Picture g={g} cls="award-cover" />
                <span>
                  {g.name}
                  <br />
                  <Honors g={g} />
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
      <section>
        <h3>
          全部成就 · 已解锁 {d.awards.filter((a: any) => a.earned).length} /{" "}
          {d.awards.length}
        </h3>
        <div className="flex gap-2 flex-wrap my-4">
          <select
            aria-label="成就游戏"
            value={selected?.id || ""}
            onChange={(e) => choose(e.target.value)}
          >
            <option value="">全部游戏</option>
            {library.map((g: any) => (
              <option key={g.id} value={g.id}>
                {platforms[g.provider]} · {g.name} ({g.earnedCount}/
                {g.awardCount})
              </option>
            ))}
          </select>
          <select
            aria-label="解锁状态"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="earned">已解锁</option>
            <option value="locked">未解锁</option>
            <option value="all">全部状态</option>
          </select>
        </div>
        <div className="award-wall">
          <Medals key={id + filter} {...{ rows, library, openGame, fmt }} />
        </div>
      </section>
    </>
  );
}
