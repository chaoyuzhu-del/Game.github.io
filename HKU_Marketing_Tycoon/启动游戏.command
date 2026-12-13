#!/bin/zsh
set -e
cd -- "${0:A:h}"
if command -v node >/dev/null 2>&1; then
  exec node scripts/serve.mjs --open
fi
codex_runtime="/Applications/ChatGPT.app/Contents/Resources/node"
if [[ -x "$codex_runtime" ]]; then
  exec "$codex_runtime" scripts/serve.mjs --open
fi
printf '%s\n' '需要 Node.js 22.12+。安装后重新运行本启动文件。'
read -r
