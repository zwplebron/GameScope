import { test } from "node:test";
import assert from "node:assert/strict";
import { profile } from "../packages/providers/profiles.ts";
test("profile parsing and account isolation", async () => {
  const original = globalThis.fetch;
  const read = (k: string) =>
    k === "STEAM_ID"
      ? "12345678901234567"
      : k === "EPIC_ID"
        ? "a".repeat(32)
        : "fixture";
  try {
    globalThis.fetch = async () =>
      Response.json({
        response: {
          players: [
            {
              steamid: read("STEAM_ID"),
              personaname: "测试",
              avatarfull: "https://example.org/icon",
            },
          ],
        },
      });
    assert.equal((await profile("steam", read)).nickname, "测试");
    await assert.rejects(profile("steam", () => "0".repeat(17)));
    globalThis.fetch = async () =>
      Response.json({
        profileUsers: [
          {
            id: "123",
            settings: [
              { id: "Gamertag", value: "Player" },
              { id: "GameDisplayPicRaw", value: "https://example.org/avatar" },
            ],
          },
        ],
      });
    assert.equal(
      (await profile("xbox", read)).avatar,
      "https://example.org/avatar",
    );
    globalThis.fetch = async () =>
      Response.json([
        { accountId: read("EPIC_ID"), displayName: "Epic Player" },
      ]);
    assert.equal((await profile("epic", read)).nickname, "Epic Player");
    globalThis.fetch = async () =>
      Response.json({
        onlineId: "PS Player",
        avatars: [{ size: "xl", url: "https://example.org/ps" }],
      });
    assert.equal((await profile("psn", read)).nickname, "PS Player");
    await assert.rejects(profile("psn", () => ""));
    globalThis.fetch = async () => Response.json({ id: "42", nickname: "Mii" });
    assert.equal((await profile("nintendo", read)).nickname, "Mii");
    globalThis.fetch = async () =>
      Response.json({ playerId: "abc", displayName: "Play" });
    assert.equal((await profile("android", read)).nickname, "Play");
  } finally {
    globalThis.fetch = original;
  }
});
