import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
const env = resolve(".env.local");
if (existsSync(env)) process.loadEnvFile(env);
const next = createRequire(import.meta.url).resolve("next/dist/bin/next");
const mode = process.argv[2];
const child = spawn(
  process.execPath,
  [
    next,
    mode,
    ...(mode === "dev" ? ["--webpack"] : []),
    "-H",
    "127.0.0.1",
    "-p",
    "4319",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_USE_ENV_PROXY: "1",
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
);
child.on("exit", (code) => process.exit(code ?? 0));
