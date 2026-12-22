# 接入本人 Steam 和 PSN

下列操作只在决定启用个人库后执行。脚本不会自动更改域名、路由、防火墙或演示库。

## 一次性准备
在 NAS 的 GameScope 源码根目录执行以下命令。第一步只创建相邻的 GameScope-personal，拒绝覆盖已有路径。不复制 secrets、历史数据库、.env 或 HTTPS 覆盖文件。原项目更新不会自动同步到新目录。
```sh
sh docker/prepare-personal.sh
cd ../GameScope-personal
sudo docker compose config --quiet
```
核对项目名 gamescope-personal、DEMO=false、独立镜像名和数据目录。确认 18788 未占用后，才运行 sudo docker compose up -d --build --wait。默认仅在 NAS 回环地址监听，通过可信 HTTPS 反向代理或已授权隧道访问，不要向公网暴露数据库。初始账号 admin，随机密码在个人目录 secrets/admin。齿轮 → 管理员中变更后，原文件只代表初始化值。个人库不要运行 verify-demo 或 verify-phase2。

## Steam
1. 通过本人 Steam 登录 [Web API Key 页面](https://steamcommunity.com/dev/apikey)，自行核对条款和本人 SteamID64。不要发到聊天里。
2. 在个人目录运行 sh docker/steam-setup.sh，依次输入 17 位 ID 和本人的 Key。已有 worker 会定时读取，保存即表示允许同步。不要用带明文参数的命令写密钥。
3. 齿轮 → 同步与导入 → 立即同步。首次只保存累计基线，核对游戏数量与累计分钟。齿轮 → 外观与账号可单独读取昵称和头像。若列表为空，检查权限、隐私和同步日志。再次同步需检查增量是否符合平台变化。凭据失效时在 Steam 撤销并重新配置。

## PSN
在个人目录用本人已登录的 PlayStation 会话，根据 [psn-api 说明](https://psn-api.achievements.app/authentication/authenticating-manually) 获取临时 NPSSO，执行 sh docker/psn-login.sh。先完成 sudo 提示，仅在 NPSSO 专用隐藏提示里输入会话值。此第三方库未经真实账户验证。失败时保留 CSV 方案；不得绕过登录或隐私设置。验证 PS4、PS5 版本对应关系、时长和 DLC 奖杯分组。断开 PSN 只删除本地令牌。

## 数据保护
分开保存个人目录 secrets/encryption_key 和数据库备份。首次授权前保留演示实例以方便回退。手柄版采集见 [Android 接入](phase3-pad.md)。Nintendo 需手动同步，Xbox、Epic 仅支持资料配置和手工导入。
## Nintendo 手动同步（macOS）

先用 Nintendo 家长监护关联自己的主机。在仓库根目录执行以下命令，将地址替换为自己的 HTTPS 服务根地址，不带结尾斜杠。此工具依赖非官方接口，其可用性可能随平台变化。

```sh
mkdir -p .local/ns
npm install --prefix .local/ns --ignore-scripts nxapi@1.6.1
swiftc tools/ns-keychain.swift -o .local/ns/ns-keychain
GAMESCOPE_ORIGIN=https://games.example.com node tools/switch-sync.mjs nintendo
```

授权回调仅粘贴到本机隐藏输入提示。授权保存在 macOS 钥匙串，服务器接收昵称及所选玩家的已完成日记录。禁止提交任何授权值或使用记录。

在任天堂登录页复制「选择此人」的链接，回到终端按提示选择主机与玩家。随后输入个人库管理员账号和密码。首次没有已完成记录时，可先绑定主机。需要更新时在同一台 Mac 重跑最后一条命令。若提示 update_required，请检查工具兼容性，暂用手工导入。

## Android 手柄版
按 [采集端说明](phase3-pad.md) 授予使用情况访问权限，在个人库生成一次性配对码。请确认设备上填写的是个人库的 HTTPS 地址。只采集指定手柄版包名，初次同步不会自动找回安装前的全部历史。

## Xbox 和 Epic
在「设置 → 外观与账号」选择平台，填写本地账号标识、昵称和头像。保存资料后，游戏时长仍需从「同步与导入」下载模板，按[导入示例](library.md)填写。先预览一条记录，核对平台、日期和秒数，再导入其余记录。不要把平台累计时长重复填入每天。

## 核对同步结果
Steam 每 45 分钟检查，PSN 每 3 小时检查。首次同步后核对账号和累计时长，玩一局并等平台更新，再检查下一轮增量。时间范围内没有可靠记录时，页面可能显示「—」。撤销资料绑定和撤销平台授权是两个操作。停止同步时应移除相应凭据或断开会话，并在平台侧撤销不再使用的授权。
