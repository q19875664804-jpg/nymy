// Low-Frequency Delta-Sync Protocol between Cloudflare Durable Object & 3D Client

export interface CropState {
  cropId: string;
  growth: number;
  stage: 'seed' | 'sprout' | 'fruiting' | 'mature';
  plantedDay: number;
  careScore: number;
  harvestWaitDays: number;
}

export interface PlotState {
  id: number;
  unlocked: boolean;
  crop: CropState | null;
  soilFertility: number;
  soilWater: number;
  weeds: number;
  pests: number;
  consecutiveCropsCount: number;
  lastHarvestedCropId: string | null;
}

export interface WarehouseItem {
  id: string;
  cropId: string;
  quantity: number;
  qualityScore: number;
  qualityGrade: string;
  storedDay: number;
  reservedForContract: number;
}

export interface WorkerRuntimeState {
  id: string;
  key: string;
  type: 'water' | 'weed' | 'fertilize' | 'pest' | 'planter' | 'harvester';
  level: number;
  status: 'idle' | 'moving' | 'working';
  targetPlotId: number | null;
  homePos: [number, number]; // zone-relative plot or depot coordinate
  actionStartedAt: number;
  workDurationMs: number;
}

export interface BookLevel {
  price: number;
  qty: number;
  cumQty: number;
  orderCount: number;
  ownerQty: number;
}

export interface OrderBookSnapshot {
  key: string;
  bids: BookLevel[];
  asks: BookLevel[];
  maxLevels: number;
  bidLevels: number;
  askLevels: number;
  last: number | null;
  lastQty: number;
  bestBid: number | null;
  bestAsk: number | null;
  spread: number | null;
  bidQty: number;
  askQty: number;
  imbalance: number;
  limitUp: number | null;
  limitDown: number | null;
  prevClose: number | null;
  isLimitUpLocked: boolean;
  isLimitDownLocked: boolean;
  marketClosed?: boolean;
  markPrice?: number | null;
  indexPrice?: number | null;
  oi?: number;
  basis?: number;
  dynamicMarginRate?: number;
  marginStepIndex?: number;
  trades: Array<{
    tradeId: string;
    price: number;
    qty: number;
    side: 'buy' | 'sell';
    ts: number;
    makerName?: string;
    takerName?: string;
    makerRole?: string;
    takerRole?: string;
    buyAgent?: string;
    sellAgent?: string;
    matchType?: string;
    positionActionTag?: string;
  }>;
}

export interface MacroTelemetry {
  seasonPhase: string;
  yieldMult: number;
  rainfallIndex: number;
  droughtIndex: number;
  pestIndex: number;
  elasticDemandMult: number;
  stockToUseDays: number;
  intlRefPrice: number;
  treasuryCash: number;
  reserveCash: number;
  reserveStock: number;
  totalFeesCollected: number;
  totalStorageFees: number;
  totalInterestCollected: number;
  totalTaxesCollected: number;
  whaleExtractions: number;
  totalWhaleExtractedCash: number;
  marginBrakeTriggers: number;
  stateReserveBuys: number;
  stateReserveSells: number;
  specSpawns: number;
  totalImports: number;
  totalExports: number;
  dynamicMarginRate: number;
  marginStepIndex: number;
}

export interface SubscriptionState {
  terminalOpen: boolean;
  spotMarketId: string;
  spotProductId: string;
  spotLevels: number;
  spotKlineInterval: '1s' | '5s' | '10s' | 'day';
  futProductId: string;
  futLevels: number;
  futKlineInterval: '1s' | '5s' | '10s' | 'day';
  activeTab: string;
}

export interface ToastNotice {
  msg: string;
  type: 'success' | 'error' | 'warn' | 'info';
  sfx?: 'click' | 'coin' | 'harvest' | 'water' | 'weed' | 'pest' | 'plant' | 'error';
  plotId?: number;
}

export interface SyncTelemetry {
  rev: number;
  serverTimeMs: number;
  savedEstPct: number;
  deltaBytes: number;
  fullBytesEst: number;
  ecoActiveCount: number;
  lastIntervalMs: number;
}

export interface CompactMarketTick {
  spotPrices: Record<string, number>; // marketId -> active price
  spotBest: Record<string, { b: number | null; a: number | null; v: number }>;
  futLast: number | null;
  futMark: number | null;
  futIndex: number | null;
  futOi: number;
  futBasis: number;
  regionEvent: { title: string; desc: string; bias: number; vol: number; expireAt: number } | null;
}

export type ServerMessage =
  | {
      type: 'snapshot';
      rev: number;
      state: Record<string, any>;
      workers: WorkerRuntimeState[];
      ecoSummary: { active: number; bankrupt: number; liquidations: number; deliveries: number; totalCash: number; macro?: MacroTelemetry };
      subscribed?: {
        spotBook?: OrderBookSnapshot;
        spotKlines?: any[];
        spotKlinesFull?: boolean;
        futBook?: OrderBookSnapshot;
        futKlines?: any[];
        futKlinesFull?: boolean;
        spotArb?: Record<string, { bid: number | null; ask: number | null; last: number | null }>;
      };
      telemetry: SyncTelemetry;
    }
  | {
      type: 'delta';
      rev: number;
      patches: Record<string, any>; // only changed top-level slices
      plotPatches?: PlotState[];    // sparse changed plots only!
      workerPatches?: WorkerRuntimeState[];
      ticker?: CompactMarketTick;
      subscribed?: {
        spotBook?: OrderBookSnapshot;
        spotKlines?: any[];
        spotKlinesFull?: boolean;
        futBook?: OrderBookSnapshot;
        futKlines?: any[];
        futKlinesFull?: boolean;
        spotArb?: Record<string, { bid: number | null; ask: number | null; last: number | null }>;
      };
      notices?: ToastNotice[];
      ecoSummary?: { active: number; bankrupt: number; liquidations: number; deliveries: number; totalCash: number; macro?: MacroTelemetry };
      telemetry: SyncTelemetry;
    }
  | {
      type: 'rpc_result';
      reqId: string;
      ok: boolean;
      data?: any;
      error?: string;
    }
  | {
      type: 'pong';
      ts: number;
    };

export type ClientMessage =
  | { type: 'hello'; lastRev?: number; farmId?: string; sub?: Partial<SubscriptionState> }
  | { type: 'subscribe'; sub: Partial<SubscriptionState> }
  | { type: 'action'; reqId: string; action: string; payload?: Record<string, any> }
  | { type: 'query'; reqId: string; query: string; params?: Record<string, any> }
  | { type: 'ping'; ts: number };
