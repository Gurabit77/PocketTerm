# PocketTerm 随行终端

在任何移动设备上无痛使用终端。iPhone、iPad、甚至手表——只需浏览器。

## 功能

- 🖥️ **Web 终端** — 基于 xterm.js，完整的终端体验
- 📱 **移动优先** — 自适应字体、触摸键盘增强栏、捏合缩放
- 🔑 **密码认证** — HMAC-SHA256 Token，24 小时有效
- 📡 **Tailscale 组网** — 自动发现同网络设备，一键连接
- 🎨 **主题切换** — 深色/浅色/跟随系统
- ⌨️ **键盘增强** — Ctrl 组合键、方向键、常用命令快捷面板
- 📲 **PWA 支持** — 添加到主屏幕，全屏使用
- 🔒 **安全** — 速率限制、安全 Headers、Token 时序安全比较

## 快速开始

```bash
# 1. 克隆项目
git clone https://github.com/your-username/PocketTerm.git
cd PocketTerm

# 2. 安装依赖
cd webapp && npm install

# 3. 启动
cd .. && ./webapp-start.sh
```

打开 `http://localhost:7682`，默认密码 `pocketterm`。

## 自定义密码

```bash
PT_PASSWORD=your-secret-password ./webapp-start.sh
```

## Tailscale 远程访问

1. 在 Mac 上安装并登录 [Tailscale](https://tailscale.com)
2. 启动 PocketTerm
3. 在手机上通过 Tailscale IP 访问：`http://<tailscale-ip>:7682`

## 移动端使用技巧

- **键盘增强栏**：Ctrl、Esc、Tab、方向键、常用符号
- **⌘ 按钮**：打开快捷命令面板（ls、git status 等）
- **Ctrl 组合键**：点击 Ctrl → 点击字母键；双击锁定
- **捏合缩放**：双指缩放调整字体大小
- **长按设备卡片**：删除设备

## 技术栈

| 组件 | 技术 |
|------|------|
| 后端 | Node.js + Express + ws + node-pty |
| 前端 | xterm.js 5.5.0 + 原生 HTML/CSS/JS |
| 网络 | Tailscale VPN |

## License

[MIT](LICENSE)
