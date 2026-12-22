import { test } from "node:test";
import assert from "node:assert/strict";
test("Steam schema maps by API code and restricts remote artwork", async () => {
  process.env.DATABASE_URL = "postgres://localhost/test";
  const { platformImage, steamIcons, candidates, storeImages, iconUrls } =
    await import("../apps/worker/assets.ts");
  assert.throws(() => platformImage("https://example.org/x"));
  assert.throws(() => platformImage("https://steamstatic.com.example.org/x"));
  assert.equal(
    candidates("", "https://image.api.playstation.com/a", "poster").length,
    1,
  );
  assert.ok(
    iconUrls(
      "https://steamcdn-a.akamaihd.net/steamcommunity/public/images/apps/1/x.jpg",
    ).length > 1,
  );
  assert.equal(
    iconUrls(
      "https://steamcdn-a.akamaihd.net/steamcommunity/public/images/apps/1/x.jpg",
    )[0],
    "https://shared.fastly.steamstatic.com/community_assets/images/apps/1/x.jpg",
  );
  const old = globalThis.fetch;
  try {
    globalThis.fetch = async () =>
      Response.json({
        response: {
          store_items: [
            {
              appid: 123,
              assets: {
                library_capsule: "f".repeat(40) + "/library_capsule.jpg",
              },
            },
          ],
        },
      });
    assert.ok(
      (await storeImages(["123"]))
        .get("123poster")?.[0]
        .endsWith("/library_capsule.jpg"),
    );
    globalThis.fetch = async (url) => {
      assert.match(String(url), /GetSchemaForGame\/v2/);
      return Response.json({
        game: {
          availableGameStats: {
            achievements: [
              {
                name: "first",
                icon: "http://cdn.cloudflare.steamstatic.com/abc.jpg",
              },
              { name: "bad", icon: "file:///x" },
            ],
          },
        },
      });
    };
    assert.deepEqual(await steamIcons("123", "test"), [
      { code: "first", icon: "https://cdn.cloudflare.steamstatic.com/abc.jpg" },
    ]);
  } finally {
    globalThis.fetch = old;
  }
});
