# 在桌面创建「日语学习」快捷方式（右键 → 使用 PowerShell 运行）
$ErrorActionPreference = "Stop"
$cmd = Join-Path $PSScriptRoot "启动日语学习.cmd"
if (-not (Test-Path $cmd)) { throw "找不到 启动日语学习.cmd，请在 jp-tutor 文件夹内运行本脚本" }

$desktop = [Environment]::GetFolderPath("Desktop")
$lnkPath = Join-Path $desktop "日语学习.lnk"
$shell = New-Object -ComObject WScript.Shell
$lnk = $shell.CreateShortcut($lnkPath)
$lnk.TargetPath = $cmd
$lnk.WorkingDirectory = $PSScriptRoot
$lnk.IconLocation = "$env:SystemRoot\System32\shell32.dll,13"
$lnk.Description = "日语学习：单词 / 阅读 / 语法 / 听力"
$lnk.Save()

Write-Host "已创建快捷方式：$lnkPath" -ForegroundColor Green
