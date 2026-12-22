import { refreshAssets } from "./assets.ts";
import { psnTick } from "./psn.ts";
import { refreshProfiles } from "./profiles.ts";
import { init } from "../../packages/db/index.ts";
import { tick } from "./index.ts";
await init();
async function psLoop() {
  for (;;) {
    try {
      await psnTick();
    } catch {
      console.error("PSN 同步失败");
    }
    await new Promise((r) => setTimeout(r, 10000));
  }
}
void psLoop();
async function assetsLoop() {
  for (;;) {
    try {
      await refreshAssets();
    } catch {
      console.error("图片缓存待重试");
    }
    await new Promise((r) => setTimeout(r, 3600000));
  }
}
void assetsLoop();
for (;;) {
  try {
    await Promise.all([tick(), refreshProfiles()]);
  } catch {
    console.error("同步事务失败");
  }
  await new Promise((r) => setTimeout(r, 10000));
}
