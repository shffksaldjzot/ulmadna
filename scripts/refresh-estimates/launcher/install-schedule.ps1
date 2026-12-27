# install-schedule.ps1 - copies the launcher to C:\dotori\02_ulmadna\sise_refresh and registers UlmadnaSiseRefresh
#   Every Monday 10:30, first run 2027-01-04 (after UlmadnaAskStatsDaily 09:10).
# Install : powershell -ExecutionPolicy Bypass -File scripts\refresh-estimates\launcher\install-schedule.ps1
# Run now : schtasks /run /tn UlmadnaSiseRefresh        (this commits, pushes and sends telegram)
# Preview : node C:\dotori\02_ulmadna\sise_refresh\start.mjs --dry
# Disable : schtasks /change /tn UlmadnaSiseRefresh /disable
# Notes   : StartWhenAvailable - if the PC was off on Monday 10:30 it runs at the next chance.
# ASCII-only on purpose.
$ErrorActionPreference = "Stop"
$Here = Split-Path -Parent $MyInvocation.MyCommand.Path
$RunHome = "C:\dotori\02_ulmadna\sise_refresh"
$Vbs = "C:\dotori\tools\run-hidden.vbs"
$TaskName = "UlmadnaSiseRefresh"
if (-not (Test-Path $Vbs)) { Write-Host "[X] missing: $Vbs"; exit 1 }

New-Item -ItemType Directory -Force $RunHome | Out-Null
Copy-Item (Join-Path $Here "start.mjs"), (Join-Path $Here "run-weekly.bat") $RunHome -Force
$Bat = Join-Path $RunHome "run-weekly.bat"

$first = Get-Date -Year 2027 -Month 1 -Day 4 -Hour 10 -Minute 30 -Second 0 -Millisecond 0
$action = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$Vbs`" `"$Bat`"" -WorkingDirectory $RunHome
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Monday -At $first
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 90)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited
Register-ScheduledTask -TaskName $TaskName -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Write-Host "[OK] $TaskName next run:" (Get-ScheduledTaskInfo -TaskName $TaskName).NextRunTime
