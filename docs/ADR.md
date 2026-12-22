# 001 单用户 MVP
采用单 npm 锁文件和 TypeScript。Fastify 与 worker 共用 Drizzle 及 PostgreSQL，事务锁避免并发写入，定时任务使用 advisory lock，不引入 Redis。单实例单所有者，演示与个人库单独初始化。UTC 时间戳按上海日历展示，不从累计推导具体会话。下降后保留历史高水位，可能低估，需复核。后续再拆分报告容器与设备上传权限。
