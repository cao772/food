#!/bin/zsh
set -e
cd "${0:A:h}"
if [[ -s "$HOME/.nvm/nvm.sh" ]]; then
  export NVM_DIR="$HOME/.nvm"
  source "$NVM_DIR/nvm.sh" --no-use
  nvm use --silent default
fi
if [[ ! -s server/.env ]]; then
  echo "尚未配置本机模型，请先按 server/README.md 创建 server/.env。"
  exit 1
fi
exec node --env-file=server/.env server/usb.js
