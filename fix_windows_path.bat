@echo off
title Fix Windows PowerShell PATH
echo ==================================================
echo   Fix Windows PATH (PowerShell + Node.js)
echo ==================================================
echo.

if not exist "C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" (
    echo ERROR: PowerShell was not found at C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe
    pause
    exit /b 1
)

"C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -Command "$dirs = @('C:\Windows\System32\WindowsPowerShell\v1.0', 'C:\Windows\System32'); if (Test-Path 'C:\Program Files\nodejs') { $dirs += 'C:\Program Files\nodejs' }; $u = [Environment]::GetEnvironmentVariable('Path', 'User'); if ($null -eq $u) { $u = '' }; $parts = @($u -split ';' | Where-Object { $_ -ne '' }); $changed = $false; foreach ($d in $dirs) { if (-not ($parts | Where-Object { $_.TrimEnd('\') -ieq $d.TrimEnd('\') })) { $parts += $d; $changed = $true; Write-Host ('Added to User PATH: ' + $d) -ForegroundColor Green } else { Write-Host ('Already in User PATH: ' + $d) -ForegroundColor Cyan } }; if ($changed) { [Environment]::SetEnvironmentVariable('Path', ($parts -join ';'), 'User'); Write-Host ''; Write-Host 'SUCCESS: Windows PATH repaired! Now completely close and reopen Antigravity IDE.' -ForegroundColor Green } else { Write-Host ''; Write-Host 'Required PATH entries are already set. Completely close and reopen Antigravity IDE.' -ForegroundColor Yellow }"

echo.
pause
