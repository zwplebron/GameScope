import EmbeddedPostgres from "embedded-postgres";
import { resolve } from "node:path";
import { readFileSync, existsSync } from "node:fs";
import { createServer } from "vite";
const root = resolve(".local/desktop");
const password = readFileSync("secrets/db", "utf8").trim();
process.umask(0o077);
const pg = new EmbeddedPostgres({
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", "127.0.0.1"],
  databaseDir: root,
  user: "postgres",
  password,
  port: 55487,
  persistent: true,
  onLog: () => {},
});
Object.assign(process.env, {
  DATABASE_URL: "postgres://postgres@127.0.0.1:55487/postgres",
  ADMIN_PASSWORD_FILE: resolve("secrets/admin"),
  DB_PASSWORD_FILE: resolve("secrets/db"),
  DEMO: "true",
  APP_TZ: "Asia/Shanghai",
});
if (!existsSync(root + "/PG_VERSION")) await pg.initialise();
await pg.start();
const { pool, init } = await import("../packages/db/index.ts");
const { build } = await import("./api/index.ts");
const { tick } = await import("./worker/index.ts");
const { reportTick } = await import("./report-worker/index.ts");
const { psnTick } = await import("./worker/psn.ts");
const api = build();
const web = await createServer({
  root: "apps/web",
  server: {
    host: "127.0.0.1",
    port: 8787,
    strictPort: true,
    fs: { strict: true, allow: [resolve("apps/web"), resolve("node_modules")] },
  },
});
let timer: NodeJS.Timeout;
async function stop() {
  clearInterval(timer);
  await web.close();
  await api.close();
  await pool.end();
  await pg.stop();
}
try {
  await init();
  await api.listen({ host: "127.0.0.1", port: 3000 });
  await web.listen();
  timer = setInterval(
    () =>
      Promise.all([tick(), psnTick(), reportTick()]).catch(() =>
        console.error("同步失败"),
      ),
    3000,
  );
  console.log("GameScope http://localhost:8787 · 管理密码保存在 secrets/admin");
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
} catch (e) {
  await stop();
  throw e;
}
