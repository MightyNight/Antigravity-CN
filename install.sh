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

if ! command -v node >/dev/null 2>&1; then
  install_node_prompt
fi

NODE_MAJOR=$(node -p "parseInt(process.versions.node.split('.')[0], 10)")
if [ "$NODE_MAJOR" -lt 18 ]; then
  echo "[错误] 需要 Node.js >= 18，当前版本为 $(node -v)"
  install_node_prompt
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
if ! npm install --no-audit --no-fund; then
  echo "[提示] 默认源较慢，切换 npmmirror 国内镜像重试..."
  npm install --no-audit --no-fund --registry=https://registry.npmmirror.com
fi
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
