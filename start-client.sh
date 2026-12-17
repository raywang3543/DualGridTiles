#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
if [[ "${1:-}" == '--help' || "${1:-}" == '-h' ]]; then
  echo '用法  ./start-client.sh [dualgridtiles://app/#map=…]'
  exit 0
fi
if ! command -v npm >/dev/null || ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 24 ? 1 : 0)'; then
  echo 'DualGridTiles 需要 Node.js 24 或更高版本及 npm。' >&2
  exit 1
fi
if [[ ! -x node_modules/.bin/electron ]]; then
  npm ci --include=dev
fi
exec ./node_modules/.bin/electron . "$@"
