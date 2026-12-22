import test from "node:test";
import assert from "node:assert/strict";
import { lifetimeStats } from "../apps/web/lifetime.ts";

test("累计时长区分未知、未玩及跨平台合并，不重复计算版本", () => {
  const game = { id: "a", provider: "steam", lifetime: null };
  assert.equal(lifetimeStats([game]).value, null);
  const zero = { ...game, id: "z", lifetime: "0" };
  assert.equal(lifetimeStats([zero]).value, 0);
  const stats = lifetimeStats([
    game,
    zero,
    { ...game, id: "b", lifetime: "900" },
    { ...game, id: "c", work_id: "w", lifetime: "600" },
    { ...game, id: "d", work_id: "w", provider: "psn", lifetime: 420 },
  ]);
  assert.equal(stats.value, 1920);
  assert.deepEqual(stats.platforms, { steam: 1500, psn: 420 });
  assert.deepEqual(stats.ranking, [
    { id: "c", value: 1020, versions: 2 },
    { id: "b", value: 900, versions: 1 },
  ]);
});
