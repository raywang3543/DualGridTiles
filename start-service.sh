#!/usr/bin/env bash
set -euo pipefail
CDPATH='' cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if ! command -v node >/dev/null; then
  echo '请先安装 Node.js 24 或更高版本。' >&2
  exit 1
fi
exec node service.mjs "$@"
