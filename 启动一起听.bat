@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title 一起听 - 本地服务

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo 没有找到 Node.js，请先安装 Node.js 18 或更高版本。
  echo 下载地址：https://nodejs.org/
  echo.
  pause
  exit /b 1
)

rem 服务已经在运行，就直接打开页面
powershell -NoProfile -Command "try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:8080/'; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  start "" "http://localhost:8080/"
  exit /b 0
)

if not exist "node_modules\NeteaseCloudMusicApi\package.json" (
  echo 第一次启动，正在安装依赖，请稍候……
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo 安装失败，改用国内镜像再试一次……
    call npm install --no-audit --no-fund --registry=https://registry.npmmirror.com
    if errorlevel 1 (
      echo.
      echo 依赖安装失败，请检查网络或代理后重试。
      pause
      exit /b 1
    )
  )
)

echo 正在启动本地服务……
start "一起听本地服务" /min cmd /c "node server.js >> server.log 2>&1"

set READY=0
for /l %%i in (1,1,40) do (
  powershell -NoProfile -Command "try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:8080/'; exit 0 } catch { exit 1 }"
  if not errorlevel 1 (
    set READY=1
    goto :ready
  )
  timeout /t 1 /nobreak >nul
)

:ready
if "%READY%"=="1" (
  start "" "http://localhost:8080/"
  echo.
  echo 已打开 http://localhost:8080/
  echo 服务在任务栏的最小化窗口里运行，关掉那个窗口就会停止。
  echo.
  timeout /t 3 /nobreak >nul
  exit /b 0
)

echo.
echo 启动失败，server.log 的最后几行：
if exist server.log (
  powershell -NoProfile -Command "Get-Content -LiteralPath 'server.log' -Tail 20 -Encoding UTF8"
)
echo.
echo 请把上面的内容截图发我，我帮你看具体卡在哪。
pause
exit /b 1
