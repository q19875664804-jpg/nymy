// Complete, exact gameplay configuration ported from 《农业模拟 PRO v5.1.0》

export const SEASONS = ['春', '夏', '秋', '冬'] as const;
export type Season = (typeof SEASONS)[number];

export interface WeatherDef {
  name: string;
  icon: string;
  waterLoss: number;
  growthMod: number;
  rain: number;
  pestRisk: number;
}

export const WEATHERS: WeatherDef[] = [
  { name: '晴朗', icon: '☀️', waterLoss: 18, growthMod: 1.05, rain: 0, pestRisk: 0.12 },
  { name: '多云', icon: '⛅', waterLoss: 10, growthMod: 1.0, rain: 0, pestRisk: 0.08 },
  { name: '阴雨', icon: '🌧️', waterLoss: 0, growthMod: 0.95, rain: 25, pestRisk: 0.05 },
  { name: '暴雨', icon: '⛈️', waterLoss: 0, growthMod: 0.85, rain: 60, pestRisk: 0.02 },
  { name: '干旱', icon: '🏜️', waterLoss: 30, growthMod: 0.70, rain: 0, pestRisk: 0.25 }
];

export interface CropConfig {
  id: string;
  name: string;
  icon: string;
  seedCost: number;
  baseGrowthRate: number;
  baseYield: number;
  basePrice: number;
  suitableSeasons: Season[];
  waterNeed: number;
  fertilizerNeed: number;
  spoilDays: number;
  color: string;
}

export const CROPS_CONFIG: Record<string, CropConfig> = {
  wheat: { id: 'wheat', name: '小麦', icon: '🌾', seedCost: 15, baseGrowthRate: 20, baseYield: 45, basePrice: 14.0, suitableSeasons: ['春', '秋'], waterNeed: 40, fertilizerNeed: 40, spoilDays: 45, color: '#d08770' },
  corn: { id: 'corn', name: '玉米', icon: '🌽', seedCost: 25, baseGrowthRate: 16, baseYield: 60, basePrice: 18.0, suitableSeasons: ['夏', '秋'], waterNeed: 50, fertilizerNeed: 50, spoilDays: 35, color: '#ebcb8b' },
  tomato: { id: 'tomato', name: '番茄', icon: '🍅', seedCost: 35, baseGrowthRate: 22, baseYield: 35, basePrice: 24.0, suitableSeasons: ['春', '夏'], waterNeed: 65, fertilizerNeed: 45, spoilDays: 14, color: '#bf616a' },
  strawberry: { id: 'strawberry', name: '草莓', icon: '🍓', seedCost: 60, baseGrowthRate: 14, baseYield: 22, basePrice: 52.0, suitableSeasons: ['春', '冬'], waterNeed: 60, fertilizerNeed: 70, spoilDays: 8, color: '#b48ead' },
  potato: { id: 'potato', name: '土豆', icon: '🥔', seedCost: 18, baseGrowthRate: 18, baseYield: 70, basePrice: 11.0, suitableSeasons: ['春', '秋', '冬'], waterNeed: 35, fertilizerNeed: 30, spoilDays: 60, color: '#d8dee9' },
  rice: { id: 'rice', name: '水稻', icon: '🍚', seedCost: 20, baseGrowthRate: 15, baseYield: 75, basePrice: 16.0, suitableSeasons: ['夏', '秋'], waterNeed: 70, fertilizerNeed: 55, spoilDays: 50, color: '#a3be8c' },
  soybean: { id: 'soybean', name: '大豆', icon: '🫘', seedCost: 22, baseGrowthRate: 17, baseYield: 55, basePrice: 20.0, suitableSeasons: ['夏', '秋'], waterNeed: 45, fertilizerNeed: 50, spoilDays: 70, color: '#d8dee9' },
  carrot: { id: 'carrot', name: '胡萝卜', icon: '🥕', seedCost: 16, baseGrowthRate: 21, baseYield: 50, basePrice: 19.0, suitableSeasons: ['春', '秋', '冬'], waterNeed: 45, fertilizerNeed: 35, spoilDays: 35, color: '#d08770' },
  cucumber: { id: 'cucumber', name: '黄瓜', icon: '🥒', seedCost: 24, baseGrowthRate: 23, baseYield: 42, basePrice: 23.0, suitableSeasons: ['春', '夏'], waterNeed: 65, fertilizerNeed: 45, spoilDays: 12, color: '#a3be8c' },
  onion: { id: 'onion', name: '洋葱', icon: '🧅', seedCost: 17, baseGrowthRate: 18, baseYield: 58, basePrice: 18.0, suitableSeasons: ['春', '秋'], waterNeed: 40, fertilizerNeed: 40, spoilDays: 55, color: '#b48ead' },
  cabbage: { id: 'cabbage', name: '卷心菜', icon: '🥬', seedCost: 21, baseGrowthRate: 16, baseYield: 65, basePrice: 21.0, suitableSeasons: ['春', '秋', '冬'], waterNeed: 55, fertilizerNeed: 45, spoilDays: 30, color: '#8fbcbb' },
  pumpkin: { id: 'pumpkin', name: '南瓜', icon: '🎃', seedCost: 28, baseGrowthRate: 13, baseYield: 90, basePrice: 26.0, suitableSeasons: ['夏', '秋'], waterNeed: 50, fertilizerNeed: 55, spoilDays: 90, color: '#d08770' },
  apple: { id: 'apple', name: '苹果', icon: '🍎', seedCost: 75, baseGrowthRate: 10, baseYield: 38, basePrice: 65.0, suitableSeasons: ['春', '秋'], waterNeed: 50, fertilizerNeed: 60, spoilDays: 25, color: '#bf616a' },
  grape: { id: 'grape', name: '葡萄', icon: '🍇', seedCost: 70, baseGrowthRate: 12, baseYield: 34, basePrice: 72.0, suitableSeasons: ['夏', '秋'], waterNeed: 55, fertilizerNeed: 60, spoilDays: 18, color: '#5e548e' },
  cotton: { id: 'cotton', name: '棉花', icon: '🌿', seedCost: 30, baseGrowthRate: 14, baseYield: 48, basePrice: 38.0, suitableSeasons: ['夏', '秋'], waterNeed: 45, fertilizerNeed: 50, spoilDays: 180, color: '#eceff4' },
  chili: { id: 'chili', name: '辣椒', icon: '🌶️', seedCost: 32, baseGrowthRate: 20, baseYield: 30, basePrice: 46.0, suitableSeasons: ['夏', '秋'], waterNeed: 60, fertilizerNeed: 50, spoilDays: 20, color: '#bf616a' },
  tea: { id: 'tea', name: '茶叶', icon: '🍃', seedCost: 85, baseGrowthRate: 9, baseYield: 25, basePrice: 95.0, suitableSeasons: ['春', '秋'], waterNeed: 55, fertilizerNeed: 65, spoilDays: 120, color: '#a3be8c' }
};

export interface ProcessedGoodConfig {
  id: string;
  name: string;
  icon: string;
  input: Record<string, number>;
  processDays: number;
  outputYield: number;
  basePrice: number;
  spoilDays: number;
}

export const PROCESSED_GOODS_CONFIG: Record<string, ProcessedGoodConfig> = {
  flour: { id: 'flour', name: '优质面粉', icon: '🥡', input: { wheat: 20 }, processDays: 1, outputYield: 18, basePrice: 28, spoilDays: 90 },
  bread: { id: 'bread', name: '烘焙面包', icon: '🍞', input: { flour: 15 }, processDays: 1, outputYield: 15, basePrice: 48, spoilDays: 10 },
  ketchup: { id: 'ketchup', name: '浓缩番茄酱', icon: '🥫', input: { tomato: 25 }, processDays: 2, outputYield: 20, basePrice: 55, spoilDays: 120 },
  jam: { id: 'jam', name: '手工草莓果酱', icon: '🍯', input: { strawberry: 15 }, processDays: 2, outputYield: 12, basePrice: 120, spoilDays: 120 },
  rice_flour: { id: 'rice_flour', name: '精米粉', icon: '🥣', input: { rice: 22 }, processDays: 1, outputYield: 19, basePrice: 40, spoilDays: 120 },
  tofu: { id: 'tofu', name: '鲜豆腐', icon: '🧈', input: { soybean: 18 }, processDays: 1, outputYield: 16, basePrice: 58, spoilDays: 7 },
  soy_oil: { id: 'soy_oil', name: '大豆油', icon: '🫗', input: { soybean: 28 }, processDays: 2, outputYield: 10, basePrice: 110, spoilDays: 180 },
  cornmeal: { id: 'cornmeal', name: '玉米粉', icon: '🌽', input: { corn: 25 }, processDays: 1, outputYield: 22, basePrice: 42, spoilDays: 120 },
  chips: { id: 'chips', name: '香脆薯片', icon: '🥔', input: { potato: 30 }, processDays: 2, outputYield: 20, basePrice: 72, spoilDays: 60 },
  pickle: { id: 'pickle', name: '酸黄瓜罐头', icon: '🥒', input: { cucumber: 24 }, processDays: 2, outputYield: 18, basePrice: 68, spoilDays: 150 },
  onion_powder: { id: 'onion_powder', name: '洋葱粉', icon: '🧅', input: { onion: 30 }, processDays: 2, outputYield: 12, basePrice: 88, spoilDays: 240 },
  canned_veg: { id: 'canned_veg', name: '精品什锦蔬菜罐头', icon: '🥫', input: { cabbage: 20, carrot: 15, onion: 10 }, processDays: 3, outputYield: 35, basePrice: 135, spoilDays: 240 },
  pumpkin_puree: { id: 'pumpkin_puree', name: '南瓜泥', icon: '🥣', input: { pumpkin: 30 }, processDays: 2, outputYield: 24, basePrice: 82, spoilDays: 120 },
  apple_juice: { id: 'apple_juice', name: '鲜榨苹果汁', icon: '🧃', input: { apple: 25 }, processDays: 2, outputYield: 20, basePrice: 145, spoilDays: 30 },
  grape_juice: { id: 'grape_juice', name: '葡萄汁', icon: '🍇', input: { grape: 24 }, processDays: 2, outputYield: 18, basePrice: 165, spoilDays: 30 },
  chili_sauce: { id: 'chili_sauce', name: '辣椒酱', icon: '🌶️', input: { chili: 22 }, processDays: 2, outputYield: 16, basePrice: 125, spoilDays: 180 },
  cotton_fabric: { id: 'cotton_fabric', name: '精纺棉布', icon: '🧵', input: { cotton: 28 }, processDays: 3, outputYield: 20, basePrice: 190, spoilDays: 365 },
  tea_pack: { id: 'tea_pack', name: '精品茶叶礼盒', icon: '🍵', input: { tea: 20 }, processDays: 3, outputYield: 12, basePrice: 260, spoilDays: 365 },
  veggie_crate: { id: 'veggie_crate', name: '精品蔬菜礼盒', icon: '🥗', input: { cabbage: 12, carrot: 10, cucumber: 8 }, processDays: 2, outputYield: 24, basePrice: 120, spoilDays: 20 }
};

export interface SupplyDef {
  id: string;
  cropId?: string;
  name: string;
  icon: string;
  price: number;
  desc: string;
  itemType: 'tool' | 'seed';
}

export const SUPPLIES_CONFIG: { tools: SupplyDef[]; seeds: SupplyDef[] } = {
  tools: [
    { id: 'water_bucket', name: '高能灌溉水剂', icon: '🪣', price: 6, desc: '用于灌溉地块 (+40%土壤水分)', itemType: 'tool' },
    { id: 'fertilizer_pack', name: '有机复合营养肥', icon: '🧪', price: 25, desc: '用于地块追肥 (+35土壤肥力)', itemType: 'tool' },
    { id: 'weed_tool', name: '强效除草制剂', icon: '🌿', price: 10, desc: '拔除杂草消除争养惩罚', itemType: 'tool' },
    { id: 'pest_spray', name: '生物广谱植保液', icon: '🧴', price: 18, desc: '扑灭虫害避免品质减产', itemType: 'tool' }
  ],
  seeds: [
    { id: 'seed_wheat', cropId: 'wheat', name: '小麦良种', icon: '🌾', price: 15, desc: '春秋季适宜，生长稳健', itemType: 'seed' },
    { id: 'seed_corn', cropId: 'corn', name: '玉米良种', icon: '🌽', price: 25, desc: '夏秋适宜，单季产量极高', itemType: 'seed' },
    { id: 'seed_tomato', cropId: 'tomato', name: '番茄良种', icon: '🍅', price: 35, desc: '水肥要求高，周期短溢价佳', itemType: 'seed' },
    { id: 'seed_strawberry', cropId: 'strawberry', name: '红颜草莓良种', icon: '🍓', price: 60, desc: '高附加值精品作物', itemType: 'seed' },
    { id: 'seed_potato', cropId: 'potato', name: '脱毒土豆种薯', icon: '🥔', price: 18, desc: '耐寒耐旱，长久储藏首选', itemType: 'seed' },
    { id: 'seed_rice', cropId: 'rice', name: '水稻良种', icon: '🍚', price: 20, desc: '夏秋适宜，高产主粮品种', itemType: 'seed' },
    { id: 'seed_soybean', cropId: 'soybean', name: '大豆良种', icon: '🫘', price: 22, desc: '夏秋适宜，可加工豆腐与豆油', itemType: 'seed' },
    { id: 'seed_carrot', cropId: 'carrot', name: '胡萝卜良种', icon: '🥕', price: 16, desc: '三季适宜，短周期稳健蔬菜', itemType: 'seed' },
    { id: 'seed_cucumber', cropId: 'cucumber', name: '黄瓜良种', icon: '🥒', price: 24, desc: '春夏适宜，可制作酸黄瓜罐头', itemType: 'seed' },
    { id: 'seed_onion', cropId: 'onion', name: '洋葱良种', icon: '🧅', price: 17, desc: '春秋适宜，耐储藏调味蔬菜', itemType: 'seed' },
    { id: 'seed_cabbage', cropId: 'cabbage', name: '卷心菜良种', icon: '🥬', price: 21, desc: '三季适宜，礼盒与罐头核心原料', itemType: 'seed' },
    { id: 'seed_pumpkin', cropId: 'pumpkin', name: '南瓜良种', icon: '🎃', price: 28, desc: '夏秋适宜，单产极高耐储藏', itemType: 'seed' },
    { id: 'seed_apple', cropId: 'apple', name: '苹果良种', icon: '🍎', price: 75, desc: '高价值果树良种，可榨取苹果汁', itemType: 'seed' },
    { id: 'seed_grape', cropId: 'grape', name: '葡萄良种', icon: '🍇', price: 70, desc: '高附加值水果，可酿造葡萄汁', itemType: 'seed' },
    { id: 'seed_cotton', cropId: 'cotton', name: '棉花良种', icon: '🌿', price: 30, desc: '夏秋经济作物，可纺织精纺棉布', itemType: 'seed' },
    { id: 'seed_chili', cropId: 'chili', name: '辣椒良种', icon: '🌶️', price: 32, desc: '高溢价调味作物，可加工辣椒酱', itemType: 'seed' },
    { id: 'seed_tea', cropId: 'tea', name: '茶叶良种', icon: '🍃', price: 85, desc: '顶级经济作物，可制精品茶叶礼盒', itemType: 'seed' }
  ]
};

export interface MarketConfig {
  id: 'local' | 'city' | 'port' | 'factory';
  name: string;
  shortName: string;
  description: string;
  volatility: number;
  transportCostRate: number;
  bookLevels: number;
  depthScale: number;
  spreadScale: number;
  crossImpact: number;
}

export const MARKETS_CONFIG: MarketConfig[] = [
  { id: 'local', name: '本地农贸集市', shortName: '本地集市', description: '零运费，价格平稳，盘口深度适中', volatility: 0.08, transportCostRate: 0.0, bookLevels: 50, depthScale: 0.65, spreadScale: 1.05, crossImpact: 0.35 },
  { id: 'city', name: '省城大宗批发大市场', shortName: '省城批发', description: '流动性深厚，吞吐量大，收取5%物流运费', volatility: 0.15, transportCostRate: 0.05, bookLevels: 50, depthScale: 1.45, spreadScale: 0.85, crossImpact: 0.70 },
  { id: 'port', name: '远洋国际商贸物产港', shortName: '远洋商港', description: '国际行情驱动，波动剧烈溢价高，收取15%远洋运费', volatility: 0.26, transportCostRate: 0.15, bookLevels: 50, depthScale: 1.10, spreadScale: 1.25, crossImpact: 0.85 },
  { id: 'factory', name: '绿色深加工产业园', shortName: '加工园区', description: '加工原料与成品集散中心，收取4%园区专线运费', volatility: 0.11, transportCostRate: 0.04, bookLevels: 50, depthScale: 0.95, spreadScale: 0.95, crossImpact: 0.50 }
];

export interface UpgradeConfig {
  id: string;
  category: 'land' | 'warehouse' | 'automation';
  name: string;
  cost: number;
  value?: number | { weight: number; slots: number };
  workshopLevel?: number;
  workerType?: 'water' | 'weed' | 'fertilize' | 'pest' | 'planter' | 'harvester';
  planterIndex?: number;
  harvesterIndex?: number;
  unlocked: boolean;
}

export const UPGRADES_CONFIG: UpgradeConfig[] = [
  { id: 'land_expand_1', category: 'land', name: '第二期良田建设 (+40地块)', cost: 2500, value: 40, unlocked: false },
  { id: 'land_expand_2', category: 'land', name: '第三期规模化农场 (+40地块)', cost: 6500, value: 40, unlocked: false },
  { id: 'land_expand_3', category: 'land', name: '标准化农业园区 (+40地块)', cost: 12000, value: 40, unlocked: false },
  { id: 'land_expand_4', category: 'land', name: '机械化农场一期 (+40地块)', cost: 22000, value: 40, unlocked: false },
  { id: 'land_expand_5', category: 'land', name: '机械化农场二期 (+40地块)', cost: 38000, value: 40, unlocked: false },
  { id: 'land_expand_6', category: 'land', name: '智慧农业基地 (+40地块)', cost: 60000, value: 40, unlocked: false },
  { id: 'land_expand_7', category: 'land', name: '区域农业综合体 (+100地块)', cost: 100000, value: 100, unlocked: false },
  { id: 'land_expand_8', category: 'land', name: '现代农业示范区 (+100地块)', cost: 160000, value: 100, unlocked: false },
  { id: 'land_expand_9', category: 'land', name: '大型农业产业园 (+100地块)', cost: 260000, value: 100, unlocked: false },
  { id: 'land_expand_10', category: 'land', name: '国家现代农场一期 (+100地块)', cost: 420000, value: 100, unlocked: false },
  { id: 'land_expand_11', category: 'land', name: '国家现代农场二期 (+100地块)', cost: 680000, value: 100, unlocked: false },
  { id: 'land_expand_12', category: 'land', name: '超大型农业基地 (+100地块)', cost: 1100000, value: 100, unlocked: false },
  { id: 'land_expand_13', category: 'land', name: '全国农业供应中心 (+100地块)', cost: 1800000, value: 100, unlocked: false },
  { id: 'land_expand_14', category: 'land', name: '超级农业集团核心农场 (+28地块)', cost: 3000000, value: 28, unlocked: false },

  { id: 'workshop_level_2', category: 'automation', name: '加工厂 Lv.2（+1产线、单批×2、速度+10%）', cost: 9000, workshopLevel: 2, unlocked: false },
  { id: 'workshop_level_3', category: 'automation', name: '加工厂 Lv.3（+1产线、单批×3、速度+15%）', cost: 18000, workshopLevel: 3, unlocked: false },
  { id: 'workshop_level_4', category: 'automation', name: '加工厂 Lv.4（+1产线、单批×4、速度+20%）', cost: 35000, workshopLevel: 4, unlocked: false },
  { id: 'workshop_level_5', category: 'automation', name: '加工厂 Lv.5（+1产线、单批×6、速度+25%）', cost: 70000, workshopLevel: 5, unlocked: false },
  { id: 'workshop_level_6', category: 'automation', name: '加工厂 Lv.6（+1产线、单批×8、速度+30%）', cost: 140000, workshopLevel: 6, unlocked: false },
  { id: 'workshop_level_7', category: 'automation', name: '加工厂 Lv.7（+2产线、单批×10、速度+35%）', cost: 280000, workshopLevel: 7, unlocked: false },
  { id: 'workshop_level_8', category: 'automation', name: '加工厂 Lv.8（+2产线、单批×14、速度+40%）', cost: 550000, workshopLevel: 8, unlocked: false },

  { id: 'wh_expand_1', category: 'warehouse', name: '仓储扩容 I (+600kg, +6格)', cost: 2000, value: { weight: 600, slots: 6 }, unlocked: false },
  { id: 'wh_expand_2', category: 'warehouse', name: '仓储扩容 II (+1500kg, +12格)', cost: 5500, value: { weight: 1500, slots: 12 }, unlocked: false },
  { id: 'wh_expand_3', category: 'warehouse', name: '大型综合立体库 (+4000kg, +20格)', cost: 14000, value: { weight: 4000, slots: 20 }, unlocked: false },
  { id: 'wh_expand_4', category: 'warehouse', name: '区域配送中心 (+10000kg, +25格)', cost: 30000, value: { weight: 10000, slots: 25 }, unlocked: false },
  { id: 'wh_expand_5', category: 'warehouse', name: '现代化粮食仓储园 (+25000kg, +35格)', cost: 65000, value: { weight: 25000, slots: 35 }, unlocked: false },
  { id: 'wh_expand_6', category: 'warehouse', name: '大型农产品物流仓 (+50000kg, +45格)', cost: 130000, value: { weight: 50000, slots: 45 }, unlocked: false },
  { id: 'wh_expand_7', category: 'warehouse', name: '省级冷链仓储基地 (+100000kg, +60格)', cost: 260000, value: { weight: 100000, slots: 60 }, unlocked: false },
  { id: 'wh_expand_8', category: 'warehouse', name: '国家级综合仓储中心 (+180000kg, +80格)', cost: 520000, value: { weight: 180000, slots: 80 }, unlocked: false },
  { id: 'wh_expand_9', category: 'warehouse', name: '超大型农产物流枢纽 (+300000kg, +100格)', cost: 1100000, value: { weight: 300000, slots: 100 }, unlocked: false },
  { id: 'wh_expand_10', category: 'warehouse', name: '全国农业供应链总仓 (+328300kg, +120格)', cost: 2200000, value: { weight: 328300, slots: 120 }, unlocked: false },
  { id: 'cold_storage', category: 'warehouse', name: '恒温保鲜冷库 (减少70%品质衰变损耗)', cost: 6000, value: 0.7, unlocked: false },

  { id: 'auto_water', category: 'automation', name: '智能灌溉工人 (蓝色小人·消耗🪣水剂)', cost: 3500, workerType: 'water', unlocked: false },
  { id: 'auto_weed', category: 'automation', name: '全自动除草工人 (绿色小人·消耗🌿除草剂)', cost: 3000, workerType: 'weed', unlocked: false },
  { id: 'auto_fertilize', category: 'automation', name: '智能配方施肥工人 (橙色小人·消耗🧪肥料)', cost: 5000, workerType: 'fertilize', unlocked: false },
  { id: 'auto_pest', category: 'automation', name: '智能植保除虫工人 (红色小人·消耗🧴农药)', cost: 4500, workerType: 'pest', unlocked: false },

  { id: 'planter_worker_1', category: 'automation', name: '自动种植小人 #1 (紫色·策略播种)', cost: 4000, workerType: 'planter', planterIndex: 1, unlocked: false },
  { id: 'planter_worker_2', category: 'automation', name: '自动种植小人 #2 (紫色·策略播种)', cost: 7000, workerType: 'planter', planterIndex: 2, unlocked: false },
  { id: 'planter_worker_3', category: 'automation', name: '自动种植小人 #3 (紫色·策略播种)', cost: 12000, workerType: 'planter', planterIndex: 3, unlocked: false },
  { id: 'planter_worker_4', category: 'automation', name: '自动种植小人 #4 (紫色·策略播种)', cost: 18000, workerType: 'planter', planterIndex: 4, unlocked: false },
  { id: 'planter_worker_5', category: 'automation', name: '自动种植小人 #5 (紫色·策略播种)', cost: 25000, workerType: 'planter', planterIndex: 5, unlocked: false },

  { id: 'harvester_worker_1', category: 'automation', name: '自动收割小人 #1 (金黄·巡查成熟采收)', cost: 4500, workerType: 'harvester', harvesterIndex: 1, unlocked: false },
  { id: 'harvester_worker_2', category: 'automation', name: '自动收割小人 #2 (金黄·巡查成熟采收)', cost: 8000, workerType: 'harvester', harvesterIndex: 2, unlocked: false },
  { id: 'harvester_worker_3', category: 'automation', name: '自动收割小人 #3 (金黄·巡查成熟采收)', cost: 13500, workerType: 'harvester', harvesterIndex: 3, unlocked: false },
  { id: 'harvester_worker_4', category: 'automation', name: '自动收割小人 #4 (金黄·巡查成熟采收)', cost: 20000, workerType: 'harvester', harvesterIndex: 4, unlocked: false },
  { id: 'harvester_worker_5', category: 'automation', name: '自动收割小人 #5 (金黄·巡查成熟采收)', cost: 28000, workerType: 'harvester', harvesterIndex: 5, unlocked: false },

  { id: 'greenhouse', category: 'automation', name: '智能高透光温室系统 (免疫反季节负修正)', cost: 12000, unlocked: false },
  { id: 'workshop_expand', category: 'automation', name: '深加工生产线扩建 (+1加工槽位)', cost: 4500, unlocked: false }
];

export const ORDER_CLIENTS = [
  '阳光绿源商贸', '香格里拉大酒店', '中农鲜食加工部', '大宗进出口物产',
  '鲜达冷链物流', '都市生鲜连锁', '校园中央食堂', '社区团购联盟',
  '跨境农产品贸易行', '高端有机超市', '中央厨房配供中心', '预制菜产业园'
];

export const PRICING_FACTORS = [
  '天气', '季节', '区域产量', '全国库存', '仓储库存', '消费需求', '餐饮需求', '工业需求',
  '出口订单', '进口到岸价', '能源成本', '燃料成本', '人工成本', '化肥成本', '农药成本', '包装成本',
  '冷链成本', '物流运价', '汇率', '利率', '政策补贴', '关税政策', '环保政策', '病虫害',
  '疫病风险', '水资源', '极端气候', '土地面积', '播种面积', '收获面积', '品质结构', '替代品价格',
  '加工利润', '库存周期', '渠道库存', '零售价格', '订单积压', '期货基差', '市场情绪', '随机噪声'
];

export const MACRO_EVENTS = [
  { title: '全球粮食供应紧张', bias: 0.018, vol: 1.50, desc: '国际库存处于低位，中长期支撑农产品重心上移' },
  { title: '主产区丰收预期升温', bias: -0.014, vol: 1.35, desc: '种植面积扩张叠加风调雨顺，供给预期宽松' },
  { title: '极端干旱持续蔓延', bias: 0.016, vol: 1.55, desc: '主产区减产担忧持续发酵，远月溢价走阔' },
  { title: '消费复苏餐饮放量', bias: 0.012, vol: 1.25, desc: '餐饮与食品深加工采购积极，需求稳步回暖' },
  { title: '进出口贸易政策调整', bias: -0.010, vol: 1.45, desc: '贸易关税与检疫变化放大跨境报价波动' },
  { title: '能源农资成本上涨', bias: 0.013, vol: 1.30, desc: '化肥冷链与干线运费上升，推高种植成本底线' }
];

export const DAILY_HEADLINES = [
  { title: '气象台发布农业气象周报', text: '本周整体光温匹配良好，建议适时排灌防范局部病虫害。' },
  { title: '省城生鲜批发指数小幅震荡', text: '商超备货节奏稳健，优质精品农产溢价明显高于通货。' },
  { title: '远洋港集装箱运价指数更新', text: '国际航线运力紧张，出口型农产品基差波动加剧。' },
  { title: '深加工产业园开工率创新高', text: '果汁、酱料与礼盒订单充足，高阶原料收购积极。' },
  { title: '大宗期货交易所保证金提示', text: '临近交割日合约波动加大，请交易者提前做好备货或平仓。' },
  { title: '冷链物流骨干网提速扩容', text: '跨区域调运损耗进一步下降，鲜果蔬菜流通周期缩短。' },
  { title: '绿色农业种植补贴持续落地', text: '推行轮作与有机肥施用的合规农场享受品质与产量加成。' },
  { title: '农产品期现套利资金活跃', text: '40位专职套利者持续扫描四大市场价差，推动期现收敛。' }
];

export const ACHIEVEMENTS_DEF = [
  { id: 'first_harvest', title: '第一桶收成', desc: '累计收获 1 kg 农产品', metric: 'harvested', target: 1, reward: 500 },
  { id: 'big_harvest', title: '丰收达人', desc: '累计收获 1000 kg 农产品', metric: 'harvested', target: 1000, reward: 3000 },
  { id: 'trader', title: '市场玩家', desc: '累计现货销售 1000 件/kg', metric: 'sold', target: 1000, reward: 5000 },
  { id: 'factory', title: '加工厂主', desc: '累计完成 10 批深加工', metric: 'processed', target: 10, reward: 6000 },
  { id: 'contractor', title: '长期供应商', desc: '累计交付 5 笔商贸订单', metric: 'orders', target: 5, reward: 8000 },
  { id: 'builder', title: '基建达人', desc: '累计解锁 5 项扩建升级', metric: 'upgrades', target: 5, reward: 10000 }
] as const;

export const DAILY_TASKS_POOL = [
  { id: 'harvested', title: '收获农产品 (kg)', target: 120, reward: 350 },
  { id: 'sold', title: '完成现货销售 (件/kg)', target: 150, reward: 450 },
  { id: 'processed', title: '完成深加工生产 (批)', target: 2, reward: 500 },
  { id: 'orders', title: '完成商贸直供订单 (单)', target: 1, reward: 650 }
] as const;

export const ADMIN_PASSWORD = '715202';
export const FARM_PAGE_SIZE = 48;
export const TOTAL_PLOTS = 1000;
export const INITIAL_UNLOCKED_PLOTS = 32;
export const DAY_DURATION_REAL_SEC = 30;
export const QUALITY_RANKS: Record<string, number> = {
  '普通': 1,
  '标准': 2,
  '优质': 2,
  '精品': 3,
  '特级': 4
};

export function isToolItem(id: string): boolean {
  return SUPPLIES_CONFIG.tools.some(t => t.id === id);
}
export function isSeedItem(id: string): boolean {
  return SUPPLIES_CONFIG.seeds.some(s => s.id === id);
}
export function isSupplyItem(id: string): boolean {
  return isToolItem(id) || isSeedItem(id);
}
export function getSupplyDef(id: string): SupplyDef | null {
  return SUPPLIES_CONFIG.tools.find(t => t.id === id) || SUPPLIES_CONFIG.seeds.find(s => s.id === id) || null;
}
export function getProductConfig(id: string): (CropConfig | ProcessedGoodConfig | SupplyDef) | null {
  return CROPS_CONFIG[id] || PROCESSED_GOODS_CONFIG[id] || getSupplyDef(id);
}
export function getProductName(id: string): string {
  return getProductConfig(id)?.name || id;
}
export function getProductIcon(id: string): string {
  return getProductConfig(id)?.icon || '📦';
}
export function getAllMarketProductIds(): string[] {
  return [
    ...Object.keys(CROPS_CONFIG),
    ...Object.keys(PROCESSED_GOODS_CONFIG),
    ...SUPPLIES_CONFIG.tools.map(t => t.id),
    ...SUPPLIES_CONFIG.seeds.map(s => s.id)
  ];
}
export function getAllFuturesProductIds(): string[] {
  return [...Object.keys(CROPS_CONFIG), ...Object.keys(PROCESSED_GOODS_CONFIG)];
}
export function getItemUnitWeight(id: string): number {
  return isSupplyItem(id) ? 0.2 : 1.0;
}
export function getMarketUnit(id: string): '件' | 'kg' {
  return isSupplyItem(id) ? '件' : 'kg';
}
export function getQualityGrade(score: number): { grade: string; cls: string } {
  if (score >= 90) return { grade: '特级', cls: 'quality-epic' };
  if (score >= 75) return { grade: '精品', cls: 'quality-rare' };
  if (score >= 50) return { grade: '优质', cls: 'quality-good' };
  return { grade: '普通', cls: 'quality-normal' };
}
