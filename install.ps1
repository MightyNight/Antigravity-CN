$ErrorActionPreference = "Stop"
try {
    [Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
} catch {}

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "   Antigravity-CN 一键在线安装脚本 (Windows)" -ForegroundColor Cyan
Write-Host "   Repo: https://github.com/MightyNight/Antigravity-CN" -ForegroundColor DarkGray
Write-Host "========================================================`n" -ForegroundColor Cyan

function Test-NodeReady {
    try {
        $verRaw = (& node -v 2>$null).Trim()
        if ($verRaw) {
            $major = [int]($verRaw.TrimStart('v').Split('.')[0])
            if ($major -ge 18) { return $verRaw }
        }
    } catch {}
    $stdDir = Join-Path $env:ProgramFiles "nodejs"
    $stdNode = Join-Path $stdDir "node.exe"
    if (Test-Path $stdNode) {
        try {
            $verRaw = (& $stdNode -v 2>$null).Trim()
            if ($verRaw) {
                $major = [int]($verRaw.TrimStart('v').Split('.')[0])
                if ($major -ge 18) {
                    $env:PATH = $stdDir + ";" + $env:PATH
                    return $verRaw
                }
            }
        } catch {}
    }
    return $null
}

# 1. Check / Auto-install Node.js >= 18
$nodeVer = Test-NodeReady
if (-not $nodeVer) {
    Write-Host "[提示] 未检测到可用的 Node.js (>= 18)。" -ForegroundColor Yellow
    $ans = Read-Host "是否立即自动下载并安装 Node.js 22 LTS？(Y/n)"
    if ($ans -and $ans -notmatch '^(y|yes)$') {
        Write-Host "[已取消] 请先安装 Node.js >= 18 后重试: https://nodejs.org/" -ForegroundColor Red
        exit 1
    }

    $installed = $false
    try {
        $wg = Get-Command winget -ErrorAction SilentlyContinue
        if ($wg) {
            $null = & winget --version 2>$null
            if ($LASTEXITCODE -eq 0) {
                Write-Host "正在尝试通过 winget 安装 Node.js LTS..." -ForegroundColor Cyan
                & winget install --id OpenJS.NodeJS.LTS -e --accept-source-agreements --accept-package-agreements
                if ($LASTEXITCODE -eq 0) { $installed = $true }
            }
        }
    } catch {}

    if (-not $installed) {
        Write-Host "正在从国内镜像下载 Node.js 22 LTS 安装包..." -ForegroundColor Cyan
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64") { "arm64" } else { "x64" }
        $msiDir = Join-Path $env:TEMP ("agy-node-" + [Guid]::NewGuid().ToString("N"))
        New-Item -ItemType Directory -Force -Path $msiDir | Out-Null
        $msiFile = $null
        try {
            foreach ($base in @("https://npmmirror.com/mirrors/node", "https://nodejs.org/dist")) {
                try {
                    $idx = Invoke-RestMethod -Uri "$base/index.json" -TimeoutSec 12
                    $lts = $idx | Where-Object { $_.version -match '^v22\.' -and $_.lts } | Select-Object -First 1
                    if (-not $lts) { $lts = $idx | Where-Object { $_.lts } | Select-Object -First 1 }
                    if ($lts) {
                        $ver = $lts.version
                        $msiName = "node-$ver-$arch.msi"
                        $candidateFile = Join-Path $msiDir $msiName
                        $sumsText = (Invoke-WebRequest -Uri "$base/$ver/SHASUMS256.txt" -UseBasicParsing -TimeoutSec 15).Content
                        $sumLine = ($sumsText -split "\r?\n") | Where-Object { $_ -match ([regex]::Escape($msiName) + '$') } | Select-Object -First 1
                        if (-not ($sumLine -match '^([A-Fa-f0-9]{64})\s+')) { continue }
                        $expectedMsiHash = $matches[1].ToLower()
                        Invoke-WebRequest -Uri "$base/$ver/$msiName" -OutFile $candidateFile -UseBasicParsing -TimeoutSec 120
                        $actualMsiHash = (Get-FileHash -Path $candidateFile -Algorithm SHA256).Hash.ToLower()
                        if ($actualMsiHash -ne $expectedMsiHash) {
                            Remove-Item $candidateFile -Force -ErrorAction SilentlyContinue
                            continue
                        }
                        $sig = Get-AuthenticodeSignature -FilePath $candidateFile
                        if ($sig.Status -ne 'Valid') {
                            Remove-Item $candidateFile -Force -ErrorAction SilentlyContinue
                            continue
                        }
                        $msiFile = $candidateFile
                        break
                    }
                } catch {}
            }
            if (-not $msiFile -or -not (Test-Path $msiFile)) {
                Write-Host "[错误] 自动下载或校验 Node.js 安装包失败，请手动安装: https://nodejs.org/" -ForegroundColor Red
                exit 1
            }
            $proc = Start-Process msiexec.exe -ArgumentList "/i", "`"$msiFile`"", "/passive", "/norestart" -Wait -PassThru
            if ($proc.ExitCode -ne 0) {
                Write-Host "[错误] Node.js 安装异常，退出码: $($proc.ExitCode)" -ForegroundColor Red
                exit 1
            }
        } finally {
            Remove-Item $msiDir -Recurse -Force -ErrorAction SilentlyContinue
        }
    }
    $env:PATH = (Join-Path $env:ProgramFiles "nodejs") + ";" + [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
    $nodeVer = Test-NodeReady
    if (-not $nodeVer) {
        Write-Host "[提示] Node.js 已安装，请重新打开 PowerShell 后再执行安装命令。" -ForegroundColor Yellow
        exit 1
    }
}
Write-Host "[1/4] Node.js 检测通过: $nodeVer" -ForegroundColor Green

$pluginsRoot = Join-Path $env:USERPROFILE ".gemini\config\plugins"
$targetDir = Join-Path $pluginsRoot "Antigravity-CN"
New-Item -ItemType Directory -Force -Path $pluginsRoot | Out-Null

# Backup .data if target already exists
$dataBackup = Join-Path $env:TEMP ("Antigravity-CN-data-" + [Guid]::NewGuid().ToString("N"))
$existingData = Join-Path $targetDir ".data"
if (Test-Path $existingData) {
    Copy-Item -Path $existingData -Destination $dataBackup -Recurse -Force
}

function Restore-UserData {
    if (Test-Path $dataBackup) {
        $destData = Join-Path $targetDir ".data"
        if (-not (Test-Path $destData)) {
            New-Item -ItemType Directory -Force -Path $destData | Out-Null
        }
        Copy-Item -Path (Join-Path $dataBackup "*") -Destination $destData -Recurse -Force -ErrorAction SilentlyContinue
        Remove-Item $dataBackup -Recurse -Force -ErrorAction SilentlyContinue
    }
}

# 2. Fetch repository (Git -> GitHub Release ZIP with SHA256)
Write-Host "[2/4] 正在拉取 Antigravity-CN 最新版本..." -ForegroundColor Yellow
$fetched = $false
$hasGit = $null -ne (Get-Command git -ErrorAction SilentlyContinue)
if ($hasGit) {
    try {
        if (Test-Path (Join-Path $targetDir ".git")) {
            Push-Location $targetDir
            git pull --ff-only origin main
            $gitExit = $LASTEXITCODE
            Pop-Location
            if ($gitExit -eq 0) { $fetched = $true }
        } else {
            if (Test-Path $targetDir) { Remove-Item $targetDir -Recurse -Force }
            git clone --depth 1 https://github.com/MightyNight/Antigravity-CN.git $targetDir
            if ($LASTEXITCODE -eq 0) { $fetched = $true }
        }
    } catch {}
}

if (-not $fetched) {
    $tmpRoot = Join-Path $env:TEMP ("Antigravity-CN-dl-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $tmpRoot | Out-Null
    $tmpZip = Join-Path $tmpRoot "Antigravity-CN-release.zip"
    $tmpExtract = Join-Path $tmpRoot "extract"
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    try {
        $rel = Invoke-RestMethod -Uri "https://api.github.com/repos/MightyNight/Antigravity-CN/releases/latest" -Headers @{ "User-Agent" = "Antigravity-CN-Installer" } -TimeoutSec 15
        $zipAsset = $rel.assets | Where-Object { $_.name -match '\.zip$' } | Select-Object -First 1
        $shaAsset = $rel.assets | Where-Object { $_.name -eq 'SHA256SUMS.txt' } | Select-Object -First 1
        if ($zipAsset -and $shaAsset) {
            Invoke-WebRequest -Uri $zipAsset.browser_download_url -OutFile $tmpZip -UseBasicParsing -TimeoutSec 60
            $shaText = (Invoke-WebRequest -Uri $shaAsset.browser_download_url -UseBasicParsing -TimeoutSec 15).Content
            $expectedLine = ($shaText -split "\r?\n") | Where-Object { $_ -match ([regex]::Escape($zipAsset.name) + '$') } | Select-Object -First 1
            if ($expectedLine -match '^([A-Fa-f0-9]{64})\s+') {
                $expectedHash = $matches[1].ToLower()
                $actualHash = (Get-FileHash -Path $tmpZip -Algorithm SHA256).Hash.ToLower()
                if ($actualHash -eq $expectedHash) {
                    Expand-Archive -LiteralPath $tmpZip -DestinationPath $tmpExtract -Force
                    $extractedSub = Get-ChildItem $tmpExtract | Where-Object { $_.PSIsContainer } | Select-Object -First 1
                    $srcRoot = if ($extractedSub -and (Test-Path (Join-Path $extractedSub.FullName "plugin.json"))) { $extractedSub.FullName } else { $tmpExtract }
                    if (Test-Path $targetDir) { Remove-Item $targetDir -Recurse -Force }
                    Move-Item $srcRoot $targetDir -Force
                    $fetched = $true
                } else {
                    Write-Host "[警告] Release 压缩包 SHA-256 校验未通过，已放弃该下载！" -ForegroundColor Red
                }
            }
        }
    } catch {}
    Remove-Item $tmpRoot -Recurse -Force -ErrorAction SilentlyContinue
}

Restore-UserData

if (-not $fetched) {
    Write-Host "[错误] 拉取 Antigravity-CN 仓库失败（请检查网络或手动下载 Release）。" -ForegroundColor Red
    exit 1
}

# 3. Install dependencies & build UI if needed
Push-Location $targetDir
if ((Test-Path "app\dist\panel.html") -and (Test-Path "server\dist\server.mjs")) {
    Write-Host "[3/4] 检测到预打包零依赖运行包，跳过 npm install！" -ForegroundColor Green
} else {
    Write-Host "[3/4] 正在安装插件依赖..." -ForegroundColor Yellow
    try {
        & npm.cmd install --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) {
            Write-Host "默认 npm 源较慢，正在切换 npmmirror 国内镜像重试..." -ForegroundColor Yellow
            & npm.cmd install --no-audit --no-fund --registry=https://registry.npmmirror.com
        }
    } catch {
        & npm.cmd install --no-audit --no-fund --registry=https://registry.npmmirror.com
    }
    if (-not (Test-Path "app\dist\panel.html")) {
        & npm.cmd run build
    }
}

# 4. Inject translation
Write-Host "[4/4] 正在执行汉化注入..." -ForegroundColor Yellow
& node core/inject.mjs
$injExit = $LASTEXITCODE
Pop-Location
if ($injExit -ne 0) { exit $injExit }

Write-Host "`n========================================================" -ForegroundColor Green
Write-Host "  Antigravity-CN 安装与汉化完成！" -ForegroundColor Green
Write-Host "  安装目录: $targetDir" -ForegroundColor Gray
Write-Host "  请完全退出并重启 Antigravity 客户端即可生效。" -ForegroundColor Yellow
Write-Host "  重启后可在左侧边栏点击「Antigravity-CN」开启自动更新与双行额度条。" -ForegroundColor Yellow
Write-Host "========================================================" -ForegroundColor Green
