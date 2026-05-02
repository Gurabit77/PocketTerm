#!/bin/bash
# PocketTerm Web App - 停止脚本

PORT=7682

PID=$(lsof -ti :$PORT 2>/dev/null | head -1)
if [ -n "$PID" ]; then
    kill "$PID" 2>/dev/null
    echo "[OK] PocketTerm Web App 已停止 (PID: $PID)"
else
    echo "[--] PocketTerm Web App 未在运行"
fi
