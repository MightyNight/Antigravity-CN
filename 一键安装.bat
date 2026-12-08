@echo off
chcp 65001 >nul
title Antigravity-CN 一键安装与汉化工具
echo ========================================================
echo   Antigravity-CN 一键安装与汉化工具 [v4.0.0]
echo   项目主页: https://github.com/MightyNight/Antigravity-CN
echo ========================================================
echo.
cd /d "%~dp0"

set "NODE_CMD="
set "USING_ELECTRON="
where node >nul 2>nul
if not errorlevel 1 (
    for /f "delims=" %%V in ('node -p "parseInt(process.versions.node,10)>=18?1:0" 2^>nul') do (
        if "%%V"=="1" (
            set "NODE_CMD=node"
            goto CHECK_COPY
        )
    )
)

if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" (
    set "ELECTRON_RUN_AS_NODE=1"
    set "NODE_CMD=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
    set "USING_ELECTRON=1"
    echo [提示] 未检测到全局 Node.js(^>=18^)，已自动复用 Antigravity 内置运行时（静态汉化可正常生效，MCP 控制中心与自动同步 Hook 需安装 Node.js ^>= 18）！
    goto CHECK_COPY
)

echo [提示] 未检测到可用运行时，正在启动 Node.js 自动安装向导...
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\ensure-node.ps1"
if errorlevel 1 goto NO_NODE
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto NO_NODE
set "NODE_CMD=node"

:CHECK_COPY
if not exist "%~dp0plugin.json" goto INVALID_DIR
if not exist "%~dp0core\inject.mjs" goto INVALID_DIR
set "TARGET=%USERPROFILE%\.gemini\config\plugins\Antigravity-CN"
if /I not "%~dp0"=="%TARGET%\" (
    echo [1/3] 正在安装插件到 %TARGET% ...
    if not exist "%USERPROFILE%\.gemini\config\plugins" mkdir "%USERPROFILE%\.gemini\config\plugins"
    robocopy "%~dp0." "%TARGET%" /E /XD .data .git node_modules dist /XF *.log *.err *.tmp >nul
    if errorlevel 8 goto ON_ERROR
    cd /d "%TARGET%"
) else (
    echo [1/3] 当前已在插件目录中，跳过复制...
)

if exist "app\dist\panel.html" if exist "server\dist\server.mjs" (
    echo [2/3] 检测到预打包零依赖运行包，跳过 npm install（离线可用）...
    goto DO_INJECT
)

if defined USING_ELECTRON (
    echo [错误] 缺少预打包产物 app\dist\panel.html 或 server\dist\server.mjs，且当前未安装 Node.js/npm。请先安装 Node.js ^>= 18 后重试。
    goto ON_ERROR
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

:INVALID_DIR
echo [错误] 当前目录缺少 plugin.json 或 core\inject.mjs，请在解压后的 Antigravity-CN 目录中运行本脚本。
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
