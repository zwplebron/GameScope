import { test } from "node:test";
import assert from "node:assert/strict";
import { pages, seconds, psn } from "../packages/providers/psn.ts";
test("ISO durations remain unknown when absent, round fractional seconds", () => {
  assert.equal(seconds(null), null);
  assert.equal(seconds("PT100H"), 360000);
  assert.equal(seconds("P4DT6H"), 367200);
  assert.equal(seconds("PT1H2M0.51S"), 3721);
  for (const v of ["-PT1H", "PT", "P2M", "PT-5M", "3h", "P1DT"])
    assert.throws(() => seconds(v));
});
test("incomplete pages and repeating offsets reject", async () => {
  await assert.rejects(
    pages(async () => ({ items: [1], totalItemCount: 2, nextOffset: 0 })),
  );
  await assert.rejects(pages(async () => ({ items: [], totalItemCount: 1 })));
});
test("PSN pagination, duplicate titles, metadata, DLC and unlock evidence", async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = async (url) => {
      const u = new URL(String(url)),
        i = Number(u.searchParams.get("offset"));
      if (u.pathname.endsWith("/titles"))
        return Response.json({
          titles: [{ titleId: "PPSA1", name: "Game" }],
          totalItemCount: 2,
          nextOffset: i + 1,
        });
      if (u.pathname.endsWith("/titles/trophyTitles")) {
        assert.equal(u.searchParams.get("npTitleIds"), "PPSA1");
        return Response.json({
          titles: [
            {
              npTitleId: "PPSA1",
              trophyTitles: [{ npCommunicationId: "NPWR1" }],
            },
          ],
        });
      }
      if (u.pathname.endsWith("/trophies"))
        return Response.json({
          totalItemCount: 2,
          nextOffset: i + 1,
          trophies: [
            {
              trophyId: i,
              trophyGroupId: "001",
              trophyType: "gold",
              trophyName: "gold",
              earned: !i,
              earnedDateTime: "2026-01-01T00:00:00Z",
              trophyEarnedRate: "1.6",
            },
          ],
        });
      throw Error("unexpected");
    };
    const api = psn("fixture", 0);
    assert.equal((await api.games()).length, 1);
    assert.equal((await api.links(["PPSA1"]))[0].npTitleId, "PPSA1");
    await assert.rejects(api.links(Array(6).fill("x")));
    const a = await api.trophies({
      npCommunicationId: "NPWR1",
      npServiceName: "trophy2",
    } as any);
    assert.equal(a.length, 2);
    assert.equal(a[0].rarity, 1.6);
    assert.equal(a[0].group, "001");
    assert.equal(a[1].unlocked, null);
  } finally {
    globalThis.fetch = original;
  }
});
test("PSN verifies the exact account independently of optional profile fields", async () => {
  const original = globalThis.fetch;
  const id = "12345678901234567890";
  let summary: unknown = { accountId: id };
  let unavailable = false;
  const calls: string[] = [];
  try {
    globalThis.fetch = async (url) => {
      const path = new URL(String(url)).pathname;
      calls.push(path);
      if (path.endsWith("/me/trophySummary")) return Response.json(summary);
      if (unavailable)
        return Response.json(
          { error: { message: "private" } },
          { status: 403 },
        );
      return Response.json({
        onlineId: "Player",
        avatars: [{ url: "https://example.org/avatar" }],
      });
    };
    const api = psn("fixture", 0);
    assert.equal(await api.accountId(), id);
    assert.equal(calls.length, 1);
    assert.deepEqual(await api.identity(), {
      id,
      name: "Player",
      avatar: "https://example.org/avatar",
    });
    assert.ok(calls.at(-1)?.endsWith("/" + id + "/profiles"));
    unavailable = true;
    assert.deepEqual(await api.identity(), { id, name: null, avatar: null });
    for (summary of [
      { error: {} },
      { accountId: "me" },
      { accountId: Number(id) },
    ])
      await assert.rejects(api.identity());
  } finally {
    globalThis.fetch = original;
  }
});
