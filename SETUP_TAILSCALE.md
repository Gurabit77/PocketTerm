# Tailscale 配置指南

## 第一步：安装

在 Mac 上：
1. 打开 **App Store**，搜索 **Tailscale**，安装
2. 打开 Tailscale app，点击 **Log in**，用 Google / GitHub / Apple 账号登录

在 iPhone / iPad 上：
1. 打开 **App Store**，搜索 **Tailscale**，安装
2. 用**同一个账号**登录

## 第二步：验证连接

两台设备都登录后，在 Mac 终端运行：

```bash
tailscale status
```

应该能看到两台设备都在线，各自有一个 `100.x.x.x` 的 IP。

## 第三步：获取访问地址

```bash
tailscale ip -4
```

输出类似 `100.64.0.1`，这就是你 Mac 的固定虚拟 IP。

## 第四步：手机访问

在 iPhone 的 Safari 中打开：

```
http://100.64.0.1:7681
```

就能看到 Mac 的终端了。

## 常见问题

**Q: 换了 WiFi 还能访问吗？**
A: 能。Tailscale IP 跟设备绑定，不跟网络绑定。

**Q: 公司 VPN 会影响吗？**
A: 通常不会。Tailscale 走自己的加密通道，和 VPN 互不干扰。

**Q: 免费够用吗？**
A: 够。免费版支持 100 台设备，个人用绰绰有余。

**Q: 安全吗？**
A: 设备之间的连接是端到端加密的，Tailscale 服务器看不到你的数据。
