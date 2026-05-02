#!/bin/bash
# PocketTerm - 一键停止脚本

SESSION_NAME="pocketterm"

echo "停止 PocketTerm..."

# 停止 ttyd（通过端口查找进程）
TTYD_PID=$(lsof -i :7681 -sTCP:LISTEN -t 2>/dev/null | head -1)
if [ -n "$TTYD_PID" ]; then
    kill "$TTYD_PID" 2>/dev/null && echo "[OK] ttyd 已停止 (PID: $TTYD_PID)" || echo "[--] ttyd 停止失败"
else
    echo "[--] ttyd 未在运行"
fi

# 可选：是否同时关闭 tmux 会话
if [ "$1" = "--all" ]; then
    tmux kill-session -t "$SESSION_NAME" 2>/dev/null && echo "[OK] tmux 会话已关闭" || echo "[--] tmux 会话不存在"
    echo "所有服务已停止。"
else
    echo "tmux 会话保持运行（加 --all 可同时关闭）"
    echo "访问 tmux: tmux attach -t $SESSION_NAME"
fi
