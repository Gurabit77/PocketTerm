#!/bin/bash
# PocketTerm Web App - 启动脚本

set -e

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
WEBAPP_DIR="$PROJECT_DIR/webapp"
LOG_FILE="$WEBAPP_DIR/app.log"
PORT=7682

echo "========================================="
echo "  PocketTerm Web App - 启动中..."
echo "========================================="

# 检查依赖
if ! command -v node &>/dev/null; then
    echo "错误: 未找到 Node.js，请先安装"
    exit 1
fi

if [ ! -d "$WEBAPP_DIR/node_modules" ]; then
    echo "首次运行，安装依赖..."
    cd "$WEBAPP_DIR" && npm install
fi

# 杀掉旧进程
lsof -ti :$PORT 2>/dev/null | xargs kill 2>/dev/null || true
sleep 0.5

# 启动
cd "$WEBAPP_DIR"
nohup node server/index.js > "$LOG_FILE" 2>&1 &
APP_PID=$!

sleep 2

if lsof -i :$PORT -sTCP:LISTEN &>/dev/null; then
    LOCAL_IP=$(ifconfig | grep "inet " | grep -v 127.0.0.1 | grep -v "198.18" | head -1 | awk '{print $2}')

    echo ""
    echo "========================================="
    echo "  PocketTerm Web App 已就绪!"
    echo "========================================="
    echo ""
    echo "  本机访问: http://localhost:$PORT"
    echo "  局域网:   http://${LOCAL_IP}:$PORT"
    echo "  访问密码: ${PT_PASSWORD:-pocketterm}（可通过 PT_PASSWORD 环境变量修改）"
    echo ""

    if command -v tailscale &>/dev/null && tailscale status &>/dev/null 2>&1; then
        TS_IP=$(tailscale ip -4 2>/dev/null)
        echo "  Tailscale: http://$TS_IP:$PORT"
    else
        echo "  Tailscale: 未配置"
    fi

    echo ""
    echo "  停止: ./webapp-stop.sh"
    echo "========================================="
else
    echo "启动失败，请查看日志: $LOG_FILE"
    exit 1
fi
