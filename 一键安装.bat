@echo off
chcp 65001 >nul
title Antigravity-CN 一键安装与汉化工具
echo ========================================================
echo   Antigravity-CN 一键安装与汉化工具 [v2.2.2]
echo   项目主页: https://github.com/MightyNight/Antigravity-CN
echo ========================================================
echo.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto ENSURE_NODE
goto CHECK_COPY

:ENSURE_NODE
echo [提示] 未检测到 Node.js，正在启动一键自动安装向导...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\ensure-node.ps1"
if errorlevel 1 goto NO_NODE
set "PATH=%ProgramFiles%\nodejs;%PATH%"
where node >nul 2>nul
if errorlevel 1 goto NO_NODE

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

echo [2/3] 正在安装插件依赖...
call npm.cmd install --no-audit --no-fund
if errorlevel 1 (
    echo [提示] 正在切换国内 npmmirror 镜像重试...
    call npm.cmd install --no-audit --no-fund --registry=https://registry.npmmirror.com
    if errorlevel 1 goto ON_ERROR
)

if not exist "app\dist\panel.html" (
    call npm.cmd run build
    if errorlevel 1 goto ON_ERROR
)

echo [3/3] 正在注入汉化补丁到 Antigravity...
node core\inject.mjs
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
echo [错误] Node.js (>= 18) 尚未就绪。若刚完成安装，请重新双击本脚本或手动安装: https://nodejs.org/
goto FINISH

:ON_ERROR
echo.
echo [错误] 安装或注入过程出现异常，请检查上方错误信息。

:FINISH
echo.
echo 按任意键退出...
pause >nul
