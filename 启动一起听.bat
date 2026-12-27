@echo off
setlocal
cd /d "%~dp0"
title loveq 本地服务

set "DEPS=%USERPROFILE%\.loveq_deps"
set "NODE_PATH=%DEPS%\node_modules"

rem ---- 找 node ----
set "NODE_EXE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE_EXE set "NODE_EXE=%%i"
if not defined NODE_EXE if exist "C:\Program Files\Lenovo\AIAgent\mcp\node-v24.18.0-win-x64\node.exe" set "NODE_EXE=C:\Program Files\Lenovo\AIAgent\mcp\node-v24.18.0-win-x64\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles(x86)%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles(x86)%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"

if not defined NODE_EXE (
  echo.
  echo 没有找到 Node.js。
  echo 请到 https://nodejs.org 下载安装 LTS 版本，装完再双击本文件。
  echo.
  pause
  exit /b 1
)

echo 使用 node: %NODE_EXE%

rem ---- 8080 已经有服务在跑，直接打开页面 ----
powershell -NoProfile -Command "try { $null = Invoke-WebRequest -UseBasicParsing -TimeoutSec 1 'http://127.0.0.1:8080/'; exit 0 } catch { exit 1 }"
if not errorlevel 1 (
  echo.
  echo 8080 端口已有服务在运行，直接打开页面。
  echo 如果刚换过网站文件，要先关掉旧的服务窗口再双击本文件。
  echo.
  start "" "http://localhost:8080/"
  timeout /t 3 /nobreak >nul
  exit /b 0
)

rem ---- 依赖检查 ----
if not exist "%NODE_PATH%\NeteaseCloudMusicApi\package.json" (
  echo.
  echo 第一次启动，正在安装网易云接口依赖，需要联网，请稍候……
  if not exist "%DEPS%" mkdir "%DEPS%"
  copy /y "%~dp0package.json" "%DEPS%\package.json" >nul
  if exist "%~dp0package-lock.json" copy /y "%~dp0package-lock.json" "%DEPS%\package-lock.json" >nul
  pushd "%DEPS%"
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo 安装失败，改用国内镜像再试一次……
    call npm install --no-audit --no-fund --registry=https://registry.npmmirror.com
    if errorlevel 1 (
      popd
      echo.
      echo 依赖安装失败，请检查网络后重试。
      pause
      exit /b 1
    )
  )
  popd
)

echo 正在启动本地服务……
start "loveq server" /min cmd /c ""%NODE_EXE%" server.js >> server.log 2>&1"

set "LANIP="
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /c:"IPv4"') do (
  if not defined LANIP set "LANIP=%%a"
)
if defined LANIP set "LANIP=%LANIP: =%"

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
  echo.
  echo 手机和电脑连同一个 Wi-Fi，手机浏览器手动输入：
  echo   http://%LANIP%:8080
  echo.
  echo 服务在任务栏最小化窗口里跑，关掉那个窗口就会停止。
  echo.
  timeout /t 6 /nobreak >nul
  exit /b 0
)

echo.
echo 启动失败，server.log 最后几行：
if exist server.log (
  powershell -NoProfile -Command "Get-Content -LiteralPath 'server.log' -Tail 20 -Encoding UTF8"
)
echo.
echo 截图发我，我帮你看卡在哪。
pause
exit /b 1
