import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
assert.equal(process.env.DEMO, "true");
const root = "http://web/api/v1/";
let cookie = "";
async function call(path, data) {
  const r = await fetch(root + path, {
    method: data ? "POST" : "GET",
    headers: { cookie, "x-gamescope": "1", "content-type": "application/json" },
    body: data ? JSON.stringify(data) : undefined,
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  assert.equal(r.status, 200, path);
  if (path === "login") cookie = r.headers.get("set-cookie").split(";")[0];
  return path.endsWith("download")
    ? Buffer.from(await r.arrayBuffer())
    : r.json();
}
await call("login", {
  password: readFileSync("/run/secrets/admin", "utf8").trim(),
});
const stats = await call("dashboard?period=14");
assert.ok(stats.value > 0);
const psn = await call("dashboard?period=all&provider=psn");
assert.ok(psn.awards.some((x) => x.grade));
assert.ok(psn.library.every((x) => x.provider === "psn"));
await call("accounts/psn/sync", {});
for (const [format, page, w, h] of [
  ["3:4", "summary", 1080, 1440],
  ["9:16", "trophies", 1080, 1920],
  ["16:9", "trend", 1920, 1080],
]) {
  const job = await call("reports", { format, pages: [page], period: "14" });
  assert.equal(job.value, stats.value);
  let ready = false;
  for (let i = 0; i < 75; i++) {
    await wait(1200);
    const status = await call("reports/" + job.id);
    assert.notEqual(status.state, "failed", "render failed");
    if (status.state === "ready") {
      ready = true;
      break;
    }
  }
  assert.ok(ready);
  const img = await call("reports/" + job.id + "/download");
  assert.equal(img.subarray(1, 4).toString(), "PNG");
  assert.equal(img.readUInt32BE(16), w);
  assert.equal(img.readUInt32BE(20), h);
  console.log("PASS", format, page, img.length, "bytes", job.value, "seconds");
}
for (let i = 0; i < 30; i++) {
  if ((await call("psn")).job?.status !== "queued") break;
  await wait(1000);
}
assert.equal((await call("psn")).job.status, "success");
console.log("PASS PSN demo sync and report worker");
