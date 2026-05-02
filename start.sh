#!/bin/bash
# PocketTerm - 一键启动脚本
# 用法: ./start.sh

set -e

SESSION_NAME="pocketterm"
PORT=7681
PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
LOG_FILE="$PROJECT_DIR/ttyd.log"

echo "========================================="
echo "  随行终端 PocketTerm - 启动中..."
echo "========================================="

# 1. 检查依赖
for cmd in tmux ttyd; do
    if ! command -v "$cmd" &>/dev/null; then
        echo "错误: 未找到 $cmd，请先运行 brew install $cmd"
        exit 1
    fi
done

# 2. 创建或复用 tmux 会话
if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
    echo "[OK] 复用已有 tmux 会话: $SESSION_NAME"
else
    tmux new-session -d -s "$SESSION_NAME" -x 120 -y 40
    echo "[OK] 创建新 tmux 会话: $SESSION_NAME"
fi

# 3. 启动 ttyd（先杀掉旧进程）
pkill -f "ttyd.*pocketterm" 2>/dev/null || true
sleep 0.5

nohup ttyd \
    -W \
    -p "$PORT" \
    -t fontSize=16 \
    -t cursorBlink=true \
    tmux attach -t "$SESSION_NAME" \
    > "$LOG_FILE" 2>&1 &

TTYD_PID=$!

# 4. 等待 ttyd 就绪
sleep 2
if curl -s -o /dev/null -w "" http://localhost:$PORT; then
    echo "[OK] ttyd 已启动 (PID: $TTYD_PID)"
else
    echo "[错误] ttyd 启动失败，请查看日志: $LOG_FILE"
    exit 1
fi

# 5. 显示访问地址
LOCAL_IP=$(ifconfig | grep "inet " | grep -v 127.0.0.1 | head -1 | awk '{print $2}')

echo ""
echo "========================================="
echo "  PocketTerm 已就绪!"
echo "========================================="
echo ""
echo "  本机访问: http://localhost:$PORT"
echo "  局域网:   http://$LOCAL_IP:$PORT"

# 检查 Tailscale
if command -v tailscale &>/dev/null && tailscale status &>/dev/null 2>&1; then
    TS_IP=$(tailscale ip -4 2>/dev/null)
    echo "  Tailscale: http://$TS_IP:$PORT"
else
    echo "  Tailscale: 未配置 (安装后可从外网访问)"
fi

echo ""
echo "  tmux 会话: tmux attach -t $SESSION_NAME"
echo "  停止服务:  ./stop.sh"
echo "========================================="
