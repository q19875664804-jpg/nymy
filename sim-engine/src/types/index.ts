export type SeasonPhase = 'PLANTING' | 'GROWING' | 'HARVEST' | 'OFF_SEASON';

export type OrderSide = 'BUY' | 'SELL';

export type OrderType = 'LIMIT' | 'MARKET';

export type OrderStatus = 'OPEN' | 'PARTIAL' | 'FILLED' | 'CANCELED' | 'REJECTED';

export type AgentRole =
  | 'FARMER'
  | 'PROCESSOR'
  | 'ARBITRAGEUR'
  | 'SPECULATOR'
  | 'MARKET_MAKER'
  | 'STATE_RESERVE'
  | 'EXTERNAL_TRADE';

export type SpeculatorSubtype = 'fundamental' | 'trend' | 'mean_reversion' | 'noise';

export interface OrderRequest {
  ownerId: string;
  ownerRole: AgentRole;
  marketId: string;
  side: OrderSide;
  type: OrderType;
  price?: number;
  qty: number;
  /** Used for futures margin reservation and risk flags */
  reduceOnly?: boolean;
  isLiquidation?: boolean;
  isSystem?: boolean;
  tick: number;
}

export interface Order {
  orderId: string;
  ownerId: string;
  ownerRole: AgentRole;
  marketId: string;
  side: OrderSide;
  type: OrderType;
  priceTicks: number;
  price: number;
  qty: number;
  remaining: number;
  filled: number;
  status: OrderStatus;
  frozenCash: number;
  frozenInventory: number;
  reduceOnly: boolean;
  isLiquidation: boolean;
  isSystem: boolean;
  createdTick: number;
  seq: number;
}

export interface Trade {
  tradeId: string;
  marketId: string;
  priceTicks: number;
  price: number;
  qty: number;
  aggressorSide: OrderSide;
  makerOrderId: string;
  takerOrderId: string;
  makerOwnerId: string;
  takerOwnerId: string;
  makerRole: AgentRole;
  takerRole: AgentRole;
  tick: number;
  day: number;
}

export interface BookLevel {
  priceTicks: number;
  price: number;
  qty: number;
  orderCount: number;
}

export interface BookSnapshot {
  marketId: string;
  bestBid: number | null;
  bestAsk: number | null;
  midPrice: number | null;
  spread: number | null;
  lastPrice: number;
  dayOpen: number;
  dayHigh: number;
  dayLow: number;
  dayVolume: number;
  dayTurnover: number;
  vwap: number;
  limitUp: number | null;
  limitDown: number | null;
  bids: BookLevel[];
  asks: BookLevel[];
}

export interface SubmitResult {
  ok: boolean;
  status: OrderStatus;
  order?: Order;
  trades: Trade[];
  filledQty: number;
  avgPrice: number;
  reason?: string;
}

export interface FuturesContractSpec {
  symbol: string;
  listingDay: number;
  expiryDay: number;
  initialMarginRate: number;
  maintMarginRate: number;
  marginStepIndex: number;
  consecutiveLimitUpDays: number;
  consecutiveLimitDownDays: number;
  normalDaysSinceBrake: number;
  prevSettlement: number;
  settlementPrice: number;
  openInterest: number;
  active: boolean;
  lastExpiredBasisErr?: number;
}

export interface FuturesPosition {
  symbol: string;
  /** Positive = long quantity (tons), negative = short quantity */
  qty: number;
  avgEntryPrice: number;
  /** Locked initial margin reserved in exchange escrow (non-negative) */
  margin: number;
  realizedPnL: number;
}

export interface MarketNewsEvent {
  newsId: number;
  day: number;
  publishedTick: number;
  season: SeasonPhase;
  trueYieldEstimate: number;
  droughtDelta: number;
  pestDelta: number;
  headline: string;
}

export interface SpeculatorParams {
  subtype: SpeculatorSubtype;
  fastMaWindow: number;
  slowMaWindow: number;
  breakoutWindow: number;
  rsiWindow: number;
  bbWindow: number;
  bbEntryZ: number;
  fundamentalSens: number;
  newsDelayTicks: number;
  estimationNoiseStd: number;
  riskFraction: number;
  fomoThreshold: number;
  herdSusceptibility: number;
  noiseAggression: number;
}

export interface DeliveryRecord {
  day: number;
  symbol: string;
  lastFutPrice: number;
  settlementPrice: number;
  spotClose: number;
  basisErrorPct: number;
  physicalDeliveredQty: number;
  cashSettledQty: number;
}

export interface DailyMarketRecord {
  day: number;
  year: number;
  dayOfYear: number;
  season: SeasonPhase;
  spotOpen: number;
  spotHigh: number;
  spotLow: number;
  spotClose: number;
  spotVwap: number;
  spotVolume: number;
  spotSpread: number;
  frontSymbol: string;
  frontClose: number;
  frontVolume: number;
  frontSpread: number;
  frontMarginRate: number;
  frontOI: number;
  nextSymbol: string;
  nextClose: number;
  nextVolume: number;
  farSymbol: string;
  farClose: number;
  farVolume: number;
  basisFrontPct: number;
  intlRefPrice: number;
  importQty: number;
  exportQty: number;
  rainfallIndex: number;
  droughtIndex: number;
  pestIndex: number;
  trueYieldMultiplier: number;
  elasticDemandMult: number;
  dailyConsumption: number;
  totalMarketInventory: number;
  stateReserveStock: number;
  stockToUseDays: number;
  totalSystemM2: number;
  circulatingM2: number;
  treasuryCash: number;
  insuranceFund: number;
  reserveCash: number;
  exchangeEscrow: number;
  activeFarmers: number;
  activeProcessors: number;
  activeSpeculators: number;
  cumLiquidations: number;
  cumSpecBankruptcies: number;
  cumSpecSpawns: number;
  cumMarginBrakes: number;
  cumReserveBuys: number;
  cumReserveSells: number;
  cumWhaleExtractions: number;
}

export interface AcceptanceReport {
  seed: number;
  totalDays: number;
  ticksPerDay: number;
  elapsedMs: number;
  priceHub: {
    avgSpotPrice: number;
    avgSpotToCostRatio: number;
    minSpotPrice: number;
    maxSpotPrice: number;
    hasInvalidValues: boolean;
    targetMinRatio: number;
    targetMaxRatio: number;
    passed: boolean;
  };
  stockToUseCorrelation: {
    pearsonR: number;
    meanStockToUseDays: number;
    targetMaxR: number;
    passed: boolean;
  };
  deliveryConvergence: {
    expiredContractsCount: number;
    meanBasisErrorPct: number;
    maxBasisErrorPct: number;
    targetMaxMeanPct: number;
    records: DeliveryRecord[];
    passed: boolean;
  };
  monetaryM2: {
    initialTotalM2: number;
    finalTotalM2: number;
    totalM2DriftPct: number;
    initialCirculatingM2: number;
    finalCirculatingM2: number;
    circulatingM2DriftPct: number;
    minCirculatingM2: number;
    maxCirculatingM2: number;
    conservationViolations: number;
    passed: boolean;
  };
  liquidityAndRisk: {
    avgDailySpotVolume: number;
    avgDailyFuturesVolume: number;
    avgSpotSpread: number;
    avgFrontFuturesSpread: number;
    totalLiquidations: number;
    speculatorBankruptcies: number;
    speculatorSpawns: number;
    farmerBankruptcies: number;
    farmerReentries: number;
    marginBrakeTriggers: number;
    stateReserveBuys: number;
    stateReserveSells: number;
    whaleExtractions: number;
    totalWhaleExtractedCash: number;
    totalImports: number;
    totalExports: number;
    passed: boolean;
  };
  allPassed: boolean;
}

export interface SimulationConfig {
  seed: number;
  totalDays: number;
  daysPerYear: number;
  ticksPerDay: number;
  tickSize: number;
  basePlantingCost: number;
  initialSpotPrice: number;
  dailyStorageFeePerTon: number;
  dailySpoilageRate: number;
  yieldMin: number;
  yieldMax: number;
  weatherShockProb: number;
  /** Double-logistic demand curve parameters */
  baseDailyDemandPerProcessor: number;
  demandHighCenter: number;
  demandHighSlope: number;
  demandHighFloor: number;
  demandLowCenter: number;
  demandLowSlope: number;
  demandLowBoost: number;
  /** Import / export parity valve */
  intlRefInit: number;
  intlRefMean: number;
  intlRefMeanRev: number;
  intlRefVol: number;
  intlFreight: number;
  importTariff: number;
  maxDailyImportQty: number;
  maxDailyExportQty: number;
  /** Exchange / futures specs */
  contractCycleDays: number;
  activeContractCount: number;
  dailyPriceLimitPct: number;
  baseInitialMarginRate: number;
  steppedMarginRates: number[];
  maintMarginRatio: number;
  spotFeeRate: number;
  futuresFeeRate: number;
  deliveryAvgDays: number;
  stateReserveFloorMult: number;
  stateReserveCeilMult: number;
  stateReserveInitialStock: number;
  stateReserveMaxDailyTrade: number;
  stateReserveTightStuDays: number;
  /** Population counts */
  farmerCount: number;
  processorCount: number;
  arbitrageurCount: number;
  speculatorCount: number;
  marketMakerCount: number;
  /** Initial balances / capacities */
  farmerInitCash: number;
  farmerBaseAcreage: number;
  farmerBaseYieldPerAcre: number;
  farmerStorageCap: number;
  farmerMaxLoanRatio: number;
  processorInitCash: number;
  processorInitInventory: number;
  processorProcessingCostPerTon: number;
  processorOutputPriceMult: number;
  processorSafetyStockDays: number;
  processorEmergencyStockDays: number;
  processorTargetStockDays: number;
  arbitrageurInitCash: number;
  arbitrageurInitInventory: number;
  arbitrageurEntryEdgePct: number;
  arbitrageurUnwindEdgePct: number;
  speculatorInitCash: number;
  marketMakerInitCash: number;
  marketMakerInitInventory: number;
  mmBaseSpreadPct: number;
  mmInventoryTargetTons: number;
  mmSkewPerTon: number;
  /** Monetary closed-loop M2 */
  initialTreasuryCash: number;
  initialInsuranceFund: number;
  initialReserveCash: number;
  m2CirculatingSoftCapRatio: number;
  whaleThresholdMult: number;
  whaleExtractRatio: number;
  whaleExtractIntervalDays: number;
  bankLoanDailyInterest: number;
  marginDailyInterest: number;
  profitTaxRate: number;
  minDailySpawns: number;
  maxDailySpawns: number;
}
