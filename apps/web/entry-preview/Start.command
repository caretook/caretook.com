#!/bin/zsh
set -e
cd "${0:A:h}"
if [[ -s "${NVM_DIR:-$HOME/.nvm}/nvm.sh" ]]; then
  source "${NVM_DIR:-$HOME/.nvm}/nvm.sh"
  nvm use 24
fi
cd ..
export BUILD_TARGET=native VITE_ENTRY_PREVIEW=1
exec node_modules/.bin/react-router dev --mode test --host 127.0.0.1 --port 5198 --open /app
