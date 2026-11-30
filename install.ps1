$ErrorActionPreference = "Stop"

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "   Antigravity-CN 一键在线安装脚本 (Windows)" -ForegroundColor Cyan
Write-Host "   Repo: https://github.com/MightyNight/Antigravity-CN" -ForegroundColor DarkGray
Write-Host "========================================================`n" -ForegroundColor Cyan

# 1. Check Node.js >= 18
try {
    $nodeVerRaw = (& node -v).Trim()
    $nodeMajor = [int]($nodeVerRaw.TrimStart('v').Split('.')[0])
    if ($nodeMajor -lt 18) {
        throw "需要 Node.js >= 18，当前版本为 $nodeVerRaw"
    }
    Write-Host "[1/4] Node.js 检测通过: $nodeVerRaw" -ForegroundColor Green
} catch {
    Write-Host "[错误] 未检测到可用的 Node.js (>= 18)。请先安装 Node.js 后重试。" -ForegroundColor Red
    exit 1
}

$pluginsRoot = Join-Path $env:USERPROFILE ".gemini\config\plugins"
$targetDir = Join-Path $pluginsRoot "Antigravity-CN"
New-Item -ItemType Directory -Force -Path $pluginsRoot | Out-Null

# 2. Fetch repository
Write-Host "[2/4] 正在拉取 Antigravity-CN 最新版本..." -ForegroundColor Yellow
$hasGit = $null -ne (Get-Command git -ErrorAction SilentlyContinue)
if ($hasGit) {
    if (Test-Path (Join-Path $targetDir ".git")) {
        Push-Location $targetDir
        git pull --ff-only origin main
        Pop-Location
    } else {
        if (Test-Path $targetDir) { Remove-Item $targetDir -Recurse -Force }
        git clone --depth 1 https://github.com/MightyNight/Antigravity-CN.git $targetDir
    }
} else {
    $tmpZip = Join-Path $env:TEMP "Antigravity-CN-main.zip"
    $tmpExtract = Join-Path $env:TEMP "Antigravity-CN-extract"
    if (Test-Path $tmpZip) { Remove-Item $tmpZip -Force }
    if (Test-Path $tmpExtract) { Remove-Item $tmpExtract -Recurse -Force }
    Invoke-WebRequest -Uri "https://github.com/MightyNight/Antigravity-CN/archive/refs/heads/main.zip" -OutFile $tmpZip -UseBasicParsing
    Expand-Archive -Path $tmpZip -DestinationPath $tmpExtract -Force
    $extractedSub = Get-ChildItem $tmpExtract | Select-Object -First 1
    if (Test-Path $targetDir) { Remove-Item $targetDir -Recurse -Force }
    Move-Item $extractedSub.FullName $targetDir -Force
    Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue
    Remove-Item $tmpExtract -Recurse -Force -ErrorAction SilentlyContinue
}

# 3. Install dependencies & build UI if needed
Write-Host "[3/4] 正在安装插件依赖..." -ForegroundColor Yellow
Push-Location $targetDir
npm.cmd install --no-audit --no-fund
if (-not (Test-Path "app\dist\panel.html")) {
    npm.cmd run build
}

# 4. Inject translation
Write-Host "[4/4] 正在执行汉化注入..." -ForegroundColor Yellow
node core/inject.mjs
Pop-Location

Write-Host "`n========================================================" -ForegroundColor Green
Write-Host "  Antigravity-CN 安装与汉化完成！" -ForegroundColor Green
Write-Host "  安装目录: $targetDir" -ForegroundColor Gray
Write-Host "  请完全退出并重启 Antigravity 客户端即可生效。" -ForegroundColor Yellow
Write-Host "  重启后可在左侧边栏点击「Antigravity-CN」开启自动更新与双行额度条。" -ForegroundColor Yellow
Write-Host "========================================================" -ForegroundColor Green
