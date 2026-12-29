import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import esbuild from 'esbuild';

// Data dir first: bundles must land somewhere writable. Termux has no
// writable /tmp (permission denied), so never hardcode /tmp paths.
const DATA_DIR = process.env.NYMY_DATA_DIR || path.join(os.tmpdir(), 'nymy-data');
try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
const CORE_BUNDLE = path.join(DATA_DIR, '.nymy-local-core.mjs');
const AUTH_BUNDLE = path.join(DATA_DIR, '.nymy-local-auth-utils.mjs');

// Bundle AuthoritativeGameCore & auth helpers so local server runs the EXACT same cloud engine
await esbuild.build({
  entryPoints: ['src/shared/game-core.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: CORE_BUNDLE
});
await esbuild.build({
  entryPoints: ['src/shared/auth-utils.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile: AUTH_BUNDLE
});
const { AuthoritativeGameCore } = await import(pathToFileURL(CORE_BUNDLE).href);
const {
  PBKDF2_ITERATIONS,
  buildSessionCookie,
  deriveUserFarmId,
  extractSessionToken,
  generateRandomHex,
  hashPassword,
  normalizeUsername,
  resolveSessionTtlMs,
  sha256Hex,
  validatePassword,
  verifyPassword
} = await import(pathToFileURL(AUTH_BUNDLE).href);

const DIST = path.resolve('dist');
const PORT = Number(process.env.PORT || 8787);
const LOCAL_AUTH_FILE = process.env.NYMY_AUTH_FILE || path.join(DATA_DIR, 'auth.json');

function loadAuthStore() {
  try {
    if (fs.existsSync(LOCAL_AUTH_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(LOCAL_AUTH_FILE, 'utf8'));
      return {
        users: parsed?.users && typeof parsed.users === 'object' ? parsed.users : {},
        sessions: parsed?.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {}
      };
    }
  } catch {}
  return { users: {}, sessions: {} };
}
const authStore = loadAuthStore();
function saveAuthStore() {
  try {
    fs.writeFileSync(LOCAL_AUTH_FILE, JSON.stringify(authStore, null, 2));
  } catch {}
}
function sendJson(res, status, data, extraHeaders = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(JSON.stringify(data));
}
function readJsonBody(req) {
  return new Promise(resolve => {
    let raw = '';
    req.on('data', c => (raw += c));
    req.on('end', () => {
      try { resolve(JSON.parse(raw || '{}')); } catch { resolve({}); }
    });
  });
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

const farms = new Map();
function farmFile(id) { return path.join(DATA_DIR, `farm-${id}.json`); }
function saveFarm(id, core) {
  try {
    const agentsState = core.multiAgentMarket?.exportAgentsState?.() || null;
    const tmp = farmFile(id) + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify({ state: core.state, agentsState }));
    fs.renameSync(tmp, farmFile(id));
    core.storageDirty = false;
    core.heavyDirty = false;
  } catch (e) { console.error('farm save failed', id, String(e)); }
}
function getFarm(id) {
  const safe = /^[a-zA-Z0-9_-]{3,48}$/.test(id || '') ? id : 'default-farm';
  if (!farms.has(safe)) {
    let core = null;
    try {
      const raw = JSON.parse(fs.readFileSync(farmFile(safe), 'utf8'));
      core = new AuthoritativeGameCore(raw.state || null, { agentsState: raw.agentsState || null });
      core.checkOfflineProgress(Date.now());
    } catch { core = new AuthoritativeGameCore(); }
    farms.set(safe, core);
  }
  return farms.get(safe);
}
// Periodic checkpoint (60s: gentle on phone flash storage).
setInterval(() => {
  for (const [id, core] of farms) if (core.storageDirty) saveFarm(id, core);
}, 60_000);

// Offline continuous simulation (Termux home-server mode): load every saved
// farm at boot and tick them even with zero players connected, so markets
// and crops keep advancing. No network traffic is generated while idle;
// state is checkpointed to disk once a minute when dirty.
const OFFLINE_TICK = process.env.NYMY_OFFLINE_TICK !== '0';
if (OFFLINE_TICK) {
  try {
    for (const f of fs.readdirSync(DATA_DIR)) {
      const m = f.match(/^farm-([a-zA-Z0-9_-]{3,48})\.json$/);
      if (m) getFarm(m[1]);
    }
  } catch {}
  setInterval(() => {
    const now = Date.now();
    const online = new Set([...clients].map(c => c.core));
    for (const core of farms.values()) {
      if (!online.has(core)) core.tick(1.0, now);
    }
  }, 1000);
}

const DEFAULT_SUB = {
  terminalOpen: false,
  spotMarketId: 'local',
  spotProductId: 'wheat',
  spotLevels: 50,
  spotKlineInterval: '1s',
  futProductId: 'wheat',
  futLevels: 50,
  futKlineInterval: '1s',
  activeTab: 'tab-farm'
};

// Minimal RFC 6455 WebSocket frame encoder/decoder (zero external dependencies)
function wsSendText(socket, str) {
  if (socket.destroyed) return;
  const payload = Buffer.from(str, 'utf8');
  let header;
  if (payload.length < 126) {
    header = Buffer.from([0x81, payload.length]);
  } else if (payload.length < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81; header[1] = 126; header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  socket.write(Buffer.concat([header, payload]));
}

function parseWsFrames(buf, onMsg) {
  let off = 0;
  while (off + 2 <= buf.length) {
    const opcode = buf[off] & 0x0f;
    const masked = (buf[off + 1] & 0x80) !== 0;
    let len = buf[off + 1] & 0x7f;
    let head = 2;
    if (len === 126) {
      if (off + 4 > buf.length) break;
      len = buf.readUInt16BE(off + 2); head = 4;
    } else if (len === 127) {
      if (off + 10 > buf.length) break;
      len = Number(buf.readBigUInt64BE(off + 2)); head = 10;
    }
    const maskLen = masked ? 4 : 0;
    if (off + head + maskLen + len > buf.length) break;
    const payload = Buffer.from(buf.subarray(off + head + maskLen, off + head + maskLen + len));
    if (masked) {
      const mask = buf.subarray(off + head, off + head + 4);
      for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
    }
    if (opcode === 0x01) onMsg(payload.toString('utf8'));
    if (opcode === 0x08) onMsg(null);
    off += head + maskLen + len;
  }
  return buf.subarray(off);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  if (url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, mode: 'local-preview', models: 132 }));
    return;
  }

  // Local mirror of /api/auth/* (matches FarmRoomDO __auth_registry__)
  if (url.pathname.startsWith('/api/auth/')) {
    const now = Date.now();
    const isSecure = req.headers['x-forwarded-proto'] === 'https' || url.protocol === 'https:';
    // Lazy expiry purge
    let purged = false;
    for (const [k, s] of Object.entries(authStore.sessions)) {
      if (!s || s.expiresAt <= now) { delete authStore.sessions[k]; purged = true; }
    }
    if (purged) saveAuthStore();

    if (url.pathname === '/api/auth/register' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const uRes = normalizeUsername(body.username);
      if (!uRes.ok) return sendJson(res, 400, { ok: false, error: uRes.error });
      const pRes = validatePassword(body.password);
      if (!pRes.ok) return sendJson(res, 400, { ok: false, error: pRes.error });
      if (authStore.users[uRes.usernameLower]) {
        return sendJson(res, 409, { ok: false, error: '该用户名已被注册，请直接登录' });
      }
      const salt = generateRandomHex(16);
      const passwordHash = await hashPassword(pRes.password, salt, PBKDF2_ITERATIONS);
      const farmId = await deriveUserFarmId(uRes.usernameLower);
      const remember = body.remember !== false;
      const ttlMs = resolveSessionTtlMs(remember);
      const expiresAt = now + ttlMs;
      const user = {
        username: uRes.username,
        usernameLower: uRes.usernameLower,
        salt,
        passwordHash,
        iterations: PBKDF2_ITERATIONS,
        farmId,
        createdAt: now
      };
      authStore.users[uRes.usernameLower] = user;
      const token = generateRandomHex(32);
      const tokenHash = await sha256Hex(token);
      authStore.sessions[tokenHash] = { usernameLower: uRes.usernameLower, remember, createdAt: now, lastSeenAt: now, expiresAt };
      saveAuthStore();
      return sendJson(
        res,
        200,
        { ok: true, user: { username: user.username, farmId: user.farmId, createdAt: user.createdAt }, token, expiresAt, remember },
        { 'Set-Cookie': buildSessionCookie(token, ttlMs / 1000, isSecure) }
      );
    }

    if (url.pathname === '/api/auth/login' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const uRes = normalizeUsername(body.username);
      if (!uRes.ok) return sendJson(res, 400, { ok: false, error: uRes.error });
      const pRes = validatePassword(body.password);
      if (!pRes.ok) return sendJson(res, 400, { ok: false, error: pRes.error });
      const user = authStore.users[uRes.usernameLower];
      if (!user) return sendJson(res, 401, { ok: false, error: '用户名或密码错误' });
      const valid = await verifyPassword(pRes.password, user.salt, user.passwordHash, user.iterations || PBKDF2_ITERATIONS);
      if (!valid) return sendJson(res, 401, { ok: false, error: '用户名或密码错误' });
      const remember = body.remember !== false;
      const ttlMs = resolveSessionTtlMs(remember);
      const expiresAt = now + ttlMs;
      const token = generateRandomHex(32);
      const tokenHash = await sha256Hex(token);
      authStore.sessions[tokenHash] = { usernameLower: uRes.usernameLower, remember, createdAt: now, lastSeenAt: now, expiresAt };
      saveAuthStore();
      return sendJson(
        res,
        200,
        { ok: true, user: { username: user.username, farmId: user.farmId, createdAt: user.createdAt }, token, expiresAt, remember },
        { 'Set-Cookie': buildSessionCookie(token, ttlMs / 1000, isSecure) }
      );
    }

    if (url.pathname === '/api/auth/me' && req.method === 'GET') {
      const token = extractSessionToken(req.headers.authorization || null, req.headers.cookie || null, url.searchParams.get('token'));
      if (!token) return sendJson(res, 200, { ok: true, authenticated: false });
      const tokenHash = await sha256Hex(token);
      const sess = authStore.sessions[tokenHash];
      if (!sess || sess.expiresAt <= now) {
        if (sess) { delete authStore.sessions[tokenHash]; saveAuthStore(); }
        return sendJson(res, 200, { ok: true, authenticated: false }, { 'Set-Cookie': buildSessionCookie('', 0, isSecure) });
      }
      const user = authStore.users[sess.usernameLower];
      if (!user) {
        delete authStore.sessions[tokenHash];
        saveAuthStore();
        return sendJson(res, 200, { ok: true, authenticated: false }, { 'Set-Cookie': buildSessionCookie('', 0, isSecure) });
      }
      const remember = !!sess.remember;
      const ttlMs = resolveSessionTtlMs(remember);
      const extraHeaders = {};
      if (now - (sess.lastSeenAt || 0) >= 60_000) {
        sess.lastSeenAt = now;
        sess.expiresAt = now + ttlMs;
        saveAuthStore();
        extraHeaders['Set-Cookie'] = buildSessionCookie(token, ttlMs / 1000, isSecure);
      }
      return sendJson(
        res,
        200,
        { ok: true, authenticated: true, user: { username: user.username, farmId: user.farmId, createdAt: user.createdAt }, expiresAt: sess.expiresAt, remember },
        extraHeaders
      );
    }

    if (url.pathname === '/api/auth/logout' && req.method === 'POST') {
      const token = extractSessionToken(req.headers.authorization || null, req.headers.cookie || null, url.searchParams.get('token'));
      if (token) {
        const tokenHash = await sha256Hex(token);
        if (authStore.sessions[tokenHash]) {
          delete authStore.sessions[tokenHash];
          saveAuthStore();
        }
      }
      return sendJson(res, 200, { ok: true }, { 'Set-Cookie': buildSessionCookie('', 0, isSecure) });
    }

    return sendJson(res, 404, { ok: false, error: '未知认证接口' });
  }

  const m = url.pathname.match(/^\/api\/farm\/([^/]+)\/(snapshot|action|query)$/);
  if (m) {
    const core = getFarm(m[1]);
    if (m[2] === 'snapshot') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, rev: core.rev, state: core.buildClientSnapshotState(), workers: core.workers, ecoSummary: core.getEcoSummary() }));
      return;
    }
    let raw = '';
    req.on('data', c => (raw += c));
    req.on('end', () => {
      try {
        const body = JSON.parse(raw || '{}');
        const out = m[2] === 'action' ? core.executeAction(body.action, body.payload) : core.executeQuery(body.query, body.params);
        if (m[2] === 'action' && out.ok) saveFarm(m[1], core);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(out));
      } catch (e) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: String(e) }));
      }
    });
    return;
  }

  let filePath = path.join(DIST, url.pathname === '/' ? 'index.html' : url.pathname);
  if (!filePath.startsWith(DIST) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST, 'index.html');
  }
  const ext = path.extname(filePath);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
});

const clients = new Set();
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  if (url.pathname !== '/ws') { socket.destroy(); return; }
  const key = req.headers['sec-websocket-key'];
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write(
    `HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  const core = getFarm(url.searchParams.get('farmId') || 'default-farm');
  const client = { socket, core, sub: { ...DEFAULT_SUB }, lastTickerAt: 0, lastTimeAt: 0 };
  clients.add(client);

  const sendSnap = () => {
    const eco = core.getEcoSummary();
    wsSendText(socket, JSON.stringify({
      type: 'snapshot', rev: core.rev, state: core.buildClientSnapshotState(),
      workers: core.workers, ecoSummary: eco,
      telemetry: { rev: core.rev, serverTimeMs: Date.now(), savedEstPct: 95, deltaBytes: 0, fullBytesEst: 240000, ecoActiveCount: eco.active, lastIntervalMs: 0 }
    }));
  };
  sendSnap();

  let leftover = Buffer.alloc(0);
  socket.on('data', chunk => {
    leftover = parseWsFrames(Buffer.concat([leftover, chunk]), text => {
      if (text === null) { socket.end(); return; }
      if (text === 'ping') { wsSendText(socket, 'pong'); return; }
      try {
        const msg = JSON.parse(text);
        if (msg.type === 'ping') wsSendText(socket, JSON.stringify({ type: 'pong', ts: msg.ts }));
        else if (msg.type === 'hello') { if (msg.sub) client.sub = { ...client.sub, ...msg.sub }; }
        else if (msg.type === 'subscribe') {
          client.sub = { ...client.sub, ...msg.sub };
          if (client.sub.terminalOpen) {
            client.sub.spotLevels = Math.max(1, Math.min(500, Number(client.sub.spotLevels) || 50));
            client.sub.futLevels = Math.max(1, Math.min(500, Number(client.sub.futLevels) || 50));
            core.currentSpotMarketId = client.sub.spotMarketId || 'local';
            core.currentSpotProductId = client.sub.spotProductId || 'wheat';
            core.currentFutureProductId = client.sub.futProductId || 'wheat';
            core.activeSpotLevels = client.sub.spotLevels;
            core.activeFutLevels = client.sub.futLevels;
            if (core.multiAgentMarket) {
              core.multiAgentMarket.activeSpotLevels = client.sub.spotLevels;
              core.multiAgentMarket.activeFutLevels = client.sub.futLevels;
              core.multiAgentMarket.ensureBookDepth(core.currentSpotMarketId, core.currentSpotProductId, client.sub.spotLevels);
              core.multiAgentMarket.ensureFutBookDepth(core.currentFutureProductId, client.sub.futLevels);
            }
            const subData = core.buildSubscribedMarketData(client.sub, true);
            const eco = core.getEcoSummary();
            wsSendText(socket, JSON.stringify({
              type: 'delta', rev: core.rev, patches: {}, subscribed: subData,
              ticker: core.buildCompactTicker(client.sub), ecoSummary: eco,
              telemetry: { rev: core.rev, serverTimeMs: Date.now(), savedEstPct: 92, deltaBytes: JSON.stringify(subData || {}).length, fullBytesEst: 240000, ecoActiveCount: eco.active, lastIntervalMs: 0 }
            }));
          }
        } else if (msg.type === 'query') {
          const out = core.executeQuery(msg.query, msg.params || {});
          wsSendText(socket, JSON.stringify({ type: 'rpc_result', reqId: msg.reqId, ok: out.ok, data: out.data, error: out.error }));
        } else if (msg.type === 'action') {
          const out = core.executeAction(msg.action, msg.payload || {});
          if (out.ok && out.data?.fullReset) saveFarm(url.searchParams.get('farmId') || 'default-farm', core);
          wsSendText(socket, JSON.stringify({ type: 'rpc_result', reqId: msg.reqId, ok: out.ok, data: out.data, error: out.error }));
          if (out.data?.fullReset) sendSnap();
          else {
            const d = core.harvestDelta(client.sub, Date.now(), false);
            if (d) wsSendText(socket, JSON.stringify(d));
          }
        }
      } catch {}
    });
  });
  socket.on('close', () => clients.delete(client));
  socket.on('error', () => clients.delete(client));
});

setInterval(() => {
  const now = Date.now();
  for (const c of clients) {
    c.core.tick(1.0, now);
    const hasImm = c.core.dirtyPlots.size > 0 || c.core.dirtyWorkers.size > 0 || c.core.pendingNotices.length > 0;
    const mktDue = c.sub.terminalOpen ? now - c.lastTickerAt >= 1200 : now - c.lastTickerAt >= 8000;
    const timeDue = now - c.lastTimeAt >= 2500;
    if (!hasImm && !mktDue && !timeDue) continue;
    if (mktDue) c.lastTickerAt = now;
    if (timeDue) c.lastTimeAt = now;
    const d = c.core.harvestDelta(c.sub, now, mktDue);
    if (d) wsSendText(c.socket, JSON.stringify(d));
  }
}, 1000);

server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
  console.log(`NYMY server running on port ${PORT} (data dir: ${DATA_DIR})`);
});
