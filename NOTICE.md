# 素材和第三方组件

Copyright © 2026 GameScope contributors

项目自有代码和原创演示图采用 GNU AGPL 第 3 版，见 [LICENSE](LICENSE)。发布修改版网络服务时，请按第 13 条向与其远程交互的用户提供对应源码获取入口。

- apps/web/public/art 中的十二张图片由 tools/demo-art.mjs 使用几何图形生成。数字文件名用于兼容静态路径。重新生成可执行 `node tools/demo-art.mjs`。
- docs/showcase 来自本地隔离演示环境。执行 `GAMESCOPE_SHOWCASE=1 npm run integration` 可输出两种样例报告。总览、游戏库和详情截图在 docs 下，检查后再复制到 showcase。不要使用个人库截图覆盖它们。
- [nxapi](https://www.npmjs.com/package/nxapi/v/1.6.1) 是可选的非官方 Nintendo 客户端，许可为 AGPL-3.0-or-later，需在 Mac 上另行安装。PSN 接口依赖第三方 psn-api。依赖版本见根目录及 docker/report 的锁文件，许可证以各发行包所附文件为准。
- 平台商标、用户上传图片、在线获取的封面、奖杯图标与头像归各自权利人。项目许可不授予这些内容的再分发权。分享报告和发布衍生镜像前请自行核实相关权利。
