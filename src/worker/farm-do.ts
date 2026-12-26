import { DurableObject } from 'cloudflare:workers';
import { AuthoritativeGameCore } from '../shared/game-core.js';
import type { ClientMessage, ServerMessage, SubscriptionState } from '../shared/protocol.js';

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
    const saved = this._loadStateFromSql();
    this.core = new AuthoritativeGameCore(saved);
    const offlineDays = this.core.checkOfflineProgress(Date.now());
    if (offlineDays > 0 || !saved) this._persistState(true);
    return this.core;
  }

  private _loadStateFromSql(): Record<string, any> | null {
    const rows = this.ctx.storage.sql
      .exec<{ k: string; v: string }>('SELECT k, v FROM farm_kv')
      .toArray();
    if (!rows.length) return null;
    const map = new Map(rows.map(r => [r.k, r.v]));
    const metaRaw = map.get('meta');
    if (!metaRaw) return null;
    try {
      const state = JSON.parse(metaRaw);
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
      return state;
    } catch (e) {
      console.error(JSON.stringify({ event: 'sql_load_error', farmId: this.farmId, error: String(e) }));
      return null;
    }
  }

  private _persistState(force = false): void {
    if (!this.core) return;
    const now = Date.now();
    if (!force && !this.core.storageDirty && now - this.lastPersistAt < 12_000) return;
    const s = this.core.state;
    const meta = {
      time: s.time,
      cash: s.cash,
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
    // Synchronous SQLite writes stay atomic without await interleaving
    const stmt = 'INSERT OR REPLACE INTO farm_kv (k, v, updated_at) VALUES (?, ?, ?)';
    this.ctx.storage.sql.exec(stmt, 'meta', JSON.stringify(meta), now);
    this.ctx.storage.sql.exec(stmt, 'plots', JSON.stringify(s.plots), now);
    this.ctx.storage.sql.exec(stmt, 'markets', JSON.stringify(s.markets), now);
    this.ctx.storage.sql.exec(stmt, 'futures', JSON.stringify(s.futures), now);
    this.ctx.storage.sql.exec(stmt, 'logs', JSON.stringify({ logs: s.logs, news: s.news }), now);
    this.core.storageDirty = false;
    this.core.heavyDirty = false;
    this.lastPersistAt = now;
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
    // Periodic SQLite checkpoint
    if (core.storageDirty && now - this.lastPersistAt >= 12_000) {
      this._persistState(false);
    }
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

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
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
      this._persistState(true);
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
        core.currentSpotMarketId = (att.sub.spotMarketId as any) || 'local';
        core.currentSpotProductId = att.sub.spotProductId || 'wheat';
        core.currentFutureProductId = att.sub.futProductId || 'wheat';
        if (core.multiAgentMarket) {
          core.multiAgentMarket.ensureBookDepth(core.currentSpotMarketId, core.currentSpotProductId);
          core.multiAgentMarket.ensureFutBookDepth(core.currentFutureProductId);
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
      if (res.ok || core.storageDirty) this._persistState(true);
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
