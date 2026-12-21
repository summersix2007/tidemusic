$ErrorActionPreference = 'Stop'

# 听潮 TideMusic launcher
# Starts the local Node backend (if needed), then opens a dedicated Edge app window.
$Project = Split-Path -Parent $PSScriptRoot
$Port = 45800
$Base = "http://127.0.0.1:$Port"
$Node = 'C:\Program Files\nodejs\node.exe'
$Edge = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
$LocalDir = Join-Path $env:LOCALAPPDATA 'TideMusic'
$LogDir = Join-Path $LocalDir 'logs'
$ProfileDir = Join-Path $LocalDir 'EdgeProfile'

function Show-LaunchError([string]$text) {
    Add-Type -AssemblyName System.Windows.Forms
    [void][System.Windows.Forms.MessageBox]::Show($text, '听潮 TideMusic 启动失败', [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Error)
}

function Test-TideServer {
    try {
        $r = Invoke-WebRequest -Uri "$Base/api/health" -TimeoutSec 2 -UseBasicParsing -ErrorAction Stop
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

try {
    New-Item -ItemType Directory -Path $LocalDir -Force | Out-Null
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
    New-Item -ItemType Directory -Path $ProfileDir -Force | Out-Null

    if (-not (Test-Path -LiteralPath $Node)) { throw "找不到 Node.js：$Node`n请安装 Node.js 24 或更新版本。" }
    if (-not (Test-Path -LiteralPath $Edge)) { throw "找不到 Microsoft Edge：$Edge`n请在 Windows 11 中保留自带的 Edge。" }

    if (-not (Test-TideServer)) {
        $outFile = Join-Path $LogDir 'server.out.log'
        $errFile = Join-Path $LogDir 'server.err.log'
        $serverScript = Join-Path $Project 'server\standalone.cjs'
        $serverProc = Start-Process -FilePath $Node -ArgumentList @($serverScript) -WorkingDirectory $Project -WindowStyle Hidden -PassThru -RedirectStandardOutput $outFile -RedirectStandardError $errFile
        Set-Content -LiteralPath (Join-Path $LocalDir 'server.pid') -Value $serverProc.Id -Encoding ASCII

        $ok = $false
        for ($i = 0; $i -lt 70; $i++) {
            Start-Sleep -Milliseconds 500
            if (Test-TideServer) { $ok = $true; break }
            if ($serverProc.HasExited) { break }
        }
        if (-not $ok) {
            $tail = ''
            try { $tail = (Get-Content -LiteralPath $errFile -Tail 6 -ErrorAction SilentlyContinue) -join "`n" } catch {}
            throw "本地音乐服务没有启动成功。`n`n日志：$outFile`n$errFile`n`n$tail"
        }
    }

    # Dedicated Edge app window: no address bar / tabs, own profile + taskbar identity.
    $edgeArgs = @(
        "--app=$Base/",
        "--user-data-dir=`"$ProfileDir`"",
        "--window-size=1440,920",
        "--window-position=110,45",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-background-mode",
        "--disable-background-networking",
        "--disable-component-update",
        "--disable-default-apps",
        "--disable-sync",
        "--disable-features=msEdgeFirstRunExperience,SpareRendererForSitePerProcess,Translate",
        "--autoplay-policy=no-user-gesture-required"
    )
    # WindowStyle Normal is important: the VBS launches PowerShell hidden, and without
    # this Edge would inherit the hidden window state and appear minimized.
    Start-Process -FilePath $Edge -ArgumentList $edgeArgs -WindowStyle Normal | Out-Null
    exit 0
}
catch {
    $msg = $_.Exception.Message
    try { Add-Content -LiteralPath (Join-Path $LogDir 'launcher-error.log') -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + '  ' + $msg) -Encoding UTF8 -ErrorAction SilentlyContinue } catch {}
    Show-LaunchError $msg
    exit 1
}
