import * as sdk from "psn-api";
import { storeSession } from "./psn.ts";
import { pool, demo, db } from "../../packages/db/index.ts";
import { sql } from "drizzle-orm";
import { psn } from "../../packages/providers/psn.ts";
let stage = "input";
try {
  if (demo || process.stdin.isTTY) throw Error();
  let value = "";
  for await (const chunk of process.stdin) value += chunk;
  stage = "authorization";
  const code = await sdk.exchangeNpssoForAccessCode(value.trim());
  if (!code) throw Error();
  stage = "token";
  const tokens = await sdk.exchangeCodeForAccessToken(code);
  if (!tokens.accessToken || !tokens.refreshToken || !(tokens.expiresIn > 0))
    throw Error();
  stage = "identity";
  const id = await psn(tokens.accessToken).accountId();
  stage = "account";
  if (
    (
      await db.execute(
        sql`select id from accounts where provider='psn' and external_id<>${id}`,
      )
    ).rowCount
  )
    throw Error();
  stage = "session";
  await storeSession(tokens);
  stage = "queue";
  await db.execute(
    sql`insert into sync_runs(provider,status) values('psn','queued') on conflict do nothing`,
  );
  console.log("PSN 授权成功，已排队同步");
} catch {
  console.error("授权失败 · " + stage);
  process.exitCode = 1;
} finally {
  await pool.end();
}
