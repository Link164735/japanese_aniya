@echo off
setlocal enabledelayedexpansion
rem 双击启动：优先用 Edge/Chrome 的应用窗口模式（没有地址栏，像个 App）
set "PAGE=%~dp0index.html"
if not exist "%PAGE%" (
  echo 找不到 index.html，请确认本文件和解压出的文件在同一个文件夹。
  pause
  exit /b 1
)
set "URLPATH=%PAGE:\=/%"

set "BROWSER="
for %%P in (
  "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
  "%ProgramFiles%\Google\Chrome\Application\chrome.exe"
  "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
  "%LocalAppData%\Google\Chrome\Application\chrome.exe"
) do (
  if exist %%P if not defined BROWSER set "BROWSER=%%~P"
)

if defined BROWSER (
  start "" "%BROWSER%" --app="file:///%URLPATH%" --window-size=1180,900
) else (
  echo 没找到 Edge 或 Chrome，用默认浏览器打开。
  start "" "%PAGE%"
)
endlocal
