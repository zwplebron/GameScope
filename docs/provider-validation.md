# Phase 0 能力矩阵
仅合成样本 packages/providers/fixtures.json。未授权，所有真实字段均为 unavailable，未完成真实分页、刷新、覆盖或官方界面对照。tested 仅指明确标注的离线测试。只使用本人授权，接入前核对最新许可，第三方 SDK 不代表平台批准。

|来源|状态|候选证据、限制与下一步（参考编号见下）|
|---|---|---|
|steam|blocked|1–2，离线分钟差分 tested。本人本地配置 Key 与字符串 ID 后对照库数量、隐私、累计、近两周和解锁时间。无设备证据不拆 Deck|
|psn|blocked|3–5，交互授权后验证刷新、分页、ISO 时长与版本奖杯组，失败转 CSV|
|nintendo|experimental|6–8，确认本人主机后再试 nxapi，核对成员、日界与延迟，否则按官方界面转录|
|xbox|blocked|9–10，先确认第三方许可和本人授权，对照分页及单游戏时长，缺失不补零|
|epic|manual-only|11–12、15，Launcher 累计作基线，后续本地进程对照，不假定 EOS 可查个人库|
|android|experimental|13–14，本人开启使用情况权限后真机核包、锁屏、断网与重启，仅计前台，排除串流|

授权后在本地记录客户端截图对照、采集日期、总条数、下一页、单位、最早及最晚覆盖日期、权限失效结果。仅保留替换 ID 后的必要字段，不把凭据放进聊天、日志或仓库。

1. <https://partner.steamgames.com/doc/webapi/iplayerservice?language=english>
2. <https://partner.steamgames.com/doc/webapi/ISteamUserStats>
3. <https://psn-api.achievements.app/api-docs/users>
4. <https://psn-api.achievements.app/api-docs/user-trophies>
5. <https://psn-api.achievements.app/authentication/using-your-refresh-token>
6. <https://www.nintendo.com/en-gb/Support/Parental-Controls/How-to-Check-Play-Time-and-Usage-Activity-on-Nintendo-Switch-1494766.html>
7. <https://en-americas-support.nintendo.com/app/answers/detail/a_id/68647>
8. <https://github.com/samuelthomas2774/nxapi>
9. <https://learn.microsoft.com/en-us/gaming/gdk/docs/reference/live/rest/uri/titlehistory/uri-titlehistoryusersxuidhistorytitlesgetv2>
10. <https://xbl.io/blog/achievements-unlocked>
11. <https://www.epicgames.com/help/c-32735058/c-36403860/a10319123>
12. <https://dev.epicgames.com/docs/epic-online-services/player-and-game-data/stats-interface/stats-reference>
13. <https://developer.android.com/reference/android/app/usage/UsageStatsManager>
14. <https://developer.android.com/reference/android/app/usage/UsageEvents.Event>
15. <https://api.playnite.link/docs/manual/gettingStarted/configuringPlaynite.html>

## 资料适配器补充
以下均仅通过模拟响应验证，真实状态仍为 blocked。账号读取与游戏时间采集分开。只有本人已合法取得对应授权且平台许可使用时才填入本地 secrets/ 下的 0600 文件。没有授权时保持文件为空，使用本地资料。令牌只供 worker 读取。
- Steam 用 steam_key 和 steam_id 查询 [GetPlayerSummaries](https://partner.steamgames.com/doc/webapi/ISteamUser)，按 ID 校验昵称和头像。
- PSN 用 psn_token（访问令牌）调用 [psn-api 用户接口](https://psn-api.achievements.app/api-docs/users)，读取本人 onlineId 和可用头像。
- Xbox 用 xbox_key 调用 [OpenXBL](https://xbl.io/blog/getting-started-xbox-live-api)，需要单独授权第三方。
- Epic 用 epic_id 和 epic_token 调用 [Epic Account Services](https://dev.epicgames.com/docs/web-api-ref/authentication)，仅取显示名称，授权范围可能不足，不假定提供头像。
- Nintendo 用 nintendo_token 查询本人资料及可用 Mii。参考[社区接口记录](https://github.com/ZekeSnider/NintendoSwitchRESTAPI/blob/master/NintendoAccountBlueprint.md)，实验性，接口可能失效。
- Android 可选 android_token（本人授权的 Google Play Games 访问令牌）读取玩家资料，实验性。与封叶三国角色及设备计时独立。

当前演示图片由 tools/demo-art.mjs 生成。数字文件名沿用旧版静态路径，演示内容均为虚构。在线搜索和个人上传的内容不在演示素材许可范围内。
