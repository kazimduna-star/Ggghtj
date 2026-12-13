#!/usr/bin/env bash
set -euo pipefail

echo "=== MB UNIVERSE — Установка на Ubuntu/Debian VPS ==="

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi

sudo apt-get update -y
sudo apt-get install -y git ffmpeg

if ! command -v pm2 >/dev/null 2>&1; then
  sudo npm install -g pm2
fi

npm install
npm run build
mkdir -p .data

pm2 delete mb-universe >/dev/null 2>&1 || true
NODE_ENV=production PORT="${PORT:-3000}" pm2 start dist/server.cjs --name mb-universe
pm2 save

echo "=== Готово! Сервер запущен на порту ${PORT:-3000} ==="
