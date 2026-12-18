@echo off
setlocal
chcp 65001 >nul
title SnackOps
cd /d "%~dp0" || goto fail
set "DEPLOY_RUN_PORT=5000"
node -e "const [major,minor]=process.versions.node.split('.').map(Number);process.exit(major>22 || major===22 && minor>=13 ? 0 : 1)"
if errorlevel 1 (
  echo 请安装 Node.js 24 后重新双击此文件。https://nodejs.org/
  goto fail
)
node -e "const s=require('node:net').createServer();s.once('error',()=>process.exit(1));s.listen(5000,'127.0.0.1',()=>s.close())"
if errorlevel 1 (
  echo 无法使用本机 5000 端口。
  echo 如果 SnackOps 已启动，请直接双击网页入口。
  pause
  exit /b 1
)
set "runner=corepack.cmd pnpm"
set "COREPACK_ENABLE_DOWNLOAD_PROMPT=0"
where corepack.cmd >nul 2>&1
if errorlevel 1 (
  where pnpm.cmd >nul 2>&1
  if errorlevel 1 (
    echo 未找到 Corepack 或 pnpm。请安装包含 Corepack 的 Node.js 24。
    goto fail
  )
  set "runner=pnpm.cmd"
)
if not exist "node_modules\.modules.yaml" (
  echo 正在安装依赖，请保持联网并等待安装完成。
  call %runner% install --frozen-lockfile --store-dir .runtime\pnpm-store
  if errorlevel 1 goto fail
)
if not exist "node_modules\next\dist\bin\next" goto fail
echo 请保持此窗口开启，关闭窗口即可停止服务。
echo 出现 Ready 后，双击同目录的 HTML 文件即可打开网页。
echo 零食小助手  http://127.0.0.1:5000/demo
echo 运营工作台  http://127.0.0.1:5000/
node scripts\serve.mjs dev --webpack
if not errorlevel 1 exit /b 0
:fail
echo 启动失败，请查看上方报错信息。
pause
exit /b 1
