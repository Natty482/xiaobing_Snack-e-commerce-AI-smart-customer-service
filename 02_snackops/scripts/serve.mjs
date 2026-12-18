import { readFileSync, existsSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { resolve } from 'node:path';

// Explicit platform settings take precedence. Only inherit these two keys.
const clientEnv = resolve('../04_snack_1/.env.local');
if (existsSync(clientEnv) && !existsSync('.env.local') && !process.env.DEEPSEEK_API_KEY) {
  const config = parseEnv(readFileSync(clientEnv, 'utf8'));
  for (const key of ['DEEPSEEK_API_KEY', 'DEEPSEEK_MODEL']) {
    if (config[key]) process.env[key] ??= config[key];
  }
}
import { spawn } from 'node:child_process';
const port = process.env.DEPLOY_RUN_PORT || '5000';
if (!/^\d+$/.test(port) || +port < 1 || +port > 65535) throw new Error('DEPLOY_RUN_PORT 必须是 1–65535');
const child = spawn(process.execPath, ['node_modules/next/dist/bin/next', process.argv[2] || 'dev', '-p', port, '-H', '127.0.0.1', ...(process.argv[3] === '--webpack' ? ['--webpack'] : [])], { stdio: 'inherit', env: process.env });
child.on('exit', code => process.exit(code ?? 1));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));

