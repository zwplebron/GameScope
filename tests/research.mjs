import test from "node:test";
import assert from "node:assert/strict";
import samples from "../packages/providers/fixtures.json" with { type: "json" };
import { delta } from "../packages/domain/delta.js";
import { readFileSync } from "node:fs";
test("matrix covers synthetic sources, no inferred Xbox duration", () => {
  const doc = readFileSync("docs/provider-validation.md", "utf8");
  for (const id in samples) assert.ok(doc.includes("|" + id + "|"));
  assert.equal(samples.xbox.seconds, null);
  assert.equal(samples.psn.values[0], "PT2H5M");
});
test("baseline, increment, replay, correction and recovery", () => {
  let high = null;
  assert.deepEqual(
    samples.steam.values.map((v) => {
      const d = delta(high, v * 60);
      high = d.high;
      return d.added;
    }),
    [0, 7200, 0, 0, 0],
  );
  assert.throws(() => delta(null, -1));
});
