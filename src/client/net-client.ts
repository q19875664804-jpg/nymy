import type {
  ClientMessage,
  CompactMarketTick,
  OrderBookSnapshot,
  PlotState,
  ServerMessage,
  SubscriptionState,
  SyncTelemetry,
  ToastNotice,
  WorkerRuntimeState
} from '../shared/protocol.js';

export interface NetHandlers {
  onSnapshot: (state: Record<string, any>, workers: WorkerRuntimeState[], eco: any, sub: any, tel: SyncTelemetry) => void;
  onDelta: (
    patches: Record<string, any>,
    plotPatches: PlotState[] | undefined,
    workerPatches: WorkerRuntimeState[] | undefined,
    ticker: CompactMarketTick | undefined,
    sub: {
      spotBook?: OrderBookSnapshot;
      spotKlines?: any[];
      spotKlinesFull?: boolean;
      futBook?: OrderBookSnapshot;
      futKlines?: any[];
      futKlinesFull?: boolean;
      spotArb?: Record<string, { bid: number | null; ask: number | null; last: number | null }>;
    } | undefined,
    notices: ToastNotice[] | undefined,
    eco: any,
    tel: SyncTelemetry
  ) => void;
  onConnectionChange: (status: 'connecting' | 'online' | 'reconnecting' | 'offline') => void;
}

export class CloudNetClient {
  farmId: string;
  authToken: string | null = null;
  private ws: WebSocket | null = null;
  private lastRev = 0;
  private pending = new Map<string, { resolve: (v: any) => void; reject: (e: any) => void; timer: any }>();
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private handlers: NetHandlers;
  private sub: SubscriptionState = {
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
  public lastRttMs = 0;
  public bytesReceivedWindow = 0;
  public packetsReceivedWindow = 0;
  public avgBytesPerSec = 0;
  private windowStart = Date.now();
  private closedByUser = false;

  constructor(handlers: NetHandlers) {
    this.handlers = handlers;
    this.farmId = this._resolveFarmId();
    try {
      this.authToken = localStorage.getItem('nymy_auth_token');
    } catch {
      this.authToken = null;
    }
  }

  private _resolveFarmId(): string {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get('farm');
    if (fromUrl && /^[a-zA-Z0-9_-]{3,48}$/.test(fromUrl)) {
      try { localStorage.setItem('nymy_cloud_farm_id', fromUrl); } catch {}
      return fromUrl;
    }
    try {
      const saved = localStorage.getItem('nymy_cloud_farm_id');
      if (saved && /^[a-zA-Z0-9_-]{3,48}$/.test(saved)) return saved;
      const generated = `farm-${crypto.randomUUID().slice(0, 12)}`;
      localStorage.setItem('nymy_cloud_farm_id', generated);
      return generated;
    } catch {
      return 'default-farm';
    }
  }

  setAccountFarm(farmId: string, token: string | null): void {
    const cleaned = farmId.trim();
    if (!/^[a-zA-Z0-9_-]{3,48}$/.test(cleaned)) throw new Error('Farm ID 格式无效');
    this.farmId = cleaned;
    if (token !== undefined) {
      this.authToken = token;
      try {
        if (token) localStorage.setItem('nymy_auth_token', token);
        else localStorage.removeItem('nymy_auth_token');
      } catch {}
    }
    this.lastRev = 0;
    try { localStorage.setItem('nymy_cloud_farm_id', cleaned); } catch {}
    this.disconnect();
    this.closedByUser = false;
    this.connect();
  }

  clearAuthToken(): void {
    this.authToken = null;
    try { localStorage.removeItem('nymy_auth_token'); } catch {}
    this.lastRev = 0;
    this.disconnect();
  }

  switchFarm(newFarmId: string): void {
    const cleaned = newFarmId.trim();
    if (!/^[a-zA-Z0-9_-]{3,48}$/.test(cleaned)) throw new Error('Farm ID 格式需为 3~48 位字母/数字/下划线/短横线');
    this.farmId = cleaned;
    this.lastRev = 0;
    try { localStorage.setItem('nymy_cloud_farm_id', cleaned); } catch {}
    this.disconnect();
    this.closedByUser = false;
    this.connect();
  }

  connect(): void {
    this.closedByUser = false;
    this.handlers.onConnectionChange(this.lastRev > 0 ? 'reconnecting' : 'connecting');
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const tokenPart = this.authToken ? `&token=${encodeURIComponent(this.authToken)}` : '';
    const wsUrl = `${proto}//${window.location.host}/ws?farmId=${encodeURIComponent(this.farmId)}${tokenPart}`;
    try {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      ws.onopen = () => {
        this.handlers.onConnectionChange('online');
        this._send({ type: 'hello', lastRev: this.lastRev, farmId: this.farmId, sub: this.sub });
        this._startPing();
      };
      ws.onmessage = ev => {
        if (typeof ev.data !== 'string') return;
        this._trackBytes(ev.data.length);
        if (ev.data === 'pong') return;
        try {
          this._handleMessage(JSON.parse(ev.data) as ServerMessage);
        } catch (e) {
          console.warn('WS parse error', e);
        }
      };
      ws.onclose = () => {
        this._stopPing();
        this.ws = null;
        if (!this.closedByUser) {
          this.handlers.onConnectionChange('reconnecting');
          this.reconnectTimer = setTimeout(() => this.connect(), 2000);
        }
      };
      ws.onerror = () => {
        this.handlers.onConnectionChange('offline');
      };
    } catch {
      this.handlers.onConnectionChange('offline');
    }
  }

  disconnect(): void {
    this.closedByUser = true;
    this._stopPing();
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
    this.ws = null;
  }

  private _startPing(): void {
    this._stopPing();
    // 25s gentle ping (auto-responded by Cloudflare DO without waking up hibernated objects!)
    this.pingTimer = setInterval(() => {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this._send({ type: 'ping', ts: Date.now() });
      }
    }, 25_000);
  }

  private _stopPing(): void {
    if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; }
  }

  private _trackBytes(len: number): void {
    const now = Date.now();
    this.bytesReceivedWindow += len;
    this.packetsReceivedWindow += 1;
    const elapsed = (now - this.windowStart) / 1000;
    if (elapsed >= 2.0) {
      this.avgBytesPerSec = Math.round(this.bytesReceivedWindow / elapsed);
      this.bytesReceivedWindow = 0;
      this.packetsReceivedWindow = 0;
      this.windowStart = now;
    }
  }

  private _send(msg: ClientMessage): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  private _handleMessage(msg: ServerMessage): void {
    if (msg.type === 'pong') {
      this.lastRttMs = Math.max(1, Date.now() - msg.ts);
      return;
    }
    if (msg.type === 'snapshot') {
      this.lastRev = msg.rev;
      this.handlers.onSnapshot(msg.state, msg.workers, msg.ecoSummary, msg.subscribed, msg.telemetry);
      return;
    }
    if (msg.type === 'delta') {
      this.lastRev = msg.rev;
      this.handlers.onDelta(msg.patches, msg.plotPatches, msg.workerPatches, msg.ticker, msg.subscribed, msg.notices, msg.ecoSummary, msg.telemetry);
      return;
    }
    if (msg.type === 'rpc_result') {
      const p = this.pending.get(msg.reqId);
      if (p) {
        clearTimeout(p.timer);
        this.pending.delete(msg.reqId);
        if (msg.ok) p.resolve(msg.data);
        else p.reject(new Error(msg.error || '请求失败'));
      }
    }
  }

  updateSubscription(patch: Partial<SubscriptionState>): void {
    let changed = false;
    for (const [k, v] of Object.entries(patch) as [keyof SubscriptionState, any][]) {
      if (this.sub[k] !== v) {
        (this.sub as any)[k] = v;
        changed = true;
      }
    }
    if (changed) this._send({ type: 'subscribe', sub: this.sub });
  }

  action(action: string, payload: Record<string, any> = {}): Promise<any> {
    const reqId = `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (this._send({ type: 'action', reqId, action, payload })) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(reqId);
          reject(new Error('云端响应超时'));
        }, 8000);
        this.pending.set(reqId, { resolve, reject, timer });
      });
    }
    // REST fallback when WS isn't open
    return fetch(`/api/farm/${encodeURIComponent(this.farmId)}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, payload })
    }).then(r => r.json()).then(d => {
      if (!d.ok) throw new Error(d.error || '操作失败');
      return d.data;
    });
  }

  query(query: string, params: Record<string, any> = {}): Promise<any> {
    const reqId = `q_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    if (this._send({ type: 'query', reqId, query, params })) {
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.pending.delete(reqId);
          reject(new Error('查询超时'));
        }, 8000);
        this.pending.set(reqId, { resolve, reject, timer });
      });
    }
    return fetch(`/api/farm/${encodeURIComponent(this.farmId)}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, params })
    }).then(r => r.json()).then(d => {
      if (!d.ok) throw new Error(d.error || '查询失败');
      return d.data;
    });
  }
}
