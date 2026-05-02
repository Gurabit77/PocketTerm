#!/bin/bash
# PocketTerm - 状态检查脚本

SESSION_NAME="pocketterm"
PORT=7681

echo "========================================="
echo "  PocketTerm 状态"
echo "========================================="

# tmux
if tmux has-session -t "$SESSION_NAME" 2>/dev/null; then
    echo "[运行中] tmux 会话: $SESSION_NAME"
else
    echo "[未运行] tmux 会话"
fi

# ttyd（检查端口是否被占用）
if lsof -i :$PORT -sTCP:LISTEN &>/dev/null; then
    TTYD_PID=$(lsof -i :$PORT -sTCP:LISTEN -t 2>/dev/null | head -1)
    echo "[运行中] ttyd (PID: $TTYD_PID, 端口: $PORT)"
else
    echo "[未运行] ttyd"
fi

# Tailscale
if command -v tailscale &>/dev/null && tailscale status &>/dev/null 2>&1; then
    TS_IP=$(tailscale ip -4 2>/dev/null)
    echo "[已连接] Tailscale IP: $TS_IP"
    echo "         外网访问: http://$TS_IP:$PORT"
else
    echo "[未配置] Tailscale"
fi

# 网络访问测试
echo ""
if curl -s -o /dev/null -w "" http://localhost:$PORT 2>/dev/null; then
    LOCAL_IP=$(ifconfig | grep "inet " | grep -v 127.0.0.1 | head -1 | awk '{print $2}')
    echo "Web 终端可访问:"
    echo "  本机: http://localhost:$PORT"
    echo "  局域网: http://$LOCAL_IP:$PORT"
else
    echo "Web 终端不可访问"
fi

echo "========================================="
