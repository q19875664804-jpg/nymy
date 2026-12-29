// Termux 2D server: runs the exact Cloudflare-deployed 2D Worker bundle
// (dist-worker/worker.js) on Node by shimming the small Cloudflare API
// surface it uses: DurableObject + ctx.storage.sql (node:sqlite files in
// NYMY_DATA_DIR), ctx alarms (offline tick), WebSocketPair/acceptWebSocket,
// ASSETS static files from dist/, caches (no-op).
// Zero npm dependencies. Requires Node >= 22.5 (node:sqlite); Termux
// nodejs package is well past that.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.NYMY_DATA_DIR || path.join(os.tmpdir(), 'nymy-data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Admin password comes from the environment, never hardcoded in the repo.
// If unset, generate one once and persist it in the data dir (mode 600)
// so admin login keeps working across restarts; print where it lives.
function resolveAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const file = path.join(DATA_DIR, 'admin-password.txt');
  try {
    const existing = fs.readFileSync(file, 'utf8').trim();
    if (existing) return existing;
  } catch {}
  const generated = crypto.randomBytes(12).toString('hex');
  fs.writeFileSync(file, generated + '\n', { mode: 0o600 });
  console.log(`ADMIN_PASSWORD not set; generated one and saved to ${file}`);
  return generated;
}
const ADMIN_PASSWORD = resolveAdminPassword();

// ---------- WebSocket pair shim ----------
class ShimWebSocket {
  constructor() {
    this.peer = null;
    this.attachment = null;
    this._onmessage = null;
    this._queue = [];
    this.onclose = null;
    this.closed = false;
  }
  get onmessage() { return this._onmessage; }
  set onmessage(fn) {
    this._onmessage = fn;
    if (fn && this._queue.length) { const q = this._queue; this._queue = []; for (const d of q) fn(d); }
  }
  send(data) {
    if (this.closed || !this.peer || this.peer.closed) return;
    const peer = this.peer;
    queueMicrotask(() => {
      if (peer.closed) return;
      if (peer.onmessage) peer.onmessage(data); else peer._queue.push(data);
    });
  }
  close() {
    if (this.closed) return;
    this.closed = true;
    const peer = this.peer;
    queueMicrotask(() => {
      if (this.onclose) this.onclose();
      if (peer && !peer.closed) { peer.closed = true; if (peer.onclose) peer.onclose(); }
    });
  }
  serializeAttachment(v) { this.attachment = v; }
  deserializeAttachment() { return this.attachment; }
}
class WebSocketPair {
  constructor() {
    const a = new ShimWebSocket();
    const b = new ShimWebSocket();
    a.peer = b; b.peer = a;
    this[0] = a; this[1] = b;
  }
}
class WebSocketRequestResponsePair {
  constructor(request, response) { this.request = request; this.response = response; }
}
globalThis.WebSocketPair = WebSocketPair;
globalThis.WebSocketRequestResponsePair = WebSocketRequestResponsePair;
// Node's undici Response rejects status 101 and drops the webSocket init
// that Cloudflare uses for DO WebSocket upgrades; shim both.
const OrigResponse = globalThis.Response;
globalThis.Response = class extends OrigResponse {
  constructor(body, init = {}) {
    if (init && init.status === 101) {
      super(null, { status: 200, headers: init.headers });
      Object.defineProperty(this, 'status', { value: 101 });
      this.webSocket = init.webSocket || null;
    } else super(body, init);
  }
};
globalThis.caches = { default: { async match() { return undefined; }, async put() {} } };

// ---------- Durable Object shim ----------
class DurableObject {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
}

const doInstances = new Map(); // name -> {instance, ready:Promise}
let workerModule = null;

function makeCtx(name, getInstance) {
  const dbFile = path.join(DATA_DIR, `do-${name.replace(/[^a-zA-Z0-9_-]/g, '_')}.sqlite`);
  const db = new DatabaseSync(dbFile);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=200; CREATE TABLE IF NOT EXISTS __shim_kv (k TEXT PRIMARY KEY, v TEXT)');
  const sockets = new Set();
  let autoResponse = null;
  let alarmTimer = null;
  let blockPromise = Promise.resolve();

  const scheduleAlarm = (ts) => {
    if (alarmTimer) clearTimeout(alarmTimer);
    const delay = Math.max(0, ts - Date.now());
    alarmTimer = setTimeout(async () => {
      db.prepare('DELETE FROM __shim_kv WHERE k = ?').run('alarm');
      try { await getInstance()?.alarm?.(); } catch (e) { console.error('alarm error', name, String(e)); }
    }, delay);
    if (alarmTimer.unref) alarmTimer.unref();
  };
  // Restore a persisted alarm after restart (offline tick continuity).
  try {
    const row = db.prepare('SELECT v FROM __shim_kv WHERE k = ?').get('alarm');
    if (row) scheduleAlarm(Math.max(Number(row.v) || 0, Date.now() + 1000));
  } catch {}

  return {
    id: { name, toString: () => name },
    storage: {
      sql: {
        exec(sql, ...params) {
          const trimmed = sql.trim();
          if (!params.length && /;\s*\S/.test(trimmed.replace(/;\s*$/, ''))) {
            db.exec(sql);
            return { toArray: () => [] };
          }
          const stmt = db.prepare(sql);
          if (/^(SELECT|WITH|PRAGMA)/i.test(trimmed)) {
            const rows = stmt.all(...params);
            return { toArray: () => rows };
          }
          stmt.run(...params);
          return { toArray: () => [] };
        }
      },
      async setAlarm(ts) {
        db.prepare('INSERT OR REPLACE INTO __shim_kv (k, v) VALUES (?, ?)').run('alarm', String(ts));
        scheduleAlarm(ts);
      },
      async getAlarm() {
        const row = db.prepare('SELECT v FROM __shim_kv WHERE k = ?').get('alarm');
        return row ? Number(row.v) : null;
      },
      async deleteAlarm() {
        db.prepare('DELETE FROM __shim_kv WHERE k = ?').run('alarm');
        if (alarmTimer) clearTimeout(alarmTimer);
      }
    },
    blockConcurrencyWhile(fn) {
      blockPromise = Promise.resolve().then(fn);
      return blockPromise;
    },
    _ready: () => blockPromise,
    acceptWebSocket(ws) {
      sockets.add(ws);
      ws.onmessage = (data) => {
        if (autoResponse && data === autoResponse.request) { ws.send(autoResponse.response); return; }
        Promise.resolve(getInstance()?.webSocketMessage?.(ws, data)).catch(e => console.error('ws message error', String(e)));
      };
      const prevClose = ws.onclose;
      ws.onclose = () => {
        sockets.delete(ws);
        if (prevClose) prevClose();
        Promise.resolve(getInstance()?.webSocketClose?.(ws)).catch(() => {});
      };
    },
    getWebSockets() { return [...sockets]; },
    setWebSocketAutoResponse(pair) { autoResponse = pair; },
    waitUntil(p) { Promise.resolve(p).catch(() => {}); }
  };
}

function getDOStub(name) {
  return {
    async fetch(request) {
      if (!doInstances.has(name)) {
        let instance = null;
        const ctx = makeCtx(name, () => instance);
        instance = new workerModule.FarmRoomDO(ctx, env);
        doInstances.set(name, { instance, ctx });
      }
      const { instance, ctx } = doInstances.get(name);
      await ctx._ready();
      return instance.fetch(request);
    }
  };
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon'
};
const env = {
  APP_ENV: 'production',
  ADMIN_PASSWORD,
  FARM_DO: { getByName: (name) => getDOStub(String(name)), idFromName: (name) => ({ name: String(name) }), get: (id) => getDOStub(String(id?.name || id)) },
  ASSETS: {
    async fetch(request) {
      const url = new URL(request.url);
      let p = url.pathname === '/' ? '/index.html' : url.pathname;
      const file = path.join(DIST, p);
      if (!file.startsWith(DIST) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        return new Response('Not Found', { status: 404 });
      }
      const ext = path.extname(file);
      const hashed = /-[a-zA-Z0-9_-]{8}\.(js|css)$/.test(p);
      return new Response(fs.readFileSync(file), {
        status: 200,
        headers: {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache'
        }
      });
    }
  }
};

// ---------- Load the deployed Worker bundle with shims injected ----------
const workerSrc = fs.readFileSync(path.join(ROOT, 'dist-worker', 'worker.js'), 'utf8');
const patched = workerSrc
  .replace(/import\s*\{\s*DurableObject\s+as\s+(\w+)\s*\}\s*from\s*"cloudflare:workers";/,
    'const $1 = globalThis.__ShimDurableObject;')
  .replaceAll('"__REPLACE_WITH_ADMIN_PASSWORD__"', JSON.stringify(ADMIN_PASSWORD));
if (patched.includes('cloudflare:workers') || patched.includes('__REPLACE_WITH_ADMIN_PASSWORD__')) {
  console.error('worker bundle patch failed; refusing to start');
  process.exit(1);
}
globalThis.__ShimDurableObject = DurableObject;
const bundleFile = path.join(DATA_DIR, '.nymy-2d-worker.mjs');
fs.writeFileSync(bundleFile, patched);
workerModule = await import(pathToFileURL(bundleFile).href);

// Warm the shared world DO so offline tick/alarm runs with zero players.
try {
  await env.FARM_DO.getByName('global-world-v1').fetch(new Request('https://internal/api/world/status'));
} catch (e) { console.error('world warm-up failed', String(e)); }

// ---------- HTTP + WebSocket bridge ----------
function wsSendText(socket, str) {
  if (socket.destroyed) return;
  const payload = Buffer.from(str, 'utf8');
  let header;
  if (payload.length < 126) header = Buffer.from([0x81, payload.length]);
  else if (payload.length < 65536) { header = Buffer.alloc(4); header[0] = 0x81; header[1] = 126; header.writeUInt16BE(payload.length, 2); }
  else { header = Buffer.alloc(10); header[0] = 0x81; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
  socket.write(Buffer.concat([header, payload]));
}
function parseWsFrames(buf, onMsg) {
  let off = 0;
  while (off + 2 <= buf.length) {
    const opcode = buf[off] & 0x0f;
    const masked = (buf[off + 1] & 0x80) !== 0;
    let len = buf[off + 1] & 0x7f, head = 2;
    if (len === 126) { if (off + 4 > buf.length) break; len = buf.readUInt16BE(off + 2); head = 4; }
    else if (len === 127) { if (off + 10 > buf.length) break; len = Number(buf.readBigUInt64BE(off + 2)); head = 10; }
    const maskLen = masked ? 4 : 0;
    if (off + head + maskLen + len > buf.length) break;
    const payload = Buffer.from(buf.subarray(off + head + maskLen, off + head + maskLen + len));
    if (masked) { const mask = buf.subarray(off + head, off + head + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]; }
    if (opcode === 0x01) onMsg(payload.toString('utf8'));
    else if (opcode === 0x09) onMsg('ping'); // protocol ping -> worker auto-response path
    else if (opcode === 0x08) onMsg(null);
    off += head + maskLen + len;
  }
  return buf.subarray(off);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = `http://${req.headers.host || `127.0.0.1:${PORT}`}${req.url}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    if (req.headers['x-forwarded-proto']) headers.set('x-forwarded-proto', req.headers['x-forwarded-proto']);
    let body;
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      body = Buffer.concat(chunks);
      if (!body.length) body = undefined;
    }
    const request = new Request(url, { method: req.method, headers, body });
    const response = await workerModule.default.fetch(request, env, { waitUntil(p) { Promise.resolve(p).catch(() => {}); } });
    const outHeaders = {};
    response.headers.forEach((v, k) => { outHeaders[k] = v; });
    // getSetCookie preserves multiple Set-Cookie headers
    const cookies = response.headers.getSetCookie?.() || [];
    if (cookies.length) outHeaders['set-cookie'] = cookies;
    res.writeHead(response.status, outHeaders);
    if (response.body) res.end(Buffer.from(await response.arrayBuffer()));
    else res.end();
  } catch (e) {
    console.error('request error', req.url, String(e));
    if (!res.headersSent) res.writeHead(500, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'server error' }));
  }
});

server.on('upgrade', async (req, socket) => {
  try {
    const url = `http://${req.headers.host || `127.0.0.1:${PORT}`}${req.url}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (v) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
    const request = new Request(url, { method: 'GET', headers });
    const response = await workerModule.default.fetch(request, env, { waitUntil() {} });
    const clientWs = response.webSocket;
    if (response.status !== 101 || !clientWs) { socket.destroy(); return; }
    const accept = crypto.createHash('sha1')
      .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    clientWs.onmessage = (data) => wsSendText(socket, typeof data === 'string' ? data : Buffer.from(data).toString('utf8'));
    clientWs.onclose = () => { try { socket.end(); } catch {} };
    let leftover = Buffer.alloc(0);
    socket.on('data', chunk => {
      leftover = parseWsFrames(Buffer.concat([leftover, chunk]), text => {
        if (text === null) { clientWs.close(); socket.end(); return; }
        clientWs.send(text);
      });
    });
    socket.on('close', () => clientWs.close());
    socket.on('error', () => clientWs.close());
  } catch (e) {
    console.error('upgrade error', String(e));
    socket.destroy();
  }
});

server.listen(PORT, process.env.HOST || '0.0.0.0', () => {
  console.log(`NYMY 2D server running on port ${PORT} (data dir: ${DATA_DIR})`);
});
