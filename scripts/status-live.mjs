#!/usr/bin/env node
// nymy 终端实时状态面板 (v7.3.1)
// 每秒刷新一帧：本地状态走 127.0.0.1 直查（不经隧道），公网健康 10 秒查一次。
// 服务器未启动时显示未运行并继续等，启动后自动恢复；Ctrl+C 退出并恢复光标。
// 用法: node scripts/status-live.mjs [--once] [--interval=1000]
// 环境: NYMY_PORT(8787) NYMY_HOSTNAME NYMY_DATA_DIR(~/nymy-data) NYMY_PUBLIC=0 关闭公网检查
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const ONCE = args.includes('--once');
const INTERVAL = Math.max(250, Number((args.find(a => a.startsWith('--interval=')) || '').split('=')[1]) || 1000);
const PORT = Number(process.env.NYMY_PORT || process.env.PORT || 8787);
const HOSTNAME = process.env.NYMY_HOSTNAME || 'nymy.fuyongjian.ccwu.cc';
const DATA_DIR = process.env.NYMY_DATA_DIR || path.join(os.homedir(), 'nymy-data');
const PUBLIC_URL = process.env.NYMY_PUBLIC === '0' ? '' : (process.env.NYMY_PUBLIC_URL || `https://${HOSTNAME}/api/health`);
const LOCAL = `http://127.0.0.1:${PORT}`;

// ---------- helpers ----------
const C = { reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[2m', green: '\x1b[32m', yellow: '\x1b[33m', red: '\x1b[31m', cyan: '\x1b[36m' };
const isTTY = !!process.stdout.isTTY && !ONCE;
const paint = (color, s) => (isTTY ? color + s + C.reset : s);
function dispWidth(s) {
  let w = 0;
  for (const ch of s.replace(/\x1b\[[0-9;]*m/g, '')) w += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6]/.test(ch) ? 2 : 1;
  return w;
}
function trunc(s, max) {
  if (dispWidth(s) <= max) return s;
  let out = '', w = 0;
  for (const ch of s) { const cw = dispWidth(ch); if (w + cw > max - 1) break; out += ch; w += cw; }
  return out + '…';
}
const fmtDur = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
  return (d ? d + '天' : '') + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
};
const num = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? '-' : Number(v).toFixed(d));
async function getJson(url, timeoutMs) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { 'cache-control': 'no-store' } });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json };
  } catch { return { status: 0, json: null }; }
  finally { clearTimeout(t); }
}
function pidAlive(file) {
  try {
    const pid = Number(fs.readFileSync(path.join(DATA_DIR, file), 'utf8').trim());
    if (!pid) return { state: '无' };
    process.kill(pid, 0);
    return { state: '运行', pid };
  } catch (e) { return { state: e && e.code === 'ESRCH' ? '已死' : '无' }; }
}
function logTail(file, n) {
  try {
    const lines = fs.readFileSync(path.join(DATA_DIR, file), 'utf8').trimEnd().split('\n');
    return lines.slice(-n);
  } catch { return []; }
}
const healthColor = (ms, warn, bad) => (ms == null ? C.dim : ms >= bad ? C.red : ms >= warn ? C.yellow : C.green);

// ---------- state across frames ----------
let prevWs = null, prevWsAt = 0, wsRate = null;
let publicState = { code: null, at: 0, checking: false };
async function refreshPublic() {
  if (!PUBLIC_URL || publicState.checking || Date.now() - publicState.at < 10000) return;
  publicState.checking = true;
  const r = await getJson(PUBLIC_URL, 5000);
  publicState = { code: r.status, ok: !!(r.json && r.json.ok), at: Date.now(), checking: false };
}

async function frame() {
  const width = Math.max(40, Math.min(process.stdout.columns || 100, 120));
  const [turbo, world] = await Promise.all([
    getJson(`${LOCAL}/api/turbo/status`, 800),
    getJson(`${LOCAL}/api/world/status`, 800),
  ]);
  refreshPublic(); // fire-and-forget, 10s cadence
  const now = new Date();
  const clock = now.toTimeString().slice(0, 8);
  const lines = [];
  const rule = '─'.repeat(width);
  lines.push(paint(C.bold + C.cyan, `nymy 服务器实时状态`) + paint(C.dim, `  ${clock}  本地 ${LOCAL}  Ctrl+C 退出`));
  lines.push(rule);

  const t = turbo.json, w = world.json;
  if (!t || !t.ok) {
    lines.push(paint(C.red + C.bold, '● 服务器未运行') + `（${LOCAL} 无响应）`);
    lines.push('');
    lines.push('启动:  bash ~/nymy-server/start-nymy.sh');
    lines.push('面板会一直等，服务器起来后自动显示状态，不用重启面板。');
    const srv = pidAlive('server.pid'), tun = pidAlive('tunnel.pid');
    lines.push(`进程: server=${srv.state}${srv.pid ? '(' + srv.pid + ')' : ''}  cloudflared=${tun.state}${tun.pid ? '(' + tun.pid + ')' : ''}`);
    const tail = logTail('server.log', 5);
    if (tail.length) { lines.push(rule); lines.push(paint(C.dim, 'server.log 尾:')); for (const l of tail) lines.push(trunc(l, width)); }
    return lines;
  }

  // WS rate from cumulative counters
  const ws = t.ws || {};
  if (prevWs && ws.wireBytes >= prevWs.wireBytes) {
    const dt = (Date.now() - prevWsAt) / 1000;
    if (dt > 0.2) wsRate = { kbps: (ws.wireBytes - prevWs.wireBytes) / dt / 1024, mps: (ws.messages - prevWs.messages) / dt };
  }
  prevWs = ws; prevWsAt = Date.now();

  const perf = t.perf || {};
  const tick = perf.tickTotal || perf.marketTick || {};
  const srv = t.server || {};
  const time = w && w.time ? `第${w.time.year}年 第${w.day ?? w.time.day}天 ${String(w.time.hour).padStart(2, '0')}:${String(w.time.minute).padStart(2, '0')}` : '-';
  lines.push(
    paint(C.green + C.bold, '● 运行中') +
    `  v${srv.version || (w && w.version) || '?'}  运行时长 ${fmtDur(srv.uptimeSec)}  游戏 ${time}` +
    `  在线玩家 ${w ? w.onlinePlayers : '-'}/${w ? w.totalPlayers : '-'}  turbo=${t.turbo ? '开' : '关'}`);
  lines.push(
    `CPU ${num(srv.cpuPercent)}%  内存 RSS ${num(perf.rssMB)}MB heap ${num(perf.heapMB)}MB` +
    (srv.loadavg ? `  load ${srv.loadavg.map(x => num(x, 2)).join('/')}` : '') +
    `  pid ${srv.pid || '-'}`);
  const seg = (name, label) => {
    const p = perf[name]; if (!p) return `${label} -`;
    return `${label} ${paint(healthColor(p.p95, 50, 100), num(p.avgMs, 1) + '/' + num(p.p95, 1) + 'ms')}`;
  };
  lines.push(
    `tick 平均/p95/max ` + paint(healthColor(tick.p95, 100, 180), `${num(tick.avgMs, 1)}/${num(tick.p95, 1)}/${num(tick.maxMs, 1)}ms`) +
    `  事件循环延迟 p95 ` + paint(healthColor(perf.eventLoopLag?.p95, 50, 150), `${num(perf.eventLoopLag?.p95, 1)}ms`));
  lines.push('分段 平均/p95: ' + [seg('marketTick', '市场'), seg('persist', '落盘'), seg('broadcast', '广播'), seg('arbSweep', '套利'), seg('mmQuotes', '做市')].join('  '));
  lines.push(
    `WS 连接 ${ws.activeConnections ?? '-'}（累计 ${ws.connections ?? '-'}）  推送 ${wsRate ? num(wsRate.mps, 1) + '条/s ' + num(wsRate.kbps, 2) + 'KB/s' : '采样中…'}` +
    `  累计线速 ${(num((ws.wireBytes || 0) / 1048576, 2))}MB  压缩帧 ${ws.compressed ?? '-'}`);
  const arb = t.arb || {}, v = t.v720 || {};
  lines.push(
    `套利 sweep ${arb.sweeps ?? '-'}次 订单 ${arb.orders ?? '-'}  做市商 ${v.mmAgents ?? '-'}个 报价 ${v.mmQuotes ?? '-'}` +
    `  强平队列 ${paint((v.liqQueueLen || 0) > 0 ? C.yellow : C.green, String(v.liqQueueLen ?? '-'))}（峰值 ${v.liqQueuePeak ?? '-'} 已执行 ${v.liqExecuted ?? '-'}）`);
  const srvP = pidAlive('server.pid'), tunP = pidAlive('tunnel.pid'), wdP = pidAlive('watchdog.pid');
  const pub = !PUBLIC_URL ? '已关闭检查'
    : publicState.code == null ? '检查中…'
    : publicState.ok ? paint(C.green, `通 ✅ ${publicState.code}`)
    : paint(C.red, `不通 ${publicState.code || '超时'}${publicState.code === 530 ? '(隧道断)' : publicState.code === 502 ? '(源站异常)' : ''}`);
  lines.push(
    `进程 server=${srvP.state} cloudflared=${tunP.state} watchdog=${wdP.state}` +
    `  本地健康 ${paint(C.green, '通 ✅')}  公网 ${HOSTNAME} ${pub}` +
    (publicState.at ? paint(C.dim, `（${Math.round((Date.now() - publicState.at) / 1000)}s前查）`) : ''));
  const sTail = logTail('server.log', 3), tTail = logTail('tunnel.log', 2);
  if (sTail.length || tTail.length) {
    lines.push(rule);
    for (const l of sTail) lines.push(paint(C.dim, 'srv ') + trunc(l, width - 4));
    for (const l of tTail) lines.push(paint(C.dim, 'tun ') + trunc(l, width - 4));
  }
  return lines;
}

// ---------- render loop ----------
let stopped = false;
function cleanup() {
  if (isTTY) process.stdout.write('\x1b[?25h\x1b[0m\n');
}
process.on('SIGINT', () => { stopped = true; cleanup(); process.exit(0); });
process.on('SIGTERM', () => { stopped = true; cleanup(); process.exit(0); });

if (ONCE) {
  // one plain frame (also primes public check briefly)
  await refreshPublic().catch(() => {});
  console.log((await frame()).join('\n'));
} else {
  if (isTTY) process.stdout.write('\x1b[?25l\x1b[2J');
  while (!stopped) {
    const t0 = Date.now();
    let lines;
    try { lines = await frame(); } catch (e) { lines = [`面板出错: ${e && e.message || e}（继续重试）`]; }
    if (isTTY) process.stdout.write('\x1b[H' + lines.map(l => l + '\x1b[K').join('\n') + '\x1b[J');
    else console.log(lines.join('\n') + '\n');
    const wait = Math.max(50, INTERVAL - (Date.now() - t0));
    await new Promise(r => setTimeout(r, wait));
  }
}
