import { DurableObject } from 'cloudflare:workers';
import {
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
} from '../shared/auth-utils.js';
import { ADMIN_PASSWORD } from '../shared/config.js';
import { AuthoritativeGameCore } from '../shared/game-core.js';
import type { ClientMessage, ServerMessage, SubscriptionState } from '../shared/protocol.js';
import {
  SESSION_TOUCH_INTERVAL_MS,
  diffEntries,
  shouldCheckpoint,
  shouldRunAuthCleanup
} from './persist-policy.js';

export const SERVER_RESET_EPOCH = 2;

export interface Env {
  FARM_DO: DurableObjectNamespace<FarmRoomDO>;
  ASSETS: Fetcher;
  APP_ENV?: string;
}

const DEFAULT_SUB: SubscriptionState = {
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

interface SessionAttachment {
  sessionId: string;
  sub: SubscriptionState;
  lastPushedAt: number;
}

export class FarmRoomDO extends DurableObject<Env> {
  private core: AuthoritativeGameCore | null = null;
  private sessions = new Map<WebSocket, SessionAttachment>();
  private loopTimer: ReturnType<typeof setInterval> | null = null;
  private lastPersistAt = 0;
  // Serialized farm_kv values as last written to / read from SQLite, used to
  // skip rewriting keys whose content has not changed (free-tier quota).
  private lastPersistedValues = new Map<string, string>();
  private lastAuthCleanupAt = 0;
  private lastTickerAt = 0;
  private lastTimePushAt = 0;
  private farmId = 'default';

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS farm_kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_users (
          username_lower TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          salt TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          iterations INTEGER NOT NULL,
          farm_id TEXT NOT NULL,
          created_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_sessions (
          token_hash TEXT PRIMARY KEY,
          username_lower TEXT NOT NULL,
          remember INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          last_seen_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        -- Lets the hourly expired-session cleanup seek instead of scanning
        -- the whole table (rows-read quota). One-time build cost is one
        -- index row per existing session; session inserts stay rare.
        CREATE INDEX IF NOT EXISTS auth_sessions_expires_idx
          ON auth_sessions (expires_at);
      `);
      // Restore hibernated WebSockets seamlessly
      for (const ws of this.ctx.getWebSockets()) {
        const att = ws.deserializeAttachment() as SessionAttachment | null;
        if (att?.sessionId) {
          this.sessions.set(ws, { ...att, sub: { ...DEFAULT_SUB, ...(att.sub || {}) } });
        }
      }
    });
    // Zero-wake-up keepalive pong
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private _ensureCore(): AuthoritativeGameCore {
    if (this.core) return this.core;
    const loaded = this._loadStateFromSql();
    this.core = new AuthoritativeGameCore(loaded?.state || null, { agentsState: loaded?.agentsState || null });
    const offlineDays = this.core.checkOfflineProgress(Date.now());
    if (offlineDays > 0 || !loaded) this._persistState(true);
    return this.core;
  }

  private _loadStateFromSql(): { state: Record<string, any>; agentsState: any[] | null } | null {
    const rows = this.ctx.storage.sql
      .exec<{ k: string; v: string }>('SELECT k, v FROM farm_kv')
      .toArray();
    if (!rows.length) return null;
    const map = new Map(rows.map(r => [r.k, r.v]));
    // What is in SQLite right now counts as already persisted: the first
    // checkpoint after load only rewrites keys that changed since load,
    // and the periodic interval counts from load time.
    this.lastPersistedValues = new Map(map);
    this.lastPersistAt = Date.now();
    const metaRaw = map.get('meta');
    if (!metaRaw) return null;
    try {
      const state = JSON.parse(metaRaw);
      if (Number(state.resetEpoch || 1) < SERVER_RESET_EPOCH) {
        this.ctx.storage.sql.exec('DELETE FROM farm_kv');
        this.lastPersistedValues.clear();
        return null;
      }
      const plotsRaw = map.get('plots');
      if (plotsRaw) state.plots = JSON.parse(plotsRaw);
      const marketsRaw = map.get('markets');
      if (marketsRaw) state.markets = JSON.parse(marketsRaw);
      const futuresRaw = map.get('futures');
      if (futuresRaw) state.futures = JSON.parse(futuresRaw);
      const logsRaw = map.get('logs');
      if (logsRaw) {
        const ln = JSON.parse(logsRaw);
        state.logs = ln.logs || [];
        state.news = ln.news || [];
      }
      let agentsState: any[] | null = null;
      const agentsRaw = map.get('agents');
      if (agentsRaw) {
        try { agentsState = JSON.parse(agentsRaw); } catch {}
      }
      return { state, agentsState };
    } catch (e) {
      console.error(JSON.stringify({ event: 'sql_load_error', farmId: this.farmId, error: String(e) }));
      return null;
    }
  }

  private _persistState(force = false): void {
    if (!this.core) return;
    const now = Date.now();
    // Periodic checkpoints are throttled to PERSIST_INTERVAL_MS; forced
    // checkpoints (disconnect / alarm / full reset) always run but still
    // skip unchanged keys below.
    if (!shouldCheckpoint(now, this.lastPersistAt, this.core.storageDirty, force)) return;
    const s = this.core.state;
    const meta = {
      resetEpoch: SERVER_RESET_EPOCH,
      time: s.time,
      cash: s.cash,
      playerCanPlant: s.playerCanPlant !== false,
      simConfig: s.simConfig,
      weather: s.weather,
      weatherForecast: s.weatherForecast,
      warehouse: s.warehouse,
      spotLimitOrders: s.spotLimitOrders,
      spotStopOrders: s.spotStopOrders,
      spotFills: s.spotFills,
      orders: s.orders,
      workshop: s.workshop,
      upgrades: s.upgrades,
      workerUpgrades: s.workerUpgrades,
      finance: s.finance,
      marketFactors: s.marketFactors,
      progression: s.progression
    };
    const entries: Array<readonly [string, string]> = [
      ['meta', JSON.stringify(meta)],
      ['plots', JSON.stringify(s.plots)],
      ['markets', JSON.stringify(s.markets)],
      ['futures', JSON.stringify(s.futures)],
      ['logs', JSON.stringify({ logs: s.logs, news: s.news })]
    ];
    const agentsState = this.core.multiAgentMarket?.exportAgentsState?.();
    if (Array.isArray(agentsState) && agentsState.length > 0) {
      entries.push(['agents', JSON.stringify(agentsState)]);
    }
    // Only write keys whose serialized content actually changed since the
    // last write/load. Unchanged keys are already correct in SQLite, so
    // skipping them loses nothing and saves rows-written quota.
    const changed = diffEntries(entries, this.lastPersistedValues);
    if (changed.length > 0) {
      // One synchronous multi-row statement: atomic, no await interleaving.
      const placeholders = changed.map(() => '(?, ?, ?)').join(', ');
      const params: Array<string | number> = [];
      for (const [key, value] of changed) params.push(key, value, now);
      this.ctx.storage.sql.exec(
        `INSERT OR REPLACE INTO farm_kv (k, v, updated_at) VALUES ${placeholders}`,
        ...params
      );
      for (const [key, value] of changed) this.lastPersistedValues.set(key, value);
    }
    this.core.storageDirty = false;
    this.core.heavyDirty = false;
    this.lastPersistAt = now;
  }

  /**
   * After a player action: do NOT force a full checkpoint per action
   * (that was 6 rows written per click). Mark dirty and let the periodic
   * checkpoint coalesce bursts; disconnect/alarm still force a write.
   * Exception: full reset / save import must land immediately, otherwise
   * a crash would resurrect the pre-reset save.
   */
  private _checkpointAfterAction(res: { ok: boolean; data?: any }): void {
    if (res.data?.fullReset) {
      this._persistState(true);
      return;
    }
    if (res.ok && this.core) this.core.storageDirty = true;
    this._persistState(false);
  }

  private _ensureLoop(): void {
    if (this.sessions.size === 0) {
      if (this.loopTimer) {
        clearInterval(this.loopTimer);
        this.loopTimer = null;
      }
      return;
    }
    if (this.loopTimer) return;
    // Server ticks internally at 1s, while delta push respects strict low-frequency throttling!
    this.loopTimer = setInterval(() => {
      try {
        this._onCoalescedTick();
      } catch (e) {
        console.error(JSON.stringify({ event: 'tick_error', farmId: this.farmId, error: String(e) }));
      }
    }, 1000);
  }

  private _onCoalescedTick(): void {
    if (this.sessions.size === 0) {
      this._ensureLoop();
      return;
    }
    const core = this._ensureCore();
    const now = Date.now();
    // Sync active subscribed symbol into core so multi-agent CLOB prioritizes active book
    for (const att of this.sessions.values()) {
      if (att.sub.terminalOpen) {
        core.currentSpotMarketId = (att.sub.spotMarketId as any) || 'local';
        core.currentSpotProductId = att.sub.spotProductId || 'wheat';
        core.currentFutureProductId = att.sub.futProductId || 'wheat';
        break;
      }
    }

    core.tick(1.0, now);

    // Periodic SQLite checkpoint (throttled inside _persistState). Checked
    // every tick, independent of whether a delta flush is due, so a dirty
    // state is never held longer than PERSIST_INTERVAL_MS while online.
    this._persistState(false);

    // Determine whether to flush deltas:
    // - If terminal open: push subscribed orderbook delta at ~1.2s cadence
    // - If walking in 3D farm: suppress high-frequency market ticks! Push only real plot/worker/notice changes or 2.5s clock sync!
    const anyTerminal = [...this.sessions.values()].some(a => a.sub.terminalOpen);
    const hasImmediate =
      core.dirtyPlots.size > 0 ||
      core.dirtyWorkers.size > 0 ||
      core.pendingNotices.length > 0 ||
      core.dirtySlices.has('cash') ||
      core.dirtySlices.has('warehouse') ||
      core.dirtySlices.has('upgrades') ||
      core.dirtySlices.has('orders') ||
      core.dirtySlices.has('workshop') ||
      core.dirtySlices.has('futures') ||
      core.dirtySlices.has('spotOrders');

    const timeDue = now - this.lastTimePushAt >= 2500;
    const marketTickerDue = anyTerminal ? now - this.lastTickerAt >= 1100 : now - this.lastTickerAt >= 8000;

    if (!hasImmediate && !timeDue && !marketTickerDue) {
      return;
    }
    if (timeDue) this.lastTimePushAt = now;
    if (marketTickerDue) this.lastTickerAt = now;

    // Broadcast personalized interest-filtered deltas to each connected session
    this._broadcastFilteredDeltas(now, marketTickerDue);
  }

  private _broadcastFilteredDeltas(now: number, forceTicker: boolean): void {
    const core = this._ensureCore();
    const list = [...this.sessions.entries()];
    if (!list.length) return;

    // Harvest shared patches once using the primary session's subscription, then customize market slices per session
    const primarySub = list[0][1].sub;
    const baseDelta = core.harvestDelta(primarySub, now, forceTicker);
    if (!baseDelta) return;

    const jsonPrimary = JSON.stringify(baseDelta);
    for (const [ws, att] of list) {
      try {
        if (att.sub === primarySub) {
          ws.send(jsonPrimary);
        } else {
          const msg: ServerMessage = {
            ...baseDelta,
            subscribed: att.sub.terminalOpen ? core.buildSubscribedMarketData(att.sub) : undefined,
            ticker: (att.sub.terminalOpen || forceTicker) ? core.buildCompactTicker(att.sub) : undefined
          };
          ws.send(JSON.stringify(msg));
        }
        att.lastPushedAt = now;
      } catch {
        this.sessions.delete(ws);
      }
    }
  }

  private _sendSnapshot(ws: WebSocket, sub: SubscriptionState): void {
    const core = this._ensureCore();
    const now = Date.now();
    const eco = core.getEcoSummary();
    const msg: ServerMessage = {
      type: 'snapshot',
      rev: core.rev,
      state: core.buildClientSnapshotState(),
      workers: core.workers,
      ecoSummary: eco,
      subscribed: sub.terminalOpen ? core.buildSubscribedMarketData(sub, true) : undefined,
      telemetry: {
        rev: core.rev,
        serverTimeMs: now,
        savedEstPct: 0,
        deltaBytes: 0,
        fullBytesEst: 240_000,
        ecoActiveCount: eco.active,
        lastIntervalMs: 0
      }
    };
    ws.send(JSON.stringify(msg));
  }

  private _authJson(data: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
    const headers = new Headers({
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    });
    if (extraHeaders) {
      for (const [k, v] of Object.entries(extraHeaders)) headers.set(k, v);
    }
    return new Response(JSON.stringify(data), { status, headers });
  }

  private async _handleAuthRequest(request: Request, url: URL): Promise<Response> {
    const now = Date.now();
    const isSecure = request.headers.get('x-forwarded-proto') === 'https' || url.protocol === 'https:';
    // Expired-session cleanup is throttled: running this DELETE scan on
    // every auth request burns rows-read quota. Expired sessions are still
    // rejected at lookup time below, so delaying physical deletion by up
    // to AUTH_CLEANUP_INTERVAL_MS changes no auth behavior.
    if (shouldRunAuthCleanup(now, this.lastAuthCleanupAt)) {
      this.lastAuthCleanupAt = now;
      this.ctx.storage.sql.exec('DELETE FROM auth_sessions WHERE expires_at <= ?', now);
    }

    if (url.pathname === '/api/auth/register' && request.method === 'POST') {
      let body: Record<string, unknown> = {};
      try { body = (await request.json()) as Record<string, unknown>; } catch {}
      const uRes = normalizeUsername(body.username);
      if (!uRes.ok) return this._authJson({ ok: false, error: uRes.error }, 400);
      const pRes = validatePassword(body.password);
      if (!pRes.ok) return this._authJson({ ok: false, error: pRes.error }, 400);

      const exists = this.ctx.storage.sql
        .exec<{ username_lower: string }>('SELECT username_lower FROM auth_users WHERE username_lower = ?', uRes.usernameLower)
        .toArray();
      if (exists.length > 0) {
        return this._authJson({ ok: false, error: '该用户名已被注册，请直接登录' }, 409);
      }

      const salt = generateRandomHex(16);
      const passwordHash = await hashPassword(pRes.password, salt, PBKDF2_ITERATIONS);
      const farmId = await deriveUserFarmId(uRes.usernameLower);
      const remember = body.remember !== false;
      const ttlMs = resolveSessionTtlMs(remember);
      const expiresAt = now + ttlMs;

      this.ctx.storage.sql.exec(
        'INSERT INTO auth_users (username_lower, username, salt, password_hash, iterations, farm_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        uRes.usernameLower,
        uRes.username,
        salt,
        passwordHash,
        PBKDF2_ITERATIONS,
        farmId,
        now
      );
      const token = generateRandomHex(32);
      const tokenHash = await sha256Hex(token);
      this.ctx.storage.sql.exec(
        'INSERT INTO auth_sessions (token_hash, username_lower, remember, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
        tokenHash,
        uRes.usernameLower,
        remember ? 1 : 0,
        now,
        now,
        expiresAt
      );
      return this._authJson(
        { ok: true, user: { username: uRes.username, farmId, createdAt: now }, token, expiresAt, remember },
        200,
        { 'Set-Cookie': buildSessionCookie(token, ttlMs / 1000, isSecure) }
      );
    }

    if (url.pathname === '/api/auth/login' && request.method === 'POST') {
      let body: Record<string, unknown> = {};
      try { body = (await request.json()) as Record<string, unknown>; } catch {}
      const uRes = normalizeUsername(body.username);
      if (!uRes.ok) return this._authJson({ ok: false, error: uRes.error }, 400);
      const pRes = validatePassword(body.password);
      if (!pRes.ok) return this._authJson({ ok: false, error: pRes.error }, 400);

      const rows = this.ctx.storage.sql
        .exec<{
          username_lower: string;
          username: string;
          salt: string;
          password_hash: string;
          iterations: number;
          farm_id: string;
          created_at: number;
        }>(
          'SELECT username_lower, username, salt, password_hash, iterations, farm_id, created_at FROM auth_users WHERE username_lower = ?',
          uRes.usernameLower
        )
        .toArray();
      if (!rows.length) {
        return this._authJson({ ok: false, error: '用户名或密码错误' }, 401);
      }
      const user = rows[0];
      const valid = await verifyPassword(pRes.password, user.salt, user.password_hash, user.iterations || PBKDF2_ITERATIONS);
      if (!valid) {
        return this._authJson({ ok: false, error: '用户名或密码错误' }, 401);
      }
      const remember = body.remember !== false;
      const ttlMs = resolveSessionTtlMs(remember);
      const expiresAt = now + ttlMs;
      const token = generateRandomHex(32);
      const tokenHash = await sha256Hex(token);
      this.ctx.storage.sql.exec(
        'INSERT INTO auth_sessions (token_hash, username_lower, remember, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)',
        tokenHash,
        user.username_lower,
        remember ? 1 : 0,
        now,
        now,
        expiresAt
      );
      return this._authJson(
        { ok: true, user: { username: user.username, farmId: user.farm_id, createdAt: user.created_at }, token, expiresAt, remember },
        200,
        { 'Set-Cookie': buildSessionCookie(token, ttlMs / 1000, isSecure) }
      );
    }

    if (url.pathname === '/api/auth/me' && request.method === 'GET') {
      const token = extractSessionToken(
        request.headers.get('Authorization'),
        request.headers.get('Cookie'),
        url.searchParams.get('token')
      );
      if (!token) return this._authJson({ ok: true, authenticated: false });
      const tokenHash = await sha256Hex(token);
      const rows = this.ctx.storage.sql
        .exec<{
          remember: number;
          last_seen_at: number;
          expires_at: number;
          username: string;
          farm_id: string;
          created_at: number;
        }>(
          `SELECT s.remember, s.last_seen_at, s.expires_at, u.username, u.farm_id, u.created_at
           FROM auth_sessions s
           JOIN auth_users u ON u.username_lower = s.username_lower
           WHERE s.token_hash = ?`,
          tokenHash
        )
        .toArray();
      if (!rows.length || rows[0].expires_at <= now) {
        this.ctx.storage.sql.exec('DELETE FROM auth_sessions WHERE token_hash = ?', tokenHash);
        return this._authJson(
          { ok: true, authenticated: false },
          200,
          { 'Set-Cookie': buildSessionCookie('', 0, isSecure) }
        );
      }
      const row = rows[0];
      const remember = row.remember === 1;
      const ttlMs = resolveSessionTtlMs(remember);
      let expiresAt = row.expires_at;
      const extraHeaders: Record<string, string> = {};
      // Sliding-session touch at most hourly: one row write per /me call
      // per minute added up, and hourly extension is plenty for both the
      // 30-day remember-me and 24-hour short session TTLs.
      if (now - row.last_seen_at >= SESSION_TOUCH_INTERVAL_MS) {
        expiresAt = now + ttlMs;
        this.ctx.storage.sql.exec(
          'UPDATE auth_sessions SET last_seen_at = ?, expires_at = ? WHERE token_hash = ?',
          now,
          expiresAt,
          tokenHash
        );
        extraHeaders['Set-Cookie'] = buildSessionCookie(token, ttlMs / 1000, isSecure);
      }
      return this._authJson(
        {
          ok: true,
          authenticated: true,
          user: { username: row.username, farmId: row.farm_id, createdAt: row.created_at },
          expiresAt,
          remember
        },
        200,
        extraHeaders
      );
    }

    if (url.pathname === '/api/auth/logout' && request.method === 'POST') {
      const token = extractSessionToken(
        request.headers.get('Authorization'),
        request.headers.get('Cookie'),
        url.searchParams.get('token')
      );
      if (token) {
        const tokenHash = await sha256Hex(token);
        this.ctx.storage.sql.exec('DELETE FROM auth_sessions WHERE token_hash = ?', tokenHash);
      }
      return this._authJson({ ok: true }, 200, { 'Set-Cookie': buildSessionCookie('', 0, isSecure) });
    }

    return this._authJson({ ok: false, error: '未知认证接口' }, 404);
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/auth/')) {
      return this._handleAuthRequest(request, url);
    }
    if (url.pathname === '/api/admin/reset-all' && request.method === 'POST') {
      let body: Record<string, any> = {};
      try { body = (await request.json()) as Record<string, any>; } catch {}
      if (String(body.password || '') !== ADMIN_PASSWORD) {
        return this._authJson({ ok: false, error: '管理密码错误' }, 403);
      }
      const rows = this.ctx.storage.sql
        .exec<{ farm_id: string }>('SELECT DISTINCT farm_id FROM auth_users')
        .toArray();
      const targets = new Set<string>(['default-farm']);
      for (const r of rows) {
        if (r.farm_id && /^[a-zA-Z0-9_-]{3,48}$/.test(r.farm_id)) targets.add(r.farm_id);
      }
      if (Array.isArray(body.extraFarmIds)) {
        for (const f of body.extraFarmIds) {
          const s = String(f || '');
          if (/^[a-zA-Z0-9_-]{3,48}$/.test(s)) targets.add(s);
        }
      }
      const results: Array<{ farmId: string; ok: boolean }> = [];
      for (const fid of targets) {
        try {
          const stub = this.env.FARM_DO.getByName(fid);
          const r = await stub.fetch(new Request(`https://internal/__internal/reset-farm?farmId=${encodeURIComponent(fid)}`, { method: 'POST' }));
          results.push({ farmId: fid, ok: r.ok });
        } catch {
          results.push({ farmId: fid, ok: false });
        }
      }
      return this._authJson({
        ok: true,
        resetCount: results.filter(x => x.ok).length,
        totalTargets: results.length,
        targetCash: 500,
        resetEpoch: SERVER_RESET_EPOCH
      });
    }
    if (url.pathname === '/__internal/reset-farm' && request.method === 'POST') {
      this.farmId = url.searchParams.get('farmId') || this.farmId;
      this.ctx.storage.sql.exec('DELETE FROM farm_kv');
      this.lastPersistedValues.clear();
      this.core = new AuthoritativeGameCore(null);
      this._persistState(true);
      for (const [ws, att] of this.sessions.entries()) {
        try { this._sendSnapshot(ws, att.sub); } catch { this.sessions.delete(ws); }
      }
      return Response.json({ ok: true, farmId: this.farmId, cash: 500, resetEpoch: SERVER_RESET_EPOCH });
    }
    this.farmId = url.searchParams.get('farmId') || this.farmId;

    // WebSocket upgrade path
    if (request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      const sessionId = crypto.randomUUID();
      const att: SessionAttachment = { sessionId, sub: { ...DEFAULT_SUB }, lastPushedAt: Date.now() };
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment(att);
      this.sessions.set(server, att);
      this._ensureLoop();
      this._sendSnapshot(server, att.sub);
      return new Response(null, { status: 101, webSocket: client });
    }

    // REST API fallback / direct testing endpoints
    const core = this._ensureCore();
    if (url.pathname.endsWith('/snapshot')) {
      return Response.json({
        ok: true,
        rev: core.rev,
        state: core.buildClientSnapshotState(),
        workers: core.workers,
        ecoSummary: core.getEcoSummary()
      });
    }
    if (url.pathname.endsWith('/action') && request.method === 'POST') {
      const body = (await request.json()) as { action: string; payload?: Record<string, any> };
      const res = core.executeAction(body.action, body.payload || {});
      this._checkpointAfterAction(res);
      this._broadcastFilteredDeltas(Date.now(), false);
      return Response.json({ ...res, rev: core.rev, cash: core.state.cash, netWorth: core.calculateTotalNetWorth() });
    }
    if (url.pathname.endsWith('/query') && request.method === 'POST') {
      const body = (await request.json()) as { query: string; params?: Record<string, any> };
      return Response.json(core.executeQuery(body.query, body.params || {}));
    }
    return Response.json({ ok: true, farmId: this.farmId, rev: core.rev, connections: this.sessions.size });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string') return;
    if (raw === 'ping') {
      ws.send('pong');
      return;
    }
    let msg: ClientMessage;
    try {
      msg = JSON.parse(raw) as ClientMessage;
    } catch {
      return;
    }
    const core = this._ensureCore();
    let att = this.sessions.get(ws);
    if (!att) {
      att = { sessionId: crypto.randomUUID(), sub: { ...DEFAULT_SUB }, lastPushedAt: Date.now() };
      this.sessions.set(ws, att);
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', ts: msg.ts }));
      return;
    }

    if (msg.type === 'hello') {
      if (msg.sub) att.sub = { ...att.sub, ...msg.sub };
      ws.serializeAttachment(att);
      this._ensureLoop();
      if (msg.lastRev !== core.rev) this._sendSnapshot(ws, att.sub);
      return;
    }

    if (msg.type === 'subscribe') {
      att.sub = { ...att.sub, ...msg.sub };
      ws.serializeAttachment(att);
      if (att.sub.terminalOpen) {
        att.sub.spotLevels = Math.max(1, Math.min(500, Number(att.sub.spotLevels) || 50));
        att.sub.futLevels = Math.max(1, Math.min(500, Number(att.sub.futLevels) || 50));
        core.currentSpotMarketId = (att.sub.spotMarketId as any) || 'local';
        core.currentSpotProductId = att.sub.spotProductId || 'wheat';
        core.currentFutureProductId = att.sub.futProductId || 'wheat';
        core.activeSpotLevels = att.sub.spotLevels;
        core.activeFutLevels = att.sub.futLevels;
        if (core.multiAgentMarket) {
          core.multiAgentMarket.activeSpotLevels = att.sub.spotLevels;
          core.multiAgentMarket.activeFutLevels = att.sub.futLevels;
          core.multiAgentMarket.ensureBookDepth(core.currentSpotMarketId, core.currentSpotProductId, att.sub.spotLevels);
          core.multiAgentMarket.ensureFutBookDepth(core.currentFutureProductId, att.sub.futLevels);
        }
        // Send immediate fresh subscribed book once upon open/switch!
        const subscribed = core.buildSubscribedMarketData(att.sub, true);
        const ticker = core.buildCompactTicker(att.sub);
        const data = {
          type: 'delta' as const,
          rev: core.rev,
          patches: {},
          subscribed,
          ticker,
          ecoSummary: core.getEcoSummary(),
          telemetry: {
            rev: core.rev,
            serverTimeMs: Date.now(),
            savedEstPct: 90,
            deltaBytes: JSON.stringify(subscribed || {}).length,
            fullBytesEst: 240_000,
            ecoActiveCount: core.getEcoSummary().active,
            lastIntervalMs: 0
          }
        };
        ws.send(JSON.stringify(data));
      }
      return;
    }

    if (msg.type === 'query') {
      const res = core.executeQuery(msg.query, msg.params || {});
      ws.send(JSON.stringify({ type: 'rpc_result', reqId: msg.reqId, ok: res.ok, data: res.data, error: res.error }));
      return;
    }

    if (msg.type === 'action') {
      const res = core.executeAction(msg.action, msg.payload || {});
      this._checkpointAfterAction(res);
      ws.send(JSON.stringify({ type: 'rpc_result', reqId: msg.reqId, ok: res.ok, data: res.data, error: res.error }));
      if (res.data?.fullReset) {
        this._sendSnapshot(ws, att.sub);
      } else {
        this._broadcastFilteredDeltas(Date.now(), false);
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.sessions.delete(ws);
    if (this.sessions.size === 0) {
      this._persistState(true);
      if (this.loopTimer) {
        clearInterval(this.loopTimer);
        this.loopTimer = null;
      }
      // Schedule gentle alarm so offline progress persists cleanly if idle
      await this.ctx.storage.setAlarm(Date.now() + 5 * 60_000);
    }
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  async alarm(): Promise<void> {
    if (this.sessions.size > 0) return;
    const core = this._ensureCore();
    core.checkOfflineProgress(Date.now());
    this._persistState(true);
  }
}
