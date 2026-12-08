#!/usr/bin/env bash
set -euo pipefail

echo "========================================================"
echo "   Antigravity-CN 一键在线安装脚本 (macOS / Linux)"
echo "   Repo: https://github.com/MightyNight/Antigravity-CN"
echo "========================================================"

install_node_prompt() {
  echo "[提示] 未检测到可用的 Node.js (>= 18)。"
  if command -v brew >/dev/null 2>&1; then
    read -r -p "检测到 Homebrew，是否立即运行 'brew install node'？[Y/n] " ans || ans="n"
    if [[ -z "$ans" || "$ans" =~ ^[Yy]$ ]]; then
      brew install node
      return 0
    fi
  fi
  echo "[错误] 请先安装 Node.js >= 18 后重试（推荐: https://nodejs.org/ 或 nvm / brew install node）。"
  exit 1
}

RUNTIME_CMD="node"
NODE_OK=0
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR=$(node -p "parseInt(process.versions.node.split('.')[0], 10)")
  if [ "$NODE_MAJOR" -ge 18 ]; then
    NODE_OK=1
    echo "[1/4] Node.js 检测通过: $(node -v)"
  fi
fi

if [ "$NODE_OK" -eq 0 ]; then
  if [ -x "/Applications/Antigravity.app/Contents/MacOS/Electron" ]; then
    export ELECTRON_RUN_AS_NODE=1
    RUNTIME_CMD="/Applications/Antigravity.app/Contents/MacOS/Electron"
    echo "[1/4] 未检测到系统 Node>=18，已自动复用 Antigravity 内置运行时（静态汉化可生效，MCP 控制中心与自动同步 Hook 需 Node >= 18）！"
  elif [ -x "/opt/Antigravity/antigravity" ]; then
    export ELECTRON_RUN_AS_NODE=1
    RUNTIME_CMD="/opt/Antigravity/antigravity"
    echo "[1/4] 未检测到系统 Node>=18，已自动复用 Antigravity 内置运行时（静态汉化可生效，MCP 控制中心与自动同步 Hook 需 Node >= 18）！"
  else
    install_node_prompt
    echo "[1/4] Node.js 检测通过: $(node -v)"
  fi
fi

PLUGINS_ROOT="${HOME}/.gemini/config/plugins"
TARGET_DIR="${PLUGINS_ROOT}/Antigravity-CN"
mkdir -p "$PLUGINS_ROOT"

DATA_BACKUP=""
cleanup_tmp() {
  [ -n "${DATA_BACKUP:-}" ] && rm -rf "$DATA_BACKUP" || true
  [ -n "${TMP_TAR:-}" ] && rm -rf "$TMP_TAR" || true
  [ -n "${TMP_DIR:-}" ] && rm -rf "$TMP_DIR" || true
}
trap cleanup_tmp EXIT

if [ -d "${TARGET_DIR}/.data" ]; then
  DATA_BACKUP="$(mktemp -d -t antigravity-cn-data.XXXXXX)"
  cp -a "${TARGET_DIR}/.data/." "$DATA_BACKUP/"
fi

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
  curl -fsSL --connect-timeout 15 --max-time 60 "https://github.com/MightyNight/Antigravity-CN/archive/refs/heads/main.tar.gz" -o "$TMP_TAR"
  tar -xzf "$TMP_TAR" -C "$TMP_DIR"
  rm -rf "$TARGET_DIR"
  mv "${TMP_DIR}"/Antigravity-CN-* "$TARGET_DIR"
fi

if [ -n "$DATA_BACKUP" ] && [ -d "$DATA_BACKUP" ]; then
  mkdir -p "${TARGET_DIR}/.data"
  cp -a "$DATA_BACKUP/." "${TARGET_DIR}/.data/"
fi

cd "$TARGET_DIR"
if [ -f "app/dist/panel.html" ] && [ -f "server/dist/server.mjs" ]; then
  echo "[3/4] 检测到预打包零依赖运行包，跳过 npm install！"
elif [ "$NODE_OK" -eq 0 ] && ! command -v npm >/dev/null 2>&1; then
  echo "[错误] 缺少预打包产物 app/dist/panel.html 或 server/dist/server.mjs，且未检测到 npm，请先安装 Node.js >= 18。"
  exit 1
else
  echo "[3/4] 正在安装插件依赖..."
  if ! npm install --no-audit --no-fund; then
    echo "[提示] 默认源较慢，切换 npmmirror 国内镜像重试..."
    npm install --no-audit --no-fund --registry=https://registry.npmmirror.com
  fi
  npm run build
fi

echo "[4/4] 正在执行零依赖汉化注入..."
"$RUNTIME_CMD" core/inject.mjs

echo ""
echo "========================================================"
echo "  Antigravity-CN 安装与汉化完成！"
echo "  安装目录: ${TARGET_DIR}"
echo "  请完全退出并重启 Antigravity 客户端即可生效。"
echo "  重启后可在左侧边栏点击「Antigravity-CN」开启自动更新与双行额度条。"
echo "========================================================"
