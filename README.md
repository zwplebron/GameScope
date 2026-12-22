# GameScope

**给自己搭一面游戏墙，把跨平台的游玩记录做成年度回顾。**

GameScope 是一套中文自托管游戏统计工具。按时间和平台查看游玩排行，点开封面查看每款游戏的时长、成就和奖杯，再把这一年的记录导出为一张图片。一个实例供一位玩家使用。

[快速体验](#快速体验) · [绑定平台](docs/real-accounts.md) · [游戏墙与补录](docs/library.md) · [报告规格](docs/pending-report-layout.md) · [隐私与安全](SECURITY.md)

![近两周的游戏总览、时长排行与平台分布](docs/showcase/demo.png)

## 从游戏库到回顾报告

| 游戏库 | 游戏详情 |
| --- | --- |
| ![游戏墙](docs/showcase/library.png) | ![单款游戏详情](docs/showcase/detail.png) |

选择平台和统计周期，上传头像或填写水印。报告按比例自动排版，包含总时长、游玩数量、时长前五、白金与全成就游戏数、解锁总数和平台占比。每次生成一张 PNG，支持 3:4、9:16、16:9 和自适应长图。

<a href="docs/showcase/portrait.png"><img src="docs/showcase/portrait.png" width="52%" alt="3:4 报告样例"></a>
<a href="docs/showcase/long.png"><img src="docs/showcase/long.png" width="21%" alt="长图报告样例"></a>

点击报告查看原图。预览来自隔离测试库，游戏名称、游玩活动和账号均为虚构。演示图由[绘图脚本](tools/demo-art.mjs)生成。

## 快速体验

在全新源码目录执行。需要 Docker、支持 --wait 的 Compose v2、OpenSSL 和 POSIX shell。首次构建会下载镜像和依赖。

```sh
sh docker/quickstart.sh
```

打开 [本机演示站](http://localhost:8787)，用户名为 **admin**。在本机查看 secrets/admin 中的随机初始密码。登录后可在右上角齿轮 → 管理员中修改。改密后该文件里的旧密码失效。

- 若已初始化，先核对 .env 的 DEMO、DATA_DIR 和 APP_PORT，再用下列命令检查或重启。初始化脚本不会覆盖已有配置。
- 默认仅监听本机回环地址。装在 NAS 上时，请在 NAS 上配置可信 HTTPS 反向代理，再从其他设备访问。
- 演示库与个人库分开。准备接入本人账号时，按[个人库指南](docs/real-accounts.md)创建独立实例，默认使用本机端口 18788。

```sh
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
```

停止服务用 `docker compose stop`。启动异常时先查看容器状态和 /readyz，再在本机排查日志。请勿直接公开完整日志。

## 各平台能同步什么

| 平台 | 接入方式 | 更新方式 |
| --- | --- | --- |
| Steam | SteamID64 和 Web API Key，游戏库、累计时长和成就 | 每 45 分钟检查 |
| PlayStation | PSN 临时授权，PS4 / PS5 时长和奖杯 | 每 3 小时检查 |
| Nintendo Switch | 家长监护关联主机，macOS 工具读取已完成日记录 | 手动运行 |
| Android Switch | [指定手柄版采集端](docs/phase3-pad.md)，只统计前台片段 | 约 15 分钟，休眠可能延迟 |
| Xbox、Epic | 可设置资料，活动通过 [CSV](docs/library.md) 导入 | 手动导入 |

首次读取的累计时长只作基线。之后有可核对的增量才计入周期统计，缺失数据保留未知。需要补齐以前的月份时，可导入有日期的记录。非官方接口可能随平台更新失效。

## 本地开发

使用 Node.js 22.12+、npm 和 OpenSSL。开发模式使用内嵌 PostgreSQL，数据在 .local/desktop，占用 8787、3000、55487 端口。请与 Compose 演示分开运行。

```sh
npm ci
npm run demo
```

停止演示后运行以下检查。集成测试需要本机 Chrome，使用临时数据库和合成数据。

```sh
npm test
npm run typecheck
npm run build
npm run integration
```

[架构说明](docs/ADR.md) · [平台验证记录](docs/provider-validation.md) · [反馈问题](../../issues)

## 许可

GameScope 自有代码和原创演示素材使用 [GNU AGPL-3.0-only](LICENSE)。第三方依赖及平台内容保留各自许可，详见[第三方说明](NOTICE.md)。本项目与各游戏平台无隶属关系。
