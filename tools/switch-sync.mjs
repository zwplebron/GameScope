import { execFileSync as run } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import {
  combinedForeground,
  foreground,
  daily,
  csv,
  normalizeDays,
} from "./switch-import.mjs";
const ask = (prompt, secret = false) =>
  run(
    "/bin/bash",
    [
      "-c",
      "read -r " +
        (secret ? "-s " : "") +
        '-p "$1" value || exit 1; echo >&2; printf "%s" "$value"',
      "ask",
      prompt,
    ],
    { stdio: ["inherit", "pipe", "inherit"], encoding: "utf8" },
  );
function choose(list, label) {
  if (!list.length) throw Error();
  list.forEach((x, i) => console.log(i + 1, label(x)));
  const item =
    list.length === 1 ? list[0] : list[Number(ask("请选择序号：")) - 1];
  if (!item) throw Error();
  return item;
}
import { writeFileSync } from "node:fs";
function progress(value) {
  writeFileSync(
    process.argv[2] === "android"
      ? ".local/android-progress"
      : ".local/ns/progress",
    value,
    { mode: 0o600 },
  );
}
let stage = "设备检查";
function android() {
  const serial = process.argv[3];
  if (!serial) throw Error();
  const shell = (cmd) =>
    run("adb", ["-s", serial, "shell", cmd], {
      encoding: "utf8",
      maxBuffer: 8000000,
      timeout: 60000,
    }).trim();
  const packages = shell("pm list packages com.xih.fysg")
    .split(/\s+/)
    .map((s) => s.replace(/^package:/, ""))
    .filter((s) => /^com\.xih\.fysg(?:\.pad)?$/.test(s));
  const pkg = process.argv.includes("--both")
    ? null
    : process.argv.includes("--pad")
      ? "com.xih.fysg.pad"
      : choose(packages, String);
  if (!packages.length || (pkg && !packages.includes(pkg))) throw Error();
  const zone = shell("getprop persist.sys.timezone");
  stage = "读取安卓前台事件";
  const events = shell(
    `dumpsys usagestats | grep -E 'type=.*package=${pkg === "com.xih.fysg.pad" ? "com[.]xih[.]fysg[.]pad" : "com[.]xih[.]fysg"}|SCREEN_NON_INTERACTIVE|KEYGUARD_SHOWN|DEVICE_SHUTDOWN|DEVICE_STARTUP'`,
  );
  return {
    rows: pkg
      ? foreground(events, pkg, zone)
      : combinedForeground(events, packages, zone),
  };
}
async function nintendo() {
  stage = "加载 nxapi";
  const base = "../.local/ns/node_modules/nxapi/dist/";
  const { addUserAgent } = await import(base + "exports/index.js");
  addUserAgent("GameScope/1.0");
  const { default: Moon, ZNMA_CLIENT_ID: client_id } = await import(
    base + "api/moon.js"
  );
  const { getNintendoAccountSessionToken } = await import(base + "api/na.js");
  const keychain = ".local/ns/ns-keychain";
  stage = "读取 Mac 钥匙串";
  const saved = JSON.parse(
    run(keychain, ["load"], { encoding: "utf8" }) || "null",
  );
  async function authorize() {
    const state = randomBytes(32).toString("base64url"),
      verifier = randomBytes(32).toString("base64url");
    const redirect_uri = "npf" + client_id + "://auth";
    const params = new URLSearchParams({
      client_id,
      state,
      redirect_uri,
      scope:
        "openid user user.mii moonUser:administration moonOwnedDevice:administration moonDailySummary",
      response_type: "session_token_code",
      session_token_code_challenge: createHash("sha256")
        .update(verifier)
        .digest("base64url"),
      session_token_code_challenge_method: "S256",
    });
    stage = "任天堂登录回调校验";
    console.log(
      "使用非官方 nxapi 仅读取设备、账号与每日游玩记录。请在任天堂页面登录，右键复制「选择此人」的链接，勿发给他人。",
    );
    run("open", [
      "https://accounts.nintendo.com/connect/1.0.0/authorize?" + params,
    ]);
    progress("等待任天堂授权链接");
    const link = new URL(ask("粘贴本人授权链接（不回显）：", true));
    const response = new URLSearchParams(link.hash.slice(1));
    if (
      link.protocol + "//" + link.host !== redirect_uri ||
      response.get("state") !== state ||
      !response.get("session_token_code")
    )
      throw Error();
    stage = "任天堂授权";
    const token = await getNintendoAccountSessionToken(
      response.get("session_token_code"),
      verifier,
      client_id,
    );
    return token.session_token;
  }
  const session = saved?.session ?? (await authorize());
  stage = "验证任天堂登录状态";
  const { data } = await Moon.createWithSessionToken(session);
  if (!saved && !process.argv.includes("--preview")) {
    stage = "缓存已验证授权";
    run(keychain, ["save"], { input: JSON.stringify({ session }) });
  }
  async function read(path) {
    const token = data.nintendoAccountToken.id_token;
    if (!token) throw Error();
    const res = await fetch("https://app.lp1.znma.srv.nintendo.net/" + path, {
      redirect: "error",
      signal: AbortSignal.timeout(20000),
      headers: {
        Authorization: "Bearer " + token,
        "X-Moon-App-Id": "com.nintendo.znma",
        "X-Moon-Os": "ANDROID",
        "X-Moon-Os-Version": "34",
        "X-Moon-App-Display-Version": "2.7.0",
        "X-Moon-App-Internal-Version": "740",
        "X-Moon-TimeZone": "Asia/Shanghai",
        "X-Moon-App-Language": "zh-CN",
        "X-Moon-Os-Language": "zh-CN",
        "User-Agent":
          "moon_ANDROID/2.7.0 (com.nintendo.znma; build:740; ANDROID 34)",
      },
    });
    const body = await res.json().catch(() => null);
    if (!res.ok || !body || body.errorCode)
      throw Object.assign(new Error(), {
        response: { status: res.status },
        data: body,
      });
    return body;
  }
  stage = "请求家长监护主机列表";
  const devices = (await read("v3/actions/user/fetchOwnedDevices"))
    .ownedDevices;
  if (!Array.isArray(devices)) {
    stage = "主机列表返回格式有变化";
    throw Error();
  }
  if (!devices.length) {
    stage = "任天堂返回 0 台主机，请核对手机 App 的家长账号";
    throw Error();
  }
  stage = "选择已关联主机";
  const device = saved?.deviceId
    ? devices.find((d) => d.deviceId === saved.deviceId)
    : choose(devices, (d) => d.label || "Switch");
  if (!device?.deviceId) throw Error();
  stage = "读取每日记录";
  const days = normalizeDays(
    (
      await read(
        "v2/actions/playSummary/fetchDailySummaries?deviceId=" +
          encodeURIComponent(device.deviceId),
      )
    ).dailySummaries,
  );
  const players = new Map(
    days
      .flatMap((d) => d.devicePlayers ?? [])
      .filter((p) => p.playerId)
      .map((p) => [p.playerId, p.nickname]),
  );
  console.log("已验证账号", data.user.nickname);
  stage = "选择本人玩家";
  let id = saved?.playerId ?? null;
  if (!id && players.size) {
    const entries = [...players];
    entries.forEach(([, name], i) => console.log(i + 1, name));
    const index = Number(
      ask("请选择你自己的玩家序号，未列出请填 0 仅绑定主机："),
    );
    if (!Number.isInteger(index) || index < 0 || index > entries.length)
      throw Error();
    if (index) id = entries[index - 1][0];
  }
  const nickname =
    (id && players.get(id)) || saved?.nickname || data.user.nickname;
  if (!id) console.log("暂无本人记录，暂时只绑定主机。");
  if (
    !process.argv.includes("--preview") &&
    (!saved?.deviceId || id !== saved.playerId)
  ) {
    stage = "保存 Mac 钥匙串";
    run(keychain, ["save"], {
      input: JSON.stringify({
        session,
        deviceId: device.deviceId,
        playerId: id,
        nickname,
      }),
    });
    console.log("任天堂授权已保存到本机钥匙串。");
  }
  return {
    rows: id ? daily(days, id) : [],
    profile: {
      platform: "nintendo",
      mode: "local",
      handle: data.user.nickname,
      nickname,
    },
  };
}
async function sync() {
  const { rows, profile } =
    process.argv[2] === "android"
      ? android()
      : process.argv[2] === "nintendo"
        ? await nintendo()
        : (() => {
            throw Error();
          })();
  console.log(
    "可导入",
    rows.length,
    "条，共",
    rows.reduce((n, r) => n + r[6], 0),
    "秒。已有重叠记录将跳过。",
  );
  if (!rows.length && !profile) return;
  if (process.argv.includes("--preview")) return;
  const origin = process.env.GAMESCOPE_ORIGIN;
  if (
    !origin ||
    new URL(origin).protocol !== "https:" ||
    new URL(origin).origin !== origin
  )
    throw Error();
  console.log(
    origin,
    profile
      ? "个人库只接收昵称和游玩记录，任天堂授权保存在 Mac 钥匙串。"
      : "仅导入封叶三国记录。",
  );
  let cookie = "";
  async function request(path, body) {
    const res = await fetch(origin + "/api/v1/" + path, {
      method: body ? "POST" : "GET",
      headers: {
        "x-gamescope": "1",
        "content-type": "application/json",
        cookie,
      },
      redirect: "error",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw Error();
    if (path === "login") {
      cookie = res.headers.get("set-cookie").split(";")[0];
      if (!/^gs=[a-f0-9]{64}$/.test(cookie)) throw Error();
    }
    return res.json();
  }
  stage = "GameScope 登录";
  progress("等待 GameScope 登录，记录数 " + rows.length);
  await request("login", {
    login: ask("GameScope 管理员账号："),
    password: ask("GameScope 密码（不回显）：", true),
  });
  if (profile) {
    stage = "核对账号资料";
    const existing = (await request("profiles")).find(
      (p) => p.provider === "nintendo",
    );
    if (
      !existing ||
      (existing.mode === "local" &&
        existing.handle === profile.handle &&
        existing.nickname === existing.handle &&
        !existing.avatar)
    )
      await request("profiles", profile);
    else if (
      existing.handle !== profile.handle ||
      existing.nickname !== profile.nickname
    )
      throw Error();
  }
  let inserted = 0;
  for (let i = 0; i < rows.length; i += 1000) {
    stage = "导入预览";
    const part = rows.slice(i, i + 1000);
    const { id, count } = await request("imports/preview", { csv: csv(part) });
    if (!id || count !== part.length) throw Error();
    stage = "提交记录";
    const { added } = await request("imports/" + id + "/commit", {});
    inserted += added;
    console.log("批次", id, "新增", added, "条");
  }
  progress("同步完成，新增 " + inserted + "，预览记录数 " + rows.length);
  console.log("同步完成");
}
sync().catch((error) => {
  const status = error.response?.status;
  if (Number.isInteger(status)) stage += " HTTP " + status;
  const kind = error.data?.type?.split?.("/").pop();
  if (
    [
      "insufficient_scope",
      "forbidden",
      "invalid_token",
      "firmware_update_required",
      "invalid_params",
      "version_update_required",
    ].includes(kind)
  )
    stage += " " + kind;
  if (/^[A-Za-z0-9_-]{1,24}$/.test(error.data?.errorCode ?? ""))
    stage += " 错误码 " + error.data.errorCode;
  if (
    [
      "ENOTFOUND",
      "ETIMEDOUT",
      "ECONNRESET",
      "ECONNREFUSED",
      "EAI_AGAIN",
    ].includes(error.code)
  )
    stage += " " + error.code;
  if (error.name === "AbortError") stage += " 网络超时";
  progress("未完成 " + stage);
  console.error("未完成，失败步骤为", stage);
  process.exitCode = 1;
});
