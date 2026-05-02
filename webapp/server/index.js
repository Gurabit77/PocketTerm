const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const { execSync, spawn } = require('child_process');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

// 尝试加载 node-pty
let pty;
try { pty = require('node-pty'); } catch (e) {}

const PORT = process.env.PORT || 7682;
const PASSWORD = process.env.PT_PASSWORD || 'pocketterm';
const MAX_SESSIONS = 5;

// 持久化 TOKEN_SECRET
const secretFile = path.join(__dirname, '../.token-secret');
let TOKEN_SECRET;
try { TOKEN_SECRET = fs.readFileSync(secretFile, 'utf8').trim(); }
catch (e) { TOKEN_SECRET = crypto.randomBytes(32).toString('hex'); fs.writeFileSync(secretFile, TOKEN_SECRET); }

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());

// #20: 安全 Headers
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('X-Frame-Options', 'DENY');
  res.set('X-XSS-Protection', '1; mode=block');
  res.set('Referrer-Policy', 'no-referrer');
  next();
});

app.use(express.static(path.join(__dirname, '../public'), {
  setHeaders: (res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.set('Pragma', 'no-cache');
  }
}));

// --- Token 认证 ---

function createToken() {
  const payload = Date.now().toString();
  const sig = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

// #5: timingSafeEqual 替代 ===
function verifyToken(token) {
  if (!token) return false;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return false;
  const expected = crypto.createHmac('sha256', TOKEN_SECRET).update(payload).digest('hex');
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig, 'utf8'), Buffer.from(expected, 'utf8'))) return false;
  } catch (e) { return false; }
  return Date.now() - parseInt(payload) < 86400000;
}

// #4: 认证中间件
function requireAuth(req, res, next) {
  const token = req.query.token || req.headers.authorization?.replace('Bearer ', '');
  if (!verifyToken(token)) return res.status(401).json({ ok: false, error: '未认证' });
  next();
}

// #7: 登录速率限制（同 IP 5次/分钟）
const loginAttempts = new Map();
function rateLimit(req, res, next) {
  const ip = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  const now = Date.now();
  const attempts = loginAttempts.get(ip) || [];
  const recent = attempts.filter(t => now - t < 60000);
  if (recent.length >= 5) return res.status(429).json({ ok: false, error: '请求过于频繁，请稍后再试' });
  recent.push(now);
  loginAttempts.set(ip, recent);
  next();
}
// 定期清理
setInterval(() => { const now = Date.now(); for (const [ip, a] of loginAttempts) { const r = a.filter(t => now - t < 60000); r.length ? loginAttempts.set(ip, r) : loginAttempts.delete(ip); } }, 60000);

// 登录接口
app.post('/api/login', rateLimit, (req, res) => {
  const { password } = req.body;
  if (password === PASSWORD) {
    res.json({ ok: true, token: createToken() });
  } else {
    res.status(401).json({ ok: false, error: '密码错误' });
  }
});

app.get('/api/verify', (req, res) => {
  const token = req.query.token || req.headers.authorization?.replace('Bearer ', '');
  res.json({ ok: verifyToken(token) });
});

app.get('/api/device', (req, res) => {
  const os = require('os');
  res.json({ id: os.hostname(), name: os.hostname().replace('.local', ''), platform: os.platform(), arch: os.arch(), uptime: os.uptime(), status: 'online' });
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true, uptime: process.uptime(), sessions: sessions.size });
});

// --- 设备管理 ---

const devicesFile = path.join(__dirname, '../devices.json');

// #19: 简单写锁防竞态
let devicesWriting = false;
function readDevices() {
  try { return JSON.parse(fs.readFileSync(devicesFile, 'utf8')); }
  catch (e) { return []; }
}
function writeDevices(devices) {
  if (devicesWriting) return;
  devicesWriting = true;
  try { fs.writeFileSync(devicesFile, JSON.stringify(devices, null, 2)); }
  finally { devicesWriting = false; }
}

// #4: 所有设备 API 加认证
app.get('/api/devices', requireAuth, async (req, res) => {
  const devices = readDevices();
  const results = await Promise.all(devices.map(async (dev) => {
    try {
      const controller = new AbortController();
      setTimeout(() => controller.abort(), 2000);
      const r = await fetch(`http://${dev.host}:${dev.port}/api/health`, { signal: controller.signal });
      const data = await r.json();
      return { ...dev, online: data.ok === true };
    } catch (e) { return { ...dev, online: false }; }
  }));
  res.json(results);
});

app.post('/api/devices', requireAuth, (req, res) => {
  const { name, host, port, platform, arch } = req.body;
  if (!name || !host) return res.status(400).json({ ok: false, error: '缺少名称或地址' });
  const devices = readDevices();
  const id = name.toLowerCase().replace(/[^a-z0-9]/g, '-');
  if (devices.find(d => d.id === id)) return res.status(409).json({ ok: false, error: '设备已存在' });
  const dev = { id, name, host, port: port || 7682, platform: platform || '', arch: arch || '' };
  devices.push(dev);
  writeDevices(devices);
  res.json({ ok: true, device: dev });
});

app.delete('/api/devices/:id', requireAuth, (req, res) => {
  let devices = readDevices();
  const target = devices.find(d => d.id === req.params.id);
  if (!target) return res.status(404).json({ ok: false, error: '设备不存在' });
  if (target.default) return res.status(400).json({ ok: false, error: '不能删除默认设备' });
  devices = devices.filter(d => d.id !== req.params.id);
  writeDevices(devices);
  res.json({ ok: true });
});

app.get('/api/discover', requireAuth, async (req, res) => {
  try {
    const raw = execSync('tailscale status --json', { timeout: 5000, encoding: 'utf8' });
    const status = JSON.parse(raw);
    const existingDevices = readDevices();
    const existingHosts = new Set(existingDevices.map(d => d.host));
    const peers = status.Peer || {};
    const selfIp = (status.TailscaleIPs || [])[0];
    const scanTasks = [];
    for (const [id, peer] of Object.entries(peers)) {
      const ips = peer.TailscaleIPs || [];
      if (!ips.length) continue;
      const ip = ips[0];
      if (ip === selfIp || existingHosts.has(ip) || peer.Online === false) continue;
      const hostName = peer.HostName || 'unknown';
      const os = peer.OS || '';
      scanTasks.push((async () => {
        try {
          const controller = new AbortController();
          setTimeout(() => controller.abort(), 3000);
          const r = await fetch(`http://${ip}:7682/api/health`, { signal: controller.signal });
          const data = await r.json();
          if (data.ok) return { id: hostName.toLowerCase().replace(/[^a-z0-9]/g, '-'), name: hostName, host: ip, port: 7682, platform: os === 'darwin' ? 'macOS' : os === 'linux' ? 'Linux' : os, arch: '', online: true, discovered: true };
        } catch (e) {}
        return null;
      })());
    }
    res.json((await Promise.all(scanTasks)).filter(Boolean));
  } catch (e) { res.json([]); }
});

app.post('/api/discover/add', requireAuth, (req, res) => {
  const { devices: newDevices } = req.body;
  if (!Array.isArray(newDevices)) return res.status(400).json({ ok: false });
  const existing = readDevices();
  const existingHosts = new Set(existing.map(d => d.host));
  let added = 0;
  for (const dev of newDevices) {
    if (!dev.host || existingHosts.has(dev.host)) continue;
    const id = (dev.name || dev.host).toLowerCase().replace(/[^a-z0-9]/g, '-');
    if (existing.find(d => d.id === id)) continue;
    existing.push({ id, name: dev.name || dev.host, host: dev.host, port: dev.port || 7682, platform: dev.platform || '', arch: dev.arch || '' });
    existingHosts.add(dev.host);
    added++;
  }
  writeDevices(existing);
  res.json({ ok: true, added });
});

// --- WebSocket 终端 ---

const sessions = new Map();

wss.on('connection', (ws, req) => {
  const clientIP = req.headers['x-forwarded-for'] || req.socket.remoteAddress;
  console.log(`[WS] Connection from ${clientIP}`);

  const url = new URL(req.url, `http://${req.headers.host}`);
  const token = url.searchParams.get('token');

  if (!verifyToken(token)) {
    console.log(`[WS] Auth failed from ${clientIP}`);
    ws.close(4001, 'Unauthorized');
    return;
  }

  // #18: 最大并发会话限制
  if (sessions.size >= MAX_SESSIONS) {
    console.log(`[WS] Max sessions reached (${MAX_SESSIONS})`);
    ws.close(4003, 'Too many sessions');
    return;
  }

  const sessionId = crypto.randomUUID();
  const cols = parseInt(url.searchParams.get('cols')) || 80;
  const rows = parseInt(url.searchParams.get('rows')) || 24;
  console.log(`[WS] Auth OK, spawning shell cols=${cols} rows=${rows}`);
  const shell = process.env.SHELL || '/bin/zsh';
  const env = { ...process.env, TERM: 'xterm-256color', COLORTERM: 'truecolor' };

  let ptyProcess = null;
  let childProcess = null;

  if (pty) {
    try {
      ptyProcess = pty.spawn(shell, [], { name: 'xterm-256color', cols, rows, cwd: process.env.HOME, env });
    } catch (e) { ptyProcess = null; }
  }
  if (!ptyProcess) {
    childProcess = spawn(shell, ['-i'], { stdio: ['pipe', 'pipe', 'pipe'], cwd: process.env.HOME, env: { ...env, COLUMNS: String(cols), LINES: String(rows) } });
  }

  sessions.set(sessionId, { pty: ptyProcess, child: childProcess, ws });

  const sendOutput = (data) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'output', data })); };

  if (ptyProcess) {
    ptyProcess.onData(sendOutput);
    ptyProcess.onExit(({ exitCode }) => {
      if (ws.readyState === ws.OPEN) { ws.send(JSON.stringify({ type: 'exit', code: exitCode })); ws.close(4002, 'Process exited'); }
      sessions.delete(sessionId);
    });
  } else {
    childProcess.stdout.on('data', (d) => sendOutput(d.toString()));
    childProcess.stderr.on('data', (d) => sendOutput(d.toString()));
    childProcess.on('exit', (code) => {
      if (ws.readyState === ws.OPEN) { ws.send(JSON.stringify({ type: 'exit', code })); ws.close(4002, 'Process exited'); }
      sessions.delete(sessionId);
    });
  }

  // 服务端心跳：每 30s ping，客户端需回 pong
  let alive = true;
  const heartbeat = setInterval(() => {
    if (!alive) { clearInterval(heartbeat); ws.terminate(); return; }
    alive = false;
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify({ type: 'ping' }));
  }, 30000);

  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw);
      switch (msg.type) {
        case 'input':
          if (ptyProcess) ptyProcess.write(msg.data);
          else if (childProcess) childProcess.stdin.write(msg.data);
          break;
        case 'resize':
          if (ptyProcess && msg.cols && msg.rows) ptyProcess.resize(msg.cols, msg.rows);
          break;
        case 'pong':
          alive = true;
          break;
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong' }));
          break;
      }
    } catch (e) {
      const data = raw.toString();
      if (ptyProcess) ptyProcess.write(data);
      else if (childProcess) childProcess.stdin.write(data);
    }
  });

  // #17: PTY 关闭超时强杀
  ws.on('close', () => {
    clearInterval(heartbeat);
    const proc = ptyProcess || childProcess;
    if (proc) {
      try { proc.kill(); } catch (e) {}
      setTimeout(() => { try { proc.kill('SIGKILL'); } catch (e) {} }, 2000);
    }
    sessions.delete(sessionId);
  });

  ws.send(JSON.stringify({ type: 'connected', sessionId }));
});

// --- 启动 ---

server.listen(PORT, '0.0.0.0', () => {
  const os = require('os');
  const nets = os.networkInterfaces();
  let lanIP = 'localhost';
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) { lanIP = net.address; break; }
    }
  }
  console.log('');
  console.log('=========================================');
  console.log('  PocketTerm Web App 已启动');
  console.log('=========================================');
  console.log(`  本机: http://localhost:${PORT}`);
  console.log(`  局域网: http://${lanIP}:${PORT}`);
  // #11: 不明文打印密码
  console.log(`  访问密码: ${PASSWORD === 'pocketterm' ? '默认密码（建议通过 PT_PASSWORD 环境变量修改）' : '已设置'}`);
  console.log('=========================================');
  console.log('');

  // 自动添加本机设备
  const devices = readDevices();
  const hostname = os.hostname().replace('.local', '');
  if (!devices.find(d => d.default)) {
    devices.unshift({ id: 'local', name: hostname, host: 'localhost', port: PORT, platform: os.platform(), arch: os.arch(), default: true });
    writeDevices(devices);
    console.log(`[Init] 已自动添加本机设备: ${hostname}`);
  }
});
