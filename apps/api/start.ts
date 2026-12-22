import { init } from "../../packages/db/index.ts";
import { build } from "./index.ts";
await init();
await build().listen({ port: 3000, host: process.env.HOST || "127.0.0.1" });
