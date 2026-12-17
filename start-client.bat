@echo off
setlocal EnableExtensions DisableDelayedExpansion
if /i "%~1"=="--help" goto usage
if /i "%~1"=="-h" goto usage
pushd "%~dp0" || exit /b 1
node -e "process.exit(Number(process.versions.node.split('.')[0]) < 24 ? 1 : 0)"
if errorlevel 1 (
    echo DualGridTiles requires Node.js 24 or later and npm. 1>&2
    goto failed
)
if not exist "node_modules\.bin\electron.cmd" (
    call npm ci --include=dev
    if errorlevel 1 goto failed
)
node "node_modules\electron\cli.js" . %*
set "rc=%errorlevel%"
popd
exit /b %rc%

:failed
popd
exit /b 1

:usage
echo Usage: %~nx0 [editor-link]
exit /b 0
