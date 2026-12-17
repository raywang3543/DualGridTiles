@echo off
setlocal EnableExtensions DisableDelayedExpansion
where node.exe >nul 2>&1 || (
    echo Install Node.js 24 or later first. 1>&2
    exit /b 1
)
node "%~dp0service.mjs" %*
exit /b %errorlevel%
