// Termux 2D server: runs the exact Cloudflare-deployed 2D Worker bundle
// (dist-worker/worker.js) on Node by shimming the small Cloudflare API
// surface it uses: DurableObject + ctx.storage.sql (node:sqlite files in
// NYMY_DATA_DIR), ctx alarms (offline tick), WebSocketPair/acceptWebSocket,
// ASSETS static files from dist/, caches (no-op).
// Zero npm dependencies. Requires Node >= 22.5 (node:sqlite); Termux
// nodejs package is well past that.
import http from 'node:http';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'dist');
const SERVER_VERSION = '7.5.2';
const SERVER_STARTED_AT = Date.now();
// CPU% of this process since last sample (status panel polls ~1s)
let _lastCpu = process.cpuUsage(), _lastCpuAt = Date.now(), _cpuPercent = 0;
function cpuPercent() {
  const now = Date.now(), cur = process.cpuUsage();
  const dtMs = now - _lastCpuAt;
  if (dtMs >= 200) {
    _cpuPercent = Math.round(((cur.user + cur.system) - (_lastCpu.user + _lastCpu.system)) / 1000 / dtMs * 100);
    _lastCpu = cur; _lastCpuAt = now;
  }
  return _cpuPercent;
}
const PORT = Number(process.env.PORT || 8787);
const DATA_DIR = process.env.NYMY_DATA_DIR || path.join(os.tmpdir(), 'nymy-data');
fs.mkdirSync(DATA_DIR, { recursive: true });

// Admin password: ADMIN_PASSWORD env wins; otherwise the owner-chosen
// test default below (owner explicitly said test-only, security not a
// concern). It overwrites any previously auto-generated password file so
// the old generated password stops working after updating.
const DEFAULT_ADMIN_PASSWORD = '715202';
function resolveAdminPassword() {
  if (process.env.ADMIN_PASSWORD) return process.env.ADMIN_PASSWORD;
  const file = path.join(DATA_DIR, 'admin-password.txt');
  try { fs.writeFileSync(file, DEFAULT_ADMIN_PASSWORD + '\n', { mode: 0o600 }); } catch {}
  return DEFAULT_ADMIN_PASSWORD;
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
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA wal_autocheckpoint=1000; PRAGMA cache_size=-8000; PRAGMA temp_store=MEMORY; CREATE TABLE IF NOT EXISTS __shim_kv (k TEXT PRIMARY KEY, v TEXT)');
  const stmtCache = new Map();
  const prepare = (sql) => { let st = stmtCache.get(sql); if (!st) { st = db.prepare(sql); if (stmtCache.size > 200) stmtCache.clear(); stmtCache.set(sql, st); } return st; };
  const sockets = new Set();
  let autoResponse = null;
  let alarmTimer = null;
  let blockPromise = Promise.resolve();

  const scheduleAlarm = (ts) => {
    if (alarmTimer) clearTimeout(alarmTimer);
    const delay = Math.max(0, ts - Date.now());
    alarmTimer = setTimeout(async () => {
      prepare('DELETE FROM __shim_kv WHERE k = ?').run('alarm');
      try { await getInstance()?.alarm?.(); } catch (e) { console.error('alarm error', name, String(e)); }
    }, delay);
    if (alarmTimer.unref) alarmTimer.unref();
  };
  // Restore a persisted alarm after restart (offline tick continuity).
  try {
    const row = prepare('SELECT v FROM __shim_kv WHERE k = ?').get('alarm');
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
          const stmt = prepare(sql);
          if (/^(SELECT|WITH|PRAGMA)/i.test(trimmed)) {
            const rows = stmt.all(...params);
            return { toArray: () => rows };
          }
          stmt.run(...params);
          return { toArray: () => [] };
        }
      },
      async setAlarm(ts) {
        prepare('INSERT OR REPLACE INTO __shim_kv (k, v) VALUES (?, ?)').run('alarm', String(ts));
        scheduleAlarm(ts);
      },
      async getAlarm() {
        const row = prepare('SELECT v FROM __shim_kv WHERE k = ?').get('alarm');
        return row ? Number(row.v) : null;
      },
      async deleteAlarm() {
        prepare('DELETE FROM __shim_kv WHERE k = ?').run('alarm');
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
const assetCache = new Map();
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
      // Turbo: serve static assets from an in-memory cache (no disk IO
      // per request); hashed assets are immutable, index stays no-cache.
      let buf = assetCache.get(file);
      if (!buf) { buf = fs.readFileSync(file);
        // v7.5.2 防 OOM: 只缓存小文件且条目封顶，超限清缓存（不降频率）
        if (buf.length < 1048576) { if (assetCache.size > 64) assetCache.clear(); assetCache.set(file, buf); } }
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': MIME[ext] || 'application/octet-stream',
          'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache'
        }
      });
    }
  }
};

// ---------- Local turbo mode + basis-arbitrage sweep (bundle patches) ----------
// Local Termux deployment does not care about Cloudflare free-tier quotas,
// so by default (NYMY_TURBO=1) we patch the deployed bundle at load time:
//  - DO loop 1000ms -> 200ms (tick dt scaled 1 -> 0.2 so game time rate is
//    unchanged), market-engine gate 450ms -> 120ms, quote maintenance
//    650ms -> 200ms, risk scan 350ms -> 200ms
//  - ticker push 1100ms -> 200ms (5Hz), clock push 2000ms -> 500ms
//  - persist checkpoint 12s/15s -> 3s (local SQLite), offline alarm 5s -> 1s
//  - inject _runBasisArbSweep(): every market tick, scan ALL futures
//    products, rank by |basis| vs cheapest/richest effective spot (incl.
//    transport + fees), and let NPC arbitrageurs trade through the real
//    order books. Participant count, cash fraction and qty cap all scale
//    monotonically with the spread: futures premium -> buy cheapest spot +
//    short futures; futures discount -> sell richest spot (holders) +
//    long futures. Real cash/inventory/margin constraints and fees apply;
//    a 0.4% deadband leaves a normal basis instead of flattening to zero.
// Every patch asserts its exact match count; if the bundle changes shape
// the server refuses to start rather than silently running unpatched.
const TURBO = process.env.NYMY_TURBO !== '0';
// Deep-book (500-level) seeding budget (v7.4.0): seeding real NPC orders
// at every tick price is the spike source when levels are consumed or the
// price moves (hundreds of levels x up to 24 agent attempts x full-book
// scans in one synchronous pass = multi-second tick on a phone). Deep
// seeding (>50 levels) now shares a hard time budget: at most 16ms per
// 200ms window across all books, at most 10ms per call; unfinished levels
// simply continue on the next maintain/ensure pass until the book is full.
// The 500 levels themselves are unchanged and fully tradable.
globalThis.__nymySeedStats = { calls: 0, grantedMs: 0, skipped: 0 };
let _seedWindowStart = 0, _seedWindowUsed = 0;
globalThis.__nymySeedDeadline = () => {
  const now = Date.now();
  if (now - _seedWindowStart >= 200) { _seedWindowStart = now; _seedWindowUsed = 0; }
  const grant = Math.min(10, 16 - _seedWindowUsed);
  globalThis.__nymySeedStats.calls += 1;
  if (grant <= 0) { globalThis.__nymySeedStats.skipped += 1; return now - 1; }
  _seedWindowUsed += grant;
  globalThis.__nymySeedStats.grantedMs += grant;
  return now + grant;
};
// v7.5.0 liquidation-impact stats (visible in /api/turbo/status)
globalThis.__nymy750Stats = { partialLiqs: 0, fullLiqs: 0, limitProtected: 0, restingLiqOrders: 0,
  insurancePaid: 0, insuranceEvents: 0, adlDeferred: 0, circuitBreaks: 0, flowDeferred: 0,
  markClamps: 0, maxLiqSlippagePct: 0, liqFilledQty: 0 };
// v7.5.1 pre-delivery (D-3..D-1) forced-close stagger: positions that
// cannot deliver are closed ONE BY ONE, not all in the same tick.
// Gate: per 200ms window a small global budget and (normally) at most
// 1 forced close per symbol; if the deferred backlog grows large the
// caps rise so the queue still drains before delivery day. Denied
// positions simply retry on the next delivery-guard pass (excess is
// recomputed, locked qty prevents duplicates). Each close is also
// qty-sliced (<=25% of the excess) so one huge position cannot smash
// the book in a single order; market peg stays inside the v7.5.0
// mark +/-5% price band.
globalThis.__nymy751Stats = { executed: 0, deferred: 0, sliced: 0, maxPerWindow: 0, maxPerSymbolWindow: 0, windows: 0 };
let _dlvWindowStart = 0, _dlvWindowCount = 0, _dlvPerSymbol = {}, _dlvBacklog = 0, _dlvDeferredWindow = 0;
globalThis.__nymyDeliveryGate = (pid) => {
  const now = Date.now(), st = globalThis.__nymy751Stats;
  if (now - _dlvWindowStart >= 200) {
    // backlog = last window's deferred attempts (decays when queue drains,
    // instead of growing forever and pinning the budget at max)
    _dlvBacklog = _dlvDeferredWindow; _dlvDeferredWindow = 0;
    _dlvWindowStart = now; _dlvWindowCount = 0; _dlvPerSymbol = {}; st.windows += 1;
  }
  const budget = Math.max(2, Math.min(12, 2 + Math.floor(_dlvBacklog / 20)));
  const perSymbolCap = _dlvBacklog > 60 ? 4 : _dlvBacklog > 24 ? 2 : 1;
  if (_dlvWindowCount >= budget || (_dlvPerSymbol[pid] || 0) >= perSymbolCap) {
    _dlvDeferredWindow += 1; st.deferred += 1; return false;
  }
  _dlvWindowCount += 1; _dlvPerSymbol[pid] = (_dlvPerSymbol[pid] || 0) + 1;
  st.executed += 1;
  st.maxPerWindow = Math.max(st.maxPerWindow, _dlvWindowCount);
  st.maxPerSymbolWindow = Math.max(st.maxPerSymbolWindow, _dlvPerSymbol[pid]);
  return true;
};
globalThis.__nymyDeliverySlice = (qty) => {
  const q = Math.floor(qty);
  if (q <= 40) return q;
  const sliced = Math.max(10, Math.ceil(q * 0.25));
  if (sliced < q) globalThis.__nymy751Stats.sliced += 1;
  return sliced;
};
globalThis.__nymyArbStats = {
  sweeps: 0, orders: 0, spotFilledQty: 0, futFilledQty: 0,
  premiumTrades: 0, discountTrades: 0, crossSpotTrades: 0,
  maxEdgeSeen: 0, lastSweepAt: 0, participantsByEdge: {}
};

const ARB_SWEEP_METHOD = `
      _runBasisArbSweep(allFutProds) {
        const stats = globalThis.__nymyArbStats;
        if (!stats) return;
        stats.sweeps += 1; stats.lastSweepAt = Date.now();
        const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [];
        if (!markets.length || !allFutProds || !allFutProds.length) return;
        const DEADBAND = 0.004;
        const opps = [];
        for (const pid of allFutProds) {
          if (this.isProductMarketClosed(pid)) continue;
          try {
            const info = this.getContractDeliveryInfo ? this.getContractDeliveryInfo(pid) : null;
            if (info && info.isDeliveryDay) continue;
          } catch {}
          const fBook = this.futBooks[pid];
          if (!fBook) continue;
          const fBid = fBook.bestBid(), fAsk = fBook.bestAsk();
          if (fBid == null && fAsk == null) continue;
          let cheap = null, rich = null;
          for (const m of markets) {
            const b = this.spotBooks[this._bookKey(m.id, pid)];
            if (!b) continue;
            const tr = m.transportCostRate || 0;
            const ask = b.bestAsk(), bid = b.bestBid();
            if (ask != null) {
              const eff = ask * (1 + tr + t.spot.taker);
              if (!cheap || eff < cheap.eff) cheap = { market: m, ask, eff };
            }
            if (bid != null) {
              const eff = bid * (1 - tr - t.spot.taker);
              if (!rich || eff > rich.eff) rich = { market: m, bid, eff };
            }
          }
          if (!cheap && !rich) continue;
          let edge = 0, dir = null;
          if (cheap && fBid != null) {
            const e = fBid * (1 - t.futures.taker) / cheap.eff - 1;
            if (e > edge) { edge = e; dir = 'premium'; }
          }
          if (rich && fAsk != null) {
            const e = rich.eff / (fAsk * (1 + t.futures.taker)) - 1;
            if (e > edge) { edge = e; dir = 'discount'; }
          }
          let crossEdge = 0;
          if (cheap && rich && cheap.market.id !== rich.market.id) {
            crossEdge = rich.eff / cheap.eff - 1;
          }
          if (edge > stats.maxEdgeSeen) stats.maxEdgeSeen = edge;
          if ((dir && edge > DEADBAND) || crossEdge > 0.01) {
            opps.push({ pid, fBook, fBid, fAsk, cheap, rich, edge, dir, crossEdge });
          }
        }
        if (!opps.length) return;
        opps.sort((a, b) => Math.max(b.edge, b.crossEdge) - Math.max(a.edge, a.crossEdge));
        if (!this._arbSweepLast) this._arbSweepLast = {};
        const nowMs = this.simTimeMs || Date.now();
        const typeRank = { arbitrageur: 0, fund: 1, market_maker: 2, bank_desk: 3, hedge_fund: 4, merchant: 5, hft: 6, cta: 7 };
        let orderBudget = 48;
        // v7.3.0: build+sort participant pool once per sweep (was filter+
        // random-comparator sort of ~240 agents per opportunity, 8x/sweep)
        if (!this._arbPoolCache || nowMs - this._arbPoolCache.at > 1000) {
          this._arbPoolCache = { at: nowMs, pool: this.agents
            .filter(a => a && a.status === 'ACTIVE' && a.cash >= 30)
            .sort((a, b) => (typeRank[a.type] ?? 9) - (typeRank[b.type] ?? 9)) };
        }
        const poolAll = this._arbPoolCache.pool;
        const poolRot = poolAll.length ? Math.floor(Math.random() * Math.min(24, poolAll.length)) : 0;
        const pool = poolRot ? poolAll.slice(poolRot).concat(poolAll.slice(0, poolRot)) : poolAll;
        for (const opp of opps.slice(0, 6)) {
          if (orderBudget <= 0) break;
          const cooldown = Math.max(opp.edge, opp.crossEdge) > 0.06 ? 300 : 900;
          if (nowMs - (this._arbSweepLast[opp.pid] || 0) < cooldown) continue;
          this._arbSweepLast[opp.pid] = nowMs;
          const strength = Math.max(opp.edge, opp.crossEdge);
          const intensity = Math.max(0, Math.min(1, (strength - DEADBAND) / 0.10));
          const participants = 1 + Math.floor(intensity * 11);
          const cashFrac = 0.06 + 0.19 * intensity;
          const qtyCap = Math.round(40 + 210 * intensity);
          const bucket = strength < 0.01 ? '<1%' : strength < 0.03 ? '1-3%' : strength < 0.06 ? '3-6%' : strength < 0.12 ? '6-12%' : '>12%';
          stats.participantsByEdge[bucket] = Math.max(stats.participantsByEdge[bucket] || 0, participants);
          let acted = 0;
          for (const ag of pool) {
            if (acted >= participants || orderBudget <= 0) break;
            const pos = ag.futPositions[opp.pid];
            if (opp.dir === 'premium' && opp.cheap) {
              if (pos && pos.side === 'long' && pos.qty > 0) continue;
              const qty = Math.min(qtyCap, Math.floor(ag.cash * cashFrac / Math.max(1, opp.cheap.ask * 1.25)));
              if (qty < 2) continue;
              const buyCapPx = Math.max(opp.cheap.ask, Math.round(opp.fBid * (1 - t.futures.taker) / (1 + (opp.cheap.market.transportCostRate || 0) + t.spot.taker) * 0.998 * 100) / 100);
              const sRes = this._submitAgentSpotOrder(ag, opp.cheap.market.id, opp.pid,
                { side: 'buy', type: 'LIMIT', tif: 'IOC', price: buyCapPx, qty, isArb: true });
              orderBudget -= 1; stats.orders += 1;
              if (sRes && sRes.filled >= 2) {
                stats.spotFilledQty += sRes.filled; stats.premiumTrades += 1; acted += 1;
                const floorPx = Math.max(0.05, Math.round(Math.max(opp.cheap.eff * 1.002, (opp.fBid || opp.cheap.eff) * 0.95) * 100) / 100);
                const fRes = this._submitAgentFutOrder(ag, opp.pid,
                  { side: 'sell', type: 'LIMIT', tif: 'IOC', price: floorPx, qty: sRes.filled,
                    positionAction: 'open', marginRate: (ag.leverageX ? 1 / ag.leverageX : 0.18), isArb: true });
                orderBudget -= 1; stats.orders += 1;
                if (fRes && fRes.filled > 0) stats.futFilledQty += fRes.filled;
                ag.lastAction = '基差套利 空期货+买最便宜现货 ' + opp.pid;
              }
            } else if (opp.dir === 'discount' && opp.rich) {
              if (pos && pos.side === 'short' && pos.qty > 0) continue;
              const capPx = Math.max(0.05, Math.round(Math.min(opp.rich.eff * 0.998, (opp.fAsk || opp.rich.eff) * 1.05) * 100) / 100);
              const inv = ag.availInventory ? ag.availInventory(opp.pid) : 0;
              if (inv >= 2) {
                const qty = Math.min(qtyCap, inv);
                const sellFloorPx = Math.min(opp.rich.bid, Math.round(opp.fAsk * (1 + t.futures.taker) / Math.max(0.5, 1 - (opp.rich.market.transportCostRate || 0) - t.spot.taker) * 1.002 * 100) / 100);
                const sRes = this._submitAgentSpotOrder(ag, opp.rich.market.id, opp.pid,
                  { side: 'sell', type: 'LIMIT', tif: 'IOC', price: sellFloorPx, qty, isArb: true });
                orderBudget -= 1; stats.orders += 1;
                if (sRes && sRes.filled >= 2) {
                  stats.spotFilledQty += sRes.filled; stats.discountTrades += 1; acted += 1;
                  const fRes = this._submitAgentFutOrder(ag, opp.pid,
                    { side: 'buy', type: 'LIMIT', tif: 'IOC', price: capPx, qty: sRes.filled,
                      positionAction: 'open', marginRate: (ag.leverageX ? 1 / ag.leverageX : 0.18), isArb: true });
                  orderBudget -= 1; stats.orders += 1;
                  if (fRes && fRes.filled > 0) stats.futFilledQty += fRes.filled;
                  ag.lastAction = '基差套利 多期货+卖最贵现货 ' + opp.pid;
                }
              } else if (strength > 0.02 && opp.fAsk != null) {
                const qty = Math.min(qtyCap, Math.floor(ag.cash * cashFrac / Math.max(1, opp.fAsk * 0.25)));
                if (qty < 2) continue;
                const fRes = this._submitAgentFutOrder(ag, opp.pid,
                  { side: 'buy', type: 'LIMIT', tif: 'IOC', price: capPx, qty,
                    positionAction: 'open', marginRate: (ag.leverageX ? 1 / ag.leverageX : 0.18), isArb: true });
                orderBudget -= 1; stats.orders += 1;
                if (fRes && fRes.filled > 0) {
                  stats.futFilledQty += fRes.filled; stats.discountTrades += 1; acted += 1;
                  ag.lastAction = '基差套利 折价做多期货 ' + opp.pid;
                }
              }
            }
          }
          // Pure cross-market spot convergence (richest bid vs cheapest ask).
          if (opp.crossEdge > 0.01 && opp.cheap && opp.rich && orderBudget > 0) {
            const holders = pool.filter(a => a.availInventory && a.availInventory(opp.pid) >= 10);
            const n = Math.min(holders.length, 1 + Math.floor(intensity * 7));
            for (let i = 0; i < n && orderBudget > 1; i++) {
              const ag = holders[Math.floor(Math.random() * holders.length)];
              const q = Math.min(qtyCap, ag.availInventory(opp.pid));
              if (q < 2) continue;
              const crossFloorPx = Math.min(opp.rich.bid, Math.round(opp.cheap.eff / Math.max(0.5, 1 - (opp.rich.market.transportCostRate || 0) - t.spot.taker) * 1.002 * 100) / 100);
              const sRes = this._submitAgentSpotOrder(ag, opp.rich.market.id, opp.pid,
                { side: 'sell', type: 'LIMIT', tif: 'IOC', price: crossFloorPx, qty: q, isArb: true });
              orderBudget -= 1; stats.orders += 1;
              if (sRes && sRes.filled >= 2) {
                stats.spotFilledQty += sRes.filled; stats.crossSpotTrades += 1;
                const crossCapPx = Math.max(opp.cheap.ask, Math.round(opp.rich.eff / (1 + (opp.cheap.market.transportCostRate || 0) + t.spot.taker) * 0.998 * 100) / 100);
                const bRes = this._submitAgentSpotOrder(ag, opp.cheap.market.id, opp.pid,
                  { side: 'buy', type: 'LIMIT', tif: 'IOC', price: crossCapPx, qty: sRes.filled, isArb: true });
                orderBudget -= 1; stats.orders += 1;
                if (bRes && bRes.filled > 0) stats.spotFilledQty += bRes.filled;
                ag.lastAction = '跨市现货套利 ' + opp.pid;
              }
            }
          }
        }
      }
`;

const V720_METHODS = `
      _v720Stats() {
        if (!globalThis.__nymy720Stats) globalThis.__nymy720Stats = { liqQueued: 0, liqExecuted: 0, liqSkippedRecovered: 0, liqBatches: 0, liqMaxBatchMs: 0, liqQueuePeak: 0, liqQueueLen: 0, mmQuotes: 0, mmAgents: 0, levDist: {}, crossCount: 0, isolatedCount: 0 };
        return globalThis.__nymy720Stats;
      }
      _assignLeverageProfiles() {
        if (this._levProfilesDone) return;
        this._levProfilesDone = true;
        const stats = this._v720Stats();
        const dist = {
          farmer: [1, 1, 2, 3], merchant: [1, 2, 2, 3, 5], processor: [1, 1, 2, 3],
          pension: [1, 1, 1, 2], bank_desk: [1, 2, 3, 5], market_maker: [1],
          arbitrageur: [2, 3, 5, 10], fund: [2, 3, 5, 10, 20], hedge_fund: [2, 3, 5, 10],
          cta: [3, 5, 10, 20], hft: [5, 10, 20], retail: [1, 2, 3, 5, 10, 20]
        };
        const crossP = { pension: 0.5, bank_desk: 0.5, fund: 0.5, hedge_fund: 0.5, arbitrageur: 0.4, merchant: 0.3, processor: 0.3, retail: 0.25, cta: 0.2, hft: 0.2, farmer: 0.15, market_maker: 0 };
        const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
        for (const a of this.agents) {
          if (!a) continue;
          if (a.style === 'nolev_mm' || a.type === 'market_maker') {
            a.leverageX = 1; a.marginMode = 'isolated'; a.leverageRange = [1, 1];
          } else if (!a.leverageX) {
            const opts = dist[a.type] || [1, 2, 3, 5];
            const r = hash(a.agentId + '|' + a.type);
            // risk appetite shifts the pick toward higher leverage
            const idx = Math.min(opts.length - 1, Math.floor(Math.pow(r, 1.25 - Math.min(0.9, a.riskAppetite || 0.3)) * opts.length));
            a.leverageX = opts[idx];
            a.marginMode = hash(a.agentId + '|mode') < (crossP[a.type] ?? 0.25) ? 'cross' : 'isolated';
            const base = 1 / a.leverageX;
            a.leverageRange = a.leverageX <= 1 ? [1, 1] : [Math.max(0.01, base * 0.92), Math.min(1, base * 1.08)];
          }
          const k = a.leverageX + 'x';
          stats.levDist[k] = (stats.levDist[k] || 0) + 1;
          if (a.marginMode === 'cross') stats.crossCount += 1; else stats.isolatedCount += 1;
        }
      }
      _ensureNoLevMarketMakers() {
        this._assignLeverageProfiles();
        const existing = this.agents.filter(a => a && a.style === 'nolev_mm');
        const stats = this._v720Stats();
        stats.mmAgents = existing.length;
        if (existing.length >= 12) return existing;
        const markets = typeof MARKETS_CONFIG !== 'undefined' ? MARKETS_CONFIG : [{ id: 'local' }];
        const prods = Object.keys(this.futBooks);
        const names = ['无杠杆做市一号', '现货做市柜台', '双边报价商', '稳健流动性台'];
        for (const m of markets) {
          for (let i = 0; i < 3; i++) {
            const id = 'nolev_mm_' + m.id + '_' + (i + 1);
            if (this.agentMap.has(id)) continue;
            const ag = new he(id, 'market_maker', names[i % names.length] + '·' + m.id, 15000, m.id,
              { style: 'nolev_mm', riskAppetite: 0.2, leverageRange: [1, 1], reactionMs: 200 });
            ag.leverageX = 1; ag.marginMode = 'isolated'; ag.isMarketMaker = true;
            for (const pid of prods) {
              ag.inventory[pid] = 200;
              ag.avgCost[pid] = this.futBooks[pid]?.lastTradePrice || 15;
            }
            this._registerAgent(ag, false);
            existing.push(ag);
          }
        }
        this._rebuildIndexes();
        stats.mmAgents = existing.length;
        return existing;
      }
      _runNoLevMarketMakers(allFutProds) {
        const now = this.simTimeMs || 0;
        if (now - (this._mmLastMs || 0) < 800) return; // v7.3.0 quote refresh 800ms (cancel scans are costly)
        this._mmLastMs = now;
        const mms = this._ensureNoLevMarketMakers().filter(a => a.status === 'ACTIVE');
        if (!mms.length || !allFutProds || !allFutProds.length) return;
        const stats = this._v720Stats();
        this._mmCursor = (this._mmCursor || 0) + 1;
        const __mmDeadline = Date.now() + 6;
        const __mmStart = this._mmCursor % mms.length;
        for (let ii = 0; ii < mms.length; ii++) {
          if (ii > 0 && Date.now() > __mmDeadline) break;
          const i = (__mmStart + ii) % mms.length;
          const ag = mms[i];
          const pid = allFutProds[(this._mmCursor + i * 3) % allFutProds.length];
          if (this.isProductMarketClosed(pid) || this.isFuturesOpenFrozen(pid)) continue;
          const book = this.futBooks[pid];
          if (!book) continue;
          const mid = book.lastTradePrice || this.futuresState[pid]?.price || 15;
          if (!mid || mid <= 0) continue;
          const pos = ag.futPositions[pid];
          const net = (ag.availInventory ? ag.availInventory(pid) : 0)
            + (pos && pos.side === 'long' ? pos.qty : 0) - (pos && pos.side === 'short' ? pos.qty : 0);
          // inventory skew: long inventory -> quote lower to attract sells less / sells cheaper
          const skew = Math.max(-0.02, Math.min(0.02, net / 20000));
          const halfSpread = 0.004 + Math.min(0.006, Math.abs(net) / 100000);
          const bid = Math.max(0.05, Math.round(mid * (1 - halfSpread - skew) * 100) / 100);
          const ask = Math.max(bid + 0.01, Math.round(mid * (1 + halfSpread - skew) * 100) / 100);
          book.cancelByOwner(ag.agentId, null, (o) => o.positionAction !== 'close', 'MM_REFRESH');
          // 1x: marginRate=1, qty capped by actual cash / inventory
          const buyQty = Math.min(120, Math.floor(ag.cash * 0.08 / Math.max(0.05, bid)));
          if (buyQty >= 5 && !(pos && pos.side === 'short')) {
            const r = this._submitAgentFutOrder(ag, pid, { side: 'buy', type: 'LIMIT', tif: 'POST_ONLY', price: bid, qty: buyQty, positionAction: pos && pos.side === 'short' ? 'close' : 'open', marginRate: 1 });
            if (r) stats.mmQuotes += 1;
          }
          const inv = ag.availInventory ? ag.availInventory(pid) : 0;
          const sellQty = Math.min(120, Math.max(inv, Math.floor(ag.cash * 0.08 / Math.max(0.05, ask))));
          if (sellQty >= 5 && !(pos && pos.side === 'long' && sellQty > pos.qty && inv < 5)) {
            const isClose = !!(pos && pos.side === 'long');
            const r = this._submitAgentFutOrder(ag, pid, { side: 'sell', type: 'LIMIT', tif: 'POST_ONLY', price: ask, qty: isClose ? Math.min(sellQty, pos.qty) : sellQty, positionAction: isClose ? 'close' : 'open', marginRate: 1 });
            if (r) stats.mmQuotes += 1;
          }
          // spot two-sided quote in home market, inventory/cash constrained
          const sb = this.spotBooks[this._bookKey(ag.homeMarket, pid)];
          if (sb && !this.isProductMarketClosed(pid)) {
            const sMid = sb.lastTradePrice || mid;
            const sBid = Math.max(0.05, Math.round(sMid * (1 - halfSpread - skew) * 100) / 100);
            const sAsk = Math.max(sBid + 0.01, Math.round(sMid * (1 + halfSpread - skew) * 100) / 100);
            sb.cancelByOwner(ag.agentId, null, null, 'MM_REFRESH');
            const sq = Math.min(80, Math.floor(ag.cash * 0.05 / Math.max(0.05, sBid)));
            if (sq >= 5) this._submitAgentSpotOrder(ag, ag.homeMarket, pid, { side: 'buy', type: 'LIMIT', tif: 'POST_ONLY', price: sBid, qty: sq });
            const siq = Math.min(80, inv);
            if (siq >= 5) this._submitAgentSpotOrder(ag, ag.homeMarket, pid, { side: 'sell', type: 'LIMIT', tif: 'POST_ONLY', price: sAsk, qty: siq });
          }
          ag.lastAction = '无杠杆做市 ' + pid + ' 买' + bid.toFixed(2) + '/卖' + ask.toFixed(2);
        }
      }
      _checkAgentLiquidationsAndBankruptcy() {
        // v7.2.0 batched liquidation: scan is cheap (only agents with
        // positions, bankruptcy check rotates), execution is budgeted
        // (<=12 liquidations and <=30ms per call) with a persistent queue,
        // so a cascade cannot freeze the main loop in one synchronous pass.
        // Queued entries are re-checked at execution: if price recovered,
        // the liquidation is skipped (no stale/duplicate liquidation).
        this._assignLeverageProfiles();
        const stats = this._v720Stats();
        if (!this._liqQueue) { this._liqQueue = []; this._liqQueuedKeys = new Set(); }
        const queue = this._liqQueue, keys = this._liqQueuedKeys;
        const enqueue = (ag, pid, sev) => {
          const k = ag.agentId + '|' + pid;
          if (keys.has(k)) return;
          keys.add(k); queue.push({ agentId: ag.agentId, pid, sev });
          stats.liqQueued += 1;
          if (queue.length > stats.liqQueuePeak) stats.liqQueuePeak = queue.length;
        };
        const markOf = (pid, pos) => this._getMarkPrice(pid) || pos.entryPrice; // v7.5.0 mark, not last
        const posEquity = (pos, mark) => pos.margin + (mark - pos.entryPrice) * pos.qty * (pos.side === 'long' ? 1 : -1);
        for (const ag of this.agents) {
          if (!ag || ag.status === 'BANKRUPT') continue;
          const pids = Object.keys(ag.futPositions || {});
          if (!pids.length) continue;
          for (const pid0 of pids) { // v7.5.0 stale resting liq order: cancel & reprice at fresh band
            const p0 = ag.futPositions[pid0];
            if (p0 && p0.liquidating && p0._liqAt && Date.now() - p0._liqAt > 5000) {
              this.futBooks[pid0]?.cancelByOwner(ag.agentId, null, (o) => o.isLiquidation, 'LIQ_REPRICE');
              p0.liquidating = false; p0.lockedQty = 0; p0._liqAt = 0;
            }
          }
          if (ag.marginMode === 'cross') {
            let maintTotal = 0; const rows = [];
            for (const pid of pids) {
              const pos = ag.futPositions[pid];
              if (!pos || pos.qty <= 0 || pos.liquidating) continue;
              const mark = markOf(pid, pos);
              maintTotal += mark * pos.qty * pos.maintRate;
              rows.push({ pid, pos, mark, eq: posEquity(pos, mark) });
            }
            if (!rows.length) continue;
            const equity = ag.computeEquity((l, u) => this._getSpotRefPrice(l, u), (l) => this._getMarkPrice(l));
            if (equity <= maintTotal) {
              rows.sort((a, b) => a.eq - b.eq);
              for (const r of rows) enqueue(ag, r.pid, 2);
            }
          } else {
            for (const pid of pids) {
              const pos = ag.futPositions[pid];
              if (!pos || pos.qty <= 0 || pos.liquidating) continue;
              const mark = markOf(pid, pos);
              const eq = posEquity(pos, mark), maint = mark * pos.qty * pos.maintRate;
              if (eq <= maint) enqueue(ag, pid, maint > 0 ? 1 - eq / maint : 1);
            }
          }
        }
        queue.sort((a, b) => b.sev - a.sev);
        const t0 = Date.now();
        this._liqFlow = {}; // v7.5.0 per-symbol liq flow cap per batch
        let executed = 0, anyBankrupt = false;
        let attempts750 = 0;
        while (queue.length && executed < 12 && attempts750++ < 64 && Date.now() - t0 < 30) {
          const item = queue.shift();
          keys.delete(item.agentId + '|' + item.pid);
          const ag = this.agentMap.get(item.agentId);
          const pos = ag && ag.futPositions[item.pid];
          if (!ag || ag.status === 'BANKRUPT' || !pos || pos.qty <= 0 || pos.liquidating) continue;
          const book = this.futBooks[item.pid];
          if (!book) continue;
          const mark = markOf(item.pid, pos);
          // re-check: cross accounts only liquidate while total equity
          // is still at/below total maintenance; isolated per position.
          if (ag.marginMode === 'cross') {
            let maintTotal = 0;
            for (const pid2 of Object.keys(ag.futPositions)) {
              const p2 = ag.futPositions[pid2];
              if (p2 && p2.qty > 0 && !p2.liquidating) maintTotal += markOf(pid2, p2) * p2.qty * p2.maintRate;
            }
            const equity = ag.computeEquity((l, u) => this._getSpotRefPrice(l, u), (l) => this._getMarkPrice(l));
            if (equity > maintTotal) { stats.liqSkippedRecovered += 1; continue; }
          } else if (posEquity(pos, mark) > mark * pos.qty * pos.maintRate) {
            stats.liqSkippedRecovered += 1; continue;
          }
          // v7.5.0 real-market liquidation: partial first (only enough
          // to restore margin ratio to 1.8x maintenance), TWAP slice cap,
          // per-symbol flow cap, limit price bounded by bankruptcy price
          // and a 3% slippage band around mark. Impact stays real (fills
          // walk the book inside the band) but cannot sweep 500 deep
          // levels to an extreme print in one tick.
          const st750 = globalThis.__nymy750Stats || (globalThis.__nymy750Stats = {});
          const fs750 = this.futuresState[item.pid] || {};
          if (fs750.circuitUntil && Date.now() < fs750.circuitUntil) {
            queue.push(item); keys.add(item.agentId + '|' + item.pid);
            st750.flowDeferred = (st750.flowDeferred || 0) + 1;
            break; // volatility circuit breaker: pause liq matching briefly
          }
          if (!this._liqFlow) this._liqFlow = {};
          const flowKey = item.pid;
          if ((this._liqFlow[flowKey] || 0) >= 3) {
            queue.push(item); keys.add(item.agentId + '|' + item.pid);
            st750.flowDeferred = (st750.flowDeferred || 0) + 1;
            continue;
          }
          const eqNow = posEquity(pos, mark);
          const maintPerUnit = Math.max(0.0001, mark * pos.maintRate);
          let closeQty = pos.qty;
          if (eqNow > 0) {
            // equity is ~unchanged by closing at mark; maint falls with qty
            const keepQty = Math.floor(eqNow / (1.8 * maintPerUnit));
            closeQty = Math.max(1, Math.min(pos.qty, pos.qty - keepQty));
          }
          const sliceCap = Math.max(50, Math.ceil(pos.qty * (eqNow <= 0 ? 0.5 : 0.25)));
          closeQty = Math.min(closeQty, sliceCap, pos.qty);
          const isPartial = closeQty < pos.qty;
          const bankr = pos.side === 'long'
            ? pos.entryPrice - pos.margin / Math.max(1, pos.qty)
            : pos.entryPrice + pos.margin / Math.max(1, pos.qty);
          const limitPx = pos.side === 'long'
            ? Math.max(0.05, Math.round(Math.max(bankr, mark * 0.97) * 100) / 100)
            : Math.max(0.05, Math.round(Math.min(bankr, mark * 1.03) * 100) / 100);
          book.cancelByOwner(ag.agentId, null, null, 'LIQ_CANCEL');
          pos.lockedQty = 0; pos.liquidating = true; pos._liqAt = Date.now();
          const side = pos.side === 'long' ? 'sell' : 'buy';
          const res = this._submitAgentFutOrder(ag, item.pid, { side, type: 'LIMIT', tif: 'GTC', price: limitPx, qty: closeQty, positionAction: 'close', isLiquidation: true });
          executed += 1; stats.liqExecuted += 1;
          this._liqFlow[flowKey] = (this._liqFlow[flowKey] || 0) + 1;
          if (isPartial) st750.partialLiqs = (st750.partialLiqs || 0) + 1; else st750.fullLiqs = (st750.fullLiqs || 0) + 1;
          st750.limitProtected = (st750.limitProtected || 0) + 1;
          if (res) {
            st750.liqFilledQty = (st750.liqFilledQty || 0) + (res.filled || 0);
            if (res.filled > 0 && res.avgPrice) {
              const slip = pos.side === 'long' ? Math.max(0, 1 - res.avgPrice / mark) : Math.max(0, res.avgPrice / mark - 1); // adverse only
              if (slip > (st750.maxLiqSlippagePct || 0)) st750.maxLiqSlippagePct = slip;
              // fills worse than bankruptcy price: shortfall to insurance fund
              const shortfall = pos.side === 'long'
                ? Math.max(0, (bankr - res.avgPrice) * res.filled)
                : Math.max(0, (res.avgPrice - bankr) * res.filled);
              if (shortfall > 0 && this.game?.state?.futures) {
                const fund = this.game.state.futures.insuranceFund || 0;
                const paid = Math.min(fund, Math.round(shortfall));
                this.game.state.futures.insuranceFund = fund - paid;
                st750.insurancePaid = (st750.insurancePaid || 0) + paid;
                st750.insuranceEvents = (st750.insuranceEvents || 0) + 1;
                if (paid < shortfall) st750.adlDeferred = (st750.adlDeferred || 0) + 1; // remainder rests in book (ADL queue), not socialised silently
              }
            }
            if ((res.remaining || 0) > 0) st750.restingLiqOrders = (st750.restingLiqOrders || 0) + 1;
            // partial / unfilled remainder: position stays alive and is
            // re-evaluated next risk scan (resting liq order keeps its lock)
            const posAfter = ag.futPositions[item.pid];
            if (posAfter && posAfter.qty > 0 && (res.remaining || 0) <= 0) posAfter.liquidating = false;
          }
          if (res) {
            ag.liquidationCount += 1;
            const v = { ts: Date.now(), agentId: ag.agentId, name: ag.name, agentName: ag.name, type: te[ag.type] || ag.type, prodId: item.pid, productId: item.pid, side: pos.side, qty: res.filled || pos.qty, remaining: res.remaining || 0, price: res.avgPrice || mark, markPrice: mark, remainingCash: Math.round(ag.cash), kind: 'LIQUIDATION', marginMode: ag.marginMode || 'isolated', leverageX: ag.leverageX || null };
            this.liquidationFeed.unshift(v);
            if (this.liquidationFeed.length > 80) this.liquidationFeed.length = 80;
            this.game.onAgentLiquidation?.(v);
          }
        }
        const batchMs = Date.now() - t0;
        stats.liqQueueLen = queue.length;
        stats.liqBatches += 1;
        if (batchMs > stats.liqMaxBatchMs) stats.liqMaxBatchMs = batchMs;
        // Bankruptcy: rotate a slice per call instead of computing equity
        // for every agent every risk tick.
        const n = this.agents.length;
        if (n) {
          this._bankruptCursor = this._bankruptCursor || 0;
          const slice = Math.min(n, 48);
          for (let i = 0; i < slice; i++) {
            const ag = this.agents[(this._bankruptCursor + i) % n];
            if (!ag || ag.status === 'BANKRUPT') continue;
            if (Object.keys(ag.futPositions || {}).length > 0) continue;
            if (ag.cash + (ag.frozenCash || 0) >= 20) continue;
            const equity = ag.computeEquity((l, u) => this._getSpotRefPrice(l, u), (l) => this._getMarkPrice(l));
            if (equity < 20) {
              Object.values(this.spotBooks).forEach((b) => b.cancelByOwner(ag.agentId, null, null, 'BANKRUPT'));
              Object.values(this.futBooks).forEach((b) => b.cancelByOwner(ag.agentId, null, null, 'BANKRUPT'));
              ag.status = 'BANKRUPT'; ag.bankruptAt = Date.now();
              ag.lastAction = '资金枯竭 · 已破产退出'; anyBankrupt = true;
              const v = { ts: Date.now(), agentId: ag.agentId, name: ag.name, agentName: ag.name, type: te[ag.type] || ag.type, equity: Math.round(equity), kind: 'BANKRUPT' };
              this.liquidationFeed.unshift(v);
              if (this.liquidationFeed.length > 80) this.liquidationFeed.length = 80;
              this.game.onAgentBankrupt?.(v);
            }
          }
          this._bankruptCursor = (this._bankruptCursor + slice) % n;
        }
        if (anyBankrupt) this._rebuildIndexes();
      }
`;

// Persist payload slimming (v7.3.0): day-kline history is duplicated in
// the kline_bars table, and futures.available is rebuilt from quotes on
// sync; persisting both added ~1.5MB to every checkpoint JSON.
globalThis.__nymySlimMarkets = (markets) => {
  if (!markets) return '{}';
  const out = {};
  for (const [mid, m] of Object.entries(markets)) {
    if (!m || typeof m !== 'object') { out[mid] = m; continue; }
    const kh = m.klineHistory;
    if (!kh) { out[mid] = m; continue; }
    const slimKh = {};
    for (const [pid, bars] of Object.entries(kh)) slimKh[pid] = Array.isArray(bars) ? bars.slice(-30) : bars;
    out[mid] = { ...m, klineHistory: slimKh };
  }
  return JSON.stringify(out);
};
globalThis.__nymyPersistForce = true;
globalThis.__nymyPersistSlice = (name) => {
  if (globalThis.__nymyPersistForce) return true;
  const slice = Math.floor(Date.now() / 3000) % 3;
  return (name === 'markets' && slice === 0) || (name === 'agents' && slice === 1) || (name === 'futures' && slice === 2);
};
globalThis.__nymySlimFutures = (h) => {
  const quotes = {};
  for (const [pid, q] of Object.entries(h?.quotes || {})) {
    quotes[pid] = q && Array.isArray(q.history) ? { ...q, history: q.history.slice(-30) } : q;
  }
  return JSON.stringify({ quotes, available: [], insuranceFund: Number(h?.insuranceFund ?? 5e5) });
};

// ---------- Perf instrumentation (v7.3.0) ----------
// Cheap phase timing so /api/turbo/status shows where tick time goes and
// how bad the long tail is on the actual phone, not just on a dev box.
const perfStats = {};
function perfMark(name, t0) {
  const ms = performance.now() - t0;
  let s = perfStats[name];
  if (!s) s = perfStats[name] = { n: 0, sum: 0, max: 0, over50: 0, over100: 0, ring: [] };
  s.n += 1; s.sum += ms; if (ms > s.max) s.max = ms;
  if (ms > 50) s.over50 += 1; if (ms > 100) s.over100 += 1;
  s.ring.push(ms); if (s.ring.length > 600) s.ring.shift();
}
globalThis.__nymyPerfMark = perfMark;
globalThis.__nymyPerf = perfStats;
{ // event-loop lag: 100ms timer drift = main thread blocked that long
  let expect = Date.now() + 100;
  setInterval(() => {
    const now = Date.now();
    perfMark('eventLoopLag', performance.now() - Math.max(0, now - expect));
    expect = now + 100;
  }, 100).unref?.();
}
function perfSummary() {
  const out = {};
  for (const [k, s] of Object.entries(perfStats)) {
    const r = [...s.ring].sort((a, b) => a - b);
    const q = (p) => r.length ? +r[Math.min(r.length - 1, Math.floor(p * r.length))].toFixed(1) : 0;
    out[k] = { n: s.n, avgMs: +(s.sum / Math.max(1, s.n)).toFixed(1), p50: q(0.5), p95: q(0.95), p99: q(0.99), maxMs: +s.max.toFixed(1), over50: s.over50, over100: s.over100 };
  }
  out.rssMB = Math.round(process.memoryUsage().rss / 1048576);
  out.heapMB = Math.round(process.memoryUsage().heapUsed / 1048576);
  return out;
}

function applyBundlePatches(src) {
  if (!TURBO) return src;
  const patches = [
    // [from, to, expectedCount, label]
    ['}, 1e3));', '}, 200));', 1, 'do-loop-200ms'],
    ['t.tick(1, n)', 't.tick(0.2, n)', 1, 'tick-dt-scale'],
    ['_lastMarketTickAt >= 450', '_lastMarketTickAt >= 120', 1, 'market-gate-120ms'],
    ['_lastMerchantMs >= 650', '_lastMerchantMs >= 200', 1, 'quote-maintain-200ms'],
    ['_lastRiskMs >= 350', '_lastRiskMs >= 400', 1, 'risk-scan-200ms'],
    ['lastTickerAt >= 1100', 'lastTickerAt >= 200', 1, 'ticker-push-200ms'],
    ['lastTimePushAt >= 2e3', 'lastTimePushAt >= 500', 1, 'clock-push-500ms'],
    ['var Rt = 12e3', 'var Rt = 3e3', 1, 'persist-3s'],
    ['Xt = 15e3', 'Xt = 3e3', 1, 'bg-persist-3s'],
    ['Qe = 5e3', 'Qe = 1e3', 1, 'offline-alarm-1s'],
    ['version: "7.0.0"', 'version: "7.5.2"', 1, 'version-7.5.2'],
    ['this._runArbitrageur(o, a), o !== a && this._runArbitrageur(a, a), u.length)',
     'this._runArbitrageur(o, a), o !== a && this._runArbitrageur(a, a), this._runBasisArbSweep(u), u.length)',
     1, 'arb-sweep-call'],
    ['      _runPreDeliveryConvergence(e) {',
     ARB_SWEEP_METHOD + '      _runPreDeliveryConvergence(e) {', 1, 'arb-sweep-method'],
    ['this._runBasisArbSweep(u), u.length)',
     '(() => { const __pa = performance.now(); this._runBasisArbSweep(u); globalThis.__nymyPerfMark?.("arbSweep", __pa); const __pm = performance.now(); this._runNoLevMarketMakers(u); globalThis.__nymyPerfMark?.("mmQuotes", __pm); })(), u.length)',
     1, 'nolev-mm-call'],
    ['      _runPreDeliveryConvergence(e) {',
     V720_METHODS + '      _runPreDeliveryConvergence(e) {', 1, 'v720-methods'],
    // player leverage 1-100x: leverage field wins, marginRate floor 1%
    ['let _ = ge(Number(t.marginRate) || 0.1, 0.03, 2);',
     'let _ = t.leverage != null ? 1 / ge(Number(t.leverage) || 10, 1, 100) : ge(Number(t.marginRate) || 0.1, 0.01, 2);',
     1, 'player-leverage-100x'],
    // maintenance must stay below initial margin at high leverage
    ['I = T >= 1 ? 0.03 : Math.max(0.03, +(T * 0.65).toFixed(4))',
     'I = T >= 1 ? 0.03 : Math.max(0.003, +(T * 0.65).toFixed(4))', 1, 'player-maint-floor'],
    ['ee = ge(Number(h.marginRate) || 0.1, 0.03, 2), se = ee >= 1 ? 0.03 : Math.max(0.03, +(ee * 0.65).toFixed(4))',
     'ee = ge(Number(h.marginRate) || 0.1, 0.01, 2), se = ee >= 1 ? 0.03 : Math.max(0.003, +(ee * 0.65).toFixed(4))', 1, 'player-fill-maint-floor'],
    ['return ne >= 1 ? 0.03 : Math.max(0.03, +(ne * 0.65).toFixed(4));',
     'return ne >= 1 ? 0.03 : Math.max(0.003, +(ne * 0.65).toFixed(4));', 1, 'agent-maint-floor'],
    // persist leverage profile fields on agents
    ['riskAppetite: e.riskAppetite, leverageRange: [...e.leverageRange || [0.1, 0.2]], reactionMs: e.reactionMs, specSubtype: e.specSubtype, sentiment: e.sentiment || 0, lastAction: e.lastAction || ""',
     'riskAppetite: e.riskAppetite, leverageRange: [...e.leverageRange || [0.1, 0.2]], leverageX: e.leverageX || null, marginMode: e.marginMode || "isolated", reactionMs: e.reactionMs, specSubtype: e.specSubtype, sentiment: e.sentiment || 0, lastAction: e.lastAction || ""',
     1, 'agent-export-lev'],
    ['Array.isArray(a.leverageRange) && a.leverageRange.length === 2 && (l.leverageRange = [...a.leverageRange]),',
     'Array.isArray(a.leverageRange) && a.leverageRange.length === 2 && (l.leverageRange = [...a.leverageRange]), a.leverageX && (l.leverageX = a.leverageX), a.marginMode && (l.marginMode = a.marginMode),',
     1, 'agent-import-lev'],
    // stepped-margin brake floor only applies once the brake has actually
    // stepped up; at step 0 the old 10% floor silently capped leverage at 10x
    ['let R = Number(this.state.futures.quotes?.[r]?.dynamicMarginRate || this.multiAgentMarket.futuresState?.[r]?.dynamicMarginRate || 0), T = p === "open" && R > _ ? R : _',
     'let R = (Number(this.state.futures.quotes?.[r]?.marginStepIndex || this.multiAgentMarket.futuresState?.[r]?.marginStepIndex || 0) > 0 ? Number(this.state.futures.quotes?.[r]?.dynamicMarginRate || this.multiAgentMarket.futuresState?.[r]?.dynamicMarginRate || 0) : 0), T = p === "open" && R > _ ? R : _',
     1, 'player-brake-floor'],
    ['let b = this.futuresState[e]?.dynamicMarginRate || 0.1, P = l.leverageRange[0]',
     'let b = (this.futuresState[e]?.marginStepIndex || 0) > 0 ? (this.futuresState[e]?.dynamicMarginRate || 0.1) : 0.01, P = l.leverageRange[0]',
     1, 'agent-brake-floor'],
    // v7.3.0 persist throttle: dirty flag is set almost every tick
    // (markDirty time/markets/news), so the old condition persisted the
    // full ~2.4MB world JSON every 200ms. Persist at most every Rt (3s);
    // dirty state simply rides the next checkpoint.
    ['(t.worldStorageDirty || n - this.lastPersistAt >= Rt) && this._persistState(false);',
     '(n - this.lastPersistAt >= Rt) && this._persistState(false);',
     1, 'persist-throttle-3s'],
    ['(t.worldStorageDirty || n - this.lastPersistAt >= Xt) && this._persistState(false);',
     '(n - this.lastPersistAt >= Xt) && this._persistState(false);', 1, 'bg-persist-throttle'],
    // kline flush rides persist (was per-tick individual INSERTs)
    ['t.tick(0.2, n), this.lastTickWallMs = n, this._flushDirtyKlines();',
     't.tick(0.2, n), this.lastTickWallMs = n;', 1, 'kline-flush-with-persist'],
    // slim persist payloads: kline history already in kline_bars table
    ['JSON.stringify(c.markets || {})', 'globalThis.__nymySlimMarkets(c.markets)', 1, 'persist-slim-markets'],
    ['JSON.stringify({ quotes: h.quotes || {}, available: h.available || [], insuranceFund: Number(h.insuranceFund ?? 5e5) })',
     'globalThis.__nymySlimFutures(h)', 1, 'persist-slim-futures'],
    // wrap persist body in one transaction (one fsync, not per-row)
    ['  _persistState(t = false) {\n    if (!this.core) return;',
     '  _persistState(t = false) {\n    if (!this.core) return;\n    globalThis.__nymyPersistForce = !!t;\n    try { this.ctx.storage.sql.exec("BEGIN"); } catch {}\n    try { this._persistStateInner(t); try { this.ctx.storage.sql.exec("COMMIT"); } catch {} } catch (e) { try { this.ctx.storage.sql.exec("ROLLBACK"); } catch {} throw e; }\n  }\n  _persistStateInner(t = false) {',
     1, 'persist-transaction'],
    ['this.ctx.storage.sql.exec(M, "world_markets", globalThis.__nymySlimMarkets(c.markets), n)',
     '(globalThis.__nymyPersistSlice("markets") && this.ctx.storage.sql.exec(M, "world_markets", globalThis.__nymySlimMarkets(c.markets), n))',
     1, 'persist-rotate-markets'],
    ['this.ctx.storage.sql.exec(M, "world_futures", globalThis.__nymySlimFutures(h), n)',
     '(globalThis.__nymyPersistSlice("futures") && this.ctx.storage.sql.exec(M, "world_futures", globalThis.__nymySlimFutures(h), n))',
     1, 'persist-rotate-futures'],
    ['let _ = this.core.multiAgentMarket?.exportAgentsState?.();',
     'let _ = globalThis.__nymyPersistSlice("agents") ? this.core.multiAgentMarket?.exportAgentsState?.() : null;',
     1, 'persist-rotate-agents'],
    ['let orderBudget = 48;', 'let orderBudget = 28;', 1, 'arb-budget-28'],
    ['_lastMerchantMs >= 200', '_lastMerchantMs >= 600', 1, 'quote-maintain-400ms'],
    // v7.5.0 trade price band: no futures print outside mark +/-5%
    // (matching vs a far-pegged pending market order used to print at
    // that extreme price even for a limit-protected liquidation)
    ['let l = e.price, u = e.priceTicks, d = s.side;',
     'let l = e.price, u = e.priceTicks, d = s.side; if (this.isFutures && this.markPrice > 0) { const __lo = this.markPrice * 0.95, __hi = this.markPrice * 1.05; if (l < __lo || l > __hi) { l = Math.round(Math.max(__lo, Math.min(__hi, l)) * 100) / 100; u = T(l); } }',
     1, 'trade-price-band-5pct'],
    // v7.5.0 mark price != last trade (see _updateAllMarkPricesInner)
    ['return this.futBooks[e]?.lastTradePrice || this.futuresState[e]?.price || 15;',
     'return this.futuresState[e]?.markPrice || this.futBooks[e]?.markPrice || this.futBooks[e]?.lastTradePrice || this.futuresState[e]?.price || 15;',
     1, 'mark-price-getter'],
    // player liquidation trigger on mark, not last print
    ['let c = t.quotes[i.productId], h = Number(this.multiAgentMarket?.futBooks?.[i.productId]?.lastTradePrice ?? c?.price)',
     'let c = t.quotes[i.productId], h = Number(this.multiAgentMarket?.futuresState?.[i.productId]?.markPrice ?? this.multiAgentMarket?.futBooks?.[i.productId]?.lastTradePrice ?? c?.price)',
     1, 'player-liq-mark-trigger'],
    // market/liquidation peg: was farthest opposite price (500 levels deep
    // = extreme sweep); clamp to +/-5% band around mark (price band)
    ['let l = T(Math.max(0.01, Number(a) || 10));\n        return this.limitDownTicks',
     'let l = T(Math.max(0.01, Number(a) || 10));\n        const __ref = this.markPrice || this.lastTradePrice; if (__ref > 0) { const __lo = T(__ref * 0.95), __hi = T(__ref * 1.05); if (l < __lo) l = __lo; if (l > __hi) l = __hi; }\n        return this.limitDownTicks',
     1, 'market-peg-band-5pct'],
    ['Object.values(this.spotBooks).forEach((f) => {',
     '(this._sweepFlip = !this._sweepFlip, Object.values(this.spotBooks).filter((f, i) => (i % 2 === 0) === this._sweepFlip).forEach((f) => {',
     1, 'spot-sweep-half'],
    ['        }), Object.entries(this.futBooks).forEach(([f, g]) => {',
     '        })), Object.entries(this.futBooks).forEach(([f, g]) => {', 1, 'spot-sweep-half-close'],
    // harvestDelta: don't stringify whole delta just to measure it
    ['x = JSON.stringify(A).length', 'x = 8192', 1, 'delta-no-measure-stringify'],
    // eco summary cache 1s (was recomputed every 200ms delta)
    ['  getEcoSummary() {\n    if (!this.multiAgentMarket)',
     '  getEcoSummary() {\n    if (this._ecoCache && Date.now() - this._ecoCacheAt < 1000) return this._ecoCache;\n    const __eco = this._getEcoSummaryInner(); this._ecoCache = __eco; this._ecoCacheAt = Date.now(); return __eco;\n  }\n  _getEcoSummaryInner() {\n    if (!this.multiAgentMarket)',
     1, 'eco-cache-1s'],
    // perf phase timing (v7.3.0)
    ['this._onCoalescedTick();',
     '{ const __p0 = performance.now(); this._onCoalescedTick(); globalThis.__nymyPerfMark?.("tickTotal", __p0); }',
     1, 'perf-tick'],
    ['this.multiAgentMarket.tick(i, n);',
     '(() => { const __p1 = performance.now(); this.multiAgentMarket.tick(i, n); globalThis.__nymyPerfMark?.("marketTick", __p1); })();',
     1, 'perf-market'],
    ['this._broadcastFilteredDeltas(n, c)',
     '(() => { const __p2 = performance.now(); this._broadcastFilteredDeltas(n, c); globalThis.__nymyPerfMark?.("broadcast", __p2); })()',
     1, 'perf-broadcast'],
    ['(n - this.lastPersistAt >= Rt) && this._persistState(false);',
     '((n - this.lastPersistAt >= Rt) && (() => { const __p3 = performance.now(); this._persistState(false); globalThis.__nymyPerfMark?.("persist", __p3); })());',
     1, 'perf-persist'],
    // ---- v7.5.1 pre-delivery forced close: one by one, qty-sliced ----
    ['let u = t.futures.deliveryLiquidation || 0.05, d = o.side === "long" ? "sell" : "buy", y = Math.max(0, Math.min(o.qty - (o.lockedQty || 0), Math.floor(a)));\n        if (y <= 0) return null;',
     'let u = t.futures.deliveryLiquidation || 0.05, d = o.side === "long" ? "sell" : "buy", y = Math.max(0, Math.min(o.qty - (o.lockedQty || 0), Math.floor(a)));\n        if (y <= 0) return null;\n        if (globalThis.__nymyDeliveryGate && !globalThis.__nymyDeliveryGate(s)) return null;\n        y = globalThis.__nymyDeliverySlice ? globalThis.__nymyDeliverySlice(y) : y;',
     1, 'delivery-agent-stagger'],
    // player pre-delivery force close shares the same gate/slice
    // (only the D-3..D-1 path passes i=true; delivery-day default close
    // keeps its old immediate behaviour)
    ['_ = Math.max(0, Math.min(t.contracts - (i && t.lockedContracts || 0), Math.floor(n)));\n    if (_ <= 0) return;',
     '_ = Math.max(0, Math.min(t.contracts - (i && t.lockedContracts || 0), Math.floor(n)));\n    if (_ <= 0) return;\n    if (i && globalThis.__nymyDeliveryGate && !globalThis.__nymyDeliveryGate(t.productId)) return;\n    if (i && globalThis.__nymyDeliverySlice) _ = globalThis.__nymyDeliverySlice(_);',
     1, 'delivery-player-stagger'],
    // ---- v7.4.0 deep-book (500 levels) budget + indexes ----
    // Seed deadline: deep seeding only (>50 levels); shallow init seeding
    // keeps its old synchronous behaviour so a fresh world still boots
    // with liquidity.
    ['let u = o ? x(Number(a) || this.activeSpotLevels || 50, 1, r) : 4,',
     'let u = o ? x(Number(a) || this.activeSpotLevels || 50, 1, r) : 4, __seedDeadline = u > 50 && globalThis.__nymySeedDeadline ? globalThis.__nymySeedDeadline() : Infinity,',
     1, 'seed-spot-deadline'],
    ['let l = s ? x(Number(o) || this.activeFutLevels || 50, 1, r) : 5,',
     'let l = s ? x(Number(o) || this.activeFutLevels || 50, 1, r) : 5, __seedDeadline = l > 50 && globalThis.__nymySeedDeadline ? globalThis.__nymySeedDeadline() : Infinity,',
     1, 'seed-fut-deadline'],
    ['for (let F = y - W; F >= f && v.size < L; F -= W) {',
     'for (let F = y - W; F >= f && v.size < L && Date.now() <= __seedDeadline; F -= W) {', 1, 'seed-spot-bid-budget'],
    ['for (let F = y + O; F <= g && m.size < B; F += O) {',
     'for (let F = y + O; F <= g && m.size < B && Date.now() <= __seedDeadline; F += O) {', 1, 'seed-spot-ask-budget'],
    ['for (let H = C - O; H >= m && z.size < B; H -= O) {',
     'for (let H = C - O; H >= m && z.size < B && Date.now() <= __seedDeadline; H -= O) {', 1, 'seed-fut-bid-budget'],
    ['for (let H = v + k; H <= S && L.size < W; H += k) {',
     'for (let H = v + k; H <= S && L.size < W && Date.now() <= __seedDeadline; H += k) {', 1, 'seed-fut-ask-budget'],
    // agent attempt loops also respect the deadline (a failing level used
    // to try 24 agents, each with full-book scans)
    ['for (let X = 0; X < Math.min(E.length, 24); X++) {',
     'for (let X = 0; X < Math.min(E.length, 24) && Date.now() <= __seedDeadline; X++) {', 1, 'seed-spot-bid-attempts'],
    ['for (let J = 0; J < Math.min(D.length, 24); J++) {',
     'for (let J = 0; J < Math.min(D.length, 24) && Date.now() <= __seedDeadline; J++) {', 1, 'seed-spot-ask-attempts'],
    ['for (let le = 0; le < Math.min(N.length, 24); le++) {',
     'for (let le = 0; le < Math.min(N.length, 24) && Date.now() <= __seedDeadline; le++) {', 1, 'seed-fut-bid-attempts'],
    ['for (let le = 0; le < Math.min(Y.length, 24); le++) {',
     'for (let le = 0; le < Math.min(Y.length, 24) && Date.now() <= __seedDeadline; le++) {', 1, 'seed-fut-ask-attempts'],
    // ensure-depth is called on every 5Hz delta build; throttle deep checks
    ['ensureBookDepth(e, s, o = null) {\n        if (this.isProductMarketClosed(s)) return;\n        let a = this.spotBooks[this._bookKey(e, s)];\n        if (!a) return;',
     'ensureBookDepth(e, s, o = null) {\n        if (this.isProductMarketClosed(s)) return;\n        let a = this.spotBooks[this._bookKey(e, s)];\n        if (!a) return;\n        if ((Number(o) || this.activeSpotLevels || 50) > 50) { const __now = Date.now(); if (__now - (a._ensureAt || 0) < 900) return; a._ensureAt = __now; }',
     1, 'ensure-spot-throttle'],
    ['ensureFutBookDepth(e, s = null) {\n        if (this.isProductMarketClosed(e) || this.isFuturesOpenFrozen(e)) return;\n        let o = this.futBooks[e];\n        if (!o) return;',
     'ensureFutBookDepth(e, s = null) {\n        if (this.isProductMarketClosed(e) || this.isFuturesOpenFrozen(e)) return;\n        let o = this.futBooks[e];\n        if (!o) return;\n        if ((Number(s) || this.activeFutLevels || 50) > 50) { const __now = Date.now(); if (__now - (o._ensureAt || 0) < 900) return; o._ensureAt = __now; }',
     1, 'ensure-fut-throttle'],
    // owner index maintenance on insert
    ['s.splice(u, 0, e);', 's.splice(u, 0, e); this._indexOrder(e);', 1, 'owner-index-resting'],
    ['this.pendingMarketOrders.splice(a, 0, e);',
     'this.pendingMarketOrders.splice(a, 0, e); this._indexOrder(e);', 1, 'owner-index-pending'],
    // depth(): cumQty/orderCount are never read by the frontend; skip them
    ['d.qty += g.remaining, d.orderCount += 1, y += g.remaining, d.cumQty = y,',
     'd.qty += g.remaining,', 1, 'depth-skip-cumqty'],
    // book snapshot cache 150ms (broadcast builds it every delta per session)
    ['      getOrderBookSnapshot(e, s, o = 50, a = "PLAYER") {',
     '      getOrderBookSnapshot(e, s, o = 50, a = "PLAYER") { const __k = "S|" + e + "|" + s + "|" + o + "|" + a, __now = Date.now(), __c = this._snapCache?.get(__k); if (__c && __now - __c.at < 150) return __c.val; const __v = this._getOrderBookSnapshotInner(e, s, o, a); if (!this._snapCache) this._snapCache = new Map(); if (this._snapCache.size > 64) this._snapCache.clear(); this._snapCache.set(__k, { at: __now, val: __v }); return __v; }\n      _getOrderBookSnapshotInner(e, s, o = 50, a = "PLAYER") {',
     1, 'spot-snapshot-cache'],
    ['      getFuturesBookSnapshot(e, s = 50, o = "PLAYER") {',
     '      getFuturesBookSnapshot(e, s = 50, o = "PLAYER") { const __k = "F|" + e + "|" + s + "|" + o, __now = Date.now(), __c = this._snapCache?.get(__k); if (__c && __now - __c.at < 150) return __c.val; const __v = this._getFuturesBookSnapshotInner(e, s, o); if (!this._snapCache) this._snapCache = new Map(); if (this._snapCache.size > 64) this._snapCache.clear(); this._snapCache.set(__k, { at: __now, val: __v }); return __v; }\n      _getFuturesBookSnapshotInner(e, s = 50, o = "PLAYER") {',
     1, 'fut-snapshot-cache'],
    // market sub-phase timing (v7.4.0, visible in /api/turbo/status)
    ['_maintainRealSpotQuotes(e, s) {',
     '_maintainRealSpotQuotes(e, s) { const __pt = performance.now(); try { return this._maintainRealSpotQuotesInner(e, s); } finally { globalThis.__nymyPerfMark?.("maintainSpot", __pt); } }\n      _maintainRealSpotQuotesInner(e, s) {',
     1, 'perf-maintainSpot'],
    ['_maintainRealFutQuotes(e) {',
     '_maintainRealFutQuotes(e) { const __pt = performance.now(); try { return this._maintainRealFutQuotesInner(e); } finally { globalThis.__nymyPerfMark?.("maintainFut", __pt); } }\n      _maintainRealFutQuotesInner(e) {',
     1, 'perf-maintainFut'],
    ['_runAgentSpotRound(e, s, o = false) {',
     '_runAgentSpotRound(e, s, o = false) { const __pt = performance.now(); try { return this._runAgentSpotRoundInner(e, s, o); } finally { globalThis.__nymyPerfMark?.("agentSpot", __pt); } }\n      _runAgentSpotRoundInner(e, s, o = false) {',
     1, 'perf-agentSpot'],
    ['_runAgentFutRound(e, s = false) {',
     '_runAgentFutRound(e, s = false) { const __pt = performance.now(); try { return this._runAgentFutRoundInner(e, s); } finally { globalThis.__nymyPerfMark?.("agentFut", __pt); } }\n      _runAgentFutRoundInner(e, s = false) {',
     1, 'perf-agentFut'],
    ['_syncAllPricesToGame() {',
     '_syncAllPricesToGame() { const __now = Date.now(); if (__now - (this._syncPricesAt || 0) < 400) return; this._syncPricesAt = __now; const __pt = performance.now(); try { return this._syncAllPricesToGameInner(); } finally { globalThis.__nymyPerfMark?.("syncPrices", __pt); } }\n      _syncAllPricesToGameInner() {',
     1, 'perf-syncPrices'],
    ['_updateAllMarkPrices() {',
     '_updateAllMarkPrices() { const __pt = performance.now(); try { return this._updateAllMarkPricesInner(); } finally { globalThis.__nymyPerfMark?.("markPrices", __pt); } }\n      _updateAllMarkPricesInner() {',
     1, 'perf-markPrices'],
    ['_seedRealBookLiquidity(e, s, o = false, a = null) {',
     '_seedRealBookLiquidity(e, s, o = false, a = null) { const __pt = performance.now(); try { return this._seedRealBookLiquidityInner(e, s, o, a); } finally { globalThis.__nymyPerfMark?.("seedSpot", __pt); } }\n      _seedRealBookLiquidityInner(e, s, o = false, a = null) {',
     1, 'perf-seedSpot'],
    ['_seedRealFutLiquidity(e, s = false, o = null) {',
     '_seedRealFutLiquidity(e, s = false, o = null) { const __pt = performance.now(); try { return this._seedRealFutLiquidityInner(e, s, o); } finally { globalThis.__nymyPerfMark?.("seedFut", __pt); } }\n      _seedRealFutLiquidityInner(e, s = false, o = null) {',
     1, 'perf-seedFut'],
    ['runEveryTickDeliveryGuard(e = null) {',
     'runEveryTickDeliveryGuard(e = null) { if (!e && this.simTimeMs - (this._deliveryGuardAt || 0) < 400) return; this._deliveryGuardAt = this.simTimeMs; const __pt = performance.now(); try { return this.runEveryTickDeliveryGuardInner(e); } finally { globalThis.__nymyPerfMark?.("deliveryGuard", __pt); } }\n      runEveryTickDeliveryGuardInner(e = null) {',
     1, 'perf-deliveryGuard'],
    ['_runArbitrageur(e, s) {',
     '_runArbitrageur(e, s) { const __pt = performance.now(); try { return this._runArbitrageurInner(e, s); } finally { globalThis.__nymyPerfMark?.("arbitrageur", __pt); } }\n      _runArbitrageurInner(e, s) {',
     1, 'perf-arbitrageur'],
    ['buildSubscribedMarketData(t, n = false) {',
     'buildSubscribedMarketData(t, n = false) { const __pt = performance.now(); try { return this.buildSubscribedMarketDataInner(t, n); } finally { globalThis.__nymyPerfMark?.("subscribedData", __pt); } }\n      buildSubscribedMarketDataInner(t, n = false) {',
     1, 'perf-subscribedData'],

  ];
  let out = src;
  for (const [from, to, count, label] of patches) {
    const found = out.split(from).length - 1;
    if (found !== count) {
      console.error(`turbo patch ${label}: expected ${count} match(es), found ${found}; refusing to start`);
      process.exit(1);
    }
    out = out.split(from).join(to);
  }
  // Remove the original synchronous all-agent liquidation pass; the
  // batched queue version is injected via V720_METHODS above.
  const liqRe = /      _checkAgentLiquidationsAndBankruptcy\(\) \{\n        let e = false;[\s\S]*?\n      \}\n      _multiMarketSpotAnchor/;
  const liqMatches = out.match(new RegExp(liqRe, 'g')) || [];
  if (liqMatches.length !== 1) {
    console.error(`turbo patch liq-batch: expected 1 match, found ${liqMatches.length}; refusing to start`);
    process.exit(1);
  }
  out = out.replace(liqRe, '      _multiMarketSpotAnchor');
  // v7.4.0 book hot-path replacements: owner-indexed cancelByOwner (was a
  // full 2x500-level scan per owner, 24 owners per quote-maintain pass),
  // TTL-cached hasOpp1Orders (was a full scan per seed attempt) and
  // totalQty (was a full scan per book per tick in _syncAllPricesToGame).
  const bookReplacements = [
    [/      totalQty\(e\) \{[\s\S]*?\n      \}\n      countDistinctLevels/,
     `      totalQty(e) {
        const __now = Date.now();
        if (this._tqCache && __now - this._tqCache.at < 800 && this._tqCache[e] != null) return this._tqCache[e];
        let s = e === "buy" ? this.bids : this.asks, o = 0;
        for (let a = 0; a < s.length; a++) s[a].remaining > 0 && (o += s[a].remaining);
        if (!this._tqCache || __now - this._tqCache.at >= 800) this._tqCache = { at: __now };
        this._tqCache[e] = o;
        return o;
      }
      countDistinctLevels`, 'totalqty-cache'],
    [/      hasOpp1Orders\(e = null\) \{[\s\S]*?\n      \}\n      _hasMatchingPendingMarket/,
     `      hasOpp1Orders(e = null) {
        const __now = Date.now();
        if (this._pegCache && __now - this._pegCache.at < 150 && this._pegCache.key === e) return this._pegCache.val;
        let val = false;
        if (e !== "sell") for (let s = 0; s < this.bids.length; s++) if (this._isPeggedOrder(this.bids[s])) { val = true; break; }
        if (!val && e !== "buy") for (let s = 0; s < this.asks.length; s++) if (this._isPeggedOrder(this.asks[s])) { val = true; break; }
        this._pegCache = { at: __now, key: e, val };
        return val;
      }
      _hasMatchingPendingMarket`, 'peg-cache'],
    [/      cancelByOwner\(e, s = null, o = null, a = "CANCEL"\) \{[\s\S]*?\n      \}\n      restoreOrder/,
     `      _indexOrder(e) {
        if (!e || !e.ownerId) return;
        if (!this._ownerIdx) this._ownerIdx = new Map();
        let set = this._ownerIdx.get(e.ownerId);
        if (!set) { set = new Set(); this._ownerIdx.set(e.ownerId, set); }
        set.add(e);
        if (set.size > 160) for (const o of set) if (!o || o.remaining <= 0) set.delete(o);
        if (e.pegMode) this._pegCache = null;
      }
      cancelByOwner(e, s = null, o = null, a = "CANCEL") {
        const idx = this._ownerIdx?.get(e);
        if (!idx || !idx.size) {
          // Fallback: owner never indexed (should not happen; all inserts
          // go through _insertResting/_insertPendingMarket).
          let l = [];
          return (s === "buy" ? [this.bids, this.pendingMarketOrders] : s === "sell" ? [this.asks, this.pendingMarketOrders] : [this.bids, this.asks, this.pendingMarketOrders]).forEach((d) => {
            for (let y = d.length - 1; y >= 0; y--) {
              let f = d[y];
              if (!(s && d === this.pendingMarketOrders && f.side !== s) && f.ownerId === e && (!o || o(f))) {
                if (f.isLiquidation && (a === "USER" || a === "LIQ_CANCEL" || a === "QUOTE_REFRESH")) continue;
                d.splice(y, 1);
                let g = f.remaining;
                f.remaining = 0, f.status = "CANCELED", g > 0 && (typeof this.onOrderCanceled == "function" && this.onOrderCanceled(f, a, g), l.push(f));
              }
            }
          }), l;
        }
        const out = [];
        for (const f of [...idx]) {
          if (!f || f.remaining <= 0) { idx.delete(f); continue; }
          if (s && f.side !== s) continue;
          if (o && !o(f)) continue;
          if (f.isLiquidation && (a === "USER" || a === "LIQ_CANCEL" || a === "QUOTE_REFRESH")) continue;
          let removed = false;
          for (const arr of [this.bids, this.asks, this.pendingMarketOrders]) {
            const i = arr.indexOf(f);
            if (i >= 0) { arr.splice(i, 1); removed = true; break; }
          }
          idx.delete(f);
          if (!removed) continue;
          const g = f.remaining;
          f.remaining = 0; f.status = "CANCELED";
          if (g > 0) { if (typeof this.onOrderCanceled == "function") this.onOrderCanceled(f, a, g); out.push(f); }
        }
        return out;
      }
      restoreOrder`, 'cancel-by-owner-index']
  ];
  // v7.5.0 mark price: index (multi-market spot anchor) + basis EMA,
  // median with last, EMA-smoothed, per-update move capped at 1.5%.
  // A single extreme liquidation print no longer becomes the mark and
  // cascade-triggers the next liquidation (real perp-market practice).
  bookReplacements.push([
    /      _updateAllMarkPricesInner\(\) \{[\s\S]*?\n      \}\n      simulateSpotOrder/,
    `      _updateAllMarkPricesInner() {
        Object.keys(this.futBooks).forEach((e) => {
          let s = this.futBooks[e], o = this.futuresState[e];
          if (!s || !o) return;
          const last = s.lastTradePrice || o.price || 15;
          const index = this._multiMarketSpotAnchor(e);
          let target = last;
          if (index > 0) {
            const basis = Math.max(-0.08, Math.min(0.08, last / index - 1));
            o.basisEMA = (o.basisEMA || 0) * 0.9 + basis * 0.1;
            const fair = index * (1 + o.basisEMA);
            target = [last, fair, index].sort((a, b) => a - b)[1]; // median
            o.indexPrice = index; o.basis = last / index - 1;
          }
          const prev = o.markPrice || target;
          let move = (target - prev) * 0.35;
          const cap = prev * 0.015;
          if (Math.abs(move) > cap) {
            move = Math.sign(move) * cap;
            const st = globalThis.__nymy750Stats; if (st) st.markClamps = (st.markClamps || 0) + 1;
          }
          const mark = Math.max(0.05, prev + move);
          // volatility circuit breaker: last print >10% from mark pauses
          // liquidation matching for this symbol for 3s (trading continues)
          if (index > 0 && Math.abs(last / mark - 1) > 0.18 && Math.abs(last / index - 1) > 0.18 && !(o.circuitUntil && Date.now() < o.circuitUntil)) {
            o.circuitUntil = Date.now() + 3000;
            const st = globalThis.__nymy750Stats; if (st) st.circuitBreaks = (st.circuitBreaks || 0) + 1;
          }
          o.price = last; o.markPrice = mark;
          s.updateMarkPrice(mark, index || null);
        });
      }
      simulateSpotOrder`, 'mark-price-index-ema']);
  for (const [re, replacement, label] of bookReplacements) {
    const matches = out.match(new RegExp(re, 'g')) || [];
    if (matches.length !== 1) {
      console.error(`turbo patch ${label}: expected 1 match, found ${matches.length}; refusing to start`);
      process.exit(1);
    }
    out = out.replace(re, replacement);
  }
  console.log('NYMY_TURBO=1: 200ms loop / 5Hz ticker / basis-arb + nolev-MM + batched liquidation + perf (v7.5.2) + watchdog keepalive');
  return out;
}

// ---------- Load the deployed Worker bundle with shims injected ----------
const workerSrc = fs.readFileSync(path.join(ROOT, 'dist-worker', 'worker.js'), 'utf8');
const patched = applyBundlePatches(workerSrc)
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
// Traffic saver (v7.1.1): same push frequency, far fewer bytes.
//  - permessage-deflate with context takeover when the browser offers it
//    (transparent: browser inflates, frontend unchanged). If the tunnel
//    strips the offer we simply send plain frames; payload slimming below
//    still applies.
//  - Klines: frontend merges bars by ts/day, so after the first full send
//    per subscription we only ship new/changed bars (a mature 500-bar
//    window was re-sent whole at 5Hz = the hundreds of KB/s).
//  - Order book levels drop cumQty/orderCount (frontend never reads them)
//    and ownerQty when 0; trades keep only fields the UI renders.
//  - ecoSummary / unchanged patch slices / unchanged futures quotes are
//    not re-sent (frontend keeps prior state for absent fields).
//  - Long floats rounded to 6dp (display needs 2dp); telemetry trimmed.
const wsTraffic = { connections: 0, activeConnections: 0, messages: 0, rawBytes: 0, wireBytes: 0, compressed: 0 };
globalThis.__nymyWsTraffic = wsTraffic;

function roundFloats(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : Math.round(v * 1e6) / 1e6;
  if (Array.isArray(v)) return v.map(roundFloats);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = roundFloats(x); return o; }
  return v;
}
// Deep-book delta (v7.4.0): a 500-level book re-sent whole at 5Hz is
// ~11KB raw per delta plus a 1000-row frontend rebuild. After the first
// full send per subscription we ship only changed levels ([price,qty,
// ownerQty?]) and removed prices (rb/ra); the frontend merges them into
// its stored 500-level book (bookFull=false). Shallow books (<=60 levels
// a side) keep the old full send.
function diffBookLevels(prev, levels) {
  const changed = [], seen = new Set();
  for (const l of levels) {
    seen.add(l[0]);
    const p = prev.get(l[0]);
    if (!p || p[0] !== l[1] || (p[1] || 0) !== (l[2] || 0)) changed.push(l);
    prev.set(l[0], [l[1], l[2] || 0]);
  }
  const removed = [];
  for (const price of prev.keys()) if (!seen.has(price)) { removed.push(price); prev.delete(price); }
  return { changed, removed };
}
function slimBook(book, state) {
  if (book && state && Array.isArray(book.bids) && Array.isArray(book.asks)
      && (book.bids.length > 60 || book.asks.length > 60)) {
    const lvl = (l) => l.ownerQty ? [l.price, l.qty, l.ownerQty] : [l.price, l.qty];
    const bids = book.bids.map(lvl), asks = book.asks.map(lvl);
    if (!state.prev || Date.now() - (state.lastFullAt || 0) > 60000) {
      state.lastFullAt = Date.now();
      state.prev = { bids: new Map(bids.map(l => [l[0], [l[1], l[2] || 0]])), asks: new Map(asks.map(l => [l[0], [l[1], l[2] || 0]])) };
      book.b = bids; book.a = asks; book.bookFull = true;
    } else {
      const db = diffBookLevels(state.prev.bids, bids);
      const da = diffBookLevels(state.prev.asks, asks);
      book.b = db.changed; book.a = da.changed;
      if (db.removed.length) book.rb = db.removed;
      if (da.removed.length) book.ra = da.removed;
      book.bookFull = false;
    }
    delete book.bids; delete book.asks;
    if (Array.isArray(book.trades)) {
      book.t = book.trades.map(t => [t.side === 'sell' ? 1 : 0, t.price, t.qty, t.makerName, t.takerName, t.makerRole, t.takerRole]);
      delete book.trades;
    }
    delete book.bidQty; delete book.askQty;
    return book;
  }
  if (state) state.prev = null; // shallow again: next deep send is full
  if (!book || typeof book !== 'object') return book;
  // Array-encoded levels/trades; the frontend expands b/a/t back to
  // bids/asks/trades in _handleMessage (dist bundle patched in v7.1.1).
  const lvl = (l) => l.ownerQty ? [l.price, l.qty, l.ownerQty] : [l.price, l.qty];
  if (Array.isArray(book.bids)) { book.b = book.bids.map(lvl); delete book.bids; }
  if (Array.isArray(book.asks)) { book.a = book.asks.map(lvl); delete book.asks; }
  if (Array.isArray(book.trades)) {
    book.t = book.trades.map(t => [t.side === 'sell' ? 1 : 0, t.price, t.qty, t.makerName, t.takerName, t.makerRole, t.takerRole]);
    delete book.trades;
  }
  delete book.bidQty; delete book.askQty;
  return book;
}
class TrafficSaver {
  constructor() {
    this.lastEco = null;
    this.lastPatch = new Map();
    this.lastQuotes = new Map();
    this.lastMarketPrices = new Map();
    this.klines = { spot: null, fut: null }; // Map key->json, null = need full
    this.books = { spot: { prev: null }, fut: { prev: null } };
    this.subKey = null;
  }
  onSubscribe(sub) {
    const key = JSON.stringify([sub?.activeTab, sub?.spotMarketId, sub?.spotProductId, sub?.spotKlineInterval, sub?.futProductId, sub?.futKlineInterval, sub?.spotLevels, sub?.futLevels]);
    if (key !== this.subKey) { this.subKey = key; this.klines = { spot: null, fut: null }; this.books = { spot: { prev: null }, fut: { prev: null } }; }
  }
  diffKlines(kind, bars) {
    if (!Array.isArray(bars)) return bars;
    const keyOf = (b) => b?.ts != null ? 'T' + b.ts : 'D' + b?.day;
    if (!this.klines[kind]) {
      this.klines[kind] = new Map(bars.map(b => [keyOf(b), JSON.stringify(b)]));
      return bars; // first send for this subscription: full window
    }
    const prev = this.klines[kind];
    const changed = [];
    for (const b of bars) {
      const j = JSON.stringify(b);
      if (prev.get(keyOf(b)) !== j) { changed.push(b); prev.set(keyOf(b), j); }
    }
    if (prev.size > 1200) { // prune bars that fell out of the window
      const keep = new Set(bars.map(keyOf));
      for (const k of prev.keys()) if (!keep.has(k)) prev.delete(k);
    }
    return changed;
  }
  transform(str) {
    let msg;
    try { msg = JSON.parse(str); } catch { return str; }
    if (msg.type !== 'delta' && msg.type !== 'snapshot') return str;
    const sub = msg.subscribed;
    if (sub) {
      if (sub.spotBook) slimBook(sub.spotBook, this.books.spot);
      if (sub.futBook) slimBook(sub.futBook, this.books.fut);
      if (sub.spotKlines) { sub.spotKlines = this.diffKlines('spot', sub.spotKlines); sub.spotKlinesFull = false; }
      if (sub.futKlines) { sub.futKlines = this.diffKlines('fut', sub.futKlines); sub.futKlinesFull = false; }
    }
    if (msg.type === 'delta') {
      if (msg.ecoSummary) {
        const j = JSON.stringify(msg.ecoSummary);
        if (j === this.lastEco) delete msg.ecoSummary; else this.lastEco = j;
      }
      if (msg.ticker) {
        // spotBest duplicates spotArb; futMark/Index/Basis/Oi unused by UI
        delete msg.ticker.spotBest; delete msg.ticker.futMark;
        delete msg.ticker.futIndex; delete msg.ticker.futBasis; delete msg.ticker.futOi;
      }
      if (msg.patches) {
        for (const [k, v] of Object.entries(msg.patches)) {
          if (k === 'futures' && v && typeof v === 'object') {
            if (v.quotes) {
              const changed = {};
              for (const [pid, q] of Object.entries(v.quotes)) {
                const j = JSON.stringify(q);
                if (this.lastQuotes.get(pid) !== j) { changed[pid] = q; this.lastQuotes.set(pid, j); }
              }
              v.quotes = changed;
            }
            continue;
          }
          if (k === 'marketPrices' && v && typeof v === 'object') {
            const changed = {};
            for (const [mid, prices] of Object.entries(v)) {
              const c2 = {};
              for (const [pid, px] of Object.entries(prices || {})) {
                const key = mid + '|' + pid;
                if (this.lastMarketPrices.get(key) !== px) { c2[pid] = px; this.lastMarketPrices.set(key, px); }
              }
              if (Object.keys(c2).length) changed[mid] = c2;
            }
            if (Object.keys(changed).length) msg.patches[k] = changed; else delete msg.patches[k];
            continue;
          }
          const j = JSON.stringify(v);
          if (this.lastPatch.get(k) === j) delete msg.patches[k];
          else this.lastPatch.set(k, j);
        }
        if (msg.patches.time) delete msg.patches.time.lastRealTimestamp;
      }
      if (msg.telemetry) msg.telemetry = { onlinePlayers: msg.telemetry.onlinePlayers, totalPlayers: msg.telemetry.totalPlayers };
    }
    return JSON.stringify(msg); // v7.3.0: no recursive float-round rebuild per delta (GC churn); deflate handles digits
  }
}

function wsFrame(payload, rsv1) {
  let header;
  const b0 = rsv1 ? 0xc1 : 0x81;
  if (payload.length < 126) header = Buffer.from([b0, payload.length]);
  else if (payload.length < 65536) { header = Buffer.alloc(4); header[0] = b0; header[1] = 126; header.writeUInt16BE(payload.length, 2); }
  else { header = Buffer.alloc(10); header[0] = b0; header[1] = 127; header.writeBigUInt64BE(BigInt(payload.length), 2); }
  return Buffer.concat([header, payload]);
}
// One persistent raw-deflate stream per connection (context takeover):
// repetitive JSON keys/values across 5Hz deltas compress far better.
class WsCompressor {
  constructor() {
    this.deflate = zlib.createDeflateRaw({ level: 6 });
    this.chunks = [];
    this.deflate.on('data', c => this.chunks.push(c));
    this.queue = Promise.resolve();
  }
  compress(buf) {
    const run = () => new Promise((resolve) => {
      this.chunks = [];
      this.deflate.write(buf, () => {
        this.deflate.flush(zlib.constants.Z_SYNC_FLUSH, () => {
          let out = Buffer.concat(this.chunks);
          if (out.length >= 4 && out.subarray(out.length - 4).equals(Buffer.from([0, 0, 0xff, 0xff]))) out = out.subarray(0, out.length - 4);
          resolve(out);
        });
      });
    });
    this.queue = this.queue.then(run, run);
    return this.queue;
  }
  close() { try { this.deflate.destroy(); } catch {} }
}
class WsInflator {
  constructor() {
    this.inflate = zlib.createInflateRaw();
    this.chunks = [];
    this.inflate.on('data', c => this.chunks.push(c));
    this.queue = Promise.resolve();
  }
  inflateMsg(buf) {
    const run = () => new Promise((resolve) => {
      this.chunks = [];
      const data = Buffer.concat([buf, Buffer.from([0, 0, 0xff, 0xff])]);
      this.inflate.write(data, () => {
        this.inflate.flush(zlib.constants.Z_SYNC_FLUSH, () => resolve(Buffer.concat(this.chunks)));
      });
    });
    this.queue = this.queue.then(run, run);
    return this.queue;
  }
  close() { try { this.inflate.destroy(); } catch {} }
}
function parseWsFrames(buf, onMsg) {
  let off = 0;
  while (off + 2 <= buf.length) {
    const rsv1 = (buf[off] & 0x40) !== 0;
    const opcode = buf[off] & 0x0f;
    const masked = (buf[off + 1] & 0x80) !== 0;
    let len = buf[off + 1] & 0x7f, head = 2;
    if (len === 126) { if (off + 4 > buf.length) break; len = buf.readUInt16BE(off + 2); head = 4; }
    else if (len === 127) { if (off + 10 > buf.length) break; len = Number(buf.readBigUInt64BE(off + 2)); head = 10; }
    const maskLen = masked ? 4 : 0;
    if (off + head + maskLen + len > buf.length) break;
    const payload = Buffer.from(buf.subarray(off + head + maskLen, off + head + maskLen + len));
    if (masked) { const mask = buf.subarray(off + head, off + head + 4); for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]; }
    if (opcode === 0x01 || opcode === 0x02) onMsg(payload, rsv1);
    else if (opcode === 0x09) onMsg(Buffer.from('ping'), false); // protocol ping -> worker auto-response path
    else if (opcode === 0x08) onMsg(null, false);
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
    if (req.url === '/api/turbo/status') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, turbo: TURBO, server: { version: SERVER_VERSION, pid: process.pid, uptimeSec: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000), cpuPercent: cpuPercent(), loadavg: os.loadavg().map(x => +x.toFixed(2)) }, arb: globalThis.__nymyArbStats, seed: globalThis.__nymySeedStats, v720: globalThis.__nymy720Stats || null, liq750: globalThis.__nymy750Stats || null, delivery751: globalThis.__nymy751Stats || null, ws: wsTraffic, perf: perfSummary() }));
      return;
    }
    const request = new Request(url, { method: req.method, headers, body });
    const response = await workerModule.default.fetch(request, env, { waitUntil(p) { Promise.resolve(p).catch(() => {}); } });
    const outHeaders = {};
    response.headers.forEach((v, k) => { outHeaders[k] = v; });
    // getSetCookie preserves multiple Set-Cookie headers
    const cookies = response.headers.getSetCookie?.() || [];
    if (cookies.length) outHeaders['set-cookie'] = cookies;
    let payload = response.body ? Buffer.from(await response.arrayBuffer()) : null;
    const ctype = outHeaders['content-type'] || '';
    if (payload && payload.length > 1024 && /text|javascript|json|svg/.test(ctype)
        && /gzip/.test(req.headers['accept-encoding'] || '')) {
      payload = zlib.gzipSync(payload, { level: 6 });
      outHeaders['content-encoding'] = 'gzip';
      delete outHeaders['content-length'];
    }
    res.writeHead(response.status, outHeaders);
    res.end(payload || undefined);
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
    const useDeflate = /permessage-deflate/.test(req.headers['sec-websocket-extensions'] || '');
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n${useDeflate ? 'Sec-WebSocket-Extensions: permessage-deflate\r\n' : ''}\r\n`);
    wsTraffic.connections += 1;
    wsTraffic.activeConnections += 1;
    let wsCounted = true;
    const wsDec = () => { if (wsCounted) { wsCounted = false; wsTraffic.activeConnections = Math.max(0, wsTraffic.activeConnections - 1); } };
    socket.on('close', wsDec); socket.on('error', wsDec);
    const saver = new TrafficSaver();
    const compressor = useDeflate ? new WsCompressor() : null;
    const inflator = useDeflate ? new WsInflator() : null;
    let sendQueue = Promise.resolve();
    clientWs.onmessage = (data) => {
      const raw = typeof data === 'string' ? data : Buffer.from(data).toString('utf8');
      const slim = saver.transform(raw);
      wsTraffic.messages += 1; wsTraffic.rawBytes += Buffer.byteLength(raw);
      sendQueue = sendQueue.then(async () => {
        if (socket.destroyed) return;
        const payload = Buffer.from(slim, 'utf8');
        if (compressor && payload.length > 256) {
          const out = await compressor.compress(payload);
          if (out.length < payload.length) {
            const frame = wsFrame(out, true);
            wsTraffic.wireBytes += frame.length; wsTraffic.compressed += 1;
            socket.write(frame); return;
          }
        }
        const frame = wsFrame(payload, false);
        wsTraffic.wireBytes += frame.length;
        socket.write(frame);
      }).catch(() => {});
    };
    clientWs.onclose = () => { compressor?.close(); inflator?.close(); try { socket.end(); } catch {} };
    let leftover = Buffer.alloc(0);
    socket.on('data', chunk => {
      leftover = parseWsFrames(Buffer.concat([leftover, chunk]), async (payload, rsv1) => {
        if (payload === null) { clientWs.close(); socket.end(); return; }
        let text;
        if (rsv1 && inflator) text = (await inflator.inflateMsg(payload)).toString('utf8');
        else text = payload.toString('utf8');
        try {
          const parsed = JSON.parse(text);
          if (parsed && parsed.type === 'subscribe') saver.onSubscribe(parsed.sub);
        } catch {}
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
