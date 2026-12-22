import { randomBytes, createHash } from "node:crypto";
import assert from "node:assert/strict";
import { sql } from "drizzle-orm";
import { db } from "../packages/db/index.ts";
import { build } from "../apps/api/index.ts";
export async function padTest() {
  const api = build(),
    cookie = "gs=" + randomBytes(32).toString("hex");
  await db.execute(
    sql`insert into sessions(hash,expires) values(${createHash("sha256").update(cookie.slice(3)).digest("hex")},now()+interval '5 minutes')`,
  );
  const post = (
    path: string,
    payload: object,
    headers: Record<string, string> = {},
  ) =>
    api.inject({
      method: "POST",
      url: "/api/v1/" + path,
      headers: { "x-gamescope": "1", ...headers },
      payload,
    });
  const { code } = (await post("devices/code", {}, { cookie })).json();
  const { token } = (await post("devices/pair", { code })).json();
  assert.equal((await post("devices/pair", { code })).statusCode, 401);
  const auth = { authorization: "Bearer " + token },
    rows = [{ start: 1700000000, end: 1700000040 }];
  const path = "ingest/activities";
  assert.equal((await post(path, { rows })).statusCode, 401);
  assert.deepEqual((await post(path, { rows }, auth)).json(), {
    added: 1,
    ack: 1,
  });
  assert.deepEqual((await post(path, { rows }, auth)).json(), {
    added: 0,
    ack: 1,
  });
  assert.equal(
    (await post(path, { rows: [{ start: 1700000010, end: 1700000050 }] }, auth))
      .statusCode,
    400,
  );
  const read = async () =>
    Number(
      (
        await db.execute(
          sql`select lifetime from games where external_id='com.xih.fysg.pad'`,
        )
      ).rows[0].lifetime,
    );
  await db.execute(
    sql`insert into snapshots(game,captured,lifetime,review) select id,to_timestamp(1700000060),50000,false from games where external_id='com.xih.fysg.pad'`,
  );
  assert.equal(await read(), 50000);
  await db.execute(sql`insert into activities(game,started,ended,seconds,kind,source) select id,to_timestamp(1699900000),to_timestamp(1700000060),50000,'day','pad-baseline' from games where external_id='com.xih.fysg.pad'`);
  const extra = { rows: [{ start: 1700000050, end: 1700000080 }] };
  assert.equal((await post(path, extra, auth)).json().added, 1);
  assert.equal(await read(), 50020);
  assert.equal((await post(path, extra, auth)).json().added, 0);
  assert.equal(await read(), 50020);
  const { dashboard } = await import("../apps/api/dashboard.ts");
  assert.equal(
    (await dashboard({ provider: "android", period: "all" })).value,
    50020,
  );
  assert.equal(
    (await dashboard({ provider: "nintendo", period: "all" })).platforms
      .nintendo,
    0,
  );
  await post("devices/revoke", {}, { cookie });
  assert.equal((await post(path, { rows }, auth)).statusCode, 401);
  await api.close();
  console.log("Pad pairing, replay, overlap and revocation OK");
}
