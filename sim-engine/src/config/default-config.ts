import { SimulationConfig } from '../types/index.js';

export const DEFAULT_CONFIG: SimulationConfig = {
  seed: 42,
  totalDays: 1000,
  daysPerYear: 240,
  ticksPerDay: 24,
  tickSize: 0.1,
  basePlantingCost: 100,
  initialSpotPrice: 120,
  dailyStorageFeePerTon: 0.035,
  dailySpoilageRate: 0.0005,
  yieldMin: 0.70,
  yieldMax: 1.25,
  weatherShockProb: 0.08,

  // Double-logistic elastic demand around basePlantingCost (1.0x–1.5x stable)
  baseDailyDemandPerProcessor: 10.0,
  demandHighCenter: 2.0,
  demandHighSlope: 6.5,
  demandHighFloor: 0.25,
  demandLowCenter: 0.80,
  demandLowSlope: 11.0,
  demandLowBoost: 0.48,

  // Import/Export parity valve
  intlRefInit: 120,
  intlRefMean: 120,
  intlRefMeanRev: 0.03,
  intlRefVol: 0.009,
  intlFreight: 12,
  importTariff: 16,
  maxDailyImportQty: 32,
  maxDailyExportQty: 26,

  // Exchange & multi-month futures specs
  contractCycleDays: 60,
  activeContractCount: 3,
  dailyPriceLimitPct: 0.07,
  baseInitialMarginRate: 0.10,
  steppedMarginRates: [0.10, 0.20, 0.30],
  maintMarginRatio: 0.60,
  spotFeeRate: 0.0005,
  futuresFeeRate: 0.0003,
  deliveryAvgDays: 3,
  stateReserveFloorMult: 0.85,
  stateReserveCeilMult: 2.50,
  stateReserveInitialStock: 1_200,
  stateReserveMaxDailyTrade: 80,
  stateReserveTightStuDays: 22,

  // 5-Role ecosystem counts
  farmerCount: 20,
  processorCount: 10,
  arbitrageurCount: 12,
  speculatorCount: 40,
  marketMakerCount: 6,

  // Initial endowments & agent tuning
  // 20 farmers × 120 base acres × 10 tons/acre = 24,000 tons/year = 100 tons/day average supply
  // Matches 10 processors × 10.0 tons/day = 100 tons/day base demand!
  farmerInitCash: 220_000,
  farmerBaseAcreage: 120,
  farmerBaseYieldPerAcre: 10,
  farmerStorageCap: 3_200,
  farmerMaxLoanRatio: 0.85,

  processorInitCash: 360_000,
  processorInitInventory: 360,
  processorProcessingCostPerTon: 18,
  processorOutputPriceMult: 1.52,
  processorSafetyStockDays: 24,
  processorEmergencyStockDays: 9,
  processorTargetStockDays: 38,

  arbitrageurInitCash: 480_000,
  arbitrageurInitInventory: 420,
  arbitrageurEntryEdgePct: 0.008,
  arbitrageurUnwindEdgePct: 0.003,

  speculatorInitCash: 45_000,

  marketMakerInitCash: 1_200_000,
  marketMakerInitInventory: 750,
  mmBaseSpreadPct: 0.005,
  mmInventoryTargetTons: 550,
  mmSkewPerTon: 0.00012,

  // Closed-loop M2 monetary system
  initialTreasuryCash: 18_000_000,
  initialInsuranceFund: 800_000,
  initialReserveCash: 1_500_000,
  m2CirculatingSoftCapRatio: 0.65,
  whaleThresholdMult: 2.0,
  whaleExtractRatio: 0.25,
  whaleExtractIntervalDays: 10,
  bankLoanDailyInterest: 0.00025,
  marginDailyInterest: 0.00015,
  profitTaxRate: 0.10,
  minDailySpawns: 0,
  maxDailySpawns: 4,
};

export function createConfig(overrides: Partial<SimulationConfig> = {}): SimulationConfig {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    steppedMarginRates: overrides.steppedMarginRates
      ? [...overrides.steppedMarginRates]
      : [...DEFAULT_CONFIG.steppedMarginRates],
  };
}
