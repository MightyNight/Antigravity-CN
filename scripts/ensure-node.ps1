param(
    [switch]$Yes
)

$ErrorActionPreference = "Stop"
try {
    [Console]::InputEncoding = [System.Text.UTF8Encoding]::new($false)
    [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new($false)
    $OutputEncoding = [System.Text.UTF8Encoding]::new($false)
} catch {}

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

$ready = Test-NodeReady
if ($ready) {
    Write-Host "[1/4] Node.js 检测通过: $ready" -ForegroundColor Green
    exit 0
}

Write-Host "[提示] 未检测到可用的 Node.js (>= 18)。Antigravity-CN 需要 Node.js 运行环境。" -ForegroundColor Yellow
if (-not $Yes) {
    $ans = Read-Host "是否立即自动下载并安装 Node.js 22 LTS？(Y/n)"
    if ($ans -and $ans -notmatch '^(y|yes)$') {
        Write-Host "[已取消] 请先手动安装 Node.js >= 18 后重试: https://nodejs.org/" -ForegroundColor Red
        exit 1
    }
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
    Write-Host "正在从国内镜像下载 Node.js 22 LTS 官方安装包 (.msi)..." -ForegroundColor Cyan
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64" -or $env:PROCESSOR_ARCHITEW6432 -eq "ARM64") { "arm64" } else { "x64" }
    $mirrors = @(
        @{ Name = "npmmirror 国内镜像"; Base = "https://npmmirror.com/mirrors/node" },
        @{ Name = "Node.js 官方源"; Base = "https://nodejs.org/dist" }
    )
    $msiDir = Join-Path $env:TEMP ("agy-node-" + [Guid]::NewGuid().ToString("N"))
    New-Item -ItemType Directory -Force -Path $msiDir | Out-Null
    $msiFile = $null
    try {
        foreach ($m in $mirrors) {
            try {
                $idx = Invoke-RestMethod -Uri "$($m.Base)/index.json" -TimeoutSec 12
                $lts = $idx | Where-Object { $_.version -match '^v22\.' -and $_.lts } | Select-Object -First 1
                if (-not $lts) { $lts = $idx | Where-Object { $_.lts } | Select-Object -First 1 }
                if ($lts) {
                    $ver = $lts.version
                    $msiName = "node-$ver-$arch.msi"
                    $candidateFile = Join-Path $msiDir $msiName
                    $sumsText = (Invoke-WebRequest -Uri "$($m.Base)/$ver/SHASUMS256.txt" -UseBasicParsing -TimeoutSec 15).Content
                    $sumLine = ($sumsText -split "\r?\n") | Where-Object { $_ -match ([regex]::Escape($msiName) + '$') } | Select-Object -First 1
                    if (-not ($sumLine -match '^([A-Fa-f0-9]{64})\s+')) { continue }
                    $expectedHash = $matches[1].ToLower()
                    Write-Host "已选择 $($m.Name): $ver ($arch)" -ForegroundColor Gray
                    Invoke-WebRequest -Uri "$($m.Base)/$ver/$msiName" -OutFile $candidateFile -UseBasicParsing -TimeoutSec 120
                    $actualHash = (Get-FileHash -Path $candidateFile -Algorithm SHA256).Hash.ToLower()
                    if ($actualHash -ne $expectedHash) {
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
            Write-Host "[错误] 自动下载或校验 Node.js 安装包失败，请手动下载安装: https://nodejs.org/" -ForegroundColor Red
            exit 1
        }
        Write-Host "正在静默安装 Node.js（如弹出 UAC 权限确认请点击允许）..." -ForegroundColor Yellow
        $proc = Start-Process msiexec.exe -ArgumentList "/i", "`"$msiFile`"", "/passive", "/norestart" -Wait -PassThru
        if ($proc.ExitCode -ne 0) {
            Write-Host "[错误] Node.js 安装程序返回异常退出码: $($proc.ExitCode)" -ForegroundColor Red
            exit 1
        }
    } finally {
        Remove-Item $msiDir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

$env:PATH = (Join-Path $env:ProgramFiles "nodejs") + ";" + [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [Environment]::GetEnvironmentVariable("Path", "User")
$after = Test-NodeReady
if (-not $after) {
    Write-Host "[提示] Node.js 已安装，请关闭当前终端窗口后重新运行脚本以刷新环境变量。" -ForegroundColor Yellow
    exit 1
}
Write-Host "[1/4] Node.js 安装并就绪: $after" -ForegroundColor Green
exit 0
