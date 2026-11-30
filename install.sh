#!/usr/bin/env bash
set -euo pipefail

echo "========================================================"
echo "   Antigravity-CN 一键在线安装脚本 (macOS / Linux)"
echo "   Repo: https://github.com/MightyNight/Antigravity-CN"
echo "========================================================"

if ! command -v node >/dev/null 2>&1; then
  echo "[错误] 未检测到 Node.js，请先安装 Node.js >= 18。"
  exit 1
fi

NODE_MAJOR=$(node -p "parseInt(process.versions.node.split('.')[0], 10)")
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "[错误] 需要 Node.js >= 18，当前版本为 $(node -v)"
  exit 1
fi
echo "[1/4] Node.js 检测通过: $(node -v)"

PLUGINS_ROOT="${HOME}/.gemini/config/plugins"
TARGET_DIR="${PLUGINS_ROOT}/Antigravity-CN"
mkdir -p "$PLUGINS_ROOT"

echo "[2/4] 正在拉取 Antigravity-CN 最新版本..."
if command -v git >/dev/null 2>&1; then
  if [ -d "${TARGET_DIR}/.git" ]; then
    git -C "$TARGET_DIR" pull --ff-only origin main
  else
    rm -rf "$TARGET_DIR"
    git clone --depth 1 https://github.com/MightyNight/Antigravity-CN.git "$TARGET_DIR"
  fi
else
  TMP_TAR="$(mktemp -t antigravity-cn.XXXXXX.tar.gz)"
  TMP_DIR="$(mktemp -d -t antigravity-cn-extract.XXXXXX)"
  curl -fsSL "https://github.com/MightyNight/Antigravity-CN/archive/refs/heads/main.tar.gz" -o "$TMP_TAR"
  tar -xzf "$TMP_TAR" -C "$TMP_DIR"
  rm -rf "$TARGET_DIR"
  mv "${TMP_DIR}"/Antigravity-CN-* "$TARGET_DIR"
  rm -rf "$TMP_TAR" "$TMP_DIR"
fi

echo "[3/4] 正在安装插件依赖..."
cd "$TARGET_DIR"
npm install --no-audit --no-fund
if [ ! -f "app/dist/panel.html" ]; then
  npm run build
fi

echo "[4/4] 正在执行汉化注入..."
node core/inject.mjs

echo ""
echo "========================================================"
echo "  Antigravity-CN 安装与汉化完成！"
echo "  安装目录: ${TARGET_DIR}"
echo "  请完全退出并重启 Antigravity 客户端即可生效。"
echo "  重启后可在左侧边栏点击「Antigravity-CN」开启自动更新与双行额度条。"
echo "========================================================"
