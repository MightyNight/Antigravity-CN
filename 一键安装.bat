@echo off
chcp 65001 >nul
title Antigravity-CN 一键安装与汉化工具
echo ========================================================
echo   Antigravity-CN 一键安装与汉化工具 [v3.1.0]
echo   项目主页: https://github.com/MightyNight/Antigravity-CN
echo ========================================================
echo.
cd /d "%~dp0"

set "NODE_CMD="
where node >nul 2>nul
if not errorlevel 1 (
    set "NODE_CMD=node"
    goto CHECK_COPY
)

if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" (
    set "ELECTRON_RUN_AS_NODE=1"
    set "NODE_CMD=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
    echo [提示] 未检测到全局 Node.js，已自动复用 Antigravity 内置运行时（零依赖）！
    goto CHECK_COPY
)

echo [提示] 未检测到可用运行时，正在启动 Node.js 自动安装向导...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\ensure-node.ps1"
if errorlevel 1 goto NO_NODE
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto NO_NODE
set "NODE_CMD=node"

:CHECK_COPY
set "TARGET=%USERPROFILE%\.gemini\config\plugins\Antigravity-CN"
if /I not "%~dp0"=="%TARGET%\" (
    echo [1/3] 正在安装插件到 %TARGET% ...
    if not exist "%USERPROFILE%\.gemini\config\plugins" mkdir "%USERPROFILE%\.gemini\config\plugins"
    xcopy "%~dp0*" "%TARGET%\" /E /I /Y /Q >nul
    if errorlevel 1 goto ON_ERROR
    cd /d "%TARGET%"
) else (
    echo [1/3] 当前已在插件目录中，跳过复制...
)

if exist "app\dist\panel.html" if exist "server\dist\server.mjs" (
    echo [2/3] 检测到预打包零依赖运行包，跳过 npm install（离线可用）...
    goto DO_INJECT
)

echo [2/3] 未检测到预打包产物，正在安装插件依赖并构建...
call npm.cmd install --no-audit --no-fund
if errorlevel 1 call npm.cmd install --no-audit --no-fund --registry=https://registry.npmmirror.com
if errorlevel 1 goto ON_ERROR
call npm.cmd run build
if errorlevel 1 goto ON_ERROR

:DO_INJECT
echo [3/3] 正在零依赖注入汉化补丁到 Antigravity...
"%NODE_CMD%" core\inject.mjs
if errorlevel 1 goto ON_ERROR

echo.
echo ========================================================
echo [成功] Antigravity-CN 安装与汉化完成！
echo ========================================================
echo.
echo 请完全退出 Antigravity（右下角托盘图标右键退出）后重新启动软件！
echo 启动后可在左侧边栏点击「Antigravity-CN」开启自动更新、一键补译与双行额度条。
goto FINISH

:NO_NODE
echo [错误] 运行时尚未就绪。请安装 Antigravity 或 Node.js (>= 18) 后重试: https://nodejs.org/
goto FINISH

:ON_ERROR
echo.
echo [错误] 安装或注入过程出现异常，请检查上方错误信息。

:FINISH
echo.
echo 按任意键退出...
pause >nul
