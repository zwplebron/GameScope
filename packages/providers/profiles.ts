import { getProfileFromAccountId } from "psn-api";
import { z } from "zod";
type ReadSecret = (key: string) => string;
async function json(url: string, headers: Record<string, string> = {}) {
  const r = await fetch(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw Error();
  return r.json();
}
export async function profile(p: string, read: ReadSecret) {
  const token = read(
    p.toUpperCase() + (p === "steam" || p === "xbox" ? "_KEY" : "_TOKEN"),
  );
  if (!token) throw Error();
  let nickname, avatar, handle: string;
  switch (p) {
    case "steam": {
      handle = z
        .string()
        .regex(/^\d{17}$/)
        .parse(read("STEAM_ID"));
      const data = await json(
        "https://api.steampowered.com/ISteamUser/GetPlayerSummaries/v2/?" +
          new URLSearchParams({ key: token, steamids: handle }),
      );
      const player = data.response.players.find(
        (x: any) => x.steamid === handle,
      );
      nickname = player.personaname;
      avatar = player.avatarfull || player.avatar;
      break;
    }
    case "xbox": {
      const user = (
        await json("https://api.xbl.io/v2/account", {
          "X-Authorization": token,
        })
      ).profileUsers[0];
      handle = user.id;
      const settings = Object.fromEntries(
        user.settings.map((x: any) => [x.id, x.value]),
      );
      nickname = settings.Gamertag || settings.GameDisplayName;
      avatar = settings.GameDisplayPicRaw || settings.PublicGamerpic;
      break;
    }
    case "psn": {
      const user = await getProfileFromAccountId({ accessToken: token }, "me");
      handle = nickname = user.onlineId;
      avatar =
        user.avatars?.find((x) => x.size === "xl")?.url ||
        user.avatars?.at(-1)?.url;
      break;
    }
    case "nintendo": {
      const user = await json(
        "https://api.accounts.nintendo.com/2.0.0/users/me",
        { Authorization: "Bearer " + token },
      );
      handle = user.id;
      nickname = user.nickname;
      avatar = user.imageUri || user.mii?.imageUri;
      const m = user.mii;
      if (
        !avatar &&
        m?.imageOrigin === "cdn-mii.accounts.nintendo.com" &&
        m.id &&
        m.etag
      )
        avatar =
          "https://cdn-mii.accounts.nintendo.com/1.0.0/miis/" +
          encodeURIComponent(m.id) +
          "/image/" +
          encodeURIComponent(m.etag) +
          ".png?width=160";
      break;
    }
    case "android": {
      const user = await json(
        "https://games.googleapis.com/games/v1/players/me",
        { Authorization: "Bearer " + token },
      );
      handle = user.playerId;
      nickname = user.displayName;
      avatar = user.avatarImageUrl;
      break;
    }
    case "epic": {
      handle = z
        .string()
        .regex(/^[a-f0-9]{32}$/i)
        .parse(read("EPIC_ID"));
      const result = await json(
        "https://api.epicgames.dev/epic/id/v2/accounts?accountId=" + handle,
        { Authorization: "Bearer " + token },
      );
      const user = result.find((x: any) => x.accountId === handle);
      nickname = user.displayName;
      break;
    }
    default:
      throw Error();
  }
  return {
    nickname: z.string().min(1).max(128).parse(nickname),
    handle: z.string().min(1).max(128).parse(handle),
    avatar:
      typeof avatar === "string" && avatar.startsWith("https://")
        ? avatar
        : null,
  };
}
