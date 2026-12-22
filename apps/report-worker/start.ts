import { reportTick } from "./index.ts";
for (;;) {
  try {
    await reportTick();
  } catch {
    console.error("报告任务失败");
  }
  await new Promise((r) => setTimeout(r, 2000));
}
