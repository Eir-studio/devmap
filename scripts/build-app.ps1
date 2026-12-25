param(
    [switch]$Bundle,
    [switch]$Launch,
    [switch]$NoClose,
    [switch]$VerifyOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
Set-Location $repoRoot

$distDir = Join-Path $repoRoot "dist"
$distIndex = Join-Path $distDir "index.html"
$srcDir = Join-Path $repoRoot "src"
$rustSrcDir = Join-Path $repoRoot "src-tauri\src"
$exePath = Join-Path $repoRoot "src-tauri\target\release\devmap.exe"
$bundleDir = Join-Path $repoRoot "src-tauri\target\release\bundle"
$shortcutPath = Join-Path $env:USERPROFILE "Desktop\DevMap.lnk"

function Write-Step([string]$msg) {
    Write-Host ""
    Write-Host "==> $msg" -ForegroundColor Cyan
}

function Write-Ok([string]$msg) {
    Write-Host "    [OK] $msg" -ForegroundColor Green
}

function Write-Warn([string]$msg) {
    Write-Host "    [WARN] $msg" -ForegroundColor Yellow
}

function Write-Fail([string]$msg) {
    Write-Host "    [FAIL] $msg" -ForegroundColor Red
}

function Get-NewestFile([string]$dir) {
    if (-not (Test-Path -LiteralPath $dir)) {
        return $null
    }
    $files = Get-ChildItem -LiteralPath $dir -Recurse -File -ErrorAction SilentlyContinue
    if (-not $files) {
        return $null
    }
    return ($files | Sort-Object LastWriteTime -Descending | Select-Object -First 1)
}

function Get-DistAssets {
    if (-not (Test-Path -LiteralPath $distIndex)) {
        throw "Missing dist/index.html at $distIndex"
    }
    $html = Get-Content -LiteralPath $distIndex -Raw -Encoding UTF8
    $regexMatches = [regex]::Matches($html, "assets/([A-Za-z0-9._-]+\.(?:js|css))")
    $assets = @()
    foreach ($m in $regexMatches) {
        $assets += $m.Groups[1].Value
    }
    $unique = $assets | Sort-Object -Unique
    $hasJs = $false
    foreach ($a in $unique) {
        if ($a.EndsWith(".js")) { $hasJs = $true }
    }
    if (-not $hasJs) {
        throw "No JS asset reference found in dist/index.html"
    }
    return @($unique)
}

function Get-RunningDevMapProcesses {
    $procs = Get-CimInstance Win32_Process -Filter "Name='devmap.exe'" -ErrorAction SilentlyContinue
    if (-not $procs) {
        return @()
    }
    return @($procs)
}

function Test-ExeIntegrity {
    param(
        [string]$ExpectedBuildTime = "",
        [switch]$StrictRunningProcess
    )

    $issues = New-Object System.Collections.Generic.List[string]
    $warnings = New-Object System.Collections.Generic.List[string]

    $newestSrc = Get-NewestFile $srcDir
    $newestRust = Get-NewestFile $rustSrcDir

    if (-not (Test-Path -LiteralPath $distIndex)) {
        $issues.Add("dist/index.html does not exist. Run npm run build first.")
    } else {
        $distItem = Get-Item -LiteralPath $distIndex
        Write-Ok "dist/index.html timestamp: $($distItem.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))"
        if ($newestSrc -and $distItem.LastWriteTime -lt $newestSrc.LastWriteTime) {
            $issues.Add("dist/index.html ($($distItem.LastWriteTime.ToString('HH:mm:ss'))) is older than src file $($newestSrc.Name) ($($newestSrc.LastWriteTime.ToString('HH:mm:ss'))).")
        }
    }

    if (-not (Test-Path -LiteralPath $exePath)) {
        $issues.Add("Release executable not found: $exePath")
    } else {
        $exeItem = Get-Item -LiteralPath $exePath
        Write-Ok "release devmap.exe timestamp: $($exeItem.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss')) ($($exeItem.Length) bytes)"

        if (Test-Path -LiteralPath $distIndex) {
            $distItem = Get-Item -LiteralPath $distIndex
            if ($exeItem.LastWriteTime -lt $distItem.LastWriteTime) {
                $issues.Add("release devmap.exe ($($exeItem.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))) is older than dist/index.html ($($distItem.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))).")
            }
        }
        if ($newestRust -and $exeItem.LastWriteTime -lt $newestRust.LastWriteTime) {
            $issues.Add("release devmap.exe ($($exeItem.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))) is older than Rust source $($newestRust.Name) ($($newestRust.LastWriteTime.ToString('yyyy-MM-dd HH:mm:ss'))).")
        }

        if (Test-Path -LiteralPath $distIndex) {
            try {
                $distAssets = Get-DistAssets
                $exeBytes = [System.IO.File]::ReadAllBytes($exePath)
                $exeText = [System.Text.Encoding]::ASCII.GetString($exeBytes)

                foreach ($asset in $distAssets) {
                    if ($exeText.Contains($asset)) {
                        Write-Ok "Embedded asset verified in devmap.exe: $asset"
                    } else {
                        $issues.Add("Missing embedded asset inside devmap.exe: $asset")
                    }
                }

                if ($ExpectedBuildTime) {
                    if ($exeText.Contains($ExpectedBuildTime)) {
                        Write-Ok "Embedded build timestamp verified in devmap.exe: $ExpectedBuildTime"
                    } else {
                        $issues.Add("Expected DEVMAP_BUILD_TIME not found inside devmap.exe: $ExpectedBuildTime")
                    }
                }
            } catch {
                $issues.Add("Failed to inspect embedded assets in devmap.exe: $($_.Exception.Message)")
            }
        }

        $running = @(Get-RunningDevMapProcesses)
        if ($running.Count -eq 0) {
            Write-Ok "No running devmap.exe process."
        } else {
            foreach ($p in $running) {
                $procPath = [string]$p.ExecutablePath
                $startTime = $p.CreationDate
                $procLabel = "PID $($p.ProcessId) ($procPath, started $($startTime.ToString('yyyy-MM-dd HH:mm:ss')))"
                if ($procPath -and ($procPath.ToLowerInvariant() -ne $exePath.ToLowerInvariant())) {
                    $warnings.Add("Running devmap.exe uses a different path: $procLabel")
                } elseif ($startTime -lt $exeItem.LastWriteTime) {
                    $msg = "Running devmap.exe is older than release binary on disk: $procLabel"
                    if ($StrictRunningProcess) {
                        $issues.Add($msg)
                    } else {
                        $warnings.Add($msg)
                    }
                } else {
                    Write-Ok "Running devmap.exe matches latest binary: $procLabel"
                }
            }
        }
    }

    if (Test-Path -LiteralPath $shortcutPath) {
        try {
            $shell = New-Object -ComObject WScript.Shell
            $lnk = $shell.CreateShortcut($shortcutPath)
            if ($lnk.TargetPath -and ($lnk.TargetPath.ToLowerInvariant() -eq $exePath.ToLowerInvariant())) {
                Write-Ok "Desktop shortcut points to release binary: $($lnk.TargetPath)"
            } else {
                $warnings.Add("Desktop shortcut points to a different target: $($lnk.TargetPath)")
            }
        } catch {
            $warnings.Add("Could not read Desktop shortcut: $($_.Exception.Message)")
        }
    }

    foreach ($w in $warnings) {
        Write-Warn $w
    }
    foreach ($i in $issues) {
        Write-Fail $i
    }

    return ($issues.Count -eq 0)
}

if ($VerifyOnly) {
    Write-Step "Verifying DevMap build freshness and embedded assets"
    $ok = Test-ExeIntegrity -StrictRunningProcess
    if ($ok) {
        Write-Host ""
        Write-Host "RESULT: DevMap build is up to date and fully synced." -ForegroundColor Green
        exit 0
    } else {
        Write-Host ""
        Write-Host "RESULT: DevMap build is STALE or incomplete. Run: npm run app:update" -ForegroundColor Red
        exit 1
    }
}

# Clean up any leftover renamed binary from a previous locked update
$oldExePath = "$exePath.old"
if (Test-Path -LiteralPath $oldExePath) {
    try {
        Remove-Item -LiteralPath $oldExePath -Force -ErrorAction Stop
        Write-Ok "Removed stale backup binary: $oldExePath"
    } catch {
        Write-Warn "Previous backup binary is still in use: $oldExePath"
    }
}

# Stage 1: Frontend TypeScript + Vite build BEFORE touching running app
Write-Step "Stage 1/6: Building frontend (npm run build)"
& npm run build
if ($LASTEXITCODE -ne 0) {
    Write-Fail "Frontend build failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}
$assetsPreview = (Get-DistAssets) -join ", "
Write-Ok "Frontend built cleanly. Active assets: $assetsPreview"

# Stage 2: Rust syntax/type check BEFORE touching running app
Write-Step "Stage 2/6: Checking Rust backend (cargo check)"
& cargo check --manifest-path "src-tauri/Cargo.toml"
if ($LASTEXITCODE -ne 0) {
    Write-Fail "cargo check failed with exit code $LASTEXITCODE"
    exit $LASTEXITCODE
}
Write-Ok "Rust backend check passed."

# Stage 3: Gracefully close running release devmap.exe so Windows releases file lock
Write-Step "Stage 3/6: Checking running DevMap instance"
$renamedInPlace = $false
$targetRunning = @(Get-RunningDevMapProcesses | Where-Object {
    $_.ExecutablePath -and ($_.ExecutablePath.ToLowerInvariant() -eq $exePath.ToLowerInvariant())
})

if ($targetRunning.Count -gt 0) {
    if ($NoClose) {
        Write-Fail "DevMap is currently running (PID $($targetRunning[0].ProcessId)). Close it first or omit -NoClose."
        exit 1
    }

    foreach ($p in $targetRunning) {
        Write-Host "    Requesting graceful close for PID $($p.ProcessId)..."
        try {
            $procObj = Get-Process -Id $p.ProcessId -ErrorAction SilentlyContinue
            if ($procObj) {
                $null = $procObj.CloseMainWindow()
            }
        } catch {
            Write-Warn "Could not send CloseMainWindow to PID $($p.ProcessId): $($_.Exception.Message)"
        }
    }

    $exited = $false
    for ($i = 0; $i -lt 30; $i++) {
        Start-Sleep -Milliseconds 200
        $stillAlive = @(Get-RunningDevMapProcesses | Where-Object {
            $_.ExecutablePath -and ($_.ExecutablePath.ToLowerInvariant() -eq $exePath.ToLowerInvariant())
        })
        if ($stillAlive.Count -eq 0) {
            $exited = $true
            break
        }
    }

    if ($exited) {
        Write-Ok "Running DevMap closed gracefully (dirty tabs & session flushed)."
    } else {
        Write-Warn "DevMap did not close within 6s; attempting safe rename fallback so we never force-kill unsaved work."
        if (Test-Path -LiteralPath $exePath) {
            Move-Item -LiteralPath $exePath -Destination $oldExePath -Force
            $renamedInPlace = $true
            Write-Ok "Renamed locked executable to $oldExePath"
        }
    }
} else {
    Write-Ok "No running release devmap.exe holding lock."
}

# Stage 4: Full Tauri release build with fresh build timestamp env var
$buildTime = (Get-Date).ToString("yyyy-MM-dd HH:mm:ss")
$env:DEVMAP_BUILD_TIME = $buildTime
$preBuildTime = (Get-Date).AddSeconds(-2)

if ($Bundle) {
    Write-Step "Stage 4/6: Building Tauri release binary + installers (DEVMAP_BUILD_TIME=$buildTime)"
    & npx tauri build
} else {
    Write-Step "Stage 4/6: Building Tauri release binary (DEVMAP_BUILD_TIME=$buildTime)"
    & npx tauri build --no-bundle
}

if ($LASTEXITCODE -ne 0) {
    Write-Fail "Tauri build failed with exit code $LASTEXITCODE"
    if ($renamedInPlace -and (-not (Test-Path -LiteralPath $exePath)) -and (Test-Path -LiteralPath $oldExePath)) {
        Move-Item -LiteralPath $oldExePath -Destination $exePath -Force
        Write-Warn "Restored previous devmap.exe from $oldExePath"
    }
    exit $LASTEXITCODE
}

# Stage 5: Post-build integrity verification
Write-Step "Stage 5/6: Verifying compiled release binary"
if (-not (Test-Path -LiteralPath $exePath)) {
    Write-Fail "Expected binary missing after build: $exePath"
    exit 1
}
$exeItemAfter = Get-Item -LiteralPath $exePath
if ($exeItemAfter.LastWriteTime -lt $preBuildTime) {
    Write-Fail "Release binary timestamp ($($exeItemAfter.LastWriteTime)) was not updated by this build!"
    exit 1
}

$verifyOk = Test-ExeIntegrity -ExpectedBuildTime $buildTime
if (-not $verifyOk) {
    Write-Fail "Post-build integrity verification failed!"
    exit 1
}

if ($Bundle) {
    $msi = Get-ChildItem -Path $bundleDir -Filter "*.msi" -Recurse -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
    $setup = Get-ChildItem -Path $bundleDir -Filter "*-setup.exe" -Recurse -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1

    if (-not $msi -or $msi.LastWriteTime -lt $preBuildTime) {
        Write-Fail "MSI installer was not freshly updated in $bundleDir"
        exit 1
    }
    if (-not $setup -or $setup.LastWriteTime -lt $preBuildTime) {
        Write-Fail "NSIS setup installer was not freshly updated in $bundleDir"
        exit 1
    }
    Write-Ok "MSI installer updated: $($msi.FullName)"
    Write-Ok "NSIS setup updated: $($setup.FullName)"
}

# Stage 6: Optionally relaunch the freshly compiled app
if ($Launch) {
    Write-Step "Stage 6/6: Launching freshly compiled DevMap"
    $launchDir = Split-Path -Parent $exePath
    $launched = Start-Process -FilePath $exePath -WorkingDirectory $launchDir -PassThru
    Start-Sleep -Milliseconds 1500
    $checkProc = Get-Process -Id $launched.Id -ErrorAction SilentlyContinue
    if (-not $checkProc) {
        Write-Fail "Launched DevMap process (PID $($launched.Id)) exited unexpectedly."
        exit 1
    }
    Write-Ok "DevMap is running (PID $($checkProc.Id), started $($checkProc.StartTime.ToString('yyyy-MM-dd HH:mm:ss')))."
} else {
    Write-Step "Stage 6/6: Launch skipped (pass -Launch or use npm run app:update to auto-open)"
}

if ($renamedInPlace) {
    Write-Warn "An older DevMap window stayed open during build. Close it and open the new build to see updates."
}

Write-Host ""
Write-Host "BUILD COMPLETE & VERIFIED: $exePath" -ForegroundColor Green
exit 0
