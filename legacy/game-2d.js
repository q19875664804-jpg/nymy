/**
 * 《农业模拟 PRO v5.1.0 · 秒级K线与跨市场深度交易终端》
 * 核心引擎完整实现（修复全部12项核心Bug + 全品类订单簿 + 跨市场套利雷达 + 专业K线均线量能与十字光标）
 */

// ==========================================
// 1. 基础配置字典
// ==========================================
const SEASONS = ['春', '夏', '秋', '冬'];
const WEATHERS = [
    { name: '晴朗', icon: '☀️', waterLoss: 18, growthMod: 1.05, rain: 0, pestRisk: 0.12 },
    { name: '多云', icon: '⛅', waterLoss: 10, growthMod: 1.0, rain: 0, pestRisk: 0.08 },
    { name: '阴雨', icon: '🌧️', waterLoss: 0, growthMod: 0.95, rain: 25, pestRisk: 0.05 },
    { name: '暴雨', icon: '⛈️', waterLoss: 0, growthMod: 0.85, rain: 60, pestRisk: 0.02 },
    { name: '干旱', icon: '🏜️', waterLoss: 30, growthMod: 0.70, rain: 0, pestRisk: 0.25 }
];

// 作物字典 (17种农产品原粮)
const CROPS_CONFIG = {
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

// 农副深加工字典 (19种深加工品)
const PROCESSED_GOODS_CONFIG = {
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

// 农资与良种字典 (4种农资 + 17种良种)
const SUPPLIES_CONFIG = {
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

// 四大区域交易市场配置
const MARKETS_CONFIG = [
    {
        id: 'local',
        name: '本地农贸集市',
        shortName: '本地集市',
        description: '零运费，价格平稳，盘口深度适中',
        volatility: 0.08,
        transportCostRate: 0.0,
        bookLevels: 10,
        depthScale: 0.65,
        spreadScale: 1.05,
        crossImpact: 0.35
    },
    {
        id: 'city',
        name: '省城大宗批发大市场',
        shortName: '省城批发',
        description: '流动性深厚，吞吐量大，收取5%物流运费',
        volatility: 0.15,
        transportCostRate: 0.05,
        bookLevels: 10,
        depthScale: 1.45,
        spreadScale: 0.85,
        crossImpact: 0.70
    },
    {
        id: 'port',
        name: '远洋国际商贸物产港',
        shortName: '远洋商港',
        description: '国际行情驱动，波动剧烈溢价高，收取15%远洋运费',
        volatility: 0.26,
        transportCostRate: 0.15,
        bookLevels: 10,
        depthScale: 1.10,
        spreadScale: 1.25,
        crossImpact: 0.85
    },
    {
        id: 'factory',
        name: '绿色深加工产业园',
        shortName: '加工园区',
        description: '加工原料与成品集散中心，收取4%园区专线运费',
        volatility: 0.11,
        transportCostRate: 0.04,
        bookLevels: 10,
        depthScale: 0.95,
        spreadScale: 0.95,
        crossImpact: 0.50
    }
];

// 扩建升级配置
const UPGRADES_CONFIG = [
    // 农田扩建：从32块起步，14期扩建共+968块，最终精确达1000块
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

    // 深加工厂等级
    { id: 'workshop_level_2', category: 'automation', name: '加工厂 Lv.2（+1产线、单批×2、速度+10%）', cost: 9000, workshopLevel: 2, unlocked: false },
    { id: 'workshop_level_3', category: 'automation', name: '加工厂 Lv.3（+1产线、单批×3、速度+15%）', cost: 18000, workshopLevel: 3, unlocked: false },
    { id: 'workshop_level_4', category: 'automation', name: '加工厂 Lv.4（+1产线、单批×4、速度+20%）', cost: 35000, workshopLevel: 4, unlocked: false },
    { id: 'workshop_level_5', category: 'automation', name: '加工厂 Lv.5（+1产线、单批×6、速度+25%）', cost: 70000, workshopLevel: 5, unlocked: false },
    { id: 'workshop_level_6', category: 'automation', name: '加工厂 Lv.6（+1产线、单批×8、速度+30%）', cost: 140000, workshopLevel: 6, unlocked: false },
    { id: 'workshop_level_7', category: 'automation', name: '加工厂 Lv.7（+2产线、单批×10、速度+35%）', cost: 280000, workshopLevel: 7, unlocked: false },
    { id: 'workshop_level_8', category: 'automation', name: '加工厂 Lv.8（+2产线、单批×14、速度+40%）', cost: 550000, workshopLevel: 8, unlocked: false },

    // 仓库扩建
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

    // 自动化四项常规工人
    { id: 'auto_water', category: 'automation', name: '智能灌溉工人 (蓝色小人·消耗🪣水剂)', cost: 3500, workerType: 'water', unlocked: false },
    { id: 'auto_weed', category: 'automation', name: '全自动除草工人 (绿色小人·消耗🌿除草剂)', cost: 3000, workerType: 'weed', unlocked: false },
    { id: 'auto_fertilize', category: 'automation', name: '智能配方施肥工人 (橙色小人·消耗🧪肥料)', cost: 5000, workerType: 'fertilize', unlocked: false },
    { id: 'auto_pest', category: 'automation', name: '智能植保除虫工人 (红色小人·消耗🧴农药)', cost: 4500, workerType: 'pest', unlocked: false },

    // 自动种植小人 (1 - 5)
    { id: 'planter_worker_1', category: 'automation', name: '自动种植小人 #1 (紫色·策略播种)', cost: 4000, workerType: 'planter', planterIndex: 1, unlocked: false },
    { id: 'planter_worker_2', category: 'automation', name: '自动种植小人 #2 (紫色·策略播种)', cost: 7000, workerType: 'planter', planterIndex: 2, unlocked: false },
    { id: 'planter_worker_3', category: 'automation', name: '自动种植小人 #3 (紫色·策略播种)', cost: 12000, workerType: 'planter', planterIndex: 3, unlocked: false },
    { id: 'planter_worker_4', category: 'automation', name: '自动种植小人 #4 (紫色·策略播种)', cost: 18000, workerType: 'planter', planterIndex: 4, unlocked: false },
    { id: 'planter_worker_5', category: 'automation', name: '自动种植小人 #5 (紫色·策略播种)', cost: 25000, workerType: 'planter', planterIndex: 5, unlocked: false },

    // 自动收割小人 (1 - 5)
    { id: 'harvester_worker_1', category: 'automation', name: '自动收割小人 #1 (金黄·巡查成熟采收)', cost: 4500, workerType: 'harvester', harvesterIndex: 1, unlocked: false },
    { id: 'harvester_worker_2', category: 'automation', name: '自动收割小人 #2 (金黄·巡查成熟采收)', cost: 8000, workerType: 'harvester', harvesterIndex: 2, unlocked: false },
    { id: 'harvester_worker_3', category: 'automation', name: '自动收割小人 #3 (金黄·巡查成熟采收)', cost: 13500, workerType: 'harvester', harvesterIndex: 3, unlocked: false },
    { id: 'harvester_worker_4', category: 'automation', name: '自动收割小人 #4 (金黄·巡查成熟采收)', cost: 20000, workerType: 'harvester', harvesterIndex: 4, unlocked: false },
    { id: 'harvester_worker_5', category: 'automation', name: '自动收割小人 #5 (金黄·巡查成熟采收)', cost: 28000, workerType: 'harvester', harvesterIndex: 5, unlocked: false },

    // 设施基建
    { id: 'greenhouse', category: 'automation', name: '智能高透光温室系统 (免疫反季节负修正)', cost: 12000, unlocked: false },
    { id: 'workshop_expand', category: 'automation', name: '深加工生产线扩建 (+1加工槽位)', cost: 4500, unlocked: false }
];

// ==========================================
// 2. 游戏核心状态引擎
// ==========================================
class GameEngine {
    constructor() {
        this.saveVersion = 5.1;
        this.dayDurationRealSec = 30;
        this.timeSpeedMultiplier = 1; // 支持 1x / 2x / 4x / 0(暂停)
        this.multiAgentMarket = null;
        this.currentSpotKlineInterval = '1s';
        this.currentFutKlineInterval = '1s';
        this.currentSpotOrderType = 'market'; // market | limit | stop
        this.currentFutOrderType = 'market';  // market | limit | stop
        this.currentSpotLedgerTab = 'orders'; // orders | stops | fills
        this.currentFutLedgerTab = 'positions'; // positions | orders | stops | fills
        this.currentEcoFilter = 'all'; // all | farmer | merchant | fund | retail | bankrupt
        this.currentEcoSearch = '';
        this.currentEcoSort = 'equity'; // equity | pnl | liq | delivery
        this.currentEcoPage = 0;
        this.ecoPageSize = 24;
        this._lastChartDrawKey = '';
        this._lastFutChartDrawKey = '';
        this.timerInterval = null;
        this.animFrameId = null;
        this.canvas = null;
        this.ctx = null;
        this.selectedPlotIndex = -1;
        this.currentExpansionSubTab = 'land';
        this.currentSuppliesTab = 'tools';
        this.currentConfiguringPlanterIndex = null;
        this.currentConfiguringHarvesterIndex = null;
        this.currentSpotCategory = 'agri';
        this.currentSpotProductId = {
            agri: 'wheat',
            processed: 'flour',
            seeds: 'seed_wheat',
            tools: 'water_bucket',
            goods: 'flour'
        };
        this.currentFutureProductId = 'wheat';
        this.spotOrderBookLevels = 50;
        this.futOrderBookLevels = 50;
        this.futuresPosFilter = 'all'; // 默认展示全部品种持仓，防止遗漏交割
        this.farmPage = 0;
        this.farmPageSize = 48;
        this.isAdminUnlocked = false;
        this.isBatchPlantMode = false;
        this.plotLayout = [];
        this.workers = [];
        this._chartCrosshair = { 'market-chart': null, 'future-chart': null };
        this._chartCache = {};
        this._confirmCallback = null;

        this.state = this.getInitialState();
    }

    // 非阻塞式 Toast 消息提示
    showToast(msg, type = 'info', durationMs = 2800) {
        try {
            const container = document.getElementById('toast-container');
            if (!container) return;
            const item = document.createElement('div');
            item.className = `toast-item toast-${type}`;
            const iconMap = { success: '✅', error: '⚠️', warn: '📢', info: '💡' };
            item.innerHTML = `<span>${iconMap[type] || '💡'} ${msg}</span>`;
            container.appendChild(item);
            while (container.children.length > 4) {
                container.removeChild(container.children[0]);
            }
            setTimeout(() => {
                if (item.parentNode) item.parentNode.removeChild(item);
            }, durationMs);
        } catch (e) {}
    }

    // 内置非阻塞确认框
    showConfirm(title, message, onConfirm) {
        const modal = document.getElementById('modal-confirm-dialog');
        if (!modal) {
            if (typeof onConfirm === 'function') onConfirm();
            return;
        }
        document.getElementById('confirm-dialog-title').innerText = title || '⚠️ 操作确认';
        document.getElementById('confirm-dialog-message').innerText = message || '';
        this._confirmCallback = onConfirm;
        modal.classList.remove('hidden');
    }

    getInitialState() {
        return {
            time: {
                year: 1,
                seasonIndex: 0,
                day: 1,
                hour: 8,
                minute: 0,
                totalDaysPassed: 1,
                lastRealTimestamp: Date.now()
            },
            cash: 5000,
            weather: WEATHERS[0],
            weatherForecast: [WEATHERS[0], WEATHERS[1], WEATHERS[2]],
            // 修复 Bug #8：初始解锁 32 块耕地（配合14期扩建 968 块 = 1000 块）
            plots: this.createInitialPlots(1000, 32),
            warehouse: {
                maxWeight: 600,
                maxSlots: 14,
                capacityUpgradeCap: 1000000,
                items: [
                    { id: 'init_item_1', cropId: 'water_bucket', quantity: 20, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
                    { id: 'init_item_2', cropId: 'fertilizer_pack', quantity: 10, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
                    { id: 'init_item_3', cropId: 'weed_tool', quantity: 15, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
                    { id: 'init_item_4', cropId: 'pest_spray', quantity: 10, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
                    { id: 'init_seed_1', cropId: 'seed_wheat', quantity: 16, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 },
                    { id: 'init_seed_2', cropId: 'seed_corn', quantity: 10, qualityScore: 80, qualityGrade: '标准', storedDay: 1, reservedForContract: 0 }
                ]
            },
            markets: this.createInitialMarkets(),
            spotLimitOrders: [],
            spotStopOrders: [],
            spotFills: [],
            futures: {
                available: [],
                holdings: [],
                quotes: {},
                positions: [],
                openOrders: [],
                stopOrders: [],
                fills: [],
                insuranceFund: 500000,
                cashSettlement: 0
            },
            orders: [],
            workshop: {
                level: 1,
                maxSlots: 1,
                batchSize: 1,
                speedMultiplier: 1,
                efficiency: 1,
                runningLines: []
            },
            upgrades: JSON.parse(JSON.stringify(UPGRADES_CONFIG)),
            workerUpgrades: {
                water: { level: 1 },
                weed: { level: 1 },
                fertilize: { level: 1 },
                pest: { level: 1 },
                planter_1: { level: 1, assignedCrop: 'wheat', assignedRows: 'all' },
                planter_2: { level: 1, assignedCrop: 'corn', assignedRows: 'all' },
                planter_3: { level: 1, assignedCrop: 'tomato', assignedRows: 'all' },
                planter_4: { level: 1, assignedCrop: 'strawberry', assignedRows: 'all' },
                planter_5: { level: 1, assignedCrop: 'potato', assignedRows: 'all' },
                harvester_1: { level: 1, assignedRows: 'all' },
                harvester_2: { level: 1, assignedRows: 'all' },
                harvester_3: { level: 1, assignedRows: 'all' },
                harvester_4: { level: 1, assignedRows: 'all' },
                harvester_5: { level: 1, assignedRows: 'all' }
            },
            finance: {
                totalRevenue: 0,
                totalExpense: 0,
                yesterdayStorageCost: 0
            },
            logs: [],
            news: [],
            marketFactors: {},
            progression: {
                level: 1,
                xp: 0,
                xpToNext: 500,
                daily: { harvested: 0, sold: 0, processed: 0, orders: 0 },
                lifetime: { harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 },
                dailyTasks: [],
                achievements: [],
                event: null
            }
        };
    }

    createInitialPlots(total, initialUnlocked) {
        const plots = [];
        for (let i = 0; i < total; i++) {
            plots.push({
                id: i,
                unlocked: i < initialUnlocked,
                crop: null,
                soilFertility: 80,
                soilWater: 65,
                weeds: 0,
                pests: 0,
                consecutiveCropsCount: 0,
                lastHarvestedCropId: null
            });
        }
        return plots;
    }

    isSupplyItem(itemId) {
        return !!SUPPLIES_CONFIG.tools.find(x => x.id === itemId) || !!SUPPLIES_CONFIG.seeds.find(x => x.id === itemId);
    }

    isToolItem(itemId) {
        return !!SUPPLIES_CONFIG.tools.find(x => x.id === itemId);
    }

    isSeedItem(itemId) {
        return !!SUPPLIES_CONFIG.seeds.find(x => x.id === itemId);
    }

    getSupplyDef(itemId) {
        return SUPPLIES_CONFIG.tools.find(x => x.id === itemId) || SUPPLIES_CONFIG.seeds.find(x => x.id === itemId) || null;
    }

    getMarketProductConfig(prodId) {
        return CROPS_CONFIG[prodId] || PROCESSED_GOODS_CONFIG[prodId] || this.getSupplyDef(prodId);
    }

    getAllMarketProductIds() {
        return Object.keys(CROPS_CONFIG).concat(
            Object.keys(PROCESSED_GOODS_CONFIG),
            SUPPLIES_CONFIG.tools.map(x => x.id),
            SUPPLIES_CONFIG.seeds.map(x => x.id)
        );
    }

    getAllFuturesProductIds() {
        return Object.keys(CROPS_CONFIG).concat(Object.keys(PROCESSED_GOODS_CONFIG));
    }

    getMarketCategory(prodId) {
        return CROPS_CONFIG[prodId] ? 'agri' : 'goods';
    }

    matchesSpotFilter(prodId, filterCat) {
        if (filterCat === 'agri') return !!CROPS_CONFIG[prodId];
        if (filterCat === 'processed') return !!PROCESSED_GOODS_CONFIG[prodId];
        if (filterCat === 'seeds') return this.isSeedItem(prodId);
        if (filterCat === 'tools') return this.isToolItem(prodId);
        if (filterCat === 'goods') return !CROPS_CONFIG[prodId];
        return true;
    }

    getMarketUnit(prodId) {
        return this.isSupplyItem(prodId) ? '件' : 'kg';
    }

    createInitialMarkets() {
        const data = {};
        const allProducts = this.getAllMarketProductIds();

        MARKETS_CONFIG.forEach(m => {
            data[m.id] = {
                klineHistory: {},
                currentPrices: {},
                yesterdayPrices: {},
                quotasLeft: {},
                status: {},
                demandPressure: {},
                supplyPressure: {},
                dailyBuyVolume: {},
                dailySellVolume: {},
                rejectReason: {},
                trendBias: {},
                volatilityBoost: {},
                marketCategory: {}
            };

            allProducts.forEach(prodId => {
                const cfg = this.getMarketProductConfig(prodId);
                const base = cfg.basePrice || cfg.price || 10;
                // 区域初始结构性价差：港口偏高、产地集市偏低、加工园对加工品有特色定价
                const regionBias = m.id === 'port' ? 1.04 : m.id === 'city' ? 1.02 : m.id === 'factory' ? 1.01 : 0.99;
                const klines = [];
                let prevClose = +(base * regionBias).toFixed(2);

                for (let d = 30; d >= 1; d--) {
                    const open = prevClose;
                    const changePercent = (Math.random() - 0.492) * (m.volatility * 1.35);
                    const close = parseFloat(Math.max(1.0, open * (1 + changePercent)).toFixed(2));
                    const high = parseFloat((Math.max(open, close) + Math.random() * (open * 0.04)).toFixed(2));
                    const low = parseFloat(Math.max(0.5, Math.min(open, close) - Math.random() * (open * 0.04)).toFixed(2));
                    const volume = Math.floor(150 + Math.random() * 850);

                    klines.push({ open, high, low, close, volume, day: 31 - d });
                    prevClose = close;
                }

                data[m.id].klineHistory[prodId] = klines;
                data[m.id].currentPrices[prodId] = prevClose;
                data[m.id].marketCategory[prodId] = this.getMarketCategory(prodId);
                data[m.id].yesterdayPrices[prodId] = klines[klines.length - 2].close;
                data[m.id].quotasLeft[prodId] = Infinity;
                data[m.id].demandPressure[prodId] = 0;
                data[m.id].supplyPressure[prodId] = 0;
                data[m.id].dailyBuyVolume[prodId] = 0;
                data[m.id].dailySellVolume[prodId] = 0;
                data[m.id].status[prodId] = 'normal';
                data[m.id].rejectReason[prodId] = '正常流通收购中';
                data[m.id].trendBias[prodId] = 0;
                data[m.id].volatilityBoost[prodId] = 1;
            });
        });
        return data;
    }

    // ==========================================
    // 3. 游戏主循环生命周期
    // ==========================================
    init() {
        this.loadGame();
        if (!this.state.futures.quotes || Object.keys(this.state.futures.quotes).length === 0) {
            this.generateDailyFuturesContracts();
        }
        this.checkOfflineProgress();
        this.setupCanvas();
        this.setupChartCrosshairs();
        this.rebuildWorkers();
        this.bindEvents();

        if (this.state.futures.available.length === 0) {
            this.generateDailyFuturesContracts();
        }
        if (this.state.orders.length === 0) {
            this.generateDailyOrders();
        }

        // 启动多智能体全品类交易市场引擎
        try {
            this.multiAgentMarket = new MultiAgentMarket(this);
            this.multiAgentMarket.bootstrap(16);
            this.addLog(`多智能体深度交易市场已启动：覆盖全部 ${this.getAllMarketProductIds().length} 种商品与 4 大区域市场。`);
        } catch (e) {
            console.warn('MultiAgentMarket init failed', e);
            this.addLog('多智能体市场引擎启动异常，回退为基础定价引擎。');
        }

        this.updateUI();

        const tickRateMs = 100;
        if (this.timerInterval) clearInterval(this.timerInterval);
        this.timerInterval = setInterval(() => {
            this.tick(tickRateMs / 1000);
        }, tickRateMs);

        let lastFrameTime = performance.now();
        const loop = (now) => {
            const dt = Math.min(0.1, (now - lastFrameTime) / 1000);
            lastFrameTime = now;
            if (this.timeSpeedMultiplier > 0) {
                this.updateWorkers(dt * Math.min(2.5, this.timeSpeedMultiplier));
            }
            const farmTab = document.getElementById('tab-farm');
            if (farmTab && farmTab.classList.contains('active')) {
                this.renderCanvas();
            }
            this.animFrameId = requestAnimationFrame(loop);
        };
        if (this.animFrameId) cancelAnimationFrame(this.animFrameId);
        this.animFrameId = requestAnimationFrame(loop);

        const audioBtn = document.getElementById('btn-audio-toggle');
        if (audioBtn && window.soundEngine) {
            audioBtn.innerText = window.soundEngine.isMuted ? '🔇' : '🔊';
        }
        this.addLog('农业模拟 PRO v5.1.0 纯 HTML5 网页版引擎就绪。跨市场套利雷达与全品类深度盘口已激活。');
    }

    tick(secondsElapsed) {
        if (this.timeSpeedMultiplier > 0) {
            const effectiveSec = secondsElapsed * this.timeSpeedMultiplier;
            const minutesPerSecond = (24 * 60) / this.dayDurationRealSec;
            if (this._minuteFrac == null) this._minuteFrac = 0;
            this._minuteFrac += effectiveSec * minutesPerSecond;
            const wholeMin = Math.floor(this._minuteFrac);
            if (wholeMin > 0) {
                this.state.time.minute += wholeMin;
                this._minuteFrac -= wholeMin;
            }

            if (this.state.time.minute >= 60) {
                this.state.time.hour += Math.floor(this.state.time.minute / 60);
                this.state.time.minute = this.state.time.minute % 60;
            }

            if (this.state.time.hour >= 24) {
                this.state.time.hour = 0;
                this.progressNewDay();
            }
        }

        // 多智能体市场独立撮合
        if (this.multiAgentMarket) {
            this.multiAgentMarket.tick(secondsElapsed);
        }

        // 实时检查期货持仓强平线（防止盘中穿仓）
        this.checkIntradayFuturesRisk();

        // 300ms 刷新一次行情 UI 与盘口
        if (this._lastMarketUiMs == null) this._lastMarketUiMs = 0;
        this._lastMarketUiMs += secondsElapsed * 1000;
        if (this._lastMarketUiMs >= 300) {
            this._lastMarketUiMs = 0;
            try { this.refreshMarketQuotesOnly(); } catch (e) {}
        }

        this.state.time.lastRealTimestamp = Date.now();
        this.updateTopBarUI();
    }

    toggleTimeSpeed() {
        const speeds = [1, 2, 4, 0];
        const idx = speeds.indexOf(this.timeSpeedMultiplier);
        this.timeSpeedMultiplier = speeds[(idx + 1) % speeds.length];
        const btn = document.getElementById('btn-speed-toggle');
        if (btn) {
            btn.innerText = this.timeSpeedMultiplier === 0 ? '⏸️ 暂停' : `⏱️ ${this.timeSpeedMultiplier}x`;
        }
        window.soundEngine.playClick();
        this.showToast(
            this.timeSpeedMultiplier === 0
                ? '游戏日历时间已暂停（盘口仍可自由挂单交易）'
                : `时间流逝速度已切换为 ${this.timeSpeedMultiplier}x 倍速`,
            'info',
            1800
        );
    }

    calculateTotalNetWorth() {
        let net = this.state.cash || 0;
        // 加上限价买单冻结资金
        (this.state.spotLimitOrders || []).forEach(o => {
            if (o.side === 'buy' && o.remaining > 0 && o.frozenCash > 0) {
                net += o.frozenCash;
            }
        });
        // 加上仓库库存市值（按本地市场现价估算）
        (this.state.warehouse?.items || []).forEach(it => {
            const px = this.getRawMarketPrice(it.cropId, 'local');
            net += it.quantity * px;
        });
        // 加上期货挂单冻结保证金
        (this.state.futures?.openOrders || []).forEach(o => {
            if (o.positionAction === 'open' && o.remaining > 0 && o.frozenMargin > 0) {
                net += o.frozenMargin;
            }
        });
        // 加上期货持仓权益 (保证金 + 按标记价格 Mark Price 计算的浮动盈亏)
        (this.state.futures?.positions || []).forEach(p => {
            const q = this.state.futures?.quotes?.[p.productId];
            const markPx = q ? (q.markPrice || q.price) : p.entryPrice;
            const size = ((q && q.contractSize) || 100) * p.contracts;
            const pnl = (markPx - p.entryPrice) * size * (p.side === 'long' ? 1 : -1);
            net += Math.max(0, p.margin + pnl);
        });
        return Math.round(net);
    }

    progressNewDay() {
        this.state.time.day += 1;
        this.state.time.totalDaysPassed += 1;

        if (this.state.time.day > 30) {
            this.state.time.day = 1;
            this.state.time.seasonIndex = (this.state.time.seasonIndex + 1) % 4;
            if (this.state.time.seasonIndex === 0) {
                this.state.time.year += 1;
            }
            this.addLog(`季节轮替：已步入【${SEASONS[this.state.time.seasonIndex]}季】，请根据季节适宜性调整播种品种。`);
        }

        this.state.weather = this.state.weatherForecast.shift() || WEATHERS[0];
        const randWeather = WEATHERS[Math.floor(Math.random() * WEATHERS.length)];
        this.state.weatherForecast.push(randWeather);

        this.processPlotsDailyGrowth();
        this.processWarehouseDaily();
        this.processWorkshopDaily();
        this.processMarketDailyPrices();
        this.processFuturesDailyCheck();
        this.processOrdersDailyCheck();
        this.processDailyEvent();
        this.resetDailyProgress();

        this.saveGame();
        this.updateUI();
        this.addLog(`第 ${this.state.time.totalDaysPassed} 天开始。今日天气：${this.state.weather.icon} ${this.state.weather.name}。`);
    }

    // ==========================================
    // 4. 成长体系、每日目标自动发奖与自动化农工
    // ==========================================
    ensureProgression() {
        const p = this.state.progression || {};
        this.state.progression = {
            level: p.level || 1,
            xp: p.xp || 0,
            xpToNext: p.xpToNext || 500,
            daily: Object.assign({ harvested: 0, sold: 0, processed: 0, orders: 0 }, p.daily || {}),
            lifetime: Object.assign({ harvested: 0, sold: 0, processed: 0, orders: 0, upgrades: 0 }, p.lifetime || {}),
            dailyTasks: Array.isArray(p.dailyTasks) ? p.dailyTasks : [],
            achievements: Array.isArray(p.achievements) ? p.achievements : [],
            event: p.event || null
        };
        if (!this.state.progression.dailyTasks.length) this.generateDailyTasks();
    }

    generateDailyTasks() {
        const p = this.state.progression;
        const types = [
            ['harvested', '收获农产品 (kg)', 120, 350],
            ['sold', '完成现货销售 (件/kg)', 150, 450],
            ['processed', '完成深加工生产 (批)', 2, 500],
            ['orders', '完成商贸直供订单 (单)', 1, 650]
        ];
        p.dailyTasks = types
            .sort(() => Math.random() - 0.5)
            .slice(0, 3)
            .map((t, i) => ({
                id: 'task_' + Date.now() + '_' + i,
                type: t[0],
                name: t[1],
                target: t[2],
                reward: t[3],
                done: false
            }));
    }

    resetDailyProgress() {
        this.ensureProgression();
        this.state.progression.daily = { harvested: 0, sold: 0, processed: 0, orders: 0 };
        this.generateDailyTasks();
    }

    // 修复 Bug #9：达标时自动发放每日经营目标奖金
    gainXP(amount, stat, delta = 0) {
        this.ensureProgression();
        const p = this.state.progression;
        if (stat) {
            p.daily[stat] = (p.daily[stat] || 0) + delta;
            p.lifetime[stat] = (p.lifetime[stat] || 0) + delta;
        }
        p.xp += Math.max(0, amount);

        // 检查并发放每日目标奖励
        if (Array.isArray(p.dailyTasks)) {
            p.dailyTasks.forEach(t => {
                const curVal = p.daily[t.type] || 0;
                if (!t.done && curVal >= t.target) {
                    t.done = true;
                    this.state.cash += t.reward;
                    this.state.finance.totalRevenue += t.reward;
                    window.soundEngine.playCoin();
                    this.addLog(`🎯 每日目标达成：【${t.name}】完成，获得现金奖励 +¥${t.reward.toLocaleString()}！`);
                    this.showToast(`每日目标完成：${t.name}，奖励 +¥${t.reward.toLocaleString()}`, 'success');
                }
            });
        }

        while (p.xp >= p.xpToNext) {
            p.xp -= p.xpToNext;
            p.level += 1;
            p.xpToNext = Math.round(p.xpToNext * 1.22);
            const bonus = p.level * 800;
            this.state.cash += bonus;
            this.state.finance.totalRevenue += bonus;
            this.addLog(`🎉 农场经营等级提升至 Lv.${p.level}！获得升级发展奖金 ¥${bonus.toLocaleString()}。`);
            this.showToast(`🎉 升级至 Lv.${p.level}！奖励 ¥${bonus.toLocaleString()}`, 'success');
            window.soundEngine.playCoin();
        }
        this.checkAchievements();
    }

    checkAchievements() {
        this.ensureProgression();
        const p = this.state.progression;
        const defs = [
            ['first_harvest', '第一桶收成', p.lifetime.harvested >= 1, 500],
            ['big_harvest', '丰收达人', p.lifetime.harvested >= 1000, 3000],
            ['trader', '市场玩家', p.lifetime.sold >= 1000, 5000],
            ['factory', '加工厂主', p.lifetime.processed >= 10, 6000],
            ['contractor', '长期供应商', p.lifetime.orders >= 5, 8000],
            ['builder', '基建达人', p.lifetime.upgrades >= 5, 10000]
        ];
        defs.forEach(d => {
            if (d[2] && !p.achievements.includes(d[0])) {
                p.achievements.push(d[0]);
                this.state.cash += d[3];
                this.state.finance.totalRevenue += d[3];
                this.addLog(`🏆 成就解锁：【${d[1]}】，获得成就奖金 ¥${d[3].toLocaleString()}！`);
                this.showToast(`🏆 解锁成就：${d[1]} (+¥${d[3].toLocaleString()})`, 'success');
            }
        });
    }

    processDailyEvent() {
        this.ensureProgression();
        if (Math.random() > 0.30) {
            this.state.progression.event = null;
            return;
        }
        const events = [
            {
                title: '🌧️ 充沛春雨过境',
                desc: '天然降水让全部已开拓农田获得额外水分补充。',
                effect: () => {
                    this.state.plots.forEach(x => {
                        if (x.unlocked) x.soilWater = Math.min(100, x.soilWater + 20);
                    });
                }
            },
            {
                title: '📈 城市餐饮旺季',
                desc: '餐饮需求激增，农产品与深加工食品买盘升温。',
                effect: () => {
                    Object.values(this.state.markets).forEach(m =>
                        Object.keys(CROPS_CONFIG).forEach(id => {
                            m.demandPressure[id] = Math.min(0.25, (m.demandPressure[id] || 0) + 0.05);
                        })
                    );
                }
            },
            {
                title: '🚚 干线物流补贴',
                desc: '跨城农产品冷链绿色通道开启，贸易活跃度提升。',
                effect: () => {}
            },
            {
                title: '🌱 惠农专项补贴',
                desc: '农业部门发放现代化经营扶持补贴 +¥3,000。',
                effect: () => {
                    this.state.cash += 3000;
                    this.state.finance.totalRevenue += 3000;
                }
            },
            {
                title: '🐛 季节性虫害预警',
                desc: '虫害风险小幅升高，请留意植保液储备或开启自动除虫。',
                effect: () => {
                    this.state.plots.forEach(x => {
                        if (x.unlocked) x.pests = Math.min(40, x.pests + 10);
                    });
                }
            }
        ];
        const e = events[Math.floor(Math.random() * events.length)];
        e.effect();
        this.state.progression.event = e.title + '：' + e.desc;
        this.addLog(`📢 今日经营事件：${e.title} — ${e.desc}`);
        this.addNews(e.title, e.desc);
    }

    renderProgressionUI() {
        this.ensureProgression();
        const p = this.state.progression;
        const lv = document.getElementById('farm-level-val');
        if (!lv) return;
        lv.innerText = `Lv.${p.level}`;
        document.getElementById('farm-xp-val').innerText = `${p.xp.toLocaleString()} / ${p.xpToNext.toLocaleString()} XP`;
        document.getElementById('farm-xp-bar').style.width = Math.min(100, (p.xp / p.xpToNext) * 100) + '%';
        const event = document.getElementById('farm-event-box');
        if (event) event.innerText = p.event || '今日暂无特殊事件，稳健经营也是一种策略。';
        const taskBox = document.getElementById('farm-task-list');
        if (taskBox) {
            taskBox.innerHTML = p.dailyTasks
                .map(t => {
                    const v = p.daily[t.type] || 0;
                    const done = t.done || v >= t.target;
                    return `<div class="farm-task ${done ? 'done' : ''}"><span>${done ? '✅' : '◻️'} ${t.name} (${Math.min(v, t.target)}/${t.target})</span><b>${done ? '已领奖' : '+¥' + t.reward.toLocaleString()}</b></div>`;
                })
                .join('');
        }
        const ach = document.getElementById('farm-achievement-list');
        if (ach) {
            const names = {
                first_harvest: '第一桶收成',
                big_harvest: '丰收达人',
                trader: '市场玩家',
                factory: '加工厂主',
                contractor: '长期供应商',
                builder: '基建达人'
            };
            ach.innerHTML = Object.entries(names)
                .map(([id, n]) => `<span class="achievement-chip ${p.achievements.includes(id) ? 'unlocked' : ''}">${p.achievements.includes(id) ? '🏆' : '🔒'} ${n}</span>`)
                .join('');
        }
    }

    rebuildWorkers() {
        this.workers = [];
        const baseWorkers = [
            { type: 'water', upgradeId: 'auto_water', color: '#5e81ac', label: '浇水中', reqItem: 'water_bucket' },
            { type: 'weed', upgradeId: 'auto_weed', color: '#4ec985', label: '除草中', reqItem: 'weed_tool' },
            { type: 'fertilize', upgradeId: 'auto_fertilize', color: '#ebcb8b', label: '施肥中', reqItem: 'fertilizer_pack' },
            { type: 'pest', upgradeId: 'auto_pest', color: '#f06568', label: '驱虫中', reqItem: 'pest_spray' }
        ];

        let slotIndex = 0;
        baseWorkers.forEach(w => {
            if (this.isUpgradeUnlocked(w.upgradeId)) {
                const conf = this.state.workerUpgrades[w.type] || { level: 1 };
                const level = conf.level;
                const speed = 130 * (1 + (level - 1) * 0.35);
                const duration = Math.max(0.45, 1.9 / (1 + (level - 1) * 0.35));

                this.workers.push({
                    id: w.type,
                    type: w.type,
                    color: w.color,
                    label: w.label,
                    reqItem: w.reqItem,
                    level,
                    speed,
                    workDuration: duration,
                    x: 28 + (slotIndex % 6) * 48,
                    y: 16 + Math.floor(slotIndex / 6) * 18,
                    targetX: 28 + (slotIndex % 6) * 48,
                    targetY: 16 + Math.floor(slotIndex / 6) * 18,
                    targetPlotIndex: -1,
                    state: 'idle',
                    idleReason: '待命中',
                    workTimer: 0,
                    bobAnim: Math.random() * Math.PI
                });
                slotIndex++;
            }
        });

        for (let i = 1; i <= 5; i++) {
            const pId = `planter_worker_${i}`;
            if (this.isUpgradeUnlocked(pId)) {
                const conf = this.state.workerUpgrades[`planter_${i}`] || { level: 1, assignedCrop: 'wheat', assignedRows: 'all' };
                const level = conf.level;
                const speed = 120 * (1 + (level - 1) * 0.35);
                const duration = Math.max(0.45, 2.0 / (1 + (level - 1) * 0.35));

                this.workers.push({
                    id: `planter_${i}`,
                    type: 'planter',
                    planterIndex: i,
                    color: '#b48ead',
                    label: `播种(${CROPS_CONFIG[conf.assignedCrop]?.name || '作物'})`,
                    assignedCrop: conf.assignedCrop,
                    assignedRows: conf.assignedRows,
                    level,
                    speed,
                    workDuration: duration,
                    x: 28 + (slotIndex % 6) * 48,
                    y: 16 + Math.floor(slotIndex / 6) * 18,
                    targetX: 28 + (slotIndex % 6) * 48,
                    targetY: 16 + Math.floor(slotIndex / 6) * 18,
                    targetPlotIndex: -1,
                    state: 'idle',
                    idleReason: '待命中',
                    workTimer: 0,
                    bobAnim: Math.random() * Math.PI
                });
                slotIndex++;
            }
        }

        for (let i = 1; i <= 5; i++) {
            const hId = `harvester_worker_${i}`;
            if (this.isUpgradeUnlocked(hId)) {
                const conf = this.state.workerUpgrades[`harvester_${i}`] || { level: 1, assignedRows: 'all' };
                const level = conf.level;
                const speed = 125 * (1 + (level - 1) * 0.35);
                const duration = Math.max(0.45, 1.8 / (1 + (level - 1) * 0.35));

                this.workers.push({
                    id: `harvester_${i}`,
                    type: 'harvester',
                    harvesterIndex: i,
                    color: '#e5a440',
                    label: '采收中',
                    assignedRows: conf.assignedRows,
                    level,
                    speed,
                    workDuration: duration,
                    x: 28 + (slotIndex % 6) * 48,
                    y: 16 + Math.floor(slotIndex / 6) * 18,
                    targetX: 28 + (slotIndex % 6) * 48,
                    targetY: 16 + Math.floor(slotIndex / 6) * 18,
                    targetPlotIndex: -1,
                    state: 'idle',
                    idleReason: '待命中',
                    workTimer: 0,
                    bobAnim: Math.random() * Math.PI
                });
                slotIndex++;
            }
        }
    }

    // 修复 Bug #7：支持跨页全田巡检 + 页内坐标映射
    _findWorkerTargetPlot(w) {
        const pageSize = this.farmPageSize || 48;
        const pageStart = this.farmPage * pageSize;
        const pageEnd = pageStart + pageSize;

        // 优先检查当前页的地块，其次检查全田其它已解锁地块
        const indices = [];
        for (let i = pageStart; i < Math.min(this.state.plots.length, pageEnd); i++) indices.push(i);
        for (let i = 0; i < this.state.plots.length; i++) {
            if (i < pageStart || i >= pageEnd) indices.push(i);
        }

        let foundCondition = false;
        let hasResource = true;
        let resourceFailReason = '待命中';
        let noCondReason = '待命中';

        if (w.type === 'water') {
            hasResource = this.getWarehouseItemCount(w.reqItem) > 0;
            noCondReason = '无缺水地块';
            resourceFailReason = '缺少🪣水剂';
        } else if (w.type === 'weed') {
            hasResource = this.getWarehouseItemCount(w.reqItem) > 0;
            noCondReason = '田间无杂草';
            resourceFailReason = '缺少🌿除草剂';
        } else if (w.type === 'fertilize') {
            hasResource = this.getWarehouseItemCount(w.reqItem) > 0;
            noCondReason = '养分充足';
            resourceFailReason = '缺少🧪肥料';
        } else if (w.type === 'pest') {
            hasResource = this.getWarehouseItemCount(w.reqItem) > 0;
            noCondReason = '田间无虫害';
            resourceFailReason = '缺少🧴农药';
        } else if (w.type === 'planter') {
            const seedItemId = `seed_${w.assignedCrop}`;
            hasResource = this.getWarehouseItemCount(seedItemId) > 0;
            const cropName = CROPS_CONFIG[w.assignedCrop]?.name || '作物';
            noCondReason = '无空闲待播地';
            resourceFailReason = `缺少${cropName}种`;
        } else if (w.type === 'harvester') {
            const totalW = this.getWarehouseTotalWeight();
            const isFull = totalW >= this.state.warehouse.maxWeight;
            hasResource = !isFull;
            noCondReason = '无成熟作物';
            resourceFailReason = '仓库已满仓';
        }

        for (const idx of indices) {
            const plot = this.state.plots[idx];
            if (!plot || !plot.unlocked) continue;
            let matches = false;
            if (w.type === 'water') matches = plot.soilWater < 55;
            else if (w.type === 'weed') matches = plot.weeds > 0;
            else if (w.type === 'fertilize') matches = plot.soilFertility < 65;
            else if (w.type === 'pest') matches = plot.pests > 0;
            else if (w.type === 'planter') matches = !plot.crop && this.isPlotInAssignedRows(idx, w.assignedRows);
            else if (w.type === 'harvester') matches = !!(plot.crop && plot.crop.stage === 'mature' && this.isPlotInAssignedRows(idx, w.assignedRows));

            if (matches) {
                foundCondition = true;
                const isBusy = this.workers.some(other => other !== w && other.targetPlotIndex === idx);
                if (!isBusy && hasResource) {
                    // 获取该地块在画布上的映射位置（若在非当前页则映射到页内对应格位）
                    const localIdx = idx % pageSize;
                    const layout = this.plotLayout.find(l => (l.plotIndex % pageSize) === localIdx) || this.plotLayout[0];
                    return {
                        plotIndex: idx,
                        x: layout ? layout.x + layout.size / 2 : 120,
                        y: layout ? layout.y + layout.size / 2 : 120,
                        reason: ''
                    };
                }
            }
        }

        return {
            plotIndex: -1,
            reason: !foundCondition ? noCondReason : (!hasResource ? resourceFailReason : '待命中')
        };
    }

    updateWorkers(dt) {
        if (!this.plotLayout || this.plotLayout.length === 0) return;

        this.workers.forEach(w => {
            w.bobAnim += dt * 6;

            if (w.state === 'idle') {
                const res = this._findWorkerTargetPlot(w);
                if (res.plotIndex !== -1) {
                    w.targetPlotIndex = res.plotIndex;
                    w.targetX = res.x;
                    w.targetY = res.y;
                    w.state = 'walking';
                    w.idleReason = '';
                } else {
                    w.idleReason = res.reason;
                }
            } else if (w.state === 'walking') {
                const dx = w.targetX - w.x;
                const dy = w.targetY - w.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const step = w.speed * dt;

                if (dist <= step || dist < 4) {
                    w.x = w.targetX;
                    w.y = w.targetY;
                    w.state = 'working';
                    w.workTimer = 0;
                } else {
                    w.x += (dx / dist) * step;
                    w.y += (dy / dist) * step;
                }
            } else if (w.state === 'working') {
                w.workTimer += dt;
                if (w.workTimer >= w.workDuration) {
                    const plot = this.state.plots[w.targetPlotIndex];
                    if (plot && plot.unlocked) {
                        if (w.type === 'water') {
                            if (this.consumeWarehouseItem(w.reqItem, 1)) {
                                plot.soilWater = Math.min(100, plot.soilWater + 40);
                                window.soundEngine.playWater();
                            }
                        } else if (w.type === 'weed') {
                            if (this.consumeWarehouseItem(w.reqItem, 1)) {
                                plot.weeds = 0;
                                window.soundEngine.playWeed();
                            }
                        } else if (w.type === 'fertilize') {
                            if (this.consumeWarehouseItem(w.reqItem, 1)) {
                                plot.soilFertility = Math.min(100, plot.soilFertility + 35);
                                window.soundEngine.playPlant();
                            }
                        } else if (w.type === 'pest') {
                            if (this.consumeWarehouseItem(w.reqItem, 1)) {
                                plot.pests = 0;
                                window.soundEngine.playPest();
                            }
                        } else if (w.type === 'planter') {
                            const seedItemId = `seed_${w.assignedCrop}`;
                            if (!plot.crop && this.consumeWarehouseItem(seedItemId, 1)) {
                                this.plantCropInternal(w.targetPlotIndex, w.assignedCrop);
                                window.soundEngine.playPlant();
                            }
                        } else if (w.type === 'harvester') {
                            this.harvestPlot(w.targetPlotIndex, true);
                        }
                    }

                    w.targetPlotIndex = -1;
                    w.state = 'idle';
                    w.workTimer = 0;
                }
            }
        });
    }

    // 修复 Bug #7：按每页内部行号 (0~11行) 判定管辖区域，兼容全部1000块地
    isPlotInAssignedRows(plotIndex, rowConfig) {
        if (!rowConfig || rowConfig === 'all') return true;
        const pageSize = this.farmPageSize || 48;
        const localIdx = plotIndex % pageSize;
        const row = Math.floor(localIdx / 4); // 0 ~ 11
        if (rowConfig === 'row_1_3') return row >= 0 && row <= 2;
        if (rowConfig === 'row_4_6') return row >= 3 && row <= 5;
        if (rowConfig === 'row_7_9') return row >= 6 && row <= 8;
        if (rowConfig === 'row_10_12') return row >= 9 && row <= 11;
        if (rowConfig === 'row_1_2') return row === 0 || row === 1;
        if (rowConfig === 'row_3_4') return row === 2 || row === 3;
        if (rowConfig === 'row_5_6') return row === 4 || row === 5;
        if (rowConfig === 'row_7_8') return row >= 6;
        return true;
    }

    // ==========================================
    // 5. 农田生长、单块操作与全页快捷批处理
    // ==========================================
    processPlotsDailyGrowth() {
        const hasGreenhouse = this.isUpgradeUnlocked('greenhouse');

        this.state.plots.forEach(plot => {
            if (!plot.unlocked) return;

            plot.soilWater = Math.max(0, Math.min(100, plot.soilWater - this.state.weather.waterLoss + this.state.weather.rain));

            if (Math.random() < 0.22) {
                plot.weeds = Math.min(100, plot.weeds + Math.floor(Math.random() * 15 + 5));
            }
            if (Math.random() < this.state.weather.pestRisk) {
                plot.pests = Math.min(100, plot.pests + Math.floor(Math.random() * 20 + 8));
            }

            if (plot.crop) {
                const cropCfg = CROPS_CONFIG[plot.crop.cropId];
                if (!cropCfg) return;

                const waterModifier = plot.soilWater >= cropCfg.waterNeed ? 1.20 : (plot.soilWater < 20 ? 0.75 : 0.90);
                const fertilityModifier = plot.soilFertility >= cropCfg.fertilizerNeed ? 1.15 : (plot.soilFertility < 30 ? 0.80 : 0.95);
                const weedModifier = plot.weeds > 40 ? 0.85 : 1.0;
                const pestModifier = plot.pests > 30 ? 0.80 : 1.0;
                const weatherModifier = this.state.weather.growthMod;

                const currentSeasonName = SEASONS[this.state.time.seasonIndex];
                const seasonFit = cropCfg.suitableSeasons.includes(currentSeasonName);
                const seasonModifier = seasonFit ? 1.10 : (hasGreenhouse ? 1.0 : 0.70);

                const totalGrowthSpeed = cropCfg.baseGrowthRate * waterModifier * fertilityModifier * weedModifier * pestModifier * weatherModifier * seasonModifier;
                plot.crop.growth += totalGrowthSpeed;

                if (plot.soilWater >= cropCfg.waterNeed && plot.weeds === 0 && plot.pests === 0) {
                    plot.crop.careScore = Math.min(100, plot.crop.careScore + 4);
                } else if (plot.pests > 40 || plot.soilWater < 15) {
                    plot.crop.careScore = Math.max(20, plot.crop.careScore - 5);
                }

                if (plot.crop.growth >= 100) {
                    if (plot.crop.stage !== 'mature') {
                        plot.crop.stage = 'mature';
                        plot.crop.harvestWaitDays = 0;
                    } else {
                        plot.crop.harvestWaitDays += 1;
                        if (plot.crop.harvestWaitDays > 3) {
                            plot.crop.careScore = Math.max(10, plot.crop.careScore - 4);
                        }
                    }
                } else if (plot.crop.growth > 60) {
                    plot.crop.stage = 'fruiting';
                } else if (plot.crop.growth > 25) {
                    plot.crop.stage = 'sprout';
                } else {
                    plot.crop.stage = 'seed';
                }

                plot.soilFertility = Math.max(10, plot.soilFertility - 2);
            } else {
                plot.soilFertility = Math.min(95, plot.soilFertility + 1);
            }
        });
    }

    plantCrop(plotIndex, cropId) {
        const plot = this.state.plots[plotIndex];
        const seedItemId = `seed_${cropId}`;
        const seedCount = this.getWarehouseItemCount(seedItemId);

        if (seedCount <= 0) {
            window.soundEngine.playError();
            this.showToast(`仓库缺少【${CROPS_CONFIG[cropId].name}良种】！请前往现货市场→良种中心购买。`, 'error');
            return false;
        }

        if (!plot || !plot.unlocked || plot.crop) return false;

        this.consumeWarehouseItem(seedItemId, 1);
        this.plantCropInternal(plotIndex, cropId);
        window.soundEngine.playPlant();

        const cropCfg = CROPS_CONFIG[cropId];
        this.addLog(`人工播种：在地块 #${plot.id + 1} 播下【${cropCfg.icon} ${cropCfg.name}良种】。`);
        this.saveGame();
        this.updateUI();
        return true;
    }

    plantCropInternal(plotIndex, cropId) {
        const plot = this.state.plots[plotIndex];
        if (plot.lastHarvestedCropId === cropId) {
            plot.consecutiveCropsCount += 1;
            plot.soilFertility = Math.max(10, plot.soilFertility - 10);
        } else {
            plot.consecutiveCropsCount = 0;
            plot.soilFertility = Math.min(100, plot.soilFertility + 5);
        }

        plot.crop = {
            cropId: cropId,
            growth: 0,
            stage: 'seed',
            plantedDay: this.state.time.totalDaysPassed,
            careScore: 72,
            harvestWaitDays: 0
        };
    }

    harvestPlot(plotIndex, silent = false) {
        const plot = this.state.plots[plotIndex];
        if (!plot || !plot.crop || plot.crop.stage !== 'mature') return false;

        const cropCfg = CROPS_CONFIG[plot.crop.cropId];
        const soilModifier = 0.7 + (plot.soilFertility / 100) * 0.5;
        const qualityModifier = 0.8 + (plot.crop.careScore / 100) * 0.4;
        const randomYieldFactor = 0.95 + Math.random() * 0.1;
        const finalYield = Math.round(cropCfg.baseYield * soilModifier * qualityModifier * randomYieldFactor);
        const qualityGrade = this.getQualityGrade(plot.crop.careScore);

        const success = this.addWarehouseItem(cropCfg.id, finalYield, plot.crop.careScore, qualityGrade);
        if (!success) {
            if (!silent) {
                window.soundEngine.playError();
                this.showToast('仓库容量或货架已满，无法收割入库！请先扩建仓库或出售存货。', 'error');
            }
            return false;
        }

        window.soundEngine.playHarvest();
        plot.lastHarvestedCropId = plot.crop.cropId;
        plot.crop = null;

        this.gainXP(Math.round(finalYield * 0.8), 'harvested', finalYield);
        if (!silent) {
            this.addLog(`采收成功：地块 #${plot.id + 1} 产出【${cropCfg.icon} ${cropCfg.name}】${finalYield} kg (${qualityGrade})。`);
            this.showToast(`采收 #${plot.id + 1}：${cropCfg.name} +${finalYield}kg (${qualityGrade})`, 'success', 1800);
        }
        this.saveGame();
        this.updateUI();
        return true;
    }

    waterPlot(plotIndex) {
        const itemKey = 'water_bucket';
        if (this.getWarehouseItemCount(itemKey) <= 0) {
            window.soundEngine.playError();
            this.showToast('仓库缺少【🪣 高能灌溉水剂】！请前往现货市场→农资植保采购。', 'error');
            return;
        }
        this.consumeWarehouseItem(itemKey, 1);
        window.soundEngine.playWater();
        const plot = this.state.plots[plotIndex];
        plot.soilWater = Math.min(100, plot.soilWater + 40);
        this.addLog(`地块 #${plotIndex + 1} 浇水完成。`);
        this.updateUI();
    }

    fertilizePlot(plotIndex) {
        const itemKey = 'fertilizer_pack';
        if (this.getWarehouseItemCount(itemKey) <= 0) {
            window.soundEngine.playError();
            this.showToast('仓库缺少【🧪 有机复合营养肥】！请前往现货市场→农资植保采购。', 'error');
            return;
        }
        this.consumeWarehouseItem(itemKey, 1);
        window.soundEngine.playPlant();
        const plot = this.state.plots[plotIndex];
        plot.soilFertility = Math.min(100, plot.soilFertility + 35);
        this.addLog(`地块 #${plotIndex + 1} 施肥完成。`);
        this.updateUI();
    }

    weedPlot(plotIndex) {
        const itemKey = 'weed_tool';
        if (this.getWarehouseItemCount(itemKey) <= 0) {
            window.soundEngine.playError();
            this.showToast('仓库缺少【🌿 强效除草制剂】！请前往现货市场→农资植保采购。', 'error');
            return;
        }
        this.consumeWarehouseItem(itemKey, 1);
        window.soundEngine.playWeed();
        const plot = this.state.plots[plotIndex];
        plot.weeds = 0;
        this.addLog(`地块 #${plotIndex + 1} 除草完成。`);
        this.updateUI();
    }

    pestControlPlot(plotIndex) {
        const itemKey = 'pest_spray';
        if (this.getWarehouseItemCount(itemKey) <= 0) {
            window.soundEngine.playError();
            this.showToast('仓库缺少【🧴 生物广谱植保液】！请前往现货市场→农资植保采购。', 'error');
            return;
        }
        this.consumeWarehouseItem(itemKey, 1);
        window.soundEngine.playPest();
        const plot = this.state.plots[plotIndex];
        plot.pests = 0;
        this.addLog(`地块 #${plotIndex + 1} 驱虫完成。`);
        this.updateUI();
    }

    // 全页农事快捷批处理
    _getCurrentPagePlots() {
        const pageSize = this.farmPageSize || 48;
        const start = this.farmPage * pageSize;
        const end = Math.min(this.state.plots.length, start + pageSize);
        return this.state.plots.slice(start, end).filter(p => p && p.unlocked);
    }

    batchPageAction(type) {
        const plots = this._getCurrentPagePlots();
        if (!plots.length) {
            this.showToast('当前页没有已开拓的耕地', 'warn');
            return;
        }
        let count = 0;
        if (type === 'water') {
            for (const p of plots) {
                if (p.soilWater < 85 && this.getWarehouseItemCount('water_bucket') > 0) {
                    this.consumeWarehouseItem('water_bucket', 1);
                    p.soilWater = Math.min(100, p.soilWater + 40);
                    count++;
                }
            }
            if (count > 0) {
                window.soundEngine.playWater();
                this.showToast(`已为当前页 ${count} 块耕地批量浇水`, 'success');
                this.addLog(`全页批量浇水：完成 ${count} 块耕地灌溉。`);
            } else {
                this.showToast(this.getWarehouseItemCount('water_bucket') <= 0 ? '仓库缺少🪣灌溉水剂' : '当前页耕地水分充足，无需浇水', 'warn');
            }
        } else if (type === 'fertilize') {
            for (const p of plots) {
                if (p.soilFertility < 85 && this.getWarehouseItemCount('fertilizer_pack') > 0) {
                    this.consumeWarehouseItem('fertilizer_pack', 1);
                    p.soilFertility = Math.min(100, p.soilFertility + 35);
                    count++;
                }
            }
            if (count > 0) {
                window.soundEngine.playPlant();
                this.showToast(`已为当前页 ${count} 块耕地批量追肥`, 'success');
                this.addLog(`全页批量施肥：完成 ${count} 块耕地追肥。`);
            } else {
                this.showToast(this.getWarehouseItemCount('fertilizer_pack') <= 0 ? '仓库缺少🧪营养肥' : '当前页耕地肥力充沛，无需追肥', 'warn');
            }
        } else if (type === 'weed') {
            for (const p of plots) {
                if (p.weeds > 0 && this.getWarehouseItemCount('weed_tool') > 0) {
                    this.consumeWarehouseItem('weed_tool', 1);
                    p.weeds = 0;
                    count++;
                }
            }
            if (count > 0) {
                window.soundEngine.playWeed();
                this.showToast(`已清理当前页 ${count} 块耕地的杂草`, 'success');
                this.addLog(`全页批量除草：清理 ${count} 块耕地。`);
            } else {
                this.showToast(this.getWarehouseItemCount('weed_tool') <= 0 ? '仓库缺少🌿除草制剂' : '当前页田间整洁无杂草', 'warn');
            }
        } else if (type === 'pest') {
            for (const p of plots) {
                if (p.pests > 0 && this.getWarehouseItemCount('pest_spray') > 0) {
                    this.consumeWarehouseItem('pest_spray', 1);
                    p.pests = 0;
                    count++;
                }
            }
            if (count > 0) {
                window.soundEngine.playPest();
                this.showToast(`已扑灭当前页 ${count} 块耕地的害虫`, 'success');
                this.addLog(`全页批量驱虫：完成 ${count} 块耕地植保。`);
            } else {
                this.showToast(this.getWarehouseItemCount('pest_spray') <= 0 ? '仓库缺少🧴植保液' : '当前页田间无虫害', 'warn');
            }
        } else if (type === 'harvest') {
            for (const p of plots) {
                if (p.crop && p.crop.stage === 'mature') {
                    if (this.harvestPlot(p.id, true)) count++;
                    else break;
                }
            }
            if (count > 0) {
                window.soundEngine.playHarvest();
                this.showToast(`已批量采收当前页 ${count} 块成熟作物！`, 'success');
                this.addLog(`全页批量采收：成功收割 ${count} 块成熟耕地。`);
            } else {
                this.showToast('当前页暂无可采收的成熟作物（或仓库已满）', 'warn');
            }
        }
        this.saveGame();
        this.updateUI();
        this.renderCanvas();
    }

    batchPlantPageWithCrop(cropId) {
        const plots = this._getCurrentPagePlots().filter(p => !p.crop);
        if (!plots.length) {
            this.showToast('当前页没有空闲耕地可播种', 'warn');
            return false;
        }
        const seedId = `seed_${cropId}`;
        let count = 0;
        for (const p of plots) {
            if (this.getWarehouseItemCount(seedId) <= 0) break;
            this.consumeWarehouseItem(seedId, 1);
            this.plantCropInternal(p.id, cropId);
            count++;
        }
        if (count > 0) {
            window.soundEngine.playPlant();
            const cropName = CROPS_CONFIG[cropId]?.name || cropId;
            this.showToast(`全页批量播种：成功播下 ${count} 块【${cropName}】`, 'success');
            this.addLog(`全页批量播种：在第 ${this.farmPage + 1} 页播下 ${count} 块【${cropName}】。`);
            this.saveGame();
            this.updateUI();
            this.renderCanvas();
            return true;
        } else {
            window.soundEngine.playError();
            this.showToast(`仓库中【${CROPS_CONFIG[cropId]?.name}良种】库存不足！`, 'error');
            return false;
        }
    }

    getQualityGrade(score) {
        if (score >= 90) return '特级';
        if (score >= 75) return '精品';
        if (score >= 50) return '优质';
        return '普通';
    }

    getQualityClass(grade) {
        switch (grade) {
            case '特级': return 'quality-epic';
            case '精品': return 'quality-rare';
            case '优质': return 'quality-good';
            default: return 'quality-normal';
        }
    }

    getItemIcon(itemId) {
        if (CROPS_CONFIG[itemId]) return CROPS_CONFIG[itemId].icon;
        if (PROCESSED_GOODS_CONFIG[itemId]) return PROCESSED_GOODS_CONFIG[itemId].icon;
        const tool = SUPPLIES_CONFIG.tools.find(t => t.id === itemId);
        if (tool) return tool.icon;
        const seed = SUPPLIES_CONFIG.seeds.find(s => s.id === itemId);
        if (seed) return seed.icon;
        return '📦';
    }

    getItemName(itemId) {
        if (CROPS_CONFIG[itemId]) return CROPS_CONFIG[itemId].name;
        if (PROCESSED_GOODS_CONFIG[itemId]) return PROCESSED_GOODS_CONFIG[itemId].name;
        const tool = SUPPLIES_CONFIG.tools.find(t => t.id === itemId);
        if (tool) return tool.name;
        const seed = SUPPLIES_CONFIG.seeds.find(s => s.id === itemId);
        if (seed) return seed.name;
        return itemId;
    }

    // ==========================================
    // 6. 仓储管理
    // ==========================================
    getItemUnitWeight(cropId) {
        return this.isSupplyItem(cropId) ? 0.2 : 1.0;
    }

    getWarehouseItemCount(cropId) {
        const items = this.state.warehouse.items.filter(it => it.cropId === cropId);
        return items.reduce((sum, it) => sum + Math.max(0, it.quantity - (it.reservedForContract || 0)), 0);
    }

    consumeWarehouseItem(cropId, quantity) {
        const items = this.state.warehouse.items.filter(it => it.cropId === cropId);
        const total = items.reduce((sum, it) => sum + Math.max(0, it.quantity - (it.reservedForContract || 0)), 0);
        if (total < quantity) return false;

        let remain = quantity;
        for (let it of items) {
            const free = Math.max(0, it.quantity - (it.reservedForContract || 0));
            const take = Math.min(free, remain);
            it.quantity -= take;
            remain -= take;
            if (remain <= 0) break;
        }
        this.state.warehouse.items = this.state.warehouse.items.filter(it => it.quantity > 0);
        return true;
    }

    canAddWarehouseItem(cropId, quantity, qualityGrade = '标准') {
        const totalWeight = this.getWarehouseTotalWeight();
        const weightToAdd = quantity * this.getItemUnitWeight(cropId);
        if (totalWeight + weightToAdd > this.state.warehouse.maxWeight + 1e-6) return false;
        const existing = this.state.warehouse.items.find(it => it.cropId === cropId && it.qualityGrade === qualityGrade);
        if (existing) return true;
        return this.state.warehouse.items.length < this.state.warehouse.maxSlots;
    }

    addWarehouseItem(cropId, quantity, qualityScore, qualityGrade, forceEmergency = false) {
        const totalWeight = this.getWarehouseTotalWeight();
        const weightToAdd = quantity * this.getItemUnitWeight(cropId);

        if (!forceEmergency && totalWeight + weightToAdd > this.state.warehouse.maxWeight + 1e-6) return false;

        const existing = this.state.warehouse.items.find(it => it.cropId === cropId && it.qualityGrade === qualityGrade);
        if (existing) {
            existing.quantity += quantity;
            existing.qualityScore = Math.round((existing.qualityScore + qualityScore) / 2);
            return true;
        }

        if (!forceEmergency && this.state.warehouse.items.length >= this.state.warehouse.maxSlots) return false;

        this.state.warehouse.items.push({
            id: 'item_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
            cropId: cropId,
            quantity: quantity,
            qualityScore: qualityScore,
            qualityGrade: qualityGrade,
            storedDay: this.state.time.totalDaysPassed,
            reservedForContract: 0
        });
        return true;
    }

    getWarehouseTotalWeight() {
        return this.state.warehouse.items.reduce((sum, item) => {
            return sum + item.quantity * this.getItemUnitWeight(item.cropId);
        }, 0);
    }

    processWarehouseDaily() {
        const hasColdStorage = this.isUpgradeUnlocked('cold_storage');
        const totalWeight = this.getWarehouseTotalWeight();
        const dailyStorageCost = Math.ceil((totalWeight / 100) * 3);

        if (dailyStorageCost > 0) {
            this.state.cash = Math.max(0, this.state.cash - dailyStorageCost);
            this.state.finance.totalExpense += dailyStorageCost;
            this.state.finance.yesterdayStorageCost = dailyStorageCost;
        }

        this.state.warehouse.items.forEach(item => {
            const cropCfg = CROPS_CONFIG[item.cropId] || PROCESSED_GOODS_CONFIG[item.cropId];
            if (!cropCfg) return;

            const daysStored = this.state.time.totalDaysPassed - item.storedDay;
            if (daysStored > cropCfg.spoilDays) {
                const decay = hasColdStorage ? 1 : 4;
                item.qualityScore = Math.max(5, item.qualityScore - decay);
                item.qualityGrade = this.getQualityGrade(item.qualityScore);
            }
        });
    }

    buySupplyItem(itemId, itemType, quantity) {
        const qty = parseInt(quantity, 10);
        if (isNaN(qty) || qty <= 0) {
            window.soundEngine.playError();
            this.showToast('请输入合法的购买数量！', 'error');
            return;
        }
        const itemDef = itemType === 'tool'
            ? SUPPLIES_CONFIG.tools.find(t => t.id === itemId)
            : SUPPLIES_CONFIG.seeds.find(s => s.id === itemId);
        if (!itemDef) return;

        const totalCost = itemDef.price * qty;
        if (this.state.cash < totalCost) {
            window.soundEngine.playError();
            this.showToast(`资金不足！需 ¥${totalCost}，当前可用 ¥${this.state.cash.toLocaleString()}`, 'error');
            return;
        }
        if (!this.canAddWarehouseItem(itemDef.id, qty, '标准')) {
            window.soundEngine.playError();
            this.showToast('仓库容量或货架格位已满！', 'error');
            return;
        }
        this.addWarehouseItem(itemDef.id, qty, 80, '标准');
        this.state.cash -= totalCost;
        this.state.finance.totalExpense += totalCost;
        window.soundEngine.playCoin();
        this.addLog(`农资采购：买入 ${qty} 件【${itemDef.icon} ${itemDef.name}】，支出 ¥${totalCost}。`);
        this.showToast(`已买入 ${qty} 件 ${itemDef.name}`, 'success');
        this.saveGame();
        this.updateUI();
    }

    // ==========================================
    // 7. 现货与跨市场深度交易系统（修复 Bug #1, #2, #3, #10）
    // ==========================================
    getRawMarketPrice(prodId, marketId = 'local') {
        const ms = this.state.markets?.[marketId];
        if (ms?.currentPrices?.[prodId] != null) return ms.currentPrices[prodId];
        const cfg = this.getMarketProductConfig(prodId);
        return cfg?.basePrice || cfg?.price || 10;
    }

    getRecipeInputCost(recipeId, marketId = 'local', depth = 0) {
        if (depth > 4) return 0;
        const recipe = PROCESSED_GOODS_CONFIG[recipeId];
        if (!recipe) return 0;
        let total = 0;
        Object.entries(recipe.input || {}).forEach(([inputId, qty]) => {
            if (CROPS_CONFIG[inputId] || this.isSupplyItem(inputId)) {
                total += this.getRawMarketPrice(inputId, marketId) * qty;
            } else if (PROCESSED_GOODS_CONFIG[inputId]) {
                total += (this.getRecipeInputCost(inputId, marketId, depth + 1) * qty) / Math.max(1, PROCESSED_GOODS_CONFIG[inputId].outputYield || 1);
            }
        });
        return total;
    }

    getProductEconomicBasePrice(prodId, marketId = 'local') {
        const cfg = this.getMarketProductConfig(prodId);
        if (!cfg) return 10;
        if (!PROCESSED_GOODS_CONFIG[prodId]) return cfg.basePrice || cfg.price || 10;
        const recipe = PROCESSED_GOODS_CONFIG[prodId];
        const inputCost = this.getRecipeInputCost(prodId, marketId);
        const outputQty = Math.max(1, recipe.outputYield || 1);
        const conversionCost = Math.max(1, (recipe.processDays || 1) * 1.8);
        return Math.max(0.5, inputCost / outputQty + conversionCost) * 1.18;
    }

    applyLongMarketEvent() {
        const market = this.state.markets?.local;
        if (!market) return;
        if (market.macroEvent) {
            market.macroEvent.remainingDays -= 1;
            const e = market.macroEvent;
            Object.keys(CROPS_CONFIG).forEach(id => {
                const impact = e.impacts[id] || 0;
                market.trendBias[id] = Math.max(-0.035, Math.min(0.035, impact));
                market.volatilityBoost[id] = e.volatility || 1;
            });
            if (e.remainingDays <= 0) {
                this.addNews('✅ 宏观行情事件结束', `${e.title}的市场影响逐渐消退，价格回归基本面。`);
                market.macroEvent = null;
            }
        }
        if (!market.macroEvent && Math.random() < 0.10) {
            const cropIds = Object.keys(CROPS_CONFIG);
            const target = cropIds[Math.floor(Math.random() * cropIds.length)];
            const positive = Math.random() > 0.43;
            const templates = positive
                ? [
                    ['🌾 主产区减产预期', `核心产区异常气候导致${CROPS_CONFIG[target].name}供应偏紧`, 0.018, 25, 1.55],
                    ['🚢 国际供应收缩', `海外供应链扰动，${CROPS_CONFIG[target].name}进口到岸价持续抬升`, 0.014, 35, 1.40],
                    ['📈 下游采购旺季', `${CROPS_CONFIG[target].name}加工与餐饮备货进入旺季，库存快速消化`, 0.012, 22, 1.30]
                ]
                : [
                    ['🌾 产区集中丰收', `主要产区迎来丰产，${CROPS_CONFIG[target].name}短期现货供应充裕`, -0.014, 30, 1.40],
                    ['📦 渠道库存高位', `${CROPS_CONFIG[target].name}冷链库存充沛，市场进入去库存周期`, -0.011, 28, 1.30],
                    ['📉 阶段需求放缓', `${CROPS_CONFIG[target].name}下游订单节奏放缓，买盘趋于谨慎`, -0.010, 24, 1.25]
                ];
            const tpl = templates[Math.floor(Math.random() * templates.length)];
            const e = { title: tpl[0], desc: tpl[1], remainingDays: tpl[3], volatility: tpl[4], impacts: {} };
            e.impacts[target] = tpl[2];
            market.macroEvent = e;
            this.addNews(e.title, `${e.desc}，预计持续影响约 ${e.remainingDays} 天。`);
            this.addLog(`📣 宏观行情事件：${e.title} — ${CROPS_CONFIG[target].name}供需趋势发生变化。`);
        }
    }

    processMarketDailyPrices() {
        this.applyLongMarketEvent();
        const factorNames = [
            '天气', '季节', '区域产量', '全国库存', '仓储库存', '消费需求', '餐饮需求', '工业需求', '出口订单', '进口到岸价',
            '能源成本', '燃料成本', '人工成本', '化肥成本', '农药成本', '包装成本', '冷链成本', '物流运价', '汇率', '利率',
            '政策补贴', '关税政策', '环保政策', '病虫害', '疫病风险', '水资源', '极端气候', '土地面积', '播种面积', '收获面积',
            '品质结构', '替代品价格', '加工利润', '库存周期', '渠道库存', '零售价格', '订单积压', '期货基差', '市场情绪', '随机噪声'
        ];
        MARKETS_CONFIG.forEach(marketCfg => {
            const marketState = this.state.markets[marketCfg.id];
            const allProducts = this.getAllMarketProductIds();
            allProducts.forEach(prodId => {
                const cfg = this.getMarketProductConfig(prodId);
                const economicBase = this.getProductEconomicBasePrice(prodId, marketCfg.id);
                const basePrice = PROCESSED_GOODS_CONFIG[prodId] ? economicBase : (cfg.basePrice || cfg.price || 10);
                const prevClose = marketState.currentPrices[prodId] || basePrice;
                const oldFactors = this.state.marketFactors[prodId] || {};
                const volatilityBoost = marketState.volatilityBoost?.[prodId] || 1;
                const factorValues = {};
                factorNames.forEach((name, idx) => {
                    const old = Number(oldFactors[name] || 0);
                    const shock = (Math.random() - 0.5) * (idx < 8 ? 0.04 : 0.016) * volatilityBoost;
                    factorValues[name] = old * 0.72 + shock;
                });
                this.state.marketFactors[prodId] = factorValues;

                const klines = marketState.klineHistory[prodId] || [];
                if (this.multiAgentMarket && marketState.currentPrices[prodId] != null) {
                    const book = this.multiAgentMarket.spotBooks[`${marketCfg.id}|${prodId}`];
                    const live = marketState.currentPrices[prodId];
                    const openPx = marketState.yesterdayPrices[prodId] || live;
                    const highPx = book && book.dayHigh ? Math.max(openPx, live, book.dayHigh) : Math.max(openPx, live) * 1.01;
                    const lowPx = book && book.dayLow ? Math.min(openPx, live, book.dayLow) : Math.min(openPx, live) * 0.99;
                    const vol = book ? Math.max(50, Math.round(book.dayVolume || 200)) : 200;

                    marketState.yesterdayPrices[prodId] = live;
                    klines.push({
                        open: +openPx.toFixed(2),
                        high: +highPx.toFixed(2),
                        low: +lowPx.toFixed(2),
                        close: +live.toFixed(2),
                        volume: vol,
                        day: this.state.time.totalDaysPassed
                    });
                    if (klines.length > 60) klines.shift();
                    if (book) {
                        book.dayVolume = 0;
                        book.dayHigh = live;
                        book.dayLow = live;
                    }
                    marketState.klineHistory[prodId] = klines;
                    marketState.quotasLeft[prodId] = Infinity;
                    marketState.dailyBuyVolume[prodId] = 0;
                    marketState.dailySellVolume[prodId] = 0;
                    marketState.demandPressure[prodId] = (marketState.demandPressure[prodId] || 0) * 0.55;
                    marketState.supplyPressure[prodId] = (marketState.supplyPressure[prodId] || 0) * 0.55;
                    return;
                }

                const change = (Math.random() - 0.49) * marketCfg.volatility;
                const close = +Math.max(0.5, prevClose * (1 + change)).toFixed(2);
                const high = +(Math.max(prevClose, close) * (1 + Math.random() * 0.03)).toFixed(2);
                const low = +Math.max(0.3, Math.min(prevClose, close) * (1 - Math.random() * 0.03)).toFixed(2);
                klines.push({ open: prevClose, high, low, close, volume: Math.floor(200 + Math.random() * 600), day: this.state.time.totalDaysPassed });
                if (klines.length > 60) klines.shift();
                marketState.yesterdayPrices[prodId] = prevClose;
                marketState.currentPrices[prodId] = close;
                marketState.klineHistory[prodId] = klines;
            });
            this.generateMarketNews(marketCfg);
        });
    }

    generateMarketNews(marketCfg) {
        const headlines = [
            ['全球粮食库存变化', '国际库存周期变化影响大宗农产品估值'],
            ['极端天气预警', '部分产区天气异常，市场重新评估产量风险'],
            ['餐饮消费回暖', '餐饮渠道补库增加，食品原料采购活跃'],
            ['能源价格变化', '能源与燃料成本变化传导至农业物流和加工成本'],
            ['物流运价调整', '干线运输价格变化，区域价差扩大'],
            ['进口政策调整', '关税、检疫或进口节奏变化影响到岸供应'],
            ['出口订单增加', '海外采购订单变化带动相关品种需求预期'],
            ['库存周期切换', '渠道库存进入补库/去库阶段，现货价格波动加大']
        ];
        const n = headlines[Math.floor(Math.random() * headlines.length)];
        this.addNews(`📰 ${n[0]}`, `${n[1]}（${marketCfg.name}）`);
    }

    addNews(title, text) {
        if (!this.state.news) this.state.news = [];
        const t = `${this.state.time.year}年${SEASONS[this.state.time.seasonIndex]}季${this.state.time.day}日`;
        this.state.news.unshift({ time: t, title, text });
        if (this.state.news.length > 200) this.state.news.pop();
        this.renderNewsLogModal();
    }

    getSpotExecutionPrice(marketId, prodId, quantity, side) {
        const market = this.state.markets[marketId];
        const current = market.currentPrices[prodId];
        const cfg = this.getMarketProductConfig(prodId);
        const basePrice = cfg.basePrice || cfg.price || 10;
        const depth = Math.max(100, basePrice * (this.isSupplyItem(prodId) ? 80 : 30));
        const impact = Math.min(0.25, Math.log10(1 + Math.max(1, quantity) / depth) * 0.14);
        return parseFloat((current * (side === 'buy' ? 1 + impact : 1 - impact)).toFixed(2));
    }

    // 非破坏性预估盘口撮合成本/回款、Maker/Taker 手续费、滑点与涨跌停校验
    estimateSpotOrder(marketId, prodId, side, qty, opts = {}) {
        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];
        const transportRate = marketCfg.transportCostRate || 0;
        const orderType = String(opts.type || 'MARKET').toUpperCase();
        const tif = orderType === 'MARKET' ? 'IOC' : String(opts.tif || 'GTC').toUpperCase();
        const feeRate = (orderType === 'LIMIT' && tif === 'POST_ONLY') ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;

        if (!qty || qty <= 0) return null;
        if (this.multiAgentMarket) {
            const est = this.multiAgentMarket.simulateSpotOrder(marketId, prodId, side, qty, {
                type: orderType,
                limitPrice: opts.limitPrice,
                tif
            });
            if (!est) return null;
            const gross = Math.round(est.cost);
            const exchFee = Math.round(gross * feeRate);
            const transportFee = Math.round(gross * transportRate);
            const totalFee = exchFee + transportFee;
            const net = side === 'buy' ? gross + totalFee : Math.max(0, gross - totalFee);
            return {
                filled: est.filled,
                unfilled: est.unfilled,
                avgPrice: est.avgPrice,
                slippagePct: est.slippagePct,
                levelsUsed: est.levelsUsed || 0,
                skippedSelf: est.skippedSelf || 0,
                wouldRejectLimit: !!est.wouldRejectLimit,
                wouldRejectFOK: !!est.wouldRejectFOK,
                wouldRejectPostOnly: !!est.wouldRejectPostOnly,
                reason: est.reason || '',
                gross,
                exchFee,
                transportFee,
                fee: totalFee,
                net
            };
        }
        const px = this.getSpotExecutionPrice(marketId, prodId, qty, side);
        const gross = Math.round(px * qty);
        const exchFee = Math.round(gross * feeRate);
        const transportFee = Math.round(gross * transportRate);
        const fee = exchFee + transportFee;
        return {
            filled: qty, unfilled: 0, avgPrice: px, slippagePct: 0, levelsUsed: 1,
            gross, exchFee, transportFee, fee,
            net: side === 'buy' ? gross + fee : Math.max(0, gross - fee)
        };
    }

    _reserveSpotInventory(cropId, qty) {
        let left = qty;
        for (const item of this.state.warehouse.items.filter(it => it.cropId === cropId)) {
            const free = Math.max(0, item.quantity - (item.reservedForContract || 0));
            const take = Math.min(free, left);
            item.reservedForContract = (item.reservedForContract || 0) + take;
            left -= take;
            if (left <= 0) break;
        }
    }

    _releaseSpotInventory(cropId, qty) {
        let left = qty;
        for (const item of this.state.warehouse.items.filter(it => it.cropId === cropId && (it.reservedForContract || 0) > 0)) {
            const unfreeze = Math.min(item.reservedForContract, left);
            item.reservedForContract -= unfreeze;
            left -= unfreeze;
            if (left <= 0) break;
        }
    }

    // 真实市价卖出（走 CLOB IOC 吃单，无虚假流动性兜底）
    sellSpotGoods(marketId, cropId, quantity) {
        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId);
        const marketState = this.state.markets[marketId];
        quantity = Math.floor(Number(quantity) || 0);
        if (!marketCfg || !marketState || quantity <= 0 || !this.multiAgentMarket) return;

        const avail = this.getWarehouseItemCount(cropId);
        if (quantity > avail) {
            window.soundEngine.playError();
            this.showToast(`可用库存不足！当前可售 ${avail} ${this.getMarketUnit(cropId)}`, 'error');
            return;
        }

        // 先预留库存，成交回调中按实际成交扣减，IOC 未成交余量自动解冻
        this._reserveSpotInventory(cropId, quantity);
        const res = this.multiAgentMarket.submitPlayerSpotOrder(marketId, cropId, {
            side: 'sell',
            type: 'MARKET',
            tif: 'IOC',
            qty: quantity
        });

        if (res.filled <= 0) {
            window.soundEngine.playError();
            this.showToast(`卖出失败：${res.reason || '当前盘口暂无买单'}`, 'error');
        } else {
            window.soundEngine.playCoin();
            const unit = this.getMarketUnit(cropId);
            this.showToast(
                res.remaining > 0
                    ? `市价卖出部分成交 ${res.filled}/${quantity}${unit} @ ¥${res.avgPrice.toFixed(2)}（余 ${res.remaining} 已按 IOC 撤回）`
                    : `市价卖出成交 ${res.filled}${unit} @ ¥${res.avgPrice.toFixed(2)}`,
                res.remaining > 0 ? 'warn' : 'success'
            );
        }
        this._syncSpotLimitOrdersState();
        this.saveGame();
        this.updateUI();
        try { this.refreshMarketQuotesOnly(); this._renderSpotLedger(); } catch (e) {}
    }

    // 真实市价买入（走 CLOB IOC 吃单，先冻结预估上限现金，成交后精确退还多冻结部分）
    buySpotGoods(marketId, cropId, quantity) {
        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId);
        const marketState = this.state.markets[marketId];
        quantity = Math.floor(Number(quantity) || 0);
        if (!marketCfg || !marketState || quantity <= 0 || !this.multiAgentMarket) return;

        if (!this.canAddWarehouseItem(cropId, quantity, '标准')) {
            window.soundEngine.playError();
            const freeW = Math.max(0, this.state.warehouse.maxWeight - this.getWarehouseTotalWeight()).toFixed(1);
            this.showToast(`仓库剩余空间或货架不足（剩余载重 ${freeW}kg）！`, 'error');
            return;
        }

        const est = this.estimateSpotOrder(marketId, cropId, 'buy', quantity, { type: 'MARKET' });
        if (!est || est.filled <= 0) {
            window.soundEngine.playError();
            this.showToast(`买入失败：${est?.reason || '当前盘口暂无卖单'}`, 'error');
            return;
        }

        // 以预估成交金额含费作为冻结上限；若现金足够则精确冻结并入簿撮合
        const freezeCash = Math.ceil(est.net);
        if (this.state.cash < freezeCash) {
            window.soundEngine.playError();
            this.showToast(`资金不足！买盘吃单含手续费与运费需 ¥${freezeCash.toLocaleString()}，可用 ¥${Math.floor(this.state.cash).toLocaleString()}`, 'error');
            return;
        }

        this.state.cash -= freezeCash;
        const res = this.multiAgentMarket.submitPlayerSpotOrder(marketId, cropId, {
            side: 'buy',
            type: 'MARKET',
            tif: 'IOC',
            qty: est.filled,
            frozenCash: freezeCash
        });

        if (res.filled <= 0) {
            window.soundEngine.playError();
            this.showToast(`买入未成交：${res.reason || '盘口变化'}`, 'error');
        } else {
            window.soundEngine.playCoin();
            const unit = this.getMarketUnit(cropId);
            this.showToast(
                res.remaining > 0
                    ? `市价买入部分成交 ${res.filled}/${est.filled}${unit} @ ¥${res.avgPrice.toFixed(2)}`
                    : `市价买入成交 ${res.filled}${unit} @ ¥${res.avgPrice.toFixed(2)}`,
                res.remaining > 0 ? 'warn' : 'success'
            );
        }
        this._syncSpotLimitOrdersState();
        this.saveGame();
        this.updateUI();
        try { this.refreshMarketQuotesOnly(); this._renderSpotLedger(); } catch (e) {}
    }

    // 现货限价单（支持 GTC / IOC / FOK / POST_ONLY）
    placeSpotLimitOrder(side) {
        const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
        const cropId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
        const price = +(parseFloat(document.getElementById('limit-order-price')?.value) || 0).toFixed(2);
        const qty = Math.floor(parseFloat(document.getElementById('limit-order-qty')?.value) || 0);
        const tif = (document.getElementById('spot-tif-select')?.value || 'GTC').toUpperCase();
        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];

        if (!this.multiAgentMarket) {
            this.showToast('撮合引擎尚未就绪', 'error');
            return;
        }
        if (price <= 0 || qty <= 0) {
            window.soundEngine.playError();
            this.showToast('请输入有效的委托单价与数量！', 'error');
            return;
        }

        const feeRate = tif === 'POST_ONLY' ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;
        const maxRate = (marketCfg.transportCostRate || 0) + feeRate;
        let frozenCash = 0;

        if (side === 'sell') {
            const avail = this.getWarehouseItemCount(cropId);
            if (qty > avail) {
                window.soundEngine.playError();
                this.showToast(`可售库存不足！当前可用 ${avail} ${this.getMarketUnit(cropId)}`, 'error');
                return;
            }
            this._reserveSpotInventory(cropId, qty);
        } else {
            if (!this.canAddWarehouseItem(cropId, qty, '标准')) {
                window.soundEngine.playError();
                this.showToast('仓库空间或货架不足以容纳该笔限价买单！', 'error');
                return;
            }
            frozenCash = Math.ceil(price * qty * (1 + maxRate));
            if (this.state.cash < frozenCash) {
                window.soundEngine.playError();
                this.showToast(`资金不足！含预估手续费与运费需冻结 ¥${frozenCash.toLocaleString()}`, 'error');
                return;
            }
            this.state.cash -= frozenCash;
        }

        const res = this.multiAgentMarket.submitPlayerSpotOrder(marketId, cropId, {
            side,
            type: 'LIMIT',
            tif,
            price,
            qty,
            frozenCash
        });

        // 原子拒单（如 POST_ONLY、FOK、涨跌停越界）立即退回预冻结资金或库存
        if (!res.ok && res.filled === 0) {
            if (side === 'buy' && frozenCash > 0) this.state.cash += frozenCash;
            if (side === 'sell') this._releaseSpotInventory(cropId, qty);
            window.soundEngine.playError();
            this.showToast(res.reason || '限价委托被拒', 'error', 3600);
            this._syncSpotLimitOrdersState();
            this.updateUI();
            return;
        }

        window.soundEngine.playClick();
        const unit = this.getMarketUnit(cropId);
        this.addLog(`现货委托[${tif}]：【${marketCfg.shortName || marketCfg.name}】${this.getItemName(cropId)} ${side === 'buy' ? '买' : '卖'} ${qty}${unit} @ ¥${price.toFixed(2)} — ${res.reason}`);
        this.showToast(`委托[${tif}]：${res.reason}`, res.status === 'OPEN' || res.status === 'FILLED' ? 'success' : 'warn');
        this._syncSpotLimitOrdersState();
        this.saveGame();
        this.updateUI();
        try { this.refreshMarketQuotesOnly(); this._renderSpotLedger(); } catch (e) {}
    }

    // 现货条件止损/止盈单（STOP_MARKET / STOP_LIMIT）
    placeSpotStopOrder(side) {
        if (!this.multiAgentMarket) return;
        const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
        const cropId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
        const triggerDir = document.getElementById('spot-stop-dir')?.value || 'lte';
        const triggerPrice = +(parseFloat(document.getElementById('spot-stop-trigger')?.value) || 0).toFixed(2);
        const limitPriceRaw = parseFloat(document.getElementById('spot-stop-limit-price')?.value);
        const qty = Math.floor(parseFloat(document.getElementById('spot-stop-qty')?.value) || 0);
        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];

        if (triggerPrice <= 0 || qty <= 0) {
            window.soundEngine.playError();
            this.showToast('请输入有效的条件触发价与委托数量！', 'error');
            return;
        }
        const isStopLimit = Number.isFinite(limitPriceRaw) && limitPriceRaw > 0;
        const refPrice = isStopLimit ? limitPriceRaw : triggerPrice;
        let frozenCash = 0;

        if (side === 'sell') {
            const avail = this.getWarehouseItemCount(cropId);
            if (qty > avail) {
                window.soundEngine.playError();
                this.showToast(`可售库存不足！当前可用 ${avail}`, 'error');
                return;
            }
            this._reserveSpotInventory(cropId, qty);
        } else {
            if (!this.canAddWarehouseItem(cropId, qty, '标准')) {
                window.soundEngine.playError();
                this.showToast('仓库空间不足以容纳该条件买单！', 'error');
                return;
            }
            frozenCash = Math.ceil(refPrice * qty * (1 + (marketCfg.transportCostRate || 0) + EXCHANGE_FEES.spot.taker));
            if (this.state.cash < frozenCash) {
                window.soundEngine.playError();
                this.showToast(`资金不足！条件买单需预冻结 ¥${frozenCash.toLocaleString()}`, 'error');
                return;
            }
            this.state.cash -= frozenCash;
        }

        const res = this.multiAgentMarket.submitPlayerSpotStopOrder(marketId, cropId, {
            side,
            type: isStopLimit ? 'STOP_LIMIT' : 'STOP_MARKET',
            triggerSource: 'last',
            triggerDirection: triggerDir,
            triggerPrice,
            limitPrice: isStopLimit ? limitPriceRaw : null,
            qty,
            frozenCash
        });
        if (!res.ok) {
            if (side === 'buy' && frozenCash > 0) this.state.cash += frozenCash;
            if (side === 'sell') this._releaseSpotInventory(cropId, qty);
            window.soundEngine.playError();
            this.showToast(res.reason || '条件单创建失败', 'error');
            return;
        }
        window.soundEngine.playClick();
        const dirTxt = triggerDir === 'gte' ? '≥' : '≤';
        this.addLog(`现货条件单已挂出：最新价 ${dirTxt} ¥${triggerPrice.toFixed(2)} 时${side === 'buy' ? '买入' : '卖出'} ${qty} ${this.getItemName(cropId)} (${isStopLimit ? '限价¥' + limitPriceRaw.toFixed(2) : '市价'})。`);
        this.showToast(`条件单已生效（${dirTxt} ¥${triggerPrice.toFixed(2)}）`, 'success');
        this.currentSpotLedgerTab = 'stops';
        this._syncSpotLimitOrdersState();
        this.saveGame();
        this.updateUI();
        this._renderSpotLedger();
    }

    onPlayerStopTriggered(kind, stopOrder, triggerPx) {
        const name = this.getItemName(stopOrder.productId);
        this.addLog(`⚡ ${kind === 'futures' ? '期货' : '现货'}条件单触发：${name} 触发价 ¥${Number(triggerPx).toFixed(2)}，已送入订单簿执行！`);
        this.showToast(`⚡ 条件单已触发：${name} @ ¥${Number(triggerPx).toFixed(2)}`, 'warn', 3200);
    }

    onPlayerSpotFill(t, marketId, prodId, playerOrder, role = 'taker') {
        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];
        const transportRate = marketCfg.transportCostRate || 0;
        const exchRate = role === 'maker' ? EXCHANGE_FEES.spot.maker : EXCHANGE_FEES.spot.taker;
        const grossExact = t.price * t.qty;
        const exchFee = Math.round(grossExact * exchRate);
        const transportFee = Math.round(grossExact * transportRate);
        const totalFee = exchFee + transportFee;
        const ms = this.state.markets?.[marketId];
        const cpName = t.makerOwnerId === 'PLAYER' ? (t.takerName || t.takerOwnerId) : (t.makerName || t.makerOwnerId);

        if (t.buyAgent === 'PLAYER') {
            const actualTotalCost = Math.round(grossExact) + totalFee;
            if (playerOrder && playerOrder.frozenCash > 0) {
                let alloc = 0;
                if (playerOrder.remaining <= 0) {
                    alloc = playerOrder.frozenCash;
                } else {
                    const prevRem = Math.max(1, playerOrder.remaining + t.qty);
                    alloc = Math.min(playerOrder.frozenCash, Math.round(playerOrder.frozenCash * (t.qty / prevRem)));
                }
                playerOrder.frozenCash = Math.max(0, playerOrder.frozenCash - alloc);
                const diff = alloc - actualTotalCost;
                if (diff > 0) this.state.cash += diff;
                else if (diff < 0) this.state.cash = Math.max(0, this.state.cash + diff);
            }
            this.state.finance.totalExpense += actualTotalCost;
            this.addWarehouseItem(prodId, t.qty, 80, '标准', true);
            if (ms) {
                ms.dailyBuyVolume[prodId] = (ms.dailyBuyVolume[prodId] || 0) + t.qty;
                ms.demandPressure[prodId] = Math.min(0.35, (ms.demandPressure[prodId] || 0) + (t.qty / Math.max(200, t.price * 40)) * 0.04);
            }
            this.addLog(`现货买成[${role.toUpperCase()}·对手:${cpName}]：${this.getItemName(prodId)} ${t.qty}${this.getMarketUnit(prodId)} @ ¥${t.price.toFixed(2)}（费¥${exchFee}+运¥${transportFee}，实支¥${actualTotalCost.toLocaleString()}）`);
        } else if (t.sellAgent === 'PLAYER') {
            let left = t.qty;
            const itemsWithRes = this.state.warehouse.items.filter(it => it.cropId === prodId && (it.reservedForContract || 0) > 0);
            for (const item of itemsWithRes) {
                const take = Math.min(item.reservedForContract, item.quantity, left);
                item.reservedForContract -= take;
                item.quantity -= take;
                left -= take;
                if (left <= 0) break;
            }
            if (left > 0) {
                for (const item of this.state.warehouse.items.filter(it => it.cropId === prodId)) {
                    const take = Math.min(item.quantity, left);
                    item.quantity -= take;
                    left -= take;
                    if (left <= 0) break;
                }
            }
            this.state.warehouse.items = this.state.warehouse.items.filter(it => it.quantity > 0);

            const netRevenue = Math.max(0, Math.round(grossExact) - totalFee);
            this.state.cash += netRevenue;
            this.state.finance.totalRevenue += netRevenue;
            if (ms) {
                ms.dailySellVolume[prodId] = (ms.dailySellVolume[prodId] || 0) + t.qty;
                ms.supplyPressure[prodId] = Math.min(0.35, (ms.supplyPressure[prodId] || 0) + (t.qty / Math.max(200, t.price * 40)) * 0.04);
            }
            this.gainXP(Math.max(4, Math.round(t.qty * 0.25)), 'sold', t.qty);
            this.addLog(`现货卖成[${role.toUpperCase()}·对手:${cpName}]：${this.getItemName(prodId)} ${t.qty}${this.getMarketUnit(prodId)} @ ¥${t.price.toFixed(2)}（费¥${exchFee}+运¥${transportFee}，净回款¥${netRevenue.toLocaleString()}）`);
        }

        if (!this.state.spotFills) this.state.spotFills = [];
        this.state.spotFills.unshift({
            tradeId: t.tradeId,
            marketId,
            prodId,
            side: t.buyAgent === 'PLAYER' ? 'buy' : 'sell',
            role,
            counterpartyName: cpName,
            price: t.price,
            qty: t.qty,
            exchFee,
            transportFee,
            ts: t.ts
        });
        if (this.state.spotFills.length > 80) this.state.spotFills.pop();

        this._syncSpotLimitOrdersState();
        try { this._renderSpotLedger(); } catch (e) {}
    }

    onPlayerSpotOrderDone(order, reason, canceledQty) {
        if (!order || canceledQty <= 0) return;
        if (order.side === 'buy' && order.frozenCash > 0) {
            const refund = Math.max(0, Math.round(order.frozenCash));
            order.frozenCash = 0;
            this.state.cash += refund;
            if (reason === 'STP') {
                this.addLog(`🛡️ 自成交防范(STP)：已自动撤销买单 #${order.orderId}，退回冻结资金 ¥${refund.toLocaleString()}。`);
                this.showToast(`STP 防自成交撤单：退回 ¥${refund.toLocaleString()}`, 'warn');
            }
        } else if (order.side === 'sell') {
            this._releaseSpotInventory(order.productId, canceledQty);
            if (reason === 'STP') {
                this.addLog(`🛡️ 自成交防范(STP)：已自动撤销卖单 #${order.orderId}，解冻库存 ${canceledQty}。`);
                this.showToast(`STP 防自成交撤单：解冻 ${canceledQty}`, 'warn');
            }
        }
        this._syncSpotLimitOrdersState();
        try { this._renderSpotLedger(); } catch (e) {}
    }

    cancelPlayerLimitOrder(orderId) {
        if (!this.multiAgentMarket) return;
        const cancelled = this.multiAgentMarket.cancelPlayerSpotOrder(orderId);
        if (!cancelled) return;
        window.soundEngine.playClick();
        this.showToast(`已撤单 #${orderId}，冻结资产已退回`, 'info');
        this.saveGame();
        this.updateUI();
        this._renderSpotLedger();
        this.refreshMarketQuotesOnly();
    }

    cancelPlayerSpotStopOrder(orderId) {
        if (!this.multiAgentMarket) return;
        const cancelled = this.multiAgentMarket.cancelPlayerSpotStopOrder(orderId);
        if (!cancelled) return;
        window.soundEngine.playClick();
        this.showToast(`已撤销条件单 #${orderId}`, 'info');
        this.saveGame();
        this.updateUI();
        this._renderSpotLedger();
    }

    cancelAllPlayerLimitOrders() {
        if (!this.multiAgentMarket) return;
        const openOrders = (this.multiAgentMarket.playerOrders || []).filter(o => o.remaining > 0).slice();
        const stopOrders = this.multiAgentMarket.getAllSpotStopOrders('PLAYER').slice();
        if (!openOrders.length && !stopOrders.length) {
            this.showToast('当前没有待成交的现货委托或条件单', 'warn');
            return;
        }
        openOrders.forEach(o => this.multiAgentMarket.cancelPlayerSpotOrder(o.orderId));
        stopOrders.forEach(s => this.multiAgentMarket.cancelPlayerSpotStopOrder(s.orderId));
        window.soundEngine.playClick();
        this.showToast(`已撤销 ${openOrders.length} 笔委托与 ${stopOrders.length} 笔条件单`, 'info');
        this.saveGame();
        this.updateUI();
        this._renderSpotLedger();
        this.refreshMarketQuotesOnly();
    }

    _syncSpotLimitOrdersState() {
        if (!this.multiAgentMarket) return;
        this.state.spotLimitOrders = (this.multiAgentMarket.playerOrders || [])
            .filter(o => o.remaining > 0)
            .map(o => ({
                orderId: o.orderId,
                marketId: o.marketId,
                productId: o.productId,
                side: o.side,
                tif: o.tif || 'GTC',
                price: o.price,
                quantity: o.quantity,
                remaining: o.remaining,
                frozenCash: o.frozenCash || 0
            }));
        this.state.spotStopOrders = this.multiAgentMarket.getAllSpotStopOrders('PLAYER')
            .filter(s => s.status === 'WATCHING')
            .map(s => ({ ...s }));
    }

    _renderPlayerOrders() {
        this._renderSpotLedger();
    }

    _renderSpotLedger() {
        if (!this.multiAgentMarket) return;
        const ordersEl = document.getElementById('player-orders-list');
        const stopsEl = document.getElementById('spot-stop-orders-list');
        const fillsEl = document.getElementById('spot-fills-list');
        const tab = this.currentSpotLedgerTab || 'orders';

        document.querySelectorAll('[data-spot-ledger]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.spotLedger === tab);
        });
        if (ordersEl) ordersEl.classList.toggle('hidden', tab !== 'orders');
        if (stopsEl) stopsEl.classList.toggle('hidden', tab !== 'stops');
        if (fillsEl) fillsEl.classList.toggle('hidden', tab !== 'fills');

        const openOrders = (this.multiAgentMarket.playerOrders || []).filter(o => o.remaining > 0);
        const stopOrders = this.multiAgentMarket.getAllSpotStopOrders('PLAYER').filter(s => s.status === 'WATCHING');
        const fills = this.state.spotFills || [];

        const oc = document.getElementById('spot-ledger-cnt-orders');
        const sc = document.getElementById('spot-ledger-cnt-stops');
        const fc = document.getElementById('spot-ledger-cnt-fills');
        if (oc) oc.innerText = openOrders.length;
        if (sc) sc.innerText = stopOrders.length;
        if (fc) fc.innerText = fills.length;

        if (ordersEl) {
            ordersEl.innerHTML = openOrders.length
                ? openOrders.map(o => {
                    const mName = (MARKETS_CONFIG.find(m => m.id === o.marketId) || {}).shortName || o.marketId;
                    const tagCls = o.side === 'buy' ? 'text-up' : 'text-down';
                    return `<div class="player-order-row">
                        <span>[${mName}] <b class="${tagCls}">${o.side === 'buy' ? '买' : '卖'}</b> ${this.getItemName(o.productId)} ${o.remaining}/${o.quantity} @ <b>¥${o.price.toFixed(2)}</b> <small class="role-tag">${o.tif || 'GTC'}</small></span>
                        <button type="button" class="btn btn-secondary btn-tiny" onclick="gameEngine.cancelPlayerLimitOrder('${o.orderId}')">撤单</button>
                    </div>`;
                }).join('')
                : '<div class="player-order-row" style="opacity:.6">当前无现货挂单委托</div>';
        }

        if (stopsEl) {
            stopsEl.innerHTML = stopOrders.length
                ? stopOrders.map(s => {
                    const mName = (MARKETS_CONFIG.find(m => m.id === s.marketId) || {}).shortName || s.marketId;
                    const dir = s.triggerDirection === 'gte' ? '≥' : '≤';
                    const pxTxt = s.type === 'STOP_LIMIT' ? `限价¥${s.limitPrice.toFixed(2)}` : '市价';
                    return `<div class="player-order-row">
                        <span>[${mName}] <b class="${s.side === 'buy' ? 'text-up' : 'text-down'}">${s.side === 'buy' ? '买' : '卖'}</b> ${this.getItemName(s.productId)} ${s.quantity} · 触发${dir}¥${s.triggerPrice.toFixed(2)} (${pxTxt})</span>
                        <button type="button" class="btn btn-secondary btn-tiny" onclick="gameEngine.cancelPlayerSpotStopOrder('${s.orderId}')">撤单</button>
                    </div>`;
                }).join('')
                : '<div class="player-order-row" style="opacity:.6">当前无现货条件止盈/止损单</div>';
        }

        if (fillsEl) {
            fillsEl.innerHTML = fills.length
                ? fills.slice(0, 30).map(f => {
                    const mName = (MARKETS_CONFIG.find(m => m.id === f.marketId) || {}).shortName || f.marketId;
                    const tStr = typeof formatClock === 'function' ? formatClock(f.ts) : '';
                    const cp = f.counterpartyName ? `<small class="cp-tag">对手:${f.counterpartyName}</small>` : '';
                    return `<div class="player-order-row mono-num" style="flex-wrap:wrap;gap:4px;">
                        <span><small style="opacity:.6">${tStr}</small> [${mName}] <b class="${f.side === 'buy' ? 'text-up' : 'text-down'}">${f.side === 'buy' ? '买' : '卖'}</b> ${this.getItemName(f.prodId)} ${f.qty}@<b>¥${Number(f.price).toFixed(2)}</b> <small class="role-tag ${f.role}">${f.role === 'maker' ? 'M' : 'T'}</small> ${cp}</span>
                        <span style="opacity:.8">费¥${f.exchFee + f.transportFee}</span>
                    </div>`;
                }).join('')
                : '<div class="player-order-row" style="opacity:.6">暂无成交明细</div>';
        }
    }

    setupChartCrosshairs() {
        const bindChartPointer = (canvasId, hudId) => {
            const canvas = document.getElementById(canvasId);
            if (!canvas) return;
            const onMove = (e) => {
                const rect = canvas.getBoundingClientRect();
                if (!rect.width) return;
                const clientX = e.touches && e.touches[0] ? e.touches[0].clientX : e.clientX;
                const clientY = e.touches && e.touches[0] ? e.touches[0].clientY : e.clientY;
                this._chartCrosshair[canvasId] = {
                    x: clientX - rect.left,
                    y: clientY - rect.top
                };
                const cached = this._chartCache[canvasId];
                if (cached) {
                    this.drawMarketChart(cached.klines, cached.currentPrice, canvasId, hudId);
                }
            };
            const onLeave = () => {
                this._chartCrosshair[canvasId] = null;
                const cached = this._chartCache[canvasId];
                if (cached) {
                    this.drawMarketChart(cached.klines, cached.currentPrice, canvasId, hudId);
                }
            };
            canvas.addEventListener('pointermove', onMove, { passive: true });
            canvas.addEventListener('pointerdown', onMove, { passive: true });
            canvas.addEventListener('pointerleave', onLeave, { passive: true });
            canvas.addEventListener('pointercancel', onLeave, { passive: true });
        };
        bindChartPointer('market-chart', 'spot-chart-hud');
        bindChartPointer('future-chart', 'fut-chart-hud');
    }

    drawMarketChart(klines, currentPrice, canvasId = 'market-chart', hudId = null) {
        const canvas = document.getElementById(canvasId);
        if (!canvas) return;
        const parent = canvas.parentElement;
        const w = parent ? parent.clientWidth : 0;
        const h = canvas.clientHeight || 225;
        if (w < 30 || h < 30) return;

        this._chartCache[canvasId] = { klines, currentPrice };
        if (!hudId) hudId = canvasId === 'future-chart' ? 'fut-chart-hud' : 'spot-chart-hud';

        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
            canvas.width = Math.floor(w * dpr);
            canvas.height = Math.floor(h * dpr);
        }
        const ctx = canvas.getContext('2d');
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        ctx.fillStyle = '#0d141b';
        ctx.fillRect(0, 0, w, h);

        if (!klines || klines.length === 0) return;

        // 最多展示最近 48 根 K 线，确保清晰可读
        const visibleKlines = klines.slice(-48);
        const count = visibleKlines.length;

        // 计算 MA5 与 MA15
        const ma5 = [];
        const ma15 = [];
        for (let i = 0; i < count; i++) {
            let sum5 = 0, c5 = 0;
            for (let j = Math.max(0, i - 4); j <= i; j++) { sum5 += visibleKlines[j].close; c5++; }
            ma5.push(sum5 / c5);

            let sum15 = 0, c15 = 0;
            for (let j = Math.max(0, i - 14); j <= i; j++) { sum15 += visibleKlines[j].close; c15++; }
            ma15.push(sum15 / c15);
        }

        let maxPrice = -Infinity;
        let minPrice = Infinity;
        let maxVol = 1;
        let highIdx = 0;
        let lowIdx = 0;

        visibleKlines.forEach((k, idx) => {
            if (k.high > maxPrice) { maxPrice = k.high; highIdx = idx; }
            if (k.low < minPrice) { minPrice = k.low; lowIdx = idx; }
            const v = k.volume || Math.max(10, Math.round(Math.abs(k.close - k.open) * 120 + 60));
            if (v > maxVol) maxVol = v;
        });

        const priceSpan = Math.max(0.2, maxPrice - minPrice);
        const padMax = maxPrice + priceSpan * 0.08;
        const padMin = Math.max(0.01, minPrice - priceSpan * 0.08);

        const leftPad = 10;
        const rightPad = 52;
        const plotW = Math.max(40, w - leftPad - rightPad);

        // 主图与成交量副图分区
        const topY = 14;
        const candleH = Math.floor(h * 0.66);
        const volTopY = topY + candleH + 10;
        const volH = Math.max(24, h - volTopY - 8);

        const priceToY = (p) => topY + candleH - ((p - padMin) / Math.max(0.001, padMax - padMin)) * candleH;
        const stepX = plotW / Math.max(1, count);
        const candleWidth = Math.max(2.5, Math.min(11, stepX * 0.68));

        // 水平价格网格线与右轴刻度
        ctx.strokeStyle = 'rgba(145, 194, 160, 0.09)';
        ctx.lineWidth = 1;
        for (let i = 0; i <= 3; i++) {
            const p = padMin + (padMax - padMin) * (i / 3);
            const py = priceToY(p);
            ctx.beginPath();
            ctx.moveTo(leftPad, py);
            ctx.lineTo(w - rightPad, py);
            ctx.stroke();

            ctx.fillStyle = '#6f8494';
            ctx.font = '9px ui-monospace, monospace';
            ctx.textAlign = 'left';
            ctx.fillText(p.toFixed(2), w - rightPad + 4, py + 3);
        }

        // 副图分割线
        ctx.strokeStyle = 'rgba(145, 194, 160, 0.14)';
        ctx.beginPath();
        ctx.moveTo(leftPad, volTopY - 4);
        ctx.lineTo(w - rightPad, volTopY - 4);
        ctx.stroke();

        // 绘制 K 线蜡烛与底部成交量柱
        visibleKlines.forEach((k, idx) => {
            const cx = leftPad + idx * stepX + stepX / 2;
            const yHigh = priceToY(k.high);
            const yLow = priceToY(k.low);
            const yOpen = priceToY(k.open);
            const yClose = priceToY(k.close);

            const isUp = k.close >= k.open;
            const color = isUp ? '#f06568' : '#4ec985';

            ctx.strokeStyle = color;
            ctx.lineWidth = 1.15;
            ctx.beginPath();
            ctx.moveTo(cx, yHigh);
            ctx.lineTo(cx, yLow);
            ctx.stroke();

            ctx.fillStyle = color;
            const bodyTop = Math.min(yOpen, yClose);
            const bodyH = Math.max(1.8, Math.abs(yClose - yOpen));
            ctx.fillRect(cx - candleWidth / 2, bodyTop, candleWidth, bodyH);

            // 成交量柱
            const v = k.volume || Math.max(10, Math.round(Math.abs(k.close - k.open) * 120 + 60));
            const bh = Math.max(2, (v / maxVol) * volH);
            ctx.fillStyle = isUp ? 'rgba(240, 101, 104, 0.52)' : 'rgba(78, 201, 133, 0.52)';
            ctx.fillRect(cx - candleWidth / 2, volTopY + volH - bh, candleWidth, bh);
        });

        // 绘制 MA5 (#f4c86b) 与 MA15 (#70c4e8)
        const drawLineSeries = (arr, color) => {
            if (arr.length < 2) return;
            ctx.strokeStyle = color;
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            arr.forEach((val, idx) => {
                const cx = leftPad + idx * stepX + stepX / 2;
                const cy = priceToY(val);
                if (idx === 0) ctx.moveTo(cx, cy);
                else ctx.lineTo(cx, cy);
            });
            ctx.stroke();
        };
        drawLineSeries(ma5, '#f4c86b');
        drawLineSeries(ma15, '#70c4e8');

        // 标注最高价与最低价
        const drawPin = (idx, price, isHigh) => {
            const cx = leftPad + idx * stepX + stepX / 2;
            const cy = priceToY(price);
            ctx.fillStyle = isHigh ? '#f4c86b' : '#70c4e8';
            ctx.font = 'bold 9px ui-monospace, monospace';
            ctx.textAlign = cx > w * 0.65 ? 'right' : 'left';
            const offset = cx > w * 0.65 ? -4 : 4;
            ctx.fillText(`${isHigh ? 'H' : 'L'}:${price.toFixed(2)}`, cx + offset, isHigh ? Math.max(10, cy - 3) : Math.min(topY + candleH - 2, cy + 10));
        };
        drawPin(highIdx, maxPrice, true);
        if (lowIdx !== highIdx) drawPin(lowIdx, minPrice, false);

        // 最新价格虚线与高亮标签
        const safeCur = Number(currentPrice) || visibleKlines[visibleKlines.length - 1].close;
        const curY = Math.max(topY, Math.min(topY + candleH, priceToY(safeCur)));
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = '#f4c86b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(leftPad, curY);
        ctx.lineTo(w - rightPad, curY);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = '#f4c86b';
        ctx.fillRect(w - rightPad + 1, curY - 7, rightPad - 2, 14);
        ctx.fillStyle = '#0b1410';
        ctx.font = 'bold 9px ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`¥${safeCur.toFixed(2)}`, w - rightPad / 2, curY + 3);

        // 十字光标与 HUD 更新
        const cross = this._chartCrosshair[canvasId];
        let activeIdx = count - 1;
        if (cross && cross.x >= leftPad && cross.x <= w - rightPad) {
            activeIdx = Math.max(0, Math.min(count - 1, Math.floor((cross.x - leftPad) / stepX)));
            const cx = leftPad + activeIdx * stepX + stepX / 2;
            ctx.save();
            ctx.setLineDash([2, 2]);
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
            ctx.lineWidth = 1;
            ctx.beginPath();
            ctx.moveTo(cx, topY);
            ctx.lineTo(cx, volTopY + volH);
            ctx.moveTo(leftPad, Math.max(topY, Math.min(volTopY + volH, cross.y)));
            ctx.lineTo(w - rightPad, Math.max(topY, Math.min(volTopY + volH, cross.y)));
            ctx.stroke();
            ctx.restore();
        }

        const hudEl = document.getElementById(hudId);
        if (hudEl && visibleKlines[activeIdx]) {
            const bar = visibleKlines[activeIdx];
            const chg = ((bar.close - bar.open) / Math.max(0.01, bar.open)) * 100;
            const vol = bar.volume || Math.max(10, Math.round(Math.abs(bar.close - bar.open) * 120 + 60));
            const m5 = ma5[activeIdx] ? ma5[activeIdx].toFixed(2) : '-';
            const m15 = ma15[activeIdx] ? ma15[activeIdx].toFixed(2) : '-';
            hudEl.innerHTML = `<span style="color:#f4c86b">MA5:${m5}</span> <span style="color:#70c4e8">MA15:${m15}</span> ｜ 开:${bar.open.toFixed(2)} 高:${bar.high.toFixed(2)} 低:${bar.low.toFixed(2)} 收:<b>${bar.close.toFixed(2)}</b> (<span class="${chg >= 0 ? 'text-up' : 'text-down'}">${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%</span>) 量:${Math.round(vol)}`;
        }
    }

    // ==========================================
    // 9. 期货交易与风控交割系统（修复 Bug #4：真实盘口吃单 + 消除盯市/交割双计）
    // ==========================================
    generateDailyFuturesContracts() {
        if (!this.state.futures.quotes) this.state.futures.quotes = {};
        const ids = this.getAllFuturesProductIds();
        const nextQuotes = {};
        ids.forEach((prodId, i) => {
            const cfg = this.getMarketProductConfig(prodId);
            const spot = this.state.markets[MARKETS_CONFIG[0].id].currentPrices[prodId] || cfg.basePrice || 15;
            const prev = this.state.futures.quotes[prodId]?.price || +(spot * (1 + (Math.random() - 0.5) * 0.03)).toFixed(2);
            const days = [7, 14, 21, 30][i % 4];
            const marketTrend = this.state.markets.local.trendBias?.[prodId] || 0;
            const basis = (days / 30) * 0.016 + marketTrend * 0.5 + (Math.random() - 0.5) * 0.02;
            const target = spot * (1 + basis);
            const price = Math.max(0.5, parseFloat((prev * 0.72 + target * 0.28).toFixed(2)));
            const old = this.state.futures.quotes[prodId] || {};
            const history = Array.isArray(old.history) ? old.history.slice(-59) : [];
            if (!history.length) {
                let p0 = spot * 0.96;
                for (let d = 20; d >= 1; d--) {
                    const o = p0;
                    const c = +(Math.max(0.5, o * (1 + (Math.random() - 0.49) * 0.06))).toFixed(2);
                    const h = +(Math.max(o, c) * (1 + Math.random() * 0.02)).toFixed(2);
                    const l = +(Math.max(0.3, Math.min(o, c) * (1 - Math.random() * 0.02))).toFixed(2);
                    history.push({ open: o, high: h, low: l, close: c, volume: Math.floor(300 + Math.random() * 1200), day: Math.max(1, this.state.time.totalDaysPassed - d) });
                    p0 = c;
                }
            } else {
                history.push({
                    open: prev,
                    high: +(Math.max(prev, price) * (1 + Math.random() * 0.015)).toFixed(2),
                    low: +(Math.min(prev, price) * (1 - Math.random() * 0.015)).toFixed(2),
                    close: price,
                    volume: Math.floor(800 + Math.random() * 2500),
                    day: this.state.time.totalDaysPassed
                });
            }
            nextQuotes[prodId] = {
                id: 'FUT_' + prodId,
                productId: prodId,
                contractSize: 100,
                price,
                previousPrice: prev,
                dayOpenPrice: prev,
                deliveryDay: this.state.time.totalDaysPassed + days,
                marginRate: 0.10,
                maintenanceMarginRate: 0.065,
                volume: old.volume || 0,
                openInterest: old.openInterest || 0,
                tick: 0.01,
                history
            };
        });
        this.state.futures.quotes = nextQuotes;
        this.state.futures.available = Object.values(nextQuotes);
    }

    getSelectedMarginRate() {
        const el = document.getElementById('future-margin-rate');
        const v = el ? parseFloat(el.value) : 0.10;
        return Math.min(0.5, Math.max(0.03, isNaN(v) ? 0.10 : v));
    }

    getSelectedDeliveryDays() {
        const el = document.getElementById('future-delivery-days');
        const v = el ? parseInt(el.value, 10) : 14;
        return [7, 14, 30].includes(v) ? v : 14;
    }

    // 计算期货持仓强平触发价
    calculateLiquidationPrice(entryPrice, side, marginRate, maintenanceMarginRate) {
        const diffRatio = Math.max(0.01, marginRate - maintenanceMarginRate);
        if (side === 'long') {
            return Math.max(0.01, +(entryPrice * (1 - diffRatio)).toFixed(2));
        } else {
            return +(entryPrice * (1 + diffRatio)).toFixed(2);
        }
    }

    // 快捷开仓（走真实市价 IOC 撮合）
    openFuturesPosition(productId, side, contracts = 1) {
        this._submitFuturesCore(productId, side === 'long' ? 'buy' : 'sell', {
            type: 'MARKET',
            tif: 'IOC',
            contracts: Math.max(1, parseInt(contracts, 10) || 1)
        });
    }

    submitFuturesOrder(bookSide) {
        const prodId = this.currentFutureProductId;
        const typeMode = this.currentFutOrderType || 'market';
        const contracts = Math.max(1, parseInt(document.getElementById('future-order-qty')?.value || '1', 10));

        if (typeMode === 'market') {
            this._submitFuturesCore(prodId, bookSide, { type: 'MARKET', tif: 'IOC', contracts });
        } else if (typeMode === 'limit') {
            const price = +(parseFloat(document.getElementById('fut-limit-price')?.value) || 0).toFixed(2);
            const tif = (document.getElementById('fut-tif-select')?.value || 'GTC').toUpperCase();
            this._submitFuturesCore(prodId, bookSide, { type: 'LIMIT', tif, price, contracts });
        } else if (typeMode === 'stop') {
            this.placeFuturesStopOrder(prodId, bookSide, contracts);
        }
    }

    _submitFuturesCore(productId, bookSide, opts) {
        const q = this.state.futures?.quotes?.[productId];
        if (!q || !this.multiAgentMarket) return;
        const contracts = Math.max(1, Math.floor(opts.contracts || 1));
        const unitSize = q.contractSize || 100;
        const qtyKg = contracts * unitSize;
        const marginRate = this.getSelectedMarginRate();
        const deliveryDays = this.getSelectedDeliveryDays();
        const maintenanceMarginRate = Math.max(0.03, +(marginRate * 0.65).toFixed(4));
        const orderType = String(opts.type || 'MARKET').toUpperCase();
        const tif = orderType === 'MARKET' ? 'IOC' : String(opts.tif || 'GTC').toUpperCase();

        if (orderType === 'LIMIT' && !(opts.price > 0)) {
            window.soundEngine.playError();
            this.showToast('请输入有效的期货委托限价！', 'error');
            return;
        }

        const sim = this.multiAgentMarket.simulateFuturesOrder(productId, bookSide, qtyKg, {
            type: orderType,
            limitPrice: opts.price,
            tif
        });
        if (orderType === 'MARKET' && (!sim || sim.filled <= 0)) {
            window.soundEngine.playError();
            this.showToast(`开仓失败：${sim?.reason || '当前盘口无对手深度'}`, 'error');
            return;
        }

        const refPx = orderType === 'LIMIT' ? opts.price : (sim?.avgPrice || q.price);
        const estNotional = refPx * qtyKg;
        const feeRate = (orderType === 'LIMIT' && tif === 'POST_ONLY') ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker;
        const estFee = Math.ceil(estNotional * feeRate);
        const freezeMargin = Math.ceil(estNotional * marginRate);
        const totalNeed = freezeMargin + estFee;

        if (this.state.cash < totalNeed) {
            window.soundEngine.playError();
            this.showToast(`可用资金不足！需冻结保证金 ¥${freezeMargin.toLocaleString()} + 预估手续费 ¥${estFee.toLocaleString()}`, 'error');
            return;
        }

        this.state.cash -= totalNeed;
        const res = this.multiAgentMarket.submitPlayerFuturesOrder(productId, {
            side: bookSide,
            type: orderType,
            tif,
            price: opts.price,
            qty: qtyKg,
            positionAction: 'open',
            frozenCash: totalNeed,
            frozenMargin: freezeMargin,
            marginRate,
            maintenanceMarginRate,
            deliveryDays,
            contractSize: unitSize
        });

        if (!res.ok && res.filled === 0) {
            this.state.cash += totalNeed;
            window.soundEngine.playError();
            this.showToast(res.reason || '期货委托被拒绝', 'error', 3600);
            this._syncFuturesOrdersState();
            this.updateUI();
            return;
        }

        window.soundEngine.playCoin();
        const dirName = bookSide === 'buy' ? '开多' : '开空';
        this.addLog(`期货${dirName}[${orderType === 'MARKET' ? '市价' : tif}]：${this.getItemName(productId)} ${contracts}手 (${qtyKg}kg) — ${res.reason}`);
        this.showToast(`期货${dirName}：${res.reason}`, res.status === 'OPEN' || res.status === 'FILLED' ? 'success' : 'warn');
        this._syncFuturesOrdersState();
        this.saveGame();
        this.updateUI();
        try { this.refreshMarketQuotesOnly(); this._renderFuturesLedger(); } catch (e) {}
    }

    placeFuturesStopOrder(productId, bookSide, contracts) {
        const q = this.state.futures?.quotes?.[productId];
        if (!q || !this.multiAgentMarket) return;
        const triggerSource = document.getElementById('fut-stop-source')?.value || 'mark';
        const triggerDir = document.getElementById('fut-stop-dir')?.value || 'lte';
        const triggerPrice = +(parseFloat(document.getElementById('fut-stop-trigger')?.value) || 0).toFixed(2);
        const limitPriceRaw = parseFloat(document.getElementById('fut-stop-limit-price')?.value);
        const unitSize = q.contractSize || 100;
        const qtyKg = contracts * unitSize;
        if (triggerPrice <= 0 || qtyKg <= 0) {
            window.soundEngine.playError();
            this.showToast('请输入有效的条件触发价与手数！', 'error');
            return;
        }

        const isStopLimit = Number.isFinite(limitPriceRaw) && limitPriceRaw > 0;
        const refPx = isStopLimit ? limitPriceRaw : triggerPrice;
        const marginRate = this.getSelectedMarginRate();
        const maintenanceMarginRate = Math.max(0.03, +(marginRate * 0.65).toFixed(4));
        const deliveryDays = this.getSelectedDeliveryDays();
        const freezeMargin = Math.ceil(refPx * qtyKg * marginRate);
        const estFee = Math.ceil(refPx * qtyKg * EXCHANGE_FEES.futures.taker);
        const totalNeed = freezeMargin + estFee;

        if (this.state.cash < totalNeed) {
            window.soundEngine.playError();
            this.showToast(`资金不足！条件开仓需预冻结 ¥${totalNeed.toLocaleString()}`, 'error');
            return;
        }
        this.state.cash -= totalNeed;

        const res = this.multiAgentMarket.submitPlayerFuturesStopOrder(productId, {
            side: bookSide,
            type: isStopLimit ? 'STOP_LIMIT' : 'STOP_MARKET',
            triggerSource,
            triggerDirection: triggerDir,
            triggerPrice,
            limitPrice: isStopLimit ? limitPriceRaw : null,
            qty: qtyKg,
            positionAction: 'open',
            frozenCash: totalNeed,
            frozenMargin: freezeMargin,
            marginRate,
            maintenanceMarginRate,
            deliveryDays,
            contractSize: unitSize
        });
        if (!res.ok) {
            this.state.cash += totalNeed;
            window.soundEngine.playError();
            this.showToast(res.reason || '期货条件单创建失败', 'error');
            return;
        }
        window.soundEngine.playClick();
        const dirTxt = triggerDir === 'gte' ? '≥' : '≤';
        this.showToast(`期货条件单已生效（${triggerSource === 'mark' ? '标记价' : '最新价'} ${dirTxt} ¥${triggerPrice.toFixed(2)}）`, 'success');
        this.currentFutLedgerTab = 'stops';
        this._syncFuturesOrdersState();
        this.saveGame();
        this.updateUI();
        this._renderFuturesLedger();
    }

    // 真实限价平仓（挂入订单簿做 Maker，冻结持仓手数防重复平仓）
    placeFuturesLimitClose(positionId, limitPrice) {
        const p = (this.state.futures.positions || []).find(x => x.id === positionId);
        const q = p && this.state.futures.quotes[p.productId];
        if (!p || !q || !this.multiAgentMarket) return;
        const px = +(parseFloat(limitPrice) || 0).toFixed(2);
        if (px <= 0) {
            window.soundEngine.playError();
            this.showToast('请输入有效的限价平仓价格！', 'error');
            return;
        }
        const availContracts = p.contracts - (p.lockedContracts || 0);
        if (availContracts <= 0) {
            window.soundEngine.playError();
            this.showToast('该持仓已全部挂出平仓委托，请先撤单后再操作！', 'warn');
            return;
        }
        const unitSize = q.contractSize || 100;
        const closeSide = p.side === 'long' ? 'sell' : 'buy';
        p.lockedContracts = (p.lockedContracts || 0) + availContracts;

        const res = this.multiAgentMarket.submitPlayerFuturesOrder(p.productId, {
            side: closeSide,
            type: 'LIMIT',
            tif: 'GTC',
            price: px,
            qty: availContracts * unitSize,
            positionAction: 'close',
            targetPositionId: p.id,
            contractSize: unitSize
        });
        if (!res.ok && res.filled === 0) {
            p.lockedContracts = Math.max(0, p.lockedContracts - availContracts);
            window.soundEngine.playError();
            this.showToast(res.reason || '限价平仓挂单被拒', 'error');
            return;
        }
        window.soundEngine.playClick();
        this.showToast(`限价平仓委托：${res.reason}`, 'success');
        this._syncFuturesOrdersState();
        this.saveGame();
        this.updateUI();
        this._renderFuturesLedger();
    }

    // 真实市价平仓（走 CLOB IOC，无虚假成交兜底）
    closeFuturesPosition(positionId) {
        const p = (this.state.futures.positions || []).find(x => x.id === positionId);
        if (!p) return;
        const q = this.state.futures.quotes[p.productId];
        if (!q || !this.multiAgentMarket) return;

        const availContracts = p.contracts - (p.lockedContracts || 0);
        if (availContracts <= 0) {
            window.soundEngine.playError();
            this.showToast('该持仓已挂有限价平仓单，请先撤销平仓挂单！', 'warn');
            return;
        }
        const unitSize = q.contractSize || 100;
        const closeSide = p.side === 'long' ? 'sell' : 'buy';
        p.lockedContracts = (p.lockedContracts || 0) + availContracts;

        const res = this.multiAgentMarket.submitPlayerFuturesOrder(p.productId, {
            side: closeSide,
            type: 'MARKET',
            tif: 'IOC',
            qty: availContracts * unitSize,
            positionAction: 'close',
            targetPositionId: p.id,
            contractSize: unitSize
        });

        if (res.filled <= 0) {
            window.soundEngine.playError();
            this.showToast(`市价平仓未成交：${res.reason || '当前盘口暂无深度'}`, 'error');
        } else {
            window.soundEngine.playCoin();
            this.showToast(`市价平仓成交 ${Math.round(res.filled / unitSize)}手 @ ¥${res.avgPrice.toFixed(2)}`, 'success');
        }
        this._syncFuturesOrdersState();
        this.saveGame();
        this.updateUI();
        try { this.refreshMarketQuotesOnly(); this._renderFuturesLedger(); } catch (e) {}
    }

    closeAllFuturesPositions() {
        const positions = (this.state.futures.positions || []).slice();
        if (!positions.length) {
            this.showToast('当前没有任何期货持仓', 'warn');
            return;
        }
        positions.forEach(p => {
            if (p.contracts - (p.lockedContracts || 0) > 0) this.closeFuturesPosition(p.id);
        });
    }

    onPlayerFuturesFill(t, prodId, playerOrder, role = 'taker') {
        const unitSize = playerOrder?.contractSize || this.state.futures.quotes?.[prodId]?.contractSize || 100;
        const feeRate = role === 'maker' ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker;
        const fee = Math.round(t.price * t.qty * feeRate);
        const fillContracts = t.qty / unitSize;
        const cpName = t.makerOwnerId === 'PLAYER' ? (t.takerName || t.takerOwnerId) : (t.makerName || t.makerOwnerId);

        if (!this.state.futures.fills) this.state.futures.fills = [];

        if (playerOrder?.positionAction === 'close' && playerOrder.targetPositionId) {
            const idx = (this.state.futures.positions || []).findIndex(x => x.id === playerOrder.targetPositionId);
            if (idx >= 0) {
                const p = this.state.futures.positions[idx];
                const ratio = Math.min(1, fillContracts / Math.max(0.0001, p.contracts));
                const releasedMargin = fillContracts >= p.contracts - 1e-6 ? p.margin : Math.round(p.margin * ratio);
                const pnl = Math.round((t.price - p.entryPrice) * t.qty * (p.side === 'long' ? 1 : -1));
                const returned = Math.max(0, releasedMargin + pnl - fee);

                p.margin = Math.max(0, p.margin - releasedMargin);
                p.contracts = Math.max(0, +(p.contracts - fillContracts).toFixed(4));
                p.lockedContracts = Math.max(0, +((p.lockedContracts || 0) - fillContracts).toFixed(4));

                this.state.cash += returned;
                this.state.futures.cashSettlement = (this.state.futures.cashSettlement || 0) + (pnl - fee);
                if (pnl - fee >= 0) this.state.finance.totalRevenue += (pnl - fee);
                else this.state.finance.totalExpense += Math.abs(pnl - fee);

                if (p.contracts <= 1e-6) {
                    this.state.futures.positions.splice(idx, 1);
                }
                this.state.futures.holdings = this.state.futures.positions;
                this.addLog(`期货平仓[${role.toUpperCase()}·${t.positionActionTag}]：${this.getItemName(prodId)} ${fillContracts.toFixed(0)}手 @ ¥${t.price.toFixed(2)}，盈亏 ${pnl >= 0 ? '+' : ''}¥${pnl}，手续费 ¥${fee}。`);
                this.state.futures.fills.unshift({
                    tradeId: t.tradeId, prodId, side: playerOrder.side, action: '平仓', role, tag: t.positionActionTag,
                    counterpartyName: cpName, price: t.price, qty: t.qty, fee, pnl, ts: t.ts
                });
            }
        } else {
            // 开仓成交（按实际 Maker 成交价扣减保证金与手续费，价格改善部分立即退回现金）
            const marginRate = playerOrder?.marginRate || 0.10;
            const maintRate = playerOrder?.maintenanceMarginRate || Math.max(0.03, +(marginRate * 0.65).toFixed(4));
            const deliveryDays = playerOrder?.deliveryDays || 14;
            const actualMargin = Math.ceil(t.price * t.qty * marginRate);
            const actualTotal = actualMargin + fee;

            if (playerOrder && playerOrder.frozenCash > 0) {
                let alloc = 0;
                if (playerOrder.remaining <= 0) alloc = playerOrder.frozenCash;
                else {
                    const prevRem = Math.max(1, playerOrder.remaining + t.qty);
                    alloc = Math.min(playerOrder.frozenCash, Math.round(playerOrder.frozenCash * (t.qty / prevRem)));
                }
                playerOrder.frozenCash = Math.max(0, playerOrder.frozenCash - alloc);
                if (playerOrder.frozenMargin > 0) {
                    const mAlloc = playerOrder.remaining <= 0 ? playerOrder.frozenMargin : Math.min(playerOrder.frozenMargin, Math.round(playerOrder.frozenMargin * (t.qty / Math.max(1, playerOrder.remaining + t.qty))));
                    playerOrder.frozenMargin = Math.max(0, playerOrder.frozenMargin - mAlloc);
                }
                const diff = alloc - actualTotal;
                if (diff > 0) this.state.cash += diff;
                else if (diff < 0) this.state.cash = Math.max(0, this.state.cash + diff);
            }
            this.state.finance.totalExpense += fee;

            const side = playerOrder?.side === 'buy' ? 'long' : 'short';
            const deliveryDay = this.state.time.totalDaysPassed + deliveryDays;
            // 同品种同方向同交割日合并持仓（计算加权平均开仓价）
            const existing = (this.state.futures.positions || []).find(
                p => p.productId === prodId && p.side === side && p.deliveryDay === deliveryDay && Math.abs((p.marginRate || 0.1) - marginRate) < 0.001
            );
            if (existing) {
                const oldQty = existing.contracts * unitSize;
                const newQty = oldQty + t.qty;
                existing.entryPrice = +((existing.entryPrice * oldQty + t.price * t.qty) / newQty).toFixed(2);
                existing.contracts = +(newQty / unitSize).toFixed(4);
                existing.margin += actualMargin;
                existing.liqPrice = this.calculateLiquidationPrice(existing.entryPrice, side, marginRate, maintRate);
            } else {
                this.state.futures.positions.push({
                    id: 'pos_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
                    contractId: this.state.futures.quotes?.[prodId]?.id || prodId,
                    productId: prodId,
                    side,
                    contracts: fillContracts,
                    lockedContracts: 0,
                    entryPrice: t.price,
                    margin: actualMargin,
                    marginRate,
                    deliveryDay,
                    deliveryDays,
                    status: 'open',
                    maintenanceMarginRate: maintRate,
                    liqPrice: this.calculateLiquidationPrice(t.price, side, marginRate, maintRate)
                });
            }
            this.state.futures.holdings = this.state.futures.positions;
            this.addLog(`期货开仓[${role.toUpperCase()}·${t.positionActionTag}]：${this.getItemName(prodId)} ${side === 'long' ? '多' : '空'} ${fillContracts.toFixed(0)}手 @ ¥${t.price.toFixed(2)}，保证金¥${actualMargin}，费¥${fee}。`);
            this.state.futures.fills.unshift({
                tradeId: t.tradeId, prodId, side: playerOrder?.side || 'buy', action: '开仓', role, tag: t.positionActionTag,
                counterpartyName: cpName, price: t.price, qty: t.qty, fee, pnl: 0, ts: t.ts
            });
        }

        if (this.state.futures.fills.length > 80) this.state.futures.fills.pop();
        this._syncFuturesOrdersState();
        try { this._renderFuturesLedger(); } catch (e) {}
    }

    onPlayerFuturesOrderDone(order, reason, canceledQty) {
        if (!order || canceledQty <= 0) return;
        const unitSize = order.contractSize || this.state.futures.quotes?.[order.productId]?.contractSize || 100;
        if (order.positionAction === 'close' && order.targetPositionId) {
            const p = (this.state.futures.positions || []).find(x => x.id === order.targetPositionId);
            if (p) {
                p.lockedContracts = Math.max(0, +((p.lockedContracts || 0) - canceledQty / unitSize).toFixed(4));
            }
            if (reason === 'STP') this.showToast(`STP 防自成交：平仓挂单已撤回并解锁持仓`, 'warn');
        } else if (order.frozenCash > 0) {
            const refund = Math.max(0, Math.round(order.frozenCash));
            order.frozenCash = 0;
            order.frozenMargin = 0;
            this.state.cash += refund;
            if (reason === 'STP') this.showToast(`STP 防自成交：期货挂单已撤回，退回 ¥${refund.toLocaleString()}`, 'warn');
        }
        this._syncFuturesOrdersState();
        try { this._renderFuturesLedger(); } catch (e) {}
    }

    cancelPlayerFuturesOrder(orderId) {
        if (!this.multiAgentMarket) return;
        const c = this.multiAgentMarket.cancelPlayerFuturesOrder(orderId);
        if (!c) return;
        window.soundEngine.playClick();
        this.showToast(`已撤销期货委托 #${orderId}`, 'info');
        this.saveGame();
        this.updateUI();
        this._renderFuturesLedger();
        this.refreshMarketQuotesOnly();
    }

    cancelPlayerFuturesStopOrder(orderId) {
        if (!this.multiAgentMarket) return;
        const c = this.multiAgentMarket.cancelPlayerFuturesStopOrder(orderId);
        if (!c) return;
        window.soundEngine.playClick();
        this.showToast(`已撤销期货条件单 #${orderId}`, 'info');
        this.saveGame();
        this.updateUI();
        this._renderFuturesLedger();
    }

    cancelAllPlayerFuturesOrders() {
        if (!this.multiAgentMarket) return;
        const openOrders = (this.multiAgentMarket.playerFutOrders || []).filter(o => o.remaining > 0).slice();
        const stopOrders = this.multiAgentMarket.getAllFutStopOrders('PLAYER').slice();
        if (!openOrders.length && !stopOrders.length) {
            this.showToast('当前没有待成交的期货委托或条件单', 'warn');
            return;
        }
        openOrders.forEach(o => this.multiAgentMarket.cancelPlayerFuturesOrder(o.orderId));
        stopOrders.forEach(s => this.multiAgentMarket.cancelPlayerFuturesStopOrder(s.orderId));
        window.soundEngine.playClick();
        this.showToast(`已撤销 ${openOrders.length} 笔期货委托与 ${stopOrders.length} 笔条件单`, 'info');
        this.saveGame();
        this.updateUI();
        this._renderFuturesLedger();
    }

    _syncFuturesOrdersState() {
        if (!this.multiAgentMarket) return;
        this.state.futures.openOrders = (this.multiAgentMarket.playerFutOrders || [])
            .filter(o => o.remaining > 0)
            .map(o => ({
                orderId: o.orderId, productId: o.productId, side: o.side, tif: o.tif || 'GTC',
                price: o.price, quantity: o.quantity, remaining: o.remaining,
                positionAction: o.positionAction, targetPositionId: o.targetPositionId || null,
                frozenCash: o.frozenCash || 0, frozenMargin: o.frozenMargin || 0,
                marginRate: o.marginRate, maintenanceMarginRate: o.maintenanceMarginRate,
                deliveryDays: o.deliveryDays, contractSize: o.contractSize || 100
            }));
        this.state.futures.stopOrders = this.multiAgentMarket.getAllFutStopOrders('PLAYER')
            .filter(s => s.status === 'WATCHING')
            .map(s => ({ ...s }));
    }

    // 真实盘中风控强平：按标记价格 (Mark Price) 评估维持保证金，触发后向真实订单簿发送强平单
    checkIntradayFuturesRisk() {
        const positions = this.state.futures?.positions;
        if (!Array.isArray(positions) || !positions.length) return;

        const remaining = [];
        let changed = false;
        positions.forEach(p => {
            const q = this.state.futures?.quotes?.[p.productId];
            if (!q) { remaining.push(p); return; }
            const markPx = q.markPrice || q.price;
            const size = (q.contractSize || 100) * p.contracts;
            const unrealized = (markPx - p.entryPrice) * size * (p.side === 'long' ? 1 : -1);
            const equity = p.margin + unrealized;
            const maintRate = p.maintenanceMarginRate || Math.max(0.03, (p.marginRate || 0.1) * 0.65);
            const maintenance = markPx * size * maintRate;

            if (equity <= maintenance) {
                changed = true;
                // 先撤销该持仓关联的挂单，防止重复成交
                if (this.multiAgentMarket) {
                    (this.multiAgentMarket.playerFutOrders || [])
                        .filter(o => o.targetPositionId === p.id)
                        .slice()
                        .forEach(o => this.multiAgentMarket.cancelPlayerFuturesOrder(o.orderId));
                }
                const closeSide = p.side === 'long' ? 'sell' : 'buy';
                let execPx = markPx;
                if (this.multiAgentMarket) {
                    const liqRes = this.multiAgentMarket.executeLiquidationOrder(p.productId, closeSide, size);
                    if (liqRes && liqRes.filled > 0) execPx = liqRes.avgPrice;
                }
                const realPnl = Math.round((execPx - p.entryPrice) * size * (p.side === 'long' ? 1 : -1));
                const liqFee = Math.round(execPx * size * EXCHANGE_FEES.futures.liquidation);
                const rawEquity = Math.round(p.margin + realPnl - liqFee);
                let returnCash = 0;
                let shortfall = 0;
                if (rawEquity < 0) {
                    shortfall = Math.abs(rawEquity);
                    this.state.futures.insuranceFund = Math.max(0, (this.state.futures.insuranceFund || 500000) - shortfall);
                } else {
                    returnCash = rawEquity;
                    this.state.futures.insuranceFund = (this.state.futures.insuranceFund || 500000) + liqFee;
                }
                this.state.cash += returnCash;
                const realizedLoss = Math.round(p.margin - returnCash);
                this.state.finance.totalExpense += Math.max(0, realizedLoss);
                this.state.futures.fills.unshift({
                    tradeId: 'LIQ_' + Date.now(), prodId: p.productId, side: closeSide, action: '强平', role: 'taker', tag: '强平',
                    price: execPx, qty: size, fee: liqFee, pnl: realPnl, ts: Date.now()
                });
                if (this.state.futures.fills.length > 80) this.state.futures.fills.pop();
                window.soundEngine.playError();
                this.addLog(`🔴 触发强平（标记价 ¥${markPx.toFixed(2)}）：${this.getItemName(p.productId)} ${p.side === 'long' ? '多头' : '空头'} ${p.contracts}手强平于真实盘口均价 ¥${execPx.toFixed(2)}，清算费 ¥${liqFee}${shortfall > 0 ? `，穿仓 ¥${shortfall} 由风险准备金赔付` : ''}，退回 ¥${returnCash.toLocaleString()}。`);
                this.showToast(`🔴 强平清算：${this.getItemName(p.productId)} @ ¥${execPx.toFixed(2)}`, 'error', 4000);
            } else {
                remaining.push(p);
            }
        });

        if (changed) {
            this.state.futures.positions = remaining;
            this.state.futures.holdings = remaining;
            this._syncFuturesOrdersState();
            this.saveGame();
            this.updateUI();
        }
    }

    processFuturesDailyCheck() {
        if (!this.state.futures.quotes || Object.keys(this.state.futures.quotes).length === 0) {
            this.generateDailyFuturesContracts();
        }
        // 记录每日K线收盘并更新昨结价
        Object.values(this.state.futures.quotes).forEach(q => {
            const prevClose = q.dayOpenPrice || q.previousPrice || q.price;
            q.previousPrice = q.price;
            q.dayOpenPrice = q.price;
            const hist = Array.isArray(q.history) ? q.history : [];
            const book = this.multiAgentMarket?.futBooks?.[q.productId];
            const highPx = book && book.dayHigh ? Math.max(prevClose, q.price, book.dayHigh) : Math.max(prevClose, q.price) * 1.01;
            const lowPx = book && book.dayLow ? Math.min(prevClose, q.price, book.dayLow) : Math.min(prevClose, q.price) * 0.99;
            hist.push({
                open: +prevClose.toFixed(2),
                high: +highPx.toFixed(2),
                low: +lowPx.toFixed(2),
                close: +q.price.toFixed(2),
                volume: Math.max(200, Math.round(q.volume || 500)),
                day: this.state.time.totalDaysPassed
            });
            q.history = hist.slice(-60);
            if (book) {
                book.dayHigh = q.price;
                book.dayLow = q.price;
                book.dayVolume = 0;
            }
        });

        // 检查强平与到期实物交割（修复 Bug #4：无盯市双计，清晰结算）
        this.checkIntradayFuturesRisk();

        const today = this.state.time.totalDaysPassed;
        const remaining = [];

        this.state.futures.positions.forEach(p => {
            const q = this.state.futures.quotes[p.productId];
            if (!q) return;
            const size = (q.contractSize || 100) * p.contracts;

            if (p.deliveryDay <= today) {
                const cfg = this.getMarketProductConfig(p.productId);
                const unit = this.getMarketUnit(p.productId);

                // 先撤销关联该持仓的未成交挂单，避免交割或强平时重复成交
                if (this.multiAgentMarket) {
                    (this.multiAgentMarket.playerFutOrders || [])
                        .filter(o => o.targetPositionId === p.id)
                        .slice()
                        .forEach(o => this.multiAgentMarket.cancelPlayerFuturesOrder(o.orderId));
                }

                const forceClosePlayerDelivery = (reasonLabel) => {
                    const closeSide = p.side === 'long' ? 'sell' : 'buy';
                    const fallbackPx = q.markPrice || q.indexPrice || q.price || p.entryPrice;
                    let filledQty = 0;
                    let filledAvg = fallbackPx;
                    if (this.multiAgentMarket) {
                        const liqRes = this.multiAgentMarket.executeLiquidationOrder(p.productId, closeSide, size);
                        if (liqRes && liqRes.filled > 0) {
                            filledQty = liqRes.filled;
                            filledAvg = liqRes.avgPrice;
                        }
                    }
                    const unfilledQty = Math.max(0, size - filledQty);
                    const execPx = filledQty > 0
                        ? +(Math.round(((filledAvg * filledQty + fallbackPx * unfilledQty) / Math.max(1, size)) * 100) / 100).toFixed(2)
                        : fallbackPx;
                    if (unfilledQty > 0 && this.multiAgentMarket?.futuresState?.[p.productId]) {
                        this.multiAgentMarket.futuresState[p.productId].oi = Math.max(0, (this.multiAgentMarket.futuresState[p.productId].oi || 0) - unfilledQty);
                    }

                    const totalValue = execPx * size;
                    const feeRate = (typeof EXCHANGE_FEES !== 'undefined' && EXCHANGE_FEES.futures?.deliveryLiquidation) || 0.05;
                    const liqFee = Math.round(totalValue * feeRate);
                    const realPnl = Math.round((execPx - p.entryPrice) * size * (p.side === 'long' ? 1 : -1));
                    const rawEquity = Math.round(p.margin + realPnl - liqFee);
                    let returnCash = 0;
                    let shortfall = 0;
                    if (rawEquity < 0) {
                        const owed = Math.abs(rawEquity);
                        const paidFromCash = Math.min(this.state.cash, owed);
                        this.state.cash -= paidFromCash;
                        shortfall = owed - paidFromCash;
                        if (shortfall > 0) {
                            this.state.futures.insuranceFund = Math.max(0, (this.state.futures.insuranceFund || 500000) - shortfall);
                        } else {
                            this.state.futures.insuranceFund = (this.state.futures.insuranceFund || 500000) + liqFee;
                        }
                    } else {
                        returnCash = rawEquity;
                        this.state.cash += returnCash;
                        this.state.futures.insuranceFund = (this.state.futures.insuranceFund || 500000) + liqFee;
                    }
                    const realizedLoss = Math.round(p.margin - returnCash);
                    this.state.finance.totalExpense += Math.max(0, realizedLoss);
                    this.state.futures.fills.unshift({
                        tradeId: 'DLIQ_' + Date.now(), prodId: p.productId, side: closeSide, action: '交割强平', role: 'taker', tag: '交割强平',
                        price: execPx, qty: size, fee: liqFee, pnl: realPnl, ts: Date.now()
                    });
                    if (this.state.futures.fills.length > 80) this.state.futures.fills.pop();
                    window.soundEngine.playError();
                    this.addLog(`🔴 ${reasonLabel}：${cfg.name}${p.side === 'long' ? '多头' : '空头'} ${p.contracts}手(${size}${unit}) 强制平仓 @ ¥${execPx.toFixed(2)}，扣除平仓总价值5%强平手续费 ¥${liqFee.toLocaleString()}${shortfall > 0 ? `，穿仓 ¥${shortfall} 由风险准备金赔付` : ''}，退回 ¥${returnCash.toLocaleString()}。`);
                    this.showToast(`🔴 ${cfg.name}交割强平（扣总价值5%手续费 ¥${liqFee.toLocaleString()}）`, 'error', 4200);
                };

                if (p.side === 'long') {
                    const totalCost = Math.round(p.entryPrice * size);
                    const needPay = Math.max(0, totalCost - Math.round(p.margin));
                    if (this.state.cash >= needPay && this.canAddWarehouseItem(p.productId, size, '优质')) {
                        this.state.cash -= needPay;
                        this.state.finance.totalExpense += totalCost;
                        this.addWarehouseItem(p.productId, size, 85, '优质', true);
                        if (this.multiAgentMarket?.futuresState?.[p.productId]) {
                            this.multiAgentMarket.futuresState[p.productId].oi = Math.max(0, (this.multiAgentMarket.futuresState[p.productId].oi || 0) - size);
                        }
                        this.addLog(`📦 期货多头实物交割成功：支付尾款 ¥${needPay.toLocaleString()}（开仓总货款 ¥${totalCost.toLocaleString()} − 已付保证金 ¥${Math.round(p.margin).toLocaleString()}），入库 ${size}${unit}【${cfg.name}】。`);
                        this.showToast(`📦 多头交割完成：入库 ${size}${unit} ${cfg.name}`, 'success');
                    } else {
                        forceClosePlayerDelivery(this.state.cash < needPay ? '期货多头交割资金不足' : '期货多头交割仓容不足');
                    }
                } else {
                    const stock = this.getWarehouseItemCount(p.productId);
                    if (stock >= size) {
                        this.consumeWarehouseItem(p.productId, size);
                        const receive = Math.round(p.entryPrice * size);
                        this.state.cash += receive + Math.round(p.margin);
                        this.state.finance.totalRevenue += receive;
                        if (this.multiAgentMarket?.futuresState?.[p.productId]) {
                            this.multiAgentMarket.futuresState[p.productId].oi = Math.max(0, (this.multiAgentMarket.futuresState[p.productId].oi || 0) - size);
                        }
                        this.addLog(`📦 期货空头实物交割成功：交付 ${size}${unit}【${cfg.name}】，按开仓价收款 ¥${receive.toLocaleString()}，并退还保证金 ¥${Math.round(p.margin).toLocaleString()}。`);
                        this.showToast(`📦 空头交割完成：收款 +¥${receive.toLocaleString()}`, 'success');
                    } else {
                        forceClosePlayerDelivery(`期货空头交割货物不足（库存${stock}${unit}<需${size}${unit}）`);
                    }
                }
            } else {
                remaining.push(p);
                const d = p.deliveryDay - today;
                if (d === 3 || d === 1) {
                    this.addLog(`⏰ 期货交割提醒：${this.getItemName(p.productId)} ${p.side === 'long' ? '多单' : '空单'} (${p.contracts}手) 将于 ${d === 1 ? '明日' : '3天后'} 到期交割。`);
                }
            }
        });

        this.state.futures.positions = remaining;
        this.state.futures.holdings = remaining;
        this.multiAgentMarket?.onDailyReset?.();
    }

    generateDailyOrders() {
        const today = this.state.time.totalDaysPassed;
        this.state.orders = (this.state.orders || []).filter(o => today <= o.deadlineDay);
        const clients = [
            '阳光绿源商贸', '香格里拉大酒店', '中农鲜食加工部', '大宗进出口物产',
            '鲜达冷链物流', '都市生鲜连锁', '校园中央食堂', '社区团购联盟',
            '跨境农产品贸易行', '高端有机超市', '中央厨房配供中心', '预制菜产业园'
        ];
        const qualities = ['普通', '优质', '优质', '精品', '特级'];
        const qualityMul = { '普通': 1.18, '优质': 1.38, '精品': 1.58, '特级': 1.88 };
        const allKeys = Object.keys(CROPS_CONFIG).concat(Object.keys(PROCESSED_GOODS_CONFIG));
        const targetCount = 8;
        let i = 0;
        while (this.state.orders.length < targetCount && i < 20) {
            const client = clients[Math.floor(Math.random() * clients.length)];
            const prodId = allKeys[Math.floor(Math.random() * allKeys.length)];
            const basePrice = CROPS_CONFIG[prodId] ? CROPS_CONFIG[prodId].basePrice : PROCESSED_GOODS_CONFIG[prodId].basePrice;
            const quantity = Math.floor(Math.random() * 25 + 6) * 20;
            const minQuality = qualities[Math.floor(Math.random() * qualities.length)];
            const mul = qualityMul[minQuality] || 1.35;
            const sizeBonus = quantity >= 400 ? 1.12 : quantity >= 200 ? 1.06 : 1.0;
            const reward = Math.round(quantity * basePrice * mul * sizeBonus);
            const duration = Math.floor(Math.random() * 8) + 5;

            this.state.orders.push({
                id: 'order_' + Date.now() + '_' + i + '_' + Math.random().toString(36).slice(2, 6),
                client,
                productId: prodId,
                quantity,
                minQuality,
                rewardCash: reward,
                deadlineDay: this.state.time.totalDaysPassed + duration
            });
            i++;
        }
    }

    deliverOrder(orderId) {
        const orderIdx = this.state.orders.findIndex(o => o.id === orderId);
        if (orderIdx === -1) return;
        const order = this.state.orders[orderIdx];

        const qualityRank = { '普通': 1, '优质': 2, '精品': 3, '特级': 4 };
        const reqRank = qualityRank[order.minQuality] || 1;

        const eligibleItems = this.state.warehouse.items.filter(
            it => it.cropId === order.productId && (qualityRank[it.qualityGrade] || 1) >= reqRank
        );
        const totalEligible = eligibleItems.reduce((s, it) => s + Math.max(0, it.quantity - (it.reservedForContract || 0)), 0);

        if (totalEligible < order.quantity) {
            window.soundEngine.playError();
            this.showToast(`可用库存不足！需 ${order.quantity}kg (${order.minQuality}以上)，当前可用 ${totalEligible}kg。`, 'error');
            return;
        }

        let needDeduct = order.quantity;
        for (let it of eligibleItems) {
            const free = Math.max(0, it.quantity - (it.reservedForContract || 0));
            const take = Math.min(free, needDeduct);
            it.quantity -= take;
            needDeduct -= take;
            if (needDeduct <= 0) break;
        }
        this.state.warehouse.items = this.state.warehouse.items.filter(it => it.quantity > 0);

        this.state.cash += order.rewardCash;
        this.state.finance.totalRevenue += order.rewardCash;
        this.state.orders.splice(orderIdx, 1);
        this.gainXP(180, 'orders', 1);
        window.soundEngine.playCoin();

        const icon = this.getItemIcon(order.productId);
        const prodName = this.getItemName(order.productId);
        this.addLog(`定向直供履约：向【${order.client}】交付 ${order.quantity} kg【${icon} ${prodName}】，获酬金 ¥${order.rewardCash.toLocaleString()}！`);
        this.showToast(`订单履约成功！收款 +¥${order.rewardCash.toLocaleString()}`, 'success');
        this.saveGame();
        this.updateUI();
    }

    processOrdersDailyCheck() {
        const today = this.state.time.totalDaysPassed;
        this.state.orders = this.state.orders.filter(o => today <= o.deadlineDay);
        if (this.state.orders.length < 6) {
            this.generateDailyOrders();
        }
    }

    startProcessing(recipeId, batchCount = 1) {
        const recipe = PROCESSED_GOODS_CONFIG[recipeId];
        if (!recipe) return;
        const ws = this.state.workshop;
        batchCount = Math.max(1, Math.min(parseInt(batchCount, 10) || 1, ws.batchSize || 1));

        if (ws.runningLines.length >= ws.maxSlots) {
            window.soundEngine.playError();
            this.showToast('工坊生产线负荷已满！请等待完工或升级工坊。', 'error');
            return;
        }

        for (let inCropId in recipe.input) {
            const needQty = recipe.input[inCropId] * batchCount;
            const totalStock = this.getWarehouseItemCount(inCropId);
            if (totalStock < needQty) {
                window.soundEngine.playError();
                const name = this.getItemName(inCropId);
                const icon = this.getItemIcon(inCropId);
                this.showToast(`原料不足！需 ${icon} ${name} ${needQty}kg，当前可用 ${totalStock}kg。`, 'error');
                return;
            }
        }

        for (let inCropId in recipe.input) {
            this.consumeWarehouseItem(inCropId, recipe.input[inCropId] * batchCount);
        }

        this.state.workshop.runningLines.push({
            id: 'line_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
            recipeId: recipeId,
            targetItemId: recipeId,
            outputYield: recipe.outputYield * batchCount,
            remainingDays: Math.max(1, Math.ceil(recipe.processDays / Math.max(0.5, ws.speedMultiplier || 1))),
            batchCount
        });

        window.soundEngine.playClick();
        this.gainXP(80 * batchCount, 'processed', batchCount);
        this.addLog(`工坊投产：启动 ${batchCount} 批【${recipe.icon} ${recipe.name}】深加工产线。`);
        this.showToast(`工坊已启动：${recipe.name} (${batchCount}批)`, 'success');
        this.saveGame();
        this.updateUI();
    }

    // 修复 Bug #8：正确输出调整后产量并在满仓时保持 remainingDays = 0 提示入库受阻
    processWorkshopDaily() {
        const remainingLines = [];

        this.state.workshop.runningLines.forEach(line => {
            line.remainingDays = Math.max(0, line.remainingDays - 1);
            if (line.remainingDays <= 0) {
                const recipe = PROCESSED_GOODS_CONFIG[line.recipeId];
                const adjustedYield = Math.round(line.outputYield * (this.state.workshop.efficiency || 1));
                const added = this.addWarehouseItem(recipe.id, adjustedYield, 85, '优质');
                if (added) {
                    this.addLog(`工坊下线：深加工完成，产出【${recipe.icon} ${recipe.name}】${adjustedYield} kg。`);
                } else {
                    line.remainingDays = 0;
                    remainingLines.push(line);
                    this.addLog(`⚠️ 工坊待入库：【${recipe.name}】${adjustedYield} kg 已完工，但仓库已满暂留产线，请尽快腾出仓容！`);
                }
            } else {
                remainingLines.push(line);
            }
        });

        this.state.workshop.runningLines = remainingLines;
    }

    // ==========================================
    // 10. 扩建升级与小人策略定制
    // ==========================================
    buyUpgrade(upgradeId) {
        const up = this.state.upgrades.find(u => u.id === upgradeId);
        if (!up || up.unlocked) return;

        if (this.state.cash < up.cost) {
            window.soundEngine.playError();
            this.showToast(`建设资金不足！需要 ¥${up.cost.toLocaleString()}。`, 'error');
            return;
        }

        this.state.cash -= up.cost;
        this.gainXP(120, 'upgrades', 1);
        this.state.finance.totalExpense += up.cost;
        up.unlocked = true;
        window.soundEngine.playCoin();

        if (up.category === 'land') {
            let newlyUnlocked = 0;
            for (let plot of this.state.plots) {
                if (!plot.unlocked && newlyUnlocked < up.value) {
                    plot.unlocked = true;
                    newlyUnlocked++;
                }
            }
            this.addLog(`农田扩建成功：新增平整 ${newlyUnlocked} 块良田！`);
            this.showToast(`农田扩建完成：+${newlyUnlocked} 块耕地`, 'success');
            this.resizeCanvas();
        } else if (up.category === 'warehouse') {
            if (up.id === 'cold_storage') {
                this.addLog('冷库改造完成：恒温冷藏系统开启，大幅抑制储藏品质损耗！');
                this.showToast('恒温保鲜冷库已启用！', 'success');
            } else {
                this.state.warehouse.maxWeight = Math.min(
                    this.state.warehouse.capacityUpgradeCap || 1000000,
                    this.state.warehouse.maxWeight + up.value.weight
                );
                this.state.warehouse.maxSlots += up.value.slots;
                this.addLog(`仓库扩建成功：容量扩充至 ${this.state.warehouse.maxWeight.toLocaleString()} kg，货架增至 ${this.state.warehouse.maxSlots} 格！`);
                this.showToast(`仓库扩容至 ${this.state.warehouse.maxWeight.toLocaleString()}kg`, 'success');
            }
        } else if (up.category === 'automation') {
            if (up.workshopLevel) {
                const lvl = up.workshopLevel;
                this.state.workshop.level = Math.max(this.state.workshop.level || 1, lvl);
                this.state.workshop.maxSlots = lvl <= 6 ? lvl : lvl + 2;
                this.state.workshop.batchSize = lvl <= 1 ? 1 : lvl <= 3 ? lvl : lvl <= 5 ? 6 : lvl <= 6 ? 8 : lvl === 7 ? 10 : 14;
                this.state.workshop.speedMultiplier = 1 + Math.min(0.45, (lvl - 1) * 0.06);
                this.state.workshop.efficiency = 1 + Math.min(0.25, (lvl - 1) * 0.035);
                this.addLog(`加工厂升级至 Lv.${lvl}：${this.state.workshop.maxSlots} 条产线、单次最大 ${this.state.workshop.batchSize} 批。`);
                this.showToast(`加工厂已升级至 Lv.${lvl}！`, 'success');
            } else if (up.id === 'workshop_expand') {
                this.state.workshop.maxSlots += 1;
                this.addLog('工坊产线拓宽：深加工并发槽位 +1！');
                this.showToast('工坊生产线槽位 +1', 'success');
            } else if (up.id === 'greenhouse') {
                this.addLog('温室落成：全天候智能穹顶已覆盖，免疫反季节负修正！');
                this.showToast('智能高透光温室已启用！', 'success');
            } else {
                this.rebuildWorkers();
                this.addLog(`自动化设备投产：已部署【${up.name}】！`);
                this.showToast(`已部署：${up.name}`, 'success');
            }
        }

        this.saveGame();
        this.updateUI();
    }

    upgradeWorker(workerKey) {
        const conf = this.state.workerUpgrades[workerKey];
        if (!conf) return;

        if (conf.level >= 5) {
            window.soundEngine.playError();
            this.showToast('该自动化小人已升至最高等级 (Lv.5)！', 'warn');
            return;
        }

        const cost = conf.level * 2500;
        if (this.state.cash < cost) {
            window.soundEngine.playError();
            this.showToast(`升级资金不足！需要 ¥${cost.toLocaleString()}。`, 'error');
            return;
        }

        this.state.cash -= cost;
        this.state.finance.totalExpense += cost;
        conf.level += 1;
        window.soundEngine.playCoin();

        this.rebuildWorkers();
        this.addLog(`自动化工人升级：【${workerKey}】晋升至 Lv.${conf.level}，作业与移动效率提升！`);
        this.showToast(`晋升至 Lv.${conf.level}！效率大幅提升`, 'success');
        this.saveGame();
        this.updateUI();
    }

    openPlanterConfigModal(planterIndex) {
        this.currentConfiguringPlanterIndex = planterIndex;
        const conf = this.state.workerUpgrades[`planter_${planterIndex}`];
        if (!conf) return;

        document.getElementById('planter-config-title').innerText = `配置自动种植小人 #${planterIndex} 策略`;
        const cropSelect = document.getElementById('planter-crop-select');
        cropSelect.innerHTML = '';
        for (let k in CROPS_CONFIG) {
            const c = CROPS_CONFIG[k];
            const opt = document.createElement('option');
            opt.value = k;
            opt.innerText = `${c.icon} ${c.name}（适季:${c.suitableSeasons.join('/')}）`;
            if (k === conf.assignedCrop) opt.selected = true;
            cropSelect.appendChild(opt);
        }

        document.getElementById('planter-row-select').value = conf.assignedRows || 'all';
        document.getElementById('modal-planter-config').classList.remove('hidden');
    }

    savePlanterConfig() {
        if (!this.currentConfiguringPlanterIndex) return;
        const conf = this.state.workerUpgrades[`planter_${this.currentConfiguringPlanterIndex}`];
        if (conf) {
            conf.assignedCrop = document.getElementById('planter-crop-select').value;
            conf.assignedRows = document.getElementById('planter-row-select').value;
            this.rebuildWorkers();
            const rowSel = document.getElementById('planter-row-select');
            const rowText = rowSel.options[rowSel.selectedIndex]?.text || '全田';
            this.addLog(`种植小人 #${this.currentConfiguringPlanterIndex} 策略更新：播种【${CROPS_CONFIG[conf.assignedCrop].name}】，范围：${rowText}。`);
            this.showToast(`已保存种植小人 #${this.currentConfiguringPlanterIndex} 策略`, 'success');
        }
        document.getElementById('modal-planter-config').classList.add('hidden');
        this.saveGame();
        this.updateUI();
    }

    openHarvesterConfigModal(harvesterIndex) {
        this.currentConfiguringHarvesterIndex = harvesterIndex;
        const conf = this.state.workerUpgrades[`harvester_${harvesterIndex}`];
        if (!conf) return;

        document.getElementById('harvester-config-title').innerText = `配置自动收割小人 #${harvesterIndex} 策略`;
        document.getElementById('harvester-row-select').value = conf.assignedRows || 'all';
        document.getElementById('modal-harvester-config').classList.remove('hidden');
    }

    saveHarvesterConfig() {
        if (!this.currentConfiguringHarvesterIndex) return;
        const conf = this.state.workerUpgrades[`harvester_${this.currentConfiguringHarvesterIndex}`];
        if (conf) {
            conf.assignedRows = document.getElementById('harvester-row-select').value;
            this.rebuildWorkers();
            const rowSel = document.getElementById('harvester-row-select');
            const rowText = rowSel.options[rowSel.selectedIndex]?.text || '全田';
            this.addLog(`收割小人 #${this.currentConfiguringHarvesterIndex} 策略更新，范围：${rowText}。`);
            this.showToast(`已保存收割小人 #${this.currentConfiguringHarvesterIndex} 策略`, 'success');
        }
        document.getElementById('modal-harvester-config').classList.add('hidden');
        this.saveGame();
        this.updateUI();
    }

    isUpgradeUnlocked(upgradeId) {
        const u = this.state.upgrades.find(item => item.id === upgradeId);
        return u ? u.unlocked : false;
    }

    // ==========================================
    // 11. 存档与状态迁移系统
    // ==========================================
    saveGame() {
        try {
            this._syncSpotLimitOrdersState();
            const dataStr = JSON.stringify(this.state);
            localStorage.setItem('block_farm_save_data_v3_5', dataStr);
        } catch (e) {
            console.error('存档失败', e);
        }
    }

    loadGame() {
        try {
            const dataStr = localStorage.getItem('block_farm_save_data_v3_5');
            if (dataStr) {
                const parsed = JSON.parse(dataStr);
                if (parsed && parsed.plots && parsed.warehouse && parsed.cash !== undefined) {
                    this.state = parsed;
                    this.migrateState();
                    this.ensureProgression();
                }
            }
        } catch (e) {
            console.warn('读取存档异常，使用初始数据', e);
        }
    }

    exportSaveJson() {
        try {
            this.saveGame();
            const payload = {
                app: '农业模拟PRO_HTML5',
                version: this.saveVersion,
                exportedAt: new Date().toISOString(),
                state: this.state
            };
            const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
            a.href = url;
            a.download = `agrisim-pro-save-${stamp}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            window.soundEngine?.playCoin();
            this.showToast('存档已导出为 JSON 文件！', 'success');
            this.addLog('已导出本地经营存档 JSON 备份文件。');
        } catch (e) {
            console.error('导出存档失败', e);
            window.soundEngine?.playError();
            this.showToast('导出存档失败：' + (e.message || e), 'error');
        }
    }

    importSaveJson(file) {
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => {
            try {
                const raw = JSON.parse(String(reader.result || '{}'));
                const importedState = raw && raw.state && raw.state.plots ? raw.state : raw;
                if (!importedState || !Array.isArray(importedState.plots) || !importedState.warehouse || importedState.cash === undefined) {
                    throw new Error('存档文件格式无效');
                }
                this.state = importedState;
                this.migrateState();
                this.ensureProgression();
                if (this.multiAgentMarket) {
                    this.multiAgentMarket.bootstrap(16);
                }
                this.rebuildWorkers();
                this.saveGame();
                this.updateUI();
                this.renderCanvas();
                window.soundEngine?.playHarvest();
                this.showToast('JSON 存档导入成功，经营进度已恢复！', 'success');
                this.addLog(`已导入外部存档文件：${file.name}`);
            } catch (e) {
                console.error('导入存档失败', e);
                window.soundEngine?.playError();
                this.showToast('导入失败：请确认选择的是有效的存档 JSON 文件', 'error');
            }
        };
        reader.onerror = () => {
            window.soundEngine?.playError();
            this.showToast('读取存档文件失败，请重试', 'error');
        };
        reader.readAsText(file, 'utf-8');
    }

    migrateState() {
        if (!this.state.markets) this.state.markets = this.createInitialMarkets();
        MARKETS_CONFIG.forEach(m => {
            const ms = this.state.markets[m.id];
            if (!ms) return;
            ms.demandPressure = ms.demandPressure || {};
            ms.supplyPressure = ms.supplyPressure || {};
            ms.dailyBuyVolume = ms.dailyBuyVolume || {};
            ms.dailySellVolume = ms.dailySellVolume || {};
            ms.quotasLeft = ms.quotasLeft || {};
            ms.trendBias = ms.trendBias || {};
            ms.volatilityBoost = ms.volatilityBoost || {};
            this.getAllMarketProductIds().forEach(id => {
                if (ms.currentPrices[id] === undefined) {
                    const cfg = this.getMarketProductConfig(id);
                    ms.currentPrices[id] = cfg.basePrice || cfg.price || 10;
                }
                if (ms.yesterdayPrices[id] === undefined) ms.yesterdayPrices[id] = ms.currentPrices[id];
                if (!ms.klineHistory[id]) ms.klineHistory[id] = [];
                ms.demandPressure[id] = ms.demandPressure[id] || 0;
                ms.supplyPressure[id] = ms.supplyPressure[id] || 0;
                ms.dailyBuyVolume[id] = 0;
                ms.dailySellVolume[id] = 0;
                ms.quotasLeft[id] = Infinity;
                ms.status[id] = 'normal';
                ms.rejectReason[id] = '正常流通交易中';
                ms.trendBias[id] = Number(ms.trendBias[id] || 0);
                ms.volatilityBoost[id] = Number(ms.volatilityBoost[id] || 1);
            });
        });

        if (!this.state.orders) this.state.orders = [];
        if (!this.state.spotLimitOrders) this.state.spotLimitOrders = [];
        if (!this.state.spotStopOrders) this.state.spotStopOrders = [];
        if (!this.state.spotFills) this.state.spotFills = [];
        if (!this.state.futures) {
            this.state.futures = { available: [], holdings: [], quotes: {}, positions: [], openOrders: [], stopOrders: [], fills: [], insuranceFund: 500000, cashSettlement: 0 };
        }
        this.state.futures.quotes = this.state.futures.quotes || {};
        this.state.futures.positions = this.state.futures.positions || this.state.futures.holdings || [];
        this.state.futures.holdings = this.state.futures.positions;
        this.state.futures.openOrders = this.state.futures.openOrders || [];
        this.state.futures.stopOrders = this.state.futures.stopOrders || [];
        this.state.futures.fills = this.state.futures.fills || [];
        if (this.state.futures.insuranceFund == null) this.state.futures.insuranceFund = 500000;
        if (!this.state.news) this.state.news = [];
        if (!this.state.marketFactors) this.state.marketFactors = {};

        while (this.state.plots.length < 1000) {
            const i = this.state.plots.length;
            this.state.plots.push({
                id: i,
                unlocked: false,
                crop: null,
                soilFertility: 80,
                soilWater: 60,
                weeds: 0,
                pests: 0,
                consecutiveCropsCount: 0,
                lastHarvestedCropId: null
            });
        }
        if (this.state.plots.length > 1000) this.state.plots.length = 1000;

        // 修复旧存档初始仅解锁8块地导致最后24块地永远无法解锁的问题
        if (!this.state.upgrades) this.state.upgrades = JSON.parse(JSON.stringify(UPGRADES_CONFIG));
        UPGRADES_CONFIG.forEach(def => {
            if (!this.state.upgrades.some(x => x.id === def.id)) {
                this.state.upgrades.push(JSON.parse(JSON.stringify(def)));
            }
        });
        const expectedUnlocked = 32 + this.state.upgrades
            .filter(u => u.category === 'land' && u.unlocked)
            .reduce((s, u) => s + (u.value || 0), 0);
        for (let i = 0; i < Math.min(1000, expectedUnlocked); i++) {
            this.state.plots[i].unlocked = true;
        }

        if (!this.state.warehouse.capacityUpgradeCap) this.state.warehouse.capacityUpgradeCap = 1000000;
        if (this.state.warehouse.maxWeight > this.state.warehouse.capacityUpgradeCap) {
            this.state.warehouse.maxWeight = this.state.warehouse.capacityUpgradeCap;
        }

        // 确保全部36个期货品种都有合约报价
        this.generateDailyFuturesContracts();
        this.ensureProgression();
    }

    clearSave() {
        this.showConfirm(
            '⚠️ 清空并重置经营数据',
            '确认清空当前农场所有经营进度、资金、仓库与持仓，并重新初始化存档吗？此操作不可撤销。',
            () => {
                try {
                    localStorage.removeItem('block_farm_save_data_v3_5');
                } catch (e) {}
                this.state = this.getInitialState();
                if (this.multiAgentMarket) {
                    this.multiAgentMarket.bootstrap(16);
                }
                this.rebuildWorkers();
                this.saveGame();
                this.updateUI();
                this.renderCanvas();
                this.addLog('农场已重置，全部经营数据已恢复初始状态。');
                this.showToast('已重置全部农场经营数据！', 'success');
            }
        );
    }

    checkOfflineProgress() {
        const now = Date.now();
        const last = this.state.time.lastRealTimestamp || now;
        const elapsedSec = Math.floor((now - last) / 1000);

        if (elapsedSec > 60) {
            const daysToSimulate = Math.min(5, Math.floor(elapsedSec / this.dayDurationRealSec));
            if (daysToSimulate > 0) {
                for (let d = 0; d < daysToSimulate; d++) {
                    this.progressNewDay();
                }
                this.addLog(`离线结算：离开期间农场平稳运转了 ${daysToSimulate} 个游戏日。`);
            }
        }
        this.state.time.lastRealTimestamp = Date.now();
    }

    addLog(msg) {
        const timeStr = `${this.state.time.year}年${SEASONS[this.state.time.seasonIndex]}季${this.state.time.day}日`;
        this.state.logs.unshift({ time: timeStr, text: msg });
        if (this.state.logs.length > 80) this.state.logs.pop();
        this.renderLogs();
        this.renderNewsLogModal();
    }

    // ==========================================
    // 12. Canvas 2D 农田与工人渲染
    // ==========================================
    setupCanvas() {
        this.canvas = document.getElementById('farm-canvas');
        if (!this.canvas) return;
        this.ctx = this.canvas.getContext('2d');
        this.resizeCanvas();
        window.addEventListener('resize', () => {
            this.resizeCanvas();
            this._lastChartDrawKey = '';
            this._lastFutChartDrawKey = '';
            this.refreshMarketQuotesOnly();
        });

        let lastCanvasPointer = 0;
        const handleCanvasPointer = (e) => {
            if (e.pointerType === 'mouse' && e.button !== 0) return;
            const now = Date.now();
            if (now - lastCanvasPointer < 160) return;
            lastCanvasPointer = now;
            const rect = this.canvas.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const clickX = e.clientX - rect.left;
            const clickY = e.clientY - rect.top;
            this.handleCanvasClick(clickX, clickY);
        };
        if (window.PointerEvent) {
            this.canvas.addEventListener('pointerup', handleCanvasPointer, { passive: true });
        } else {
            this.canvas.addEventListener('click', handleCanvasPointer);
        }
    }

    resizeCanvas() {
        if (!this.canvas) return;
        const container = document.getElementById('canvas-scroll-container');
        if (!container || !this.ctx) return;
        const width = Math.max(280, container.clientWidth || container.getBoundingClientRect().width || window.innerWidth || 360);
        const dpr = Math.min(2, Math.max(1, window.devicePixelRatio || 1));

        const cols = width >= 640 ? 6 : 4;
        const pageSize = this.farmPageSize || 48;
        const rows = Math.ceil(pageSize / cols);
        const padding = 9;
        const plotSize = Math.max(52, Math.min(105, Math.floor((width - padding * (cols + 1)) / cols)));
        const gridW = cols * plotSize + (cols + 1) * padding;
        const offsetX = Math.max(0, Math.floor((width - gridW) / 2));
        const totalHeight = 32 + padding * 2 + rows * (plotSize + padding) + 12;

        this.canvas.width = Math.max(1, Math.floor(width * dpr));
        this.canvas.height = Math.max(1, Math.floor(totalHeight * dpr));
        this.canvas.style.width = '100%';
        this.canvas.style.height = `${totalHeight}px`;
        this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

        this.currentPlotSize = plotSize;
        this.currentCols = cols;
        this.currentRows = rows;
        this.currentPadding = padding;
        this.currentOffsetX = offsetX;
    }

    renderCanvas() {
        if (!this.ctx || !this.canvas) return;
        const container = document.getElementById('canvas-scroll-container');
        const width = container ? container.clientWidth : 360;
        if (width < 20) return;

        const cols = this.currentCols || 4;
        const rows = this.currentRows || Math.ceil((this.farmPageSize || 48) / cols);
        const padding = this.currentPadding || 9;
        const plotSize = this.currentPlotSize || 72;
        const offsetX = this.currentOffsetX || 0;
        const totalHeight = 32 + padding * 2 + rows * (plotSize + padding) + 12;

        const seasonBgColors = ['#18261e', '#1f261b', '#262119', '#171e24'];
        this.ctx.fillStyle = seasonBgColors[this.state.time.seasonIndex] || '#18261e';
        this.ctx.fillRect(0, 0, width, totalHeight);

        this.plotLayout = [];
        const totalPages = Math.max(1, Math.ceil(this.state.plots.length / (this.farmPageSize || 48)));
        this.farmPage = Math.max(0, Math.min(this.farmPage || 0, totalPages - 1));
        const startIndex = this.farmPage * (this.farmPageSize || 48);
        const endIndex = Math.min(this.state.plots.length, startIndex + (this.farmPageSize || 48));

        for (let i = startIndex; i < endIndex; i++) {
            const plot = this.state.plots[i];
            if (!plot) continue;
            const localIndex = i - startIndex;
            const c = localIndex % cols;
            const r = Math.floor(localIndex / cols);
            const x = offsetX + padding + c * (plotSize + padding);
            const y = 30 + padding + r * (plotSize + padding);

            this.plotLayout.push({ x, y, size: plotSize, plotIndex: i });

            if (!plot.unlocked) {
                this.ctx.fillStyle = '#14191f';
                this.ctx.strokeStyle = '#242c36';
                this.ctx.lineWidth = 1.2;
                this.roundRect(this.ctx, x, y, plotSize, plotSize, 7, true, true);

                this.ctx.fillStyle = '#526072';
                this.ctx.font = '10px sans-serif';
                this.ctx.textAlign = 'center';
                this.ctx.fillText(`#${i + 1}`, x + plotSize / 2, y + plotSize / 2 - 4);
                this.ctx.font = '9px sans-serif';
                this.ctx.fillText('待扩建', x + plotSize / 2, y + plotSize / 2 + 10);
                continue;
            }

            const drynessRatio = 1 - plot.soilWater / 100;
            this.ctx.fillStyle = drynessRatio > 0.6 ? '#54422e' : '#3a2a1d';
            this.ctx.strokeStyle = i === this.selectedPlotIndex ? '#70c4e8' : '#2a1d13';
            this.ctx.lineWidth = i === this.selectedPlotIndex ? 2.5 : 1.2;
            this.roundRect(this.ctx, x, y, plotSize, plotSize, 7, true, true);

            this.ctx.fillStyle = 'rgba(255, 255, 255, 0.38)';
            this.ctx.font = '9px ui-monospace, monospace';
            this.ctx.textAlign = 'left';
            this.ctx.fillText(`#${i + 1}`, x + 5, y + 12);

            if (plot.crop) {
                const cropCfg = CROPS_CONFIG[plot.crop.cropId];
                const cx = x + plotSize / 2;
                const cy = y + plotSize / 2;

                if (plot.crop.stage === 'seed') {
                    this.ctx.fillStyle = '#ebcb8b';
                    this.ctx.beginPath();
                    this.ctx.arc(cx, cy, 4, 0, Math.PI * 2);
                    this.ctx.fill();
                } else if (plot.crop.stage === 'sprout') {
                    this.ctx.fillStyle = '#4ec985';
                    this.ctx.fillRect(cx - 2.5, cy - 6, 5, 12);
                } else if (plot.crop.stage === 'fruiting') {
                    this.ctx.fillStyle = '#8fbcbb';
                    this.ctx.fillRect(cx - 5, cy - 8, 10, 16);
                    this.ctx.fillStyle = cropCfg ? cropCfg.color : '#f06568';
                    this.ctx.beginPath();
                    this.ctx.arc(cx, cy - 5, 5, 0, Math.PI * 2);
                    this.ctx.fill();
                } else if (plot.crop.stage === 'mature') {
                    this.ctx.fillStyle = cropCfg ? cropCfg.color : '#f4c86b';
                    this.ctx.beginPath();
                    this.ctx.arc(cx, cy - 2, plotSize * 0.25, 0, Math.PI * 2);
                    this.ctx.fill();

                    this.ctx.strokeStyle = '#f4c86b';
                    this.ctx.lineWidth = 2;
                    this.ctx.stroke();

                    this.ctx.fillStyle = '#18241e';
                    this.ctx.font = 'bold 12px sans-serif';
                    this.ctx.textAlign = 'center';
                    this.ctx.fillText(cropCfg ? cropCfg.icon : '🌾', cx, cy + 3);
                }

                const barW = plotSize - 10;
                const barH = 4;
                const bx = x + 5;
                const by = y + plotSize - 8;
                this.ctx.fillStyle = 'rgba(0,0,0,0.55)';
                this.ctx.fillRect(bx, by, barW, barH);
                this.ctx.fillStyle = plot.crop.stage === 'mature' ? '#4ec985' : '#70c4e8';
                this.ctx.fillRect(bx, by, (Math.min(100, plot.crop.growth) / 100) * barW, barH);
            } else {
                this.ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
                this.ctx.font = '10px sans-serif';
                this.ctx.textAlign = 'center';
                this.ctx.fillText('空闲', x + plotSize / 2, y + plotSize / 2 + 3);
            }

            if (plot.weeds > 20) {
                this.ctx.font = '10px sans-serif';
                this.ctx.textAlign = 'right';
                this.ctx.fillText('🌿', x + plotSize - 4, y + 13);
            }
            if (plot.pests > 20) {
                this.ctx.font = '10px sans-serif';
                this.ctx.textAlign = 'right';
                this.ctx.fillText('🐛', x + plotSize - 4, y + 25);
            }
        }

        const unlockedCount = this.state.plots.filter(p => p.unlocked).length;
        const pageInfo = document.getElementById('farm-page-info');
        if (pageInfo) {
            pageInfo.innerText = `第 ${this.farmPage + 1} / ${totalPages} 页 · 已开拓 ${unlockedCount}/1000 块`;
        }
        const prev = document.getElementById('farm-page-prev');
        const next = document.getElementById('farm-page-next');
        if (prev) prev.disabled = this.farmPage <= 0;
        if (next) next.disabled = this.farmPage >= totalPages - 1;

        this.renderWorkers(this.ctx);
    }

    renderWorkers(ctx) {
        this.workers.forEach(w => {
            const wx = w.x;
            const wy = w.y + (w.state === 'walking' ? Math.sin(w.bobAnim) * 2 : 0);

            ctx.fillStyle = w.color;
            ctx.beginPath();
            ctx.arc(wx, wy - 9, 5, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = w.color;
            ctx.fillRect(wx - 4, wy - 4, 8, 9);

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(wx - 2, wy - 11, 4, 2);

            if (w.state === 'working') {
                const bubbleW = 74;
                const bubbleH = 16;
                const bx = wx - bubbleW / 2;
                const by = wy - 28;

                ctx.fillStyle = 'rgba(18, 28, 24, 0.92)';
                ctx.strokeStyle = w.color;
                ctx.lineWidth = 1;
                this.roundRect(ctx, bx, by, bubbleW, bubbleH, 4, true, true);

                ctx.fillStyle = '#eceff4';
                ctx.font = '9px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(w.label, wx, by + 11);
            } else if (w.state === 'idle') {
                const text = w.idleReason || '待命中';
                const textWidth = Math.max(62, text.length * 10 + 10);
                const bubbleH = 15;
                const bx = wx - textWidth / 2;
                const by = wy - 26;

                const isWarning = text.includes('缺少') || text.includes('满仓');
                ctx.fillStyle = isWarning ? 'rgba(214, 72, 75, 0.88)' : 'rgba(36, 48, 42, 0.82)';
                ctx.strokeStyle = isWarning ? '#f06568' : '#4c566a';
                ctx.lineWidth = 1;
                this.roundRect(ctx, bx, by, textWidth, bubbleH, 4, true, true);

                ctx.fillStyle = '#ffffff';
                ctx.font = '9px sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText(text, wx, by + 11);
            }
        });
    }

    roundRect(ctx, x, y, width, height, radius, fill, stroke) {
        ctx.beginPath();
        ctx.moveTo(x + radius, y);
        ctx.lineTo(x + width - radius, y);
        ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
        ctx.lineTo(x + width, y + height - radius);
        ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
        ctx.lineTo(x + radius, y + height);
        ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
        ctx.lineTo(x, y + radius);
        ctx.quadraticCurveTo(x, y, x + radius, y);
        ctx.closePath();
        if (fill) ctx.fill();
        if (stroke) ctx.stroke();
    }

    handleCanvasClick(x, y) {
        if (!this.plotLayout) return;
        for (let item of this.plotLayout) {
            if (x >= item.x && x <= item.x + item.size && y >= item.y && y <= item.y + item.size) {
                const plot = this.state.plots[item.plotIndex];
                if (plot.unlocked) {
                    this.selectedPlotIndex = item.plotIndex;
                    window.soundEngine.playClick();
                    this.openPlotActionCard(item.plotIndex);
                } else {
                    window.soundEngine.playError();
                    this.showToast(`地块 #${item.plotIndex + 1} 尚未开拓，请前往“扩建升级”面板投资农田扩建！`, 'warn');
                }
                break;
            }
        }
    }

    // ==========================================
    // 13. UI 视图渲染与跨市场套利雷达
    // ==========================================
    updateUI() {
        this.updateTopBarUI();
        this.renderProgressionUI();
        this.renderPlotActionCard();
        this.renderMarketUI();
        this.renderFuturesUI();
        this.renderPendingContractsModal();
        this.renderOrdersUI();
        this.renderWarehouseUI();
        this.renderWorkshopUI();
        this.renderExpansionUI();
        this.renderFinanceUI();
        this.renderLogs();
        this.renderNewsLogModal();
    }

    updateTopBarUI() {
        const t = this.state.time;
        const dateEl = document.getElementById('display-date');
        if (dateEl) dateEl.innerText = `第 ${t.year} 年 · ${SEASONS[t.seasonIndex]} · 第 ${t.day} 天`;
        const pad = (n) => (n < 10 ? '0' + n : n);
        const timeEl = document.getElementById('display-time');
        if (timeEl) timeEl.innerText = `${pad(t.hour)}:${pad(t.minute)}`;
        const wEl = document.getElementById('display-weather');
        if (wEl) wEl.innerText = `${this.state.weather.icon} ${this.state.weather.name}`;
        const cashEl = document.getElementById('display-cash');
        if (cashEl) cashEl.innerText = `💰 ¥${Math.round(this.state.cash).toLocaleString()}`;
        const nwEl = document.getElementById('display-networth');
        if (nwEl) nwEl.innerText = `¥${this.calculateTotalNetWorth().toLocaleString()}`;

        const badge = document.getElementById('floating-contract-badge');
        if (badge) {
            badge.innerText = this.state.futures.positions ? this.state.futures.positions.length : 0;
        }
        const newsBadge = document.getElementById('floating-news-badge');
        if (newsBadge) newsBadge.innerText = (this.state.news || []).length;
        const ecoBadge = document.getElementById('floating-participants-badge');
        if (ecoBadge && this.multiAgentMarket) {
            const active = this.multiAgentMarket.agents.filter(a => a.status !== 'BANKRUPT').length;
            ecoBadge.innerText = active;
        }
    }

    openPlotActionCard(index) {
        this.selectedPlotIndex = index;
        const card = document.getElementById('plot-action-card');
        if (card) card.classList.remove('hidden');
        this.renderPlotActionCard();
    }

    renderPlotActionCard() {
        if (this.selectedPlotIndex === -1) return;
        const plot = this.state.plots[this.selectedPlotIndex];
        if (!plot) return;
        document.getElementById('selected-plot-title').innerText = `地块 #${plot.id + 1} 精细照料`;

        if (plot.crop) {
            const cropCfg = CROPS_CONFIG[plot.crop.cropId];
            const stageNames = { seed: '幼苗期', sprout: '拔节期', fruiting: '挂果期', mature: '已成熟' };
            document.getElementById('plot-crop-name').innerText = `${cropCfg.icon} ${cropCfg.name} (${stageNames[plot.crop.stage] || plot.crop.stage})`;
            document.getElementById('plot-growth-text').innerText = `${Math.min(100, Math.floor(plot.crop.growth))}%`;

            const grade = this.getQualityGrade(plot.crop.careScore);
            const gradeEl = document.getElementById('plot-quality-text');
            gradeEl.innerText = grade;
            gradeEl.className = this.getQualityClass(grade);

            const yieldEstimate = Math.round(cropCfg.baseYield * (0.7 + (plot.soilFertility / 100) * 0.5));
            document.getElementById('plot-yield-text').innerText = `约 ${yieldEstimate} kg`;

            document.getElementById('btn-action-plant').disabled = true;
            document.getElementById('btn-action-harvest').disabled = plot.crop.stage !== 'mature';
        } else {
            document.getElementById('plot-crop-name').innerText = '未播种 (休耕)';
            document.getElementById('plot-growth-text').innerText = '0%';
            const gradeEl = document.getElementById('plot-quality-text');
            gradeEl.innerText = '-';
            gradeEl.className = '';
            document.getElementById('plot-yield-text').innerText = '0 kg';

            document.getElementById('btn-action-plant').disabled = false;
            document.getElementById('btn-action-harvest').disabled = true;
        }

        document.getElementById('plot-fertility-text').innerText = plot.soilFertility;
        document.getElementById('plot-water-text').innerText = `${plot.soilWater}%`;
        document.getElementById('plot-weed-text').innerText = plot.weeds > 0 ? `${plot.weeds}% (丛生)` : '整洁';
        document.getElementById('plot-pest-text').innerText = plot.pests > 0 ? `${plot.pests}% (受害)` : '无虫';
    }

    // 渲染四大市场实时比价与套利雷达
    renderSpotArbRadar(prodId, activeMarketId) {
        const radarEl = document.getElementById('spot-arb-radar');
        const hintEl = document.getElementById('spot-arb-hint');
        if (!radarEl || !prodId) return;

        const rows = MARKETS_CONFIG.map(m => {
            const cur = this.state.markets?.[m.id]?.currentPrices?.[prodId] || 10;
            const feeRate = m.transportCostRate || 0;
            const snap = this.multiAgentMarket ? this.multiAgentMarket.getOrderBookSnapshot(m.id, prodId) : null;
            const ask1 = snap && snap.asks && snap.asks[0] ? snap.asks[0].price : cur;
            const bid1 = snap && snap.bids && snap.bids[0] ? snap.bids[0].price : cur;
            const buyEffective = +(ask1 * (1 + feeRate)).toFixed(2);
            const sellEffective = +(bid1 * (1 - feeRate)).toFixed(2);
            return {
                id: m.id,
                name: m.shortName || m.name,
                cur,
                feePct: Math.round(feeRate * 100),
                buyEffective,
                sellEffective
            };
        });

        let minBuy = Infinity, minBuyId = '';
        let maxSell = -Infinity, maxSellId = '';
        rows.forEach(r => {
            if (r.buyEffective < minBuy) { minBuy = r.buyEffective; minBuyId = r.id; }
            if (r.sellEffective > maxSell) { maxSell = r.sellEffective; maxSellId = r.id; }
        });

        const unit = this.getMarketUnit(prodId);
        if (hintEl) {
            const arbSpread = +(maxSell - minBuy).toFixed(2);
            const minName = ( rows.find(r => r.id === minBuyId) || {} ).name || '';
            const maxName = ( rows.find(r => r.id === maxSellId) || {} ).name || '';
            if (arbSpread > 0.05 && minBuyId !== maxSellId) {
                hintEl.innerHTML = `🔥 发现跨市场净套利空间：<b>${minName}</b>买入(¥${minBuy}) ➔ <b>${maxName}</b>卖出(净¥${maxSell})，单${unit}净赚 <b class="text-up">+¥${arbSpread}</b>`;
            } else {
                hintEl.innerHTML = `最优买入：<b>${minName}</b> (含费¥${minBuy}) ｜ 最优净卖：<b>${maxName}</b> (扣费¥${maxSell})`;
            }
        }

        radarEl.innerHTML = rows.map(r => {
            let tagHtml = '';
            if (r.id === maxSellId) tagHtml = '<span class="arb-tag best-sell">最高净卖</span>';
            else if (r.id === minBuyId) tagHtml = '<span class="arb-tag best-buy">最低买入</span>';
            return `<div class="arb-card ${r.id === activeMarketId ? 'active' : ''}" onclick="gameEngine.switchSpotMarket('${r.id}')">
                <div class="arb-card-top">
                    <span>${r.name}</span>
                    ${tagHtml}
                </div>
                <div class="arb-price-row mono-num">¥${r.cur.toFixed(2)} <small style="font-size:10px;opacity:.75">/${unit}</small></div>
                <div class="arb-sub-row mono-num">含费买 ¥${r.buyEffective.toFixed(2)} · 净卖 ¥${r.sellEffective.toFixed(2)} (${r.feePct}%运费)</div>
            </div>`;
        }).join('');
    }

    switchSpotMarket(marketId) {
        const sel = document.getElementById('market-select');
        if (sel && sel.value !== marketId) {
            sel.value = marketId;
            window.soundEngine.playClick();
            this._lastChartDrawKey = '';
            this.renderMarketDetail();
        }
    }

    _drawLiveSpotChart(marketId, prodId, curPrice) {
        const iv = this.currentSpotKlineInterval || '1s';
        let klines;
        if (iv === 'day') {
            klines = this.state.markets?.[marketId]?.klineHistory?.[prodId] || [];
        } else if (this.multiAgentMarket) {
            klines = this.multiAgentMarket.getTickKlines(marketId, prodId, iv);
        } else {
            klines = [];
        }
        if ((!klines || !klines.length) && curPrice != null) {
            klines = [{ open: curPrice, high: curPrice, low: curPrice, close: curPrice, volume: 60, ts: Date.now() }];
        }
        const canvas = document.getElementById('market-chart');
        const w = canvas?.parentElement?.clientWidth || 0;
        if (w < 30) return;

        const last = klines[klines.length - 1] || {};
        const key = `spot|${marketId}|${prodId}|${iv}|${w}|${klines.length}|${last.close}|${last.volume}`;
        if (key === this._lastChartDrawKey && !this._chartCrosshair['market-chart']) return;
        this._lastChartDrawKey = key;
        this.drawMarketChart(klines, curPrice, 'market-chart', 'spot-chart-hud');
        const nameEl = document.getElementById('market-product-name');
        if (nameEl) {
            const ivLabel = { '1s': '1秒', '5s': '5秒', '10s': '10秒', day: '日线' }[iv] || iv;
            nameEl.innerText = `${this.getItemIcon(prodId)} ${this.getItemName(prodId)} · ${ivLabel}K线`;
        }
    }

    _drawLiveFutChart(prodId, curPrice) {
        const iv = this.currentFutKlineInterval || '1s';
        let klines;
        if (iv === 'day') {
            klines = this.state.futures?.quotes?.[prodId]?.history || [];
        } else if (this.multiAgentMarket) {
            klines = this.multiAgentMarket.getFutTickKlines(prodId, iv);
        } else {
            klines = [];
        }
        if ((!klines || !klines.length) && curPrice != null) {
            klines = [{ open: curPrice, high: curPrice, low: curPrice, close: curPrice, volume: 100, ts: Date.now() }];
        }
        const canvas = document.getElementById('future-chart');
        const w = canvas?.parentElement?.clientWidth || 0;
        if (w < 30) return;

        const last = klines[klines.length - 1] || {};
        const key = `fut|${prodId}|${iv}|${w}|${klines.length}|${last.close}|${last.volume}`;
        if (key === this._lastFutChartDrawKey && !this._chartCrosshair['future-chart']) return;
        this._lastFutChartDrawKey = key;
        this.drawMarketChart(klines, curPrice, 'future-chart', 'fut-chart-hud');
    }

    refreshMarketQuotesOnly() {
        const spotTab = document.getElementById('tab-market');
        const futTab = document.getElementById('tab-futures');

        if (spotTab && spotTab.classList.contains('active')) {
            const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
            const prodId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
            const marketData = this.state.markets[marketId];
            if (!marketData) return;

            const curPrice = marketData.currentPrices[prodId];
            const yestPrice = marketData.yesterdayPrices[prodId] || curPrice;
            const pct = yestPrice ? (((curPrice - yestPrice) / yestPrice) * 100).toFixed(2) : '0.00';
            const unit = this.getMarketUnit(prodId);

            const priceEl = document.getElementById('market-price-val');
            const chEl = document.getElementById('market-change-val');
            if (priceEl) priceEl.innerText = `¥${Number(curPrice).toFixed(2)} / ${unit}`;
            if (chEl) {
                chEl.innerText = `${Number(pct) >= 0 ? '+' + pct : pct}%`;
                chEl.className = `info-val mono-num ${Number(pct) >= 0 ? 'text-up' : 'text-down'}`;
            }

            this.renderSpotArbRadar(prodId, marketId);
            this._renderSpotOrderBook(marketId, prodId);
            this.updateSpotTradeEstimate();
            this._renderSpotLedger();

            const regionEl = document.getElementById('market-region-news');
            if (regionEl && this.multiAgentMarket) {
                const ev = this.multiAgentMarket.getRegionEvent(marketId);
                const mname = (MARKETS_CONFIG.find(m => m.id === marketId) || {}).name || marketId;
                regionEl.innerText = ev
                    ? `🏛 ${mname} · ${ev.title}：${ev.desc}`
                    : `🏛 ${mname} · CLOB 中央限价订单簿连续竞价中（做市商/CTA/套利机构参与）`;
            }
            this._drawLiveSpotChart(marketId, prodId, curPrice);
        }

        if (futTab && futTab.classList.contains('active') && this.multiAgentMarket) {
            const prodId = document.getElementById('future-product-select')?.value
                || this.currentFutureProductId
                || Object.keys(CROPS_CONFIG)[0];
            const q = this.state.futures?.quotes?.[prodId];
            if (q) {
                const priceEl = document.getElementById('future-price-val');
                if (priceEl) priceEl.innerText = `¥${Number(q.price).toFixed(2)} / ${this.getMarketUnit(prodId)}`;
                const prev = q.previousPrice || q.price;
                const ch = ((q.price - prev) / Math.max(prev, 0.01)) * 100;
                const chEl = document.getElementById('future-change-val');
                if (chEl) {
                    chEl.innerText = `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%`;
                    chEl.className = ch >= 0 ? 'text-up' : 'text-down';
                }
                const markEl = document.getElementById('future-mark-val');
                if (markEl) markEl.innerText = `¥${Number(q.markPrice || q.price).toFixed(2)}`;
                const idxEl = document.getElementById('future-index-val');
                if (idxEl) idxEl.innerText = `¥${Number(q.indexPrice || q.price).toFixed(2)}`;
                const basis = ((q.price - (q.indexPrice || q.price)) / Math.max(q.indexPrice || q.price, 0.01)) * 100;
                const metric = document.getElementById('future-basis-val');
                if (metric) metric.innerText = `${basis >= 0 ? '+' : ''}${basis.toFixed(2)}%`;
                const vol = document.getElementById('future-volume-val');
                if (vol) vol.innerText = (q.volume || 0).toLocaleString();
                const oi = document.getElementById('future-oi-val');
                if (oi) oi.innerText = (q.openInterest || 0).toLocaleString();
                const insEl = document.getElementById('future-insurance-val');
                if (insEl) insEl.innerText = `¥${Math.round(this.state.futures.insuranceFund || 500000).toLocaleString()}`;
            }
            this._renderFutOrderBook(prodId);
            this._refreshFuturesOrderPreview(prodId);
            this._renderFuturesLedger();
            if (q) this._drawLiveFutChart(prodId, q.price);
        }

        const ecoModal = document.getElementById('modal-participants');
        if (ecoModal && !ecoModal.classList.contains('hidden')) {
            this.renderParticipantsModal();
        }
    }

    // 点击现货盘口价格快捷填入（限价或条件触发价）
    fillSpotLimitPrice(price) {
        const px = Number(price).toFixed(2);
        const targetId = this.currentSpotOrderType === 'stop' ? 'spot-stop-trigger' : 'limit-order-price';
        const el = document.getElementById(targetId);
        if (el) {
            el.value = px;
            if (this.currentSpotOrderType === 'market') {
                this.setSpotOrderType('limit');
            }
            window.soundEngine.playClick();
            this.updateSpotTradeEstimate();
            this.showToast(`已填入盘口价 ¥${px}`, 'info', 1100);
        }
    }

    // 点击期货盘口价格快捷填入
    fillFutLimitPrice(price) {
        const px = Number(price).toFixed(2);
        const targetId = this.currentFutOrderType === 'stop' ? 'fut-stop-trigger' : 'fut-limit-price';
        const el = document.getElementById(targetId);
        if (el) {
            el.value = px;
            if (this.currentFutOrderType === 'market') {
                this.setFutOrderType('limit');
            }
            window.soundEngine.playClick();
            this._refreshFuturesOrderPreview(this.currentFutureProductId);
            this.showToast(`已填入期货盘口价 ¥${px}`, 'info', 1100);
        }
    }

    setSpotOrderType(type) {
        this.currentSpotOrderType = type;
        document.querySelectorAll('[data-spot-otype]').forEach(b => b.classList.toggle('active', b.dataset.spotOtype === type));
        document.getElementById('spot-panel-market')?.classList.toggle('hidden', type !== 'market');
        document.getElementById('spot-panel-limit')?.classList.toggle('hidden', type !== 'limit');
        document.getElementById('spot-panel-stop')?.classList.toggle('hidden', type !== 'stop');
        if (type === 'limit') {
            const p = document.getElementById('limit-order-price');
            if (p && !p.value) {
                const m = document.getElementById('market-select')?.value || 'local';
                const c = document.getElementById('crop-market-select')?.value || 'wheat';
                const cur = this.state.markets?.[m]?.currentPrices?.[c];
                if (cur) p.value = Number(cur).toFixed(2);
            }
        }
        this.updateSpotTradeEstimate();
    }

    setFutOrderType(type) {
        this.currentFutOrderType = type;
        document.querySelectorAll('[data-fut-otype]').forEach(b => b.classList.toggle('active', b.dataset.futOtype === type));
        document.getElementById('fut-limit-row')?.classList.toggle('hidden', type !== 'limit');
        document.getElementById('fut-stop-row')?.classList.toggle('hidden', type !== 'stop');
        if (type === 'limit') {
            const p = document.getElementById('fut-limit-price');
            const cur = this.state.futures?.quotes?.[this.currentFutureProductId]?.price;
            if (p && !p.value && cur) p.value = Number(cur).toFixed(2);
        }
        this._refreshFuturesOrderPreview(this.currentFutureProductId);
    }

    _renderSpotOrderBook(marketId, prodId) {
        if (!this.multiAgentMarket) return;
        const lv = Math.max(1, Math.min(50, Number(this.spotOrderBookLevels) || 50));
        const snap = this.multiAgentMarket.getOrderBookSnapshot(marketId, prodId, lv);
        const asksEl = document.getElementById('spot-asks-list');
        const bidsEl = document.getElementById('spot-bids-list');
        const lastEl = document.getElementById('spot-last-trade');
        const spreadEl = document.getElementById('spot-spread');
        const bidQtyEl = document.getElementById('spot-bid-qty');
        const askQtyEl = document.getElementById('spot-ask-qty');
        const bidLvEl = document.getElementById('spot-bid-levels');
        const askLvEl = document.getElementById('spot-ask-levels');
        const tapeEl = document.getElementById('spot-trade-tape');
        const bandEl = document.getElementById('spot-limit-band');
        const imbEl = document.getElementById('spot-ob-imbalance');
        const badgeEl = document.getElementById('market-status-badge');
        if (!asksEl || !bidsEl) return;

        const prevAskScroll = asksEl.scrollTop;
        const prevBidScroll = bidsEl.scrollTop;
        const asks = (snap.asks || []).slice(0, lv); // 卖1 -> 卖N 由优到远，便于滚屏浏览最高50档
        const bids = (snap.bids || []).slice(0, lv); // 买1 -> 买N 由优到远
        const maxSideQty = Math.max(1, ...asks.map(r => r.qty), ...bids.map(r => r.qty));

        asksEl.innerHTML = asks.map((r, idx) => {
            const wPct = Math.min(100, Math.round((r.qty / maxSideQty) * 100));
            const mine = r.ownerQty > 0 ? `<span class="ob-mine-tag" title="含本人挂单 ${r.ownerQty}">我</span>` : '';
            return `<div class="ob-row ask ${r.ownerQty > 0 ? 'has-mine' : ''}" onclick="gameEngine.fillSpotLimitPrice(${r.price})" title="卖${idx + 1} · ¥${r.price.toFixed(2)} · 挂单${Math.round(r.qty)} (${r.orderCount}笔)">
                <div class="ob-depth-bar" style="width:${wPct}%"></div>
                <span class="ob-px-wrap"><span class="ob-lvl-tag">卖${idx + 1}</span><span>${r.price.toFixed(2)}${mine}</span></span>
                <span>${Math.round(r.qty)}</span>
            </div>`;
        }).join('') || '<div class="ob-row ask">封板/无卖盘</div>';

        bidsEl.innerHTML = bids.map((r, idx) => {
            const wPct = Math.min(100, Math.round((r.qty / maxSideQty) * 100));
            const mine = r.ownerQty > 0 ? `<span class="ob-mine-tag" title="含本人挂单 ${r.ownerQty}">我</span>` : '';
            return `<div class="ob-row bid ${r.ownerQty > 0 ? 'has-mine' : ''}" onclick="gameEngine.fillSpotLimitPrice(${r.price})" title="买${idx + 1} · ¥${r.price.toFixed(2)} · 挂单${Math.round(r.qty)} (${r.orderCount}笔)">
                <div class="ob-depth-bar" style="width:${wPct}%"></div>
                <span class="ob-px-wrap"><span class="ob-lvl-tag">买${idx + 1}</span><span>${r.price.toFixed(2)}${mine}</span></span>
                <span>${Math.round(r.qty)}</span>
            </div>`;
        }).join('') || '<div class="ob-row bid">封板/无买盘</div>';

        asksEl.scrollTop = prevAskScroll;
        bidsEl.scrollTop = prevBidScroll;
        if (askLvEl) askLvEl.innerText = snap.askLevels != null ? snap.askLevels : asks.length;
        if (bidLvEl) bidLvEl.innerText = snap.bidLevels != null ? snap.bidLevels : bids.length;

        if (lastEl) lastEl.innerText = snap.last != null ? `¥${Number(snap.last).toFixed(2)}` : '—';
        if (spreadEl) {
            if (snap.spread != null && snap.bestBid > 0) {
                spreadEl.innerText = `价差 ¥${snap.spread.toFixed(2)} (${((snap.spread / snap.bestBid) * 100).toFixed(2)}%)`;
            } else {
                spreadEl.innerText = snap.isLimitUpLocked ? '🔴 涨停封板' : snap.isLimitDownLocked ? '🟢 跌停封板' : '价差 —';
            }
        }
        if (bandEl && snap.limitDown != null && snap.limitUp != null) {
            bandEl.innerText = `涨跌停 ¥${snap.limitDown.toFixed(2)} ~ ¥${snap.limitUp.toFixed(2)}`;
        }
        if (imbEl) {
            const pct = Math.round((snap.imbalance || 0.5) * 100);
            imbEl.innerHTML = `<div class="ob-imb-buy" style="width:${pct}%"></div><div class="ob-imb-sell" style="width:${100 - pct}%"></div>`;
        }
        if (badgeEl) {
            if (snap.isLimitUpLocked) { badgeEl.innerText = '🔴 涨停封板'; badgeEl.className = 'badge badge-limit-lock'; }
            else if (snap.isLimitDownLocked) { badgeEl.innerText = '🟢 跌停封板'; badgeEl.className = 'badge badge-unlocked'; }
        }
        if (bidQtyEl) bidQtyEl.innerText = Math.round(snap.bidQty || 0).toLocaleString();
        if (askQtyEl) askQtyEl.innerText = Math.round(snap.askQty || 0).toLocaleString();
        if (tapeEl) {
            const rows = (snap.trades || []).slice(0, 8).map(t => {
                const dirCls = t.side === 'sell' ? 'down' : 'up';
                const tStr = typeof formatClock === 'function' ? formatClock(t.ts).slice(3) : '';
                return `<div class="tape-row ${dirCls}"><span>${tStr}</span><span>¥${Number(t.price).toFixed(2)}</span><span>×${t.qty}</span></div>`;
            }).join('');
            tapeEl.innerHTML = rows || '<div class="tape-row">等待成交</div>';
        }
    }

    _renderFutOrderBook(prodId) {
        if (!this.multiAgentMarket) return;
        const lv = Math.max(1, Math.min(50, Number(this.futOrderBookLevels) || 50));
        const snap = this.multiAgentMarket.getFuturesBookSnapshot(prodId, lv);
        const asksEl = document.getElementById('fut-asks-list');
        const bidsEl = document.getElementById('fut-bids-list');
        const askLvEl = document.getElementById('fut-ask-levels');
        const bidLvEl = document.getElementById('fut-bid-levels');
        if (!asksEl || !bidsEl) return;

        const prevAskScroll = asksEl.scrollTop;
        const prevBidScroll = bidsEl.scrollTop;
        const asks = (snap.asks || []).slice(0, lv);
        const bids = (snap.bids || []).slice(0, lv);
        const maxSideQty = Math.max(1, ...asks.map(r => r.qty), ...bids.map(r => r.qty));

        asksEl.innerHTML = asks.map((r, idx) => {
            const wPct = Math.min(100, Math.round((r.qty / maxSideQty) * 100));
            const mine = r.ownerQty > 0 ? `<span class="ob-mine-tag" title="含本人挂单 ${r.ownerQty}">我</span>` : '';
            return `<div class="ob-row ask ${r.ownerQty > 0 ? 'has-mine' : ''}" onclick="gameEngine.fillFutLimitPrice(${r.price})" title="卖${idx + 1} · ¥${r.price.toFixed(2)} · 挂单${Math.round(r.qty)}kg (${r.orderCount}笔)">
                <div class="ob-depth-bar" style="width:${wPct}%"></div>
                <span class="ob-px-wrap"><span class="ob-lvl-tag">卖${idx + 1}</span><span>${r.price.toFixed(2)}${mine}</span></span>
                <span>${Math.round(r.qty)}</span>
            </div>`;
        }).join('') || '<div class="ob-row ask">封板/无卖盘</div>';

        bidsEl.innerHTML = bids.map((r, idx) => {
            const wPct = Math.min(100, Math.round((r.qty / maxSideQty) * 100));
            const mine = r.ownerQty > 0 ? `<span class="ob-mine-tag" title="含本人挂单 ${r.ownerQty}">我</span>` : '';
            return `<div class="ob-row bid ${r.ownerQty > 0 ? 'has-mine' : ''}" onclick="gameEngine.fillFutLimitPrice(${r.price})" title="买${idx + 1} · ¥${r.price.toFixed(2)} · 挂单${Math.round(r.qty)}kg (${r.orderCount}笔)">
                <div class="ob-depth-bar" style="width:${wPct}%"></div>
                <span class="ob-px-wrap"><span class="ob-lvl-tag">买${idx + 1}</span><span>${r.price.toFixed(2)}${mine}</span></span>
                <span>${Math.round(r.qty)}</span>
            </div>`;
        }).join('') || '<div class="ob-row bid">封板/无买盘</div>';

        asksEl.scrollTop = prevAskScroll;
        bidsEl.scrollTop = prevBidScroll;
        if (askLvEl) askLvEl.innerText = snap.askLevels != null ? snap.askLevels : asks.length;
        if (bidLvEl) bidLvEl.innerText = snap.bidLevels != null ? snap.bidLevels : bids.length;

        const lastEl = document.getElementById('fut-last-trade');
        if (lastEl) lastEl.innerText = snap.last != null ? `¥${Number(snap.last).toFixed(2)}` : '—';
        const spreadEl = document.getElementById('fut-spread');
        if (spreadEl) {
            const basisPct = (snap.basis || 0) * 100;
            spreadEl.innerText = snap.isLimitUpLocked ? '🔴 涨停封板' : snap.isLimitDownLocked ? '🟢 跌停封板' : `基差 ${basisPct >= 0 ? '+' : ''}${basisPct.toFixed(2)}%`;
        }
        const bandEl = document.getElementById('future-limit-band');
        if (bandEl) {
            bandEl.innerText = (snap.limitDown != null && snap.limitUp != null)
                ? `¥${snap.limitDown.toFixed(2)} ~ ¥${snap.limitUp.toFixed(2)}`
                : '无涨跌幅限制';
        }
        const imbEl = document.getElementById('fut-ob-imbalance');
        if (imbEl) {
            const pct = Math.round((snap.imbalance || 0.5) * 100);
            imbEl.innerHTML = `<div class="ob-imb-buy" style="width:${pct}%"></div><div class="ob-imb-sell" style="width:${100 - pct}%"></div>`;
        }
        const bidQtyEl = document.getElementById('fut-bid-qty');
        const askQtyEl = document.getElementById('fut-ask-qty');
        if (bidQtyEl) bidQtyEl.innerText = Math.round(snap.bidQty || 0).toLocaleString();
        if (askQtyEl) askQtyEl.innerText = Math.round(snap.askQty || 0).toLocaleString();
        const tapeEl = document.getElementById('fut-trade-tape');
        if (tapeEl) {
            tapeEl.innerHTML = (snap.trades || []).slice(0, 8).map(t => {
                const dirCls = t.side === 'sell' ? 'down' : 'up';
                return `<div class="tape-row ${dirCls}"><span>¥${Number(t.price).toFixed(2)}</span><span>${t.qty}</span><span style="opacity:.75">${t.positionActionTag || ''}</span></div>`;
            }).join('') || '<div class="tape-row">暂无成交</div>';
        }
        const anchorEl = document.getElementById('future-region-anchor');
        if (anchorEl && this.multiAgentMarket) {
            const parts = MARKETS_CONFIG.map(m => {
                const p = this.state.markets?.[m.id]?.currentPrices?.[prodId];
                return p != null ? `${m.shortName || m.name.slice(0, 4)} ¥${Number(p).toFixed(2)}` : null;
            }).filter(Boolean);
            anchorEl.innerText = snap.indexPrice != null
                ? `⚓ 现货指数 ¥${snap.indexPrice.toFixed(2)} · 标记价 ¥${(snap.markPrice || snap.indexPrice).toFixed(2)} ｜ ${parts.join(' · ')}`
                : '⚓ 现货指数计算中...';
        }
    }

    updateSpotTradeEstimate() {
        const estEl = document.getElementById('spot-trade-estimate');
        if (!estEl) return;
        const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
        const prodId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
        const unit = this.getMarketUnit(prodId);
        const type = this.currentSpotOrderType || 'market';

        if (type === 'limit') {
            const px = parseFloat(document.getElementById('limit-order-price')?.value || '0');
            const qty = parseInt(document.getElementById('limit-order-qty')?.value || '0', 10);
            const tif = document.getElementById('spot-tif-select')?.value || 'GTC';
            if (px > 0 && qty > 0) {
                const sim = this.estimateSpotOrder(marketId, prodId, 'buy', qty, { type: 'LIMIT', limitPrice: px, tif });
                if (sim?.wouldRejectLimit) {
                    estEl.innerHTML = `<span class="text-up">⚠️ ${sim.reason}</span>`;
                } else if (sim?.wouldRejectPostOnly) {
                    estEl.innerHTML = `<span style="color:var(--gold)">⚠️ 买入提醒：${sim.reason}（卖出可自行挂高）</span>`;
                } else if (sim?.wouldRejectFOK) {
                    estEl.innerHTML = `<span style="color:var(--gold)">⚠️ 买入 FOK 提醒：${sim.reason}</span>`;
                } else {
                    const estRole = tif === 'POST_ONLY' ? 'Maker 0.05%' : 'Taker 0.10%/Maker 0.05%';
                    estEl.innerHTML = `📌 <b>限价预估 [${tif}]</b>：${qty}${unit} @ ¥${px.toFixed(2)} · 费率 ${estRole} · 预估冻结 ¥${Math.ceil(px * qty * (1 + (MARKETS_CONFIG.find(m => m.id === marketId)?.transportCostRate || 0) + EXCHANGE_FEES.spot.taker)).toLocaleString()}`;
                }
                return;
            }
            estEl.innerText = '💡 点击右侧盘口价可快速填入限价；支持 GTC / IOC / FOK / 只做 Maker';
            return;
        }

        if (type === 'stop') {
            estEl.innerText = '⚡ 条件单将在最新成交价达到触发价后自动提交市价/限价单入簿撮合';
            return;
        }

        const buyQty = parseInt(document.getElementById('trade-buy-amount')?.value, 10);
        const sellQty = parseInt(document.getElementById('trade-sell-amount')?.value, 10);
        if (buyQty > 0) {
            const est = this.estimateSpotOrder(marketId, prodId, 'buy', buyQty, { type: 'MARKET' });
            if (est) {
                const warn = est.unfilled > 0 ? ` · <span style="color:var(--gold)">盘口仅余 ${est.filled}${unit}</span>` : '';
                estEl.innerHTML = `📈 <b>市价买入预估</b> (${est.filled}${unit})：均价 <b>¥${est.avgPrice.toFixed(2)}</b> (滑点 +${est.slippagePct.toFixed(2)}%, 吃${est.levelsUsed}档) · 费 ¥${est.exchFee}+运 ¥${est.transportFee} · 预计 <b class="text-up">¥${est.net.toLocaleString()}</b>${warn}`;
                return;
            }
        }
        if (sellQty > 0) {
            const est = this.estimateSpotOrder(marketId, prodId, 'sell', sellQty, { type: 'MARKET' });
            if (est) {
                const warn = est.unfilled > 0 ? ` · <span style="color:var(--gold)">盘口仅余 ${est.filled}${unit}</span>` : '';
                estEl.innerHTML = `📉 <b>市价卖出预估</b> (${est.filled}${unit})：均价 <b>¥${est.avgPrice.toFixed(2)}</b> (滑点 -${est.slippagePct.toFixed(2)}%, 吃${est.levelsUsed}档) · 费 ¥${est.exchFee}+运 ¥${est.transportFee} · 净收 <b class="text-down">¥${est.net.toLocaleString()}</b>${warn}`;
                return;
            }
        }
        estEl.innerText = '💡 输入数量测算真实订单簿吃单均价、档位滑点、交易费(M 0.05% / T 0.10%)与运费';
    }

    renderMarketUI() {
        const marketSelect = document.getElementById('market-select');
        const prodSelect = document.getElementById('crop-market-select');
        if (!marketSelect || !prodSelect) return;

        if (!this.currentSpotCategory) this.currentSpotCategory = 'agri';
        if (marketSelect.children.length === 0) {
            MARKETS_CONFIG.forEach(m => {
                const o = document.createElement('option');
                o.value = m.id;
                o.innerText = `${m.name} (${Math.round((m.transportCostRate || 0) * 100)}%运费)`;
                marketSelect.appendChild(o);
            });
            marketSelect.addEventListener('change', () => {
                this._lastChartDrawKey = '';
                this.renderMarketDetail();
            });
        }

        const previousProduct = this.currentSpotProductId?.[this.currentSpotCategory] || prodSelect.value;
        prodSelect.innerHTML = '';
        this.getAllMarketProductIds()
            .filter(id => this.matchesSpotFilter(id, this.currentSpotCategory))
            .forEach(id => {
                const o = document.createElement('option');
                o.value = id;
                const stock = this.getWarehouseItemCount(id);
                const stockHint = stock > 0 ? ` [库存:${stock}]` : '';
                o.innerText = `${this.getItemIcon(id)} ${this.getItemName(id)}${stockHint}`;
                prodSelect.appendChild(o);
            });

        const keep = [...prodSelect.options].some(o => o.value === previousProduct);
        prodSelect.value = keep ? previousProduct : (prodSelect.options[0]?.value || '');
        this.currentSpotProductId[this.currentSpotCategory] = prodSelect.value;

        if (!prodSelect.dataset.bound) {
            prodSelect.addEventListener('change', () => {
                this.currentSpotProductId[this.currentSpotCategory] = prodSelect.value;
                this._lastChartDrawKey = '';
                this.renderMarketDetail();
            });
            prodSelect.dataset.bound = '1';
        }

        document.querySelectorAll('.spot-category-btn').forEach(b => {
            b.classList.toggle('active', b.dataset.category === this.currentSpotCategory);
        });

        this.renderMarketDetail();
    }

    renderMarketDetail() {
        const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
        const prodId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
        const marketData = this.state.markets[marketId];
        if (!marketData) return;

        const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];
        const curPrice = marketData.currentPrices[prodId];
        const yestPrice = marketData.yesterdayPrices[prodId] || curPrice;
        const pct = (((curPrice - yestPrice) / Math.max(0.01, yestPrice)) * 100).toFixed(2);
        const unit = this.getMarketUnit(prodId);

        document.getElementById('market-price-val').innerText = `¥${Number(curPrice).toFixed(2)} / ${unit}`;
        const chEl = document.getElementById('market-change-val');
        chEl.innerText = `${Number(pct) >= 0 ? '+' + pct : pct}%`;
        chEl.className = `info-val mono-num ${Number(pct) >= 0 ? 'text-up' : 'text-down'}`;

        this.multiAgentMarket?.ensureBookDepth(marketId, prodId);
        this.renderSpotArbRadar(prodId, marketId);
        this._renderSpotOrderBook(marketId, prodId);
        this._renderPlayerOrders();

        const regionEl = document.getElementById('market-region-news');
        if (regionEl && this.multiAgentMarket) {
            const ev = this.multiAgentMarket.getRegionEvent(marketId);
            regionEl.innerText = ev
                ? `🏛 ${marketCfg.name} · ${ev.title}：${ev.desc}`
                : `🏛 ${marketCfg.name} · ${marketCfg.description}`;
        }

        const status = marketData.status[prodId] || 'normal';
        const badge = document.getElementById('market-status-badge');
        const rejectBox = document.getElementById('market-reject-reason-box');

        badge.innerText = status === 'hot' ? '🔥 买盘强劲' : status === 'weak' ? '📉 卖压偏重' : '∞ 连续竞价';
        badge.className = `badge ${status === 'hot' ? 'badge-unlocked' : ''}`;

        const factors = this.state.marketFactors?.[prodId] || {};
        const topFactors = Object.entries(factors)
            .sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))
            .slice(0, 4)
            .map(x => `${x[0]} ${x[1] >= 0 ? '+' : ''}${(x[1] * 100).toFixed(1)}%`)
            .join(' · ');
        rejectBox.innerText = `📊 定价因子诊断：${topFactors || '供需均衡波动'}。`;

        document.getElementById('market-quota-val').innerText = `运费 ${Math.round((marketCfg.transportCostRate || 0) * 100)}%`;
        const netFlow = (marketData.dailyBuyVolume[prodId] || 0) - (marketData.dailySellVolume[prodId] || 0);
        document.getElementById('market-supply-demand-val').innerText = netFlow > 0 ? `净买 +${netFlow}${unit}` : netFlow < 0 ? `净卖 ${netFlow}${unit}` : '供需均衡';

        const freeStock = this.getWarehouseItemCount(prodId);
        document.getElementById('trade-warehouse-avail').innerText = `${freeStock} ${unit}`;
        const freeCapKg = Math.max(0, this.state.warehouse.maxWeight - this.getWarehouseTotalWeight()).toFixed(0);
        const capEl = document.getElementById('trade-warehouse-free-cap');
        if (capEl) capEl.innerText = `${freeCapKg} kg`;

        const limitPriceInput = document.getElementById('limit-order-price');
        if (limitPriceInput && !limitPriceInput.value) {
            limitPriceInput.value = Number(curPrice).toFixed(2);
        }

        this.updateSpotTradeEstimate();
        this._lastChartDrawKey = '';
        this._drawLiveSpotChart(marketId, prodId, curPrice);
    }

    _refreshFuturesOrderPreview(prodId) {
        const q = this.state.futures?.quotes?.[prodId];
        if (!q) return;
        const rate = this.getSelectedMarginRate();
        const maintRate = Math.max(0.03, +(rate * 0.65).toFixed(4));
        const qtyInput = document.getElementById('future-order-qty');
        const lots = Math.max(1, parseInt(qtyInput && qtyInput.value, 10) || 1);
        const unitSize = q.contractSize || 100;
        const qtyKg = lots * unitSize;
        const orderType = this.currentFutOrderType || 'market';
        const limitPx = parseFloat(document.getElementById('fut-limit-price')?.value || '0');
        const refPx = (orderType === 'limit' && limitPx > 0) ? limitPx : q.price;
        const perLotMargin = Math.ceil(refPx * unitSize * rate);
        const totalMargin = perLotMargin * lots;
        const feeRate = (orderType === 'limit' && document.getElementById('fut-tif-select')?.value === 'POST_ONLY') ? EXCHANGE_FEES.futures.maker : EXCHANGE_FEES.futures.taker;
        const estFee = Math.ceil(refPx * qtyKg * feeRate);

        const marginVal = document.getElementById('future-margin-val');
        if (marginVal) {
            marginVal.innerText = lots > 1
                ? `¥${totalMargin.toLocaleString()} (${lots}手 · 费¥${estFee})`
                : `¥${perLotMargin.toLocaleString()} / 手 · 费¥${estFee}`;
        }
        const levBadge = document.getElementById('future-leverage-badge');
        if (levBadge) {
            levBadge.innerText = `${(1 / rate).toFixed(1).replace('.0', '')}x 杠杆`;
        }
        const liqLongEl = document.getElementById('future-est-liq-long');
        const liqShortEl = document.getElementById('future-est-liq-short');
        if (liqLongEl) liqLongEl.innerText = `¥${this.calculateLiquidationPrice(refPx, 'long', rate, maintRate).toFixed(2)}`;
        if (liqShortEl) liqShortEl.innerText = `¥${this.calculateLiquidationPrice(refPx, 'short', rate, maintRate).toFixed(2)}`;

        const estEl = document.getElementById('fut-trade-estimate');
        if (estEl && this.multiAgentMarket) {
            if (orderType === 'market') {
                const sim = this.multiAgentMarket.simulateFuturesOrder(prodId, 'buy', qtyKg, { type: 'MARKET' });
                estEl.innerHTML = sim && sim.filled > 0
                    ? `开多预估均价 <b>¥${sim.avgPrice.toFixed(2)}</b> (滑点 ${sim.slippagePct.toFixed(2)}%, 吃${sim.levelsUsed}档) · Maker 0.02% / Taker 0.05%`
                    : `<span style="color:var(--gold)">当前盘口买/卖深度不足</span>`;
            } else if (orderType === 'limit') {
                const tif = document.getElementById('fut-tif-select')?.value || 'GTC';
                const limTxt = (q.limitDown != null && q.limitUp != null)
                    ? `涨跌停 [¥${q.limitDown.toFixed(2)} ~ ¥${q.limitUp.toFixed(2)}]`
                    : '无涨跌幅限制';
                estEl.innerText = `限价 [${tif}] ${lots}手 (${qtyKg}kg) · ${limTxt}`;
            } else {
                const srcLbl = document.getElementById('fut-stop-source')?.value === 'mark' ? '标记价' : '最新价';
                estEl.innerText = `条件单监控 ${srcLbl} 触发后自动入簿撮合（有效防范单笔插针）`;
            }
        }
    }

    _renderFuturesPositionsList() {
        this._renderFuturesLedger();
    }

    _renderFuturesLedger() {
        const tab = this.currentFutLedgerTab || 'positions';
        document.querySelectorAll('[data-fut-ledger]').forEach(b => b.classList.toggle('active', b.dataset.futLedger === tab));

        const holdList = document.getElementById('holding-futures-list');
        const openList = document.getElementById('fut-open-orders-list');
        const stopList = document.getElementById('fut-stop-orders-list');
        const fillList = document.getElementById('fut-fills-list');
        if (holdList) holdList.classList.toggle('hidden', tab !== 'positions');
        if (openList) openList.classList.toggle('hidden', tab !== 'orders');
        if (stopList) stopList.classList.toggle('hidden', tab !== 'stops');
        if (fillList) fillList.classList.toggle('hidden', tab !== 'fills');

        const allPositions = this.state.futures?.positions || [];
        const openOrders = this.multiAgentMarket ? (this.multiAgentMarket.playerFutOrders || []).filter(o => o.remaining > 0) : [];
        const stopOrders = this.multiAgentMarket ? this.multiAgentMarket.getAllFutStopOrders('PLAYER').filter(s => s.status === 'WATCHING') : [];
        const fills = this.state.futures?.fills || [];

        const pc = document.getElementById('fut-ledger-cnt-pos');
        const oc = document.getElementById('fut-ledger-cnt-orders');
        const sc = document.getElementById('fut-ledger-cnt-stops');
        const fc = document.getElementById('fut-ledger-cnt-fills');
        if (pc) pc.innerText = allPositions.length;
        if (oc) oc.innerText = openOrders.length;
        if (sc) sc.innerText = stopOrders.length;
        if (fc) fc.innerText = fills.length;

        const summaryEl = document.getElementById('future-positions-summary');
        let totalMargin = 0, totalPnl = 0;
        allPositions.forEach(p => {
            const qq = this.state.futures?.quotes?.[p.productId];
            const markPx = qq ? (qq.markPrice || qq.price) : p.entryPrice;
            const size = ((qq && qq.contractSize) || 100) * p.contracts;
            totalMargin += p.margin || 0;
            totalPnl += (markPx - p.entryPrice) * size * (p.side === 'long' ? 1 : -1);
        });
        if (summaryEl) {
            summaryEl.innerHTML = allPositions.length
                ? `共 ${allPositions.length} 笔持仓 · 保证金 ¥${Math.round(totalMargin).toLocaleString()} · 标记价浮盈亏 <b class="${totalPnl >= 0 ? 'text-up' : 'text-down'}">${totalPnl >= 0 ? '+' : ''}¥${Math.round(totalPnl).toLocaleString()}</b>`
                : '当前无持仓';
        }

        if (holdList) {
            const filtered = this.futuresPosFilter === 'cur'
                ? allPositions.filter(p => p.productId === this.currentFutureProductId)
                : allPositions;
            holdList.innerHTML = filtered.length
                ? filtered.map(p => {
                    const qq = this.state.futures.quotes[p.productId] || { price: p.entryPrice, markPrice: p.entryPrice, contractSize: 100 };
                    const markPx = qq.markPrice || qq.price;
                    const c2 = this.getMarketProductConfig(p.productId) || { name: p.productId };
                    const size = (qq.contractSize || 100) * p.contracts;
                    const pnl = (markPx - p.entryPrice) * size * (p.side === 'long' ? 1 : -1);
                    const roePct = ((pnl / Math.max(1, p.margin)) * 100).toFixed(1);
                    const d2 = Math.max(0, p.deliveryDay - this.state.time.totalDaysPassed);
                    const maintRate = p.maintenanceMarginRate || Math.max(0.03, (p.marginRate || 0.1) * 0.65);
                    const liqPx = p.liqPrice || this.calculateLiquidationPrice(p.entryPrice, p.side, p.marginRate || 0.1, maintRate);
                    const locked = p.lockedContracts || 0;

                    return `<div class="contract-card" style="flex-direction:column;align-items:stretch;">
                        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;">
                            <div class="card-details">
                                <span class="card-main-title">
                                    ${this.getItemIcon(p.productId)} ${c2.name}
                                    <b class="${p.side === 'long' ? 'text-up' : 'text-down'}">[${p.side === 'long' ? '多头' : '空头'} ${p.contracts}手${locked > 0 ? ` · 冻${locked}` : ''}]</b>
                                </span>
                                <span class="mono-num">开仓 ¥${p.entryPrice.toFixed(2)} · 标记 ¥${markPx.toFixed(2)} · 强平线 <b>¥${Number(liqPx).toFixed(2)}</b></span>
                                <span class="mono-num">标记浮盈亏 <b class="${pnl >= 0 ? 'text-up' : 'text-down'}">${pnl >= 0 ? '+' : ''}¥${Math.round(pnl).toLocaleString()} (${pnl >= 0 ? '+' : ''}${roePct}%)</b></span>
                                <span class="mono-num">保证金 ¥${Math.round(p.margin).toLocaleString()} · 距交割 <b>${d2}</b> 天 (${size}kg)</span>
                            </div>
                            <div style="display:flex;flex-direction:column;gap:5px;flex-shrink:0;">
                                <button type="button" class="btn btn-primary btn-sm" ${p.contracts - locked <= 0 ? 'disabled' : ''} onclick="gameEngine.closeFuturesPosition('${p.id}')">市价全平</button>
                                <button type="button" class="btn btn-secondary btn-tiny" onclick="gameEngine.switchFutureProduct('${p.productId}')">看K线</button>
                            </div>
                        </div>
                        <div class="fut-limit-close-row">
                            <input id="lcp-${p.id}" type="number" step="0.01" min="0.01" class="form-control" value="${qq.price.toFixed(2)}" placeholder="限价平仓价">
                            <button type="button" class="btn btn-action btn-sm" ${p.contracts - locked <= 0 ? 'disabled' : ''} onclick="gameEngine.placeFuturesLimitClose('${p.id}', document.getElementById('lcp-${p.id}').value)">限价平仓</button>
                        </div>
                    </div>`;
                }).join('')
                : `<div class="sub-hint" style="padding:14px;text-align:center;grid-column:1/-1;">${this.futuresPosFilter === 'cur' ? '当前所选品种暂无持仓' : '暂无任何期货持仓，可在上方开仓'}</div>`;
        }

        if (openList) {
            openList.innerHTML = openOrders.length
                ? openOrders.map(o => {
                    const unitSize = o.contractSize || 100;
                    const act = o.positionAction === 'close' ? '平仓' : '开仓';
                    return `<div class="player-order-row" style="grid-column:1/-1;">
                        <span><b class="${o.side === 'buy' ? 'text-up' : 'text-down'}">${o.side === 'buy' ? '买' : '卖'}${act}</b> ${this.getItemName(o.productId)} ${Math.round(o.remaining / unitSize)}/${Math.round(o.quantity / unitSize)}手 @ <b>¥${o.price.toFixed(2)}</b> <small class="role-tag">${o.tif || 'GTC'}</small></span>
                        <button type="button" class="btn btn-secondary btn-tiny" onclick="gameEngine.cancelPlayerFuturesOrder('${o.orderId}')">撤单</button>
                    </div>`;
                }).join('')
                : '<div class="sub-hint" style="padding:14px;text-align:center;grid-column:1/-1;">当前无期货限价委托</div>';
        }

        if (stopList) {
            stopList.innerHTML = stopOrders.length
                ? stopOrders.map(s => {
                    const unitSize = s.contractSize || 100;
                    const dir = s.triggerDirection === 'gte' ? '≥' : '≤';
                    const src = s.triggerSource === 'mark' ? '标记价' : '最新价';
                    return `<div class="player-order-row" style="grid-column:1/-1;">
                        <span><b class="${s.side === 'buy' ? 'text-up' : 'text-down'}">${s.side === 'buy' ? '买' : '卖'}开</b> ${this.getItemName(s.productId)} ${Math.round(s.quantity / unitSize)}手 · ${src}${dir}¥${s.triggerPrice.toFixed(2)} (${s.type === 'STOP_LIMIT' ? '限价¥' + s.limitPrice.toFixed(2) : '市价'})</span>
                        <button type="button" class="btn btn-secondary btn-tiny" onclick="gameEngine.cancelPlayerFuturesStopOrder('${s.orderId}')">撤单</button>
                    </div>`;
                }).join('')
                : '<div class="sub-hint" style="padding:14px;text-align:center;grid-column:1/-1;">当前无期货条件单</div>';
        }

        if (fillList) {
            fillList.innerHTML = fills.length
                ? fills.slice(0, 30).map(f => {
                    const tStr = typeof formatClock === 'function' ? formatClock(f.ts) : '';
                    const pnlTxt = f.action === '平仓' || f.action === '强平' ? ` · 盈亏<b class="${f.pnl >= 0 ? 'text-up' : 'text-down'}">${f.pnl >= 0 ? '+' : ''}¥${f.pnl}</b>` : '';
                    const cp = f.counterpartyName ? `<small class="cp-tag">对手:${f.counterpartyName}</small>` : '';
                    return `<div class="player-order-row mono-num" style="grid-column:1/-1;flex-wrap:wrap;gap:4px;">
                        <span><small style="opacity:.6">${tStr}</small> <b class="${f.side === 'buy' ? 'text-up' : 'text-down'}">${f.action}</b> ${this.getItemName(f.prodId)} ${f.qty}kg @ <b>¥${Number(f.price).toFixed(2)}</b> <small class="role-tag ${f.role}">${f.tag || (f.role === 'maker' ? 'M' : 'T')}</small> ${cp}${pnlTxt}</span>
                        <span style="opacity:.8">费¥${f.fee}</span>
                    </div>`;
                }).join('')
                : '<div class="sub-hint" style="padding:14px;text-align:center;grid-column:1/-1;">暂无期货成交明细</div>';
        }
    }

    switchFutureProduct(prodId) {
        this.currentFutureProductId = prodId;
        const sel = document.getElementById('future-product-select');
        if (sel) sel.value = prodId;
        this._lastFutChartDrawKey = '';
        this.renderFuturesUI();
    }

    renderFuturesUI() {
        const availList = document.getElementById('available-futures-list');
        const holdList = document.getElementById('holding-futures-list');
        if (!availList || !holdList) return;
        availList.innerHTML = '';

        const quotes = Object.values(this.state.futures.quotes || {});
        if (!quotes.length) return;
        if (!quotes.some(q => q.productId === this.currentFutureProductId)) {
            this.currentFutureProductId = quotes[0].productId;
        }
        const selected = quotes.find(q => q.productId === this.currentFutureProductId) || quotes[0];
        const cfg = this.getMarketProductConfig(selected.productId);
        const ch = ((selected.price - selected.previousPrice) / Math.max(selected.previousPrice, 0.01)) * 100;

        const selEl = document.getElementById('future-product-select');
        if (selEl) {
            selEl.innerHTML = quotes.map(q => {
                const c = this.getMarketProductConfig(q.productId);
                return `<option value="${q.productId}" ${q.productId === this.currentFutureProductId ? 'selected' : ''}>${this.getItemIcon(q.productId)} ${c.name} (¥${q.price.toFixed(2)})</option>`;
            }).join('');
            if (!selEl.dataset.bound) {
                selEl.addEventListener('change', () => {
                    this.currentFutureProductId = selEl.value;
                    this._lastFutChartDrawKey = '';
                    this.renderFuturesUI();
                });
                selEl.dataset.bound = '1';
            }
        }

        const nameEl = document.getElementById('future-product-name');
        if (nameEl) nameEl.innerText = `${cfg.icon} ${cfg.name} 主力期货合约`;
        const priceEl = document.getElementById('future-price-val');
        if (priceEl) priceEl.innerText = `¥${selected.price.toFixed(2)} / ${this.getMarketUnit(selected.productId)}`;
        const chEl = document.getElementById('future-change-val');
        if (chEl) {
            chEl.innerText = `${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%`;
            chEl.className = ch >= 0 ? 'text-up' : 'text-down';
        }

        let basisRef = this.getRawMarketPrice(selected.productId, 'local');
        if (this.multiAgentMarket) {
            const a = this.multiAgentMarket._multiMarketSpotAnchor(selected.productId);
            if (a) basisRef = a;
        }
        const basis = ((selected.price - basisRef) / Math.max(basisRef, 0.01)) * 100;
        const metric = document.getElementById('future-basis-val');
        if (metric) metric.innerText = `${basis >= 0 ? '+' : ''}${basis.toFixed(2)}%`;

        this.multiAgentMarket?.ensureFutBookDepth(selected.productId);
        this._renderFutOrderBook(selected.productId);
        this._refreshFuturesOrderPreview(selected.productId);

        const vol = document.getElementById('future-volume-val');
        if (vol) vol.innerText = (selected.volume || 0).toLocaleString();
        const oi = document.getElementById('future-oi-val');
        if (oi) oi.innerText = (selected.openInterest || 0).toLocaleString();
        const markEl = document.getElementById('future-mark-val');
        if (markEl) markEl.innerText = `¥${Number(selected.markPrice || selected.price).toFixed(2)}`;
        const idxEl = document.getElementById('future-index-val');
        if (idxEl) idxEl.innerText = `¥${Number(selected.indexPrice || basisRef).toFixed(2)}`;
        const insEl = document.getElementById('future-insurance-val');
        if (insEl) insEl.innerText = `¥${Math.round(this.state.futures.insuranceFund || 500000).toLocaleString()}`;

        const label = document.getElementById('future-current-label');
        if (label) label.innerText = `· ${cfg.icon} ${cfg.name}`;

        const marginRate = this.getSelectedMarginRate();
        const marginPerLot = Math.ceil(selected.price * (selected.contractSize || 100) * marginRate);
        const daysHint = this.getSelectedDeliveryDays();
        const div = document.createElement('div');
        div.className = 'contract-card';
        div.style.gridColumn = '1 / -1';
        div.innerHTML = `<div class="card-details">
            <span class="card-main-title">${this.getItemIcon(selected.productId)} ${cfg.name}连续合约 · <b class="mono-num">¥${selected.price.toFixed(2)}/${this.getMarketUnit(selected.productId)}</b></span>
            <span class="mono-num">日涨跌 <b class="${ch >= 0 ? 'text-up' : 'text-down'}">${ch >= 0 ? '+' : ''}${ch.toFixed(2)}%</b> · 交割周期 ${daysHint} 天 · 合约单位 ${selected.contractSize}${this.getMarketUnit(selected.productId)}/手</span>
            <span class="mono-num">当前保证金率 ${(marginRate * 100).toFixed(0)}% (约 ¥${marginPerLot.toLocaleString()}/手) · 仓库现货储备：<b>${this.getWarehouseItemCount(selected.productId)}${this.getMarketUnit(selected.productId)}</b></span>
        </div>`;
        availList.appendChild(div);

        this._lastFutChartDrawKey = '';
        this._drawLiveFutChart(selected.productId, selected.price);
        this._renderFuturesPositionsList();
    }

    renderPendingContractsModal() {
        const container = document.getElementById('pending-contracts-content');
        if (!container) return;
        container.innerHTML = '';
        const positions = this.state.futures.positions || [];
        if (positions.length === 0) {
            container.innerHTML = '<div style="text-align:center;padding:24px;color:#7e9485;">目前没有持仓待交割的期货合约</div>';
            return;
        }
        positions.forEach(p => {
            const q = this.state.futures.quotes[p.productId] || { price: p.entryPrice, contractSize: 100 };
            const cfg = this.getMarketProductConfig(p.productId) || { name: p.productId };
            const daysLeft = Math.max(0, p.deliveryDay - this.state.time.totalDaysPassed);
            const size = (q.contractSize || 100) * p.contracts;
            const stock = this.getWarehouseItemCount(p.productId);
            const need = Math.max(0, size - stock);
            const pnl = (q.price - p.entryPrice) * size * (p.side === 'long' ? 1 : -1);
            const unit = this.getMarketUnit(p.productId);

            const div = document.createElement('div');
            div.className = 'contract-card';
            div.style.flexDirection = 'column';
            div.style.alignItems = 'flex-start';
            div.innerHTML = `<div class="card-details" style="width:100%;">
                <div style="display:flex;justify-content:space-between;align-items:center;">
                    <span class="card-main-title">${this.getItemIcon(p.productId)} ${cfg.name} · <b class="${p.side === 'long' ? 'text-up' : 'text-down'}">${p.side === 'long' ? '多头' : '空头'} ${p.contracts}手</b></span>
                    <span style="color:${daysLeft <= 2 ? '#f06568' : '#f4c86b'};font-weight:bold;">剩余 ${daysLeft} 天交割</span>
                </div>
                <span class="mono-num">开仓 ¥${p.entryPrice.toFixed(2)}/${unit} · 现价 ¥${(q.price || p.entryPrice).toFixed(2)}/${unit} · 强平线 ¥${(p.liqPrice || 0).toFixed(2)}</span>
                <span class="mono-num">浮动盈亏：<b class="${pnl >= 0 ? 'text-up' : 'text-down'}">${pnl >= 0 ? '+' : ''}¥${Math.round(pnl).toLocaleString()}</b> · 合约总量 ${size}${unit}</span>
                <span class="sub-hint" style="font-size:10px;opacity:0.85;">缺资金/缺货到期将强制平仓并收总价值5%强平手续费</span>
                <div style="margin-top:6px;padding-top:6px;border-top:1px dashed rgba(255,255,255,0.1);display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                    <span>仓库可用现货：<b>${stock}${unit}</b></span>
                    <span>${p.side === 'short' ? (need > 0 ? `⚠️ 空头交割尚缺 ${need}${unit}（到期强平扣5%）` : '✅ 空头交割现货充足') : `多头交割需尾款 ¥${Math.max(0, Math.round(p.entryPrice * size - p.margin)).toLocaleString()}`}</span>
                    <button type="button" class="btn btn-primary btn-tiny" onclick="gameEngine.closeFuturesPosition('${p.id}');gameEngine.renderPendingContractsModal();">立即平仓</button>
                </div>
            </div>`;
            container.appendChild(div);
        });
    }

    renderOrdersUI() {
        const list = document.getElementById('orders-list');
        if (!list) return;
        list.innerHTML = '';

        if (this.state.orders.length === 0) {
            list.innerHTML = '<span style="font-size:12px; color:#7e9485;">暂无定向直供订单</span>';
            return;
        }

        this.state.orders.forEach(o => {
            const icon = this.getItemIcon(o.productId);
            const prodName = this.getItemName(o.productId);
            const daysLeft = o.deadlineDay - this.state.time.totalDaysPassed;
            const haveStock = this.getWarehouseItemCount(o.productId);
            const div = document.createElement('div');
            div.className = 'order-card';
            div.innerHTML = `
                <div class="card-details">
                    <span class="card-main-title">🏢 ${o.client}</span>
                    <span>采购标的：${icon} <b>${prodName}</b> · 需求量：<b class="mono-num">${o.quantity} kg</b> (<span class="${this.getQualityClass(o.minQuality)}">${o.minQuality}以上</span>)</span>
                    <span class="mono-num">合同总额：<b class="highlight">¥${o.rewardCash.toLocaleString()}</b> (折合 ¥${(o.rewardCash / o.quantity).toFixed(1)}/kg) · 剩余 ${daysLeft} 天 · 库存 ${haveStock}kg</span>
                </div>
                <button class="btn btn-success" onclick="gameEngine.deliverOrder('${o.id}')">交付履约</button>
            `;
            list.appendChild(div);
        });
    }

    // 仓储卡片支持点击直接跳转到现货市场对应品种
    jumpToSpotProduct(cropId) {
        let targetCat = 'agri';
        if (PROCESSED_GOODS_CONFIG[cropId]) targetCat = 'processed';
        else if (this.isSeedItem(cropId)) targetCat = 'seeds';
        else if (this.isToolItem(cropId)) targetCat = 'tools';

        this.currentSpotCategory = targetCat;
        this.currentSpotProductId[targetCat] = cropId;

        const marketNavBtn = document.querySelector('#bottom-nav .nav-item[data-tab="tab-market"]');
        if (marketNavBtn) marketNavBtn.click();
        this.showToast(`已定位至【${this.getItemName(cropId)}】现货交易台`, 'info', 1600);
    }

    renderWarehouseUI() {
        const totalW = this.getWarehouseTotalWeight().toFixed(1);
        const maxW = this.state.warehouse.maxWeight;
        const totalSlots = this.state.warehouse.items.length;
        const maxSlots = this.state.warehouse.maxSlots;

        document.getElementById('wh-capacity-text').innerText = `${totalW} / ${maxW.toLocaleString()} kg`;
        document.getElementById('wh-slots-text').innerText = `${totalSlots} / ${maxSlots} 格`;
        document.getElementById('wh-cost-text').innerText = `¥${Math.ceil((totalW / 100) * 3)} / 日`;
        document.getElementById('wh-cold-status').innerText = this.isUpgradeUnlocked('cold_storage') ? '已启用 (损耗-70%)' : '未安装';

        const grid = document.getElementById('warehouse-item-grid');
        if (!grid) return;
        grid.innerHTML = '';

        if (!this.state.warehouse.items.length) {
            grid.innerHTML = '<div class="sub-hint" style="grid-column:1/-1;padding:18px;text-align:center;">仓库当前为空，可通过农田采收、工坊加工或现货市场买入补充储备</div>';
            return;
        }

        this.state.warehouse.items.forEach(it => {
            const icon = this.getItemIcon(it.cropId);
            const name = this.getItemName(it.cropId);
            const qualityClass = this.getQualityClass(it.qualityGrade);
            const unit = this.getMarketUnit(it.cropId);
            const mktPrice = this.getRawMarketPrice(it.cropId, 'local');

            const div = document.createElement('div');
            div.className = `inventory-slot ${it.reservedForContract > 0 ? 'reserved' : ''}`;
            div.onclick = () => this.jumpToSpotProduct(it.cropId);
            div.innerHTML = `
                <div style="font-weight:bold; font-size:13px; display:flex; justify-content:space-between;">
                    <span>${icon} ${name}</span>
                    <span class="mono-num" style="color:var(--gold)">¥${mktPrice.toFixed(1)}</span>
                </div>
                <span class="mono-num">库存总量：<b>${it.quantity} ${unit}</b> ${it.reservedForContract > 0 ? `(挂单冻结:${it.reservedForContract})` : ''}</span>
                <span>品质评级：<b class="${qualityClass}">${it.qualityGrade}</b> (${it.qualityScore}分)</span>
                <span class="mono-num">已储藏：${this.state.time.totalDaysPassed - it.storedDay} 天 · 点击交易 ›</span>
            `;
            grid.appendChild(div);
        });
    }

    renderWorkshopUI() {
        const recipeList = document.getElementById('workshop-recipe-list');
        const runningList = document.getElementById('processing-running-list');
        if (!recipeList || !runningList) return;
        recipeList.innerHTML = '';
        runningList.innerHTML = '';

        document.getElementById('processing-lines-count').innerText = `Lv.${this.state.workshop.level || 1} · ${this.state.workshop.runningLines.length}/${this.state.workshop.maxSlots}条产线 · 单次最大${this.state.workshop.batchSize || 1}批`;

        for (let rId in PROCESSED_GOODS_CONFIG) {
            const r = PROCESSED_GOODS_CONFIG[rId];
            let inDesc = [];
            for (let k in r.input) {
                const avail = this.getWarehouseItemCount(k);
                inDesc.push(`${this.getItemIcon(k)} ${this.getItemName(k)} ${r.input[k]}kg(存:${avail})`);
            }
            const div = document.createElement('div');
            div.className = 'recipe-card';
            const batchMax = this.state.workshop.batchSize || 1;
            const batchInput = `batch-${r.id}`;
            const mktPrice = this.getRawMarketPrice(r.id, 'local');
            div.innerHTML = `
                <div class="card-details">
                    <span class="card-main-title">${r.icon} ${r.name} <small class="mono-num" style="color:var(--gold)">现价 ¥${mktPrice.toFixed(1)}/kg</small></span>
                    <span>单批配方：${inDesc.join(' + ')}</span>
                    <span class="mono-num">单批产出：<b>${r.outputYield} kg</b> · 周期：${r.processDays} 天 · 批均价值约 ¥${Math.round(r.outputYield * mktPrice).toLocaleString()}</span>
                </div>
                <div class="processing-batch-row">
                    <input id="${batchInput}" class="input-qty mono-num" type="number" min="1" max="${batchMax}" value="1">
                    <button class="btn btn-primary" onclick="gameEngine.startProcessing('${r.id}', document.getElementById('${batchInput}').value)">投产</button>
                </div>
            `;
            recipeList.appendChild(div);
        }

        if (!this.state.workshop.runningLines.length) {
            runningList.innerHTML = '<div class="sub-hint" style="grid-column:1/-1;padding:8px;">当前无运转中的生产线，可在下方选择加工配方开工</div>';
        } else {
            this.state.workshop.runningLines.forEach(line => {
                const r = PROCESSED_GOODS_CONFIG[line.recipeId];
                const div = document.createElement('div');
                div.className = 'running-card';
                div.innerHTML = `
                    <div class="card-details">
                        <span class="card-main-title">${r.icon} 生产中：${r.name} (${line.batchCount || 1}批)</span>
                        <span class="mono-num">预计产出：<b>${Math.round(line.outputYield * (this.state.workshop.efficiency || 1))} kg</b></span>
                        <span class="mono-num">状态：${line.remainingDays <= 0 ? '⚠️ 已完工等待仓库空位' : `剩余 ${line.remainingDays} 天完工`}</span>
                    </div>
                `;
                runningList.appendChild(div);
            });
        }
    }

    renderExpansionUI() {
        const list = document.getElementById('expansion-content-list');
        if (!list) return;
        list.innerHTML = '';

        const currentCategory = this.currentExpansionSubTab;

        if (currentCategory === 'automation') {
            const baseAutomationCards = [
                { id: 'auto_water', workerKey: 'water', name: '智能灌溉工人 (蓝色·消耗🪣水剂)' },
                { id: 'auto_weed', workerKey: 'weed', name: '全自动除草工人 (绿色·消耗🌿除草剂)' },
                { id: 'auto_fertilize', workerKey: 'fertilize', name: '智能施肥工人 (橙色·消耗🧪肥料)' },
                { id: 'auto_pest', workerKey: 'pest', name: '智能植保除虫工人 (红色·消耗🧴农药)' }
            ];

            baseAutomationCards.forEach(c => {
                const up = this.state.upgrades.find(u => u.id === c.id);
                const conf = this.state.workerUpgrades[c.workerKey];
                const div = document.createElement('div');
                div.className = 'upgrade-card';

                if (!up.unlocked) {
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">${c.name}</span>
                            <span class="mono-num">全田跨页自动巡检作业 · 造价：<b>¥${up.cost.toLocaleString()}</b></span>
                        </div>
                        <button class="btn btn-success" onclick="gameEngine.buyUpgrade('${up.id}')">购买部署</button>
                    `;
                } else {
                    const nextCost = conf.level * 2500;
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">${c.name} <small style="color:var(--green);">[Lv.${conf.level}]</small></span>
                            <span class="mono-num">作业与巡检速度：+${(conf.level - 1) * 35}% · 升级费：${conf.level >= 5 ? '已满级' : '¥' + nextCost.toLocaleString()}</span>
                        </div>
                        <button class="btn btn-action" ${conf.level >= 5 ? 'disabled' : ''} onclick="gameEngine.upgradeWorker('${c.workerKey}')">
                            ${conf.level >= 5 ? '已满级' : '升级效率'}
                        </button>
                    `;
                }
                list.appendChild(div);
            });

            for (let i = 1; i <= 5; i++) {
                const upId = `planter_worker_${i}`;
                const up = this.state.upgrades.find(u => u.id === upId);
                const conf = this.state.workerUpgrades[`planter_${i}`];
                const div = document.createElement('div');
                div.className = 'upgrade-card';

                if (!up.unlocked) {
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">自动种植小人 #${i} (紫色)</span>
                            <span>功能：按指定作物品种与区域自动消耗良种播种</span>
                            <span class="mono-num">造价：<b>¥${up.cost.toLocaleString()}</b></span>
                        </div>
                        <button class="btn btn-success" onclick="gameEngine.buyUpgrade('${up.id}')">购买部署</button>
                    `;
                } else {
                    const nextCost = conf.level * 2500;
                    const cropName = CROPS_CONFIG[conf.assignedCrop]?.name || '小麦';
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">自动种植小人 #${i} <small style="color:#b48ead;">[Lv.${conf.level}]</small></span>
                            <span>当前策略：播种 <b>${cropName}</b> · 区域 <b>${conf.assignedRows}</b></span>
                            <span class="mono-num">速度 +${(conf.level - 1) * 35}% · 升级费：${conf.level >= 5 ? '满级' : '¥' + nextCost.toLocaleString()}</span>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:5px;">
                            <button class="btn btn-primary btn-sm" onclick="gameEngine.openPlanterConfigModal(${i})">定制策略</button>
                            <button class="btn btn-action btn-sm" ${conf.level >= 5 ? 'disabled' : ''} onclick="gameEngine.upgradeWorker('planter_${i}')">升级速度</button>
                        </div>
                    `;
                }
                list.appendChild(div);
            }

            for (let i = 1; i <= 5; i++) {
                const upId = `harvester_worker_${i}`;
                const up = this.state.upgrades.find(u => u.id === upId);
                const conf = this.state.workerUpgrades[`harvester_${i}`];
                const div = document.createElement('div');
                div.className = 'upgrade-card';

                if (!up.unlocked) {
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">自动收割小人 #${i} (金黄)</span>
                            <span>功能：全田巡查成熟作物自动采收入库</span>
                            <span class="mono-num">造价：<b>¥${up.cost.toLocaleString()}</b></span>
                        </div>
                        <button class="btn btn-success" onclick="gameEngine.buyUpgrade('${up.id}')">购买部署</button>
                    `;
                } else {
                    const nextCost = conf.level * 2500;
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">自动收割小人 #${i} <small style="color:#e5a440;">[Lv.${conf.level}]</small></span>
                            <span>管辖区域：<b>${conf.assignedRows}</b></span>
                            <span class="mono-num">速度 +${(conf.level - 1) * 35}% · 升级费：${conf.level >= 5 ? '满级' : '¥' + nextCost.toLocaleString()}</span>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:5px;">
                            <button class="btn btn-primary btn-sm" onclick="gameEngine.openHarvesterConfigModal(${i})">指定行数</button>
                            <button class="btn btn-action btn-sm" ${conf.level >= 5 ? 'disabled' : ''} onclick="gameEngine.upgradeWorker('harvester_${i}')">升级速度</button>
                        </div>
                    `;
                }
                list.appendChild(div);
            }

            ['greenhouse', 'workshop_expand'].forEach(eid => {
                const u = this.state.upgrades.find(item => item.id === eid);
                if (u) {
                    const div = document.createElement('div');
                    div.className = 'upgrade-card';
                    div.innerHTML = `
                        <div class="card-details">
                            <span class="card-main-title">${u.name}</span>
                            <span class="mono-num">造价：<b>¥${u.cost.toLocaleString()}</b></span>
                        </div>
                        <button class="btn ${u.unlocked ? 'btn-secondary' : 'btn-success'}" ${u.unlocked ? 'disabled' : ''} onclick="gameEngine.buyUpgrade('${u.id}')">
                            ${u.unlocked ? '已建成' : '立即投资'}
                        </button>
                    `;
                    list.appendChild(div);
                }
            });

            this.state.upgrades.filter(u => u.workshopLevel).forEach(u => {
                const div = document.createElement('div');
                div.className = 'upgrade-card';
                const active = (this.state.workshop.level || 1) >= u.workshopLevel || u.unlocked;
                div.innerHTML = `
                    <div class="card-details">
                        <span class="card-main-title">🏭 ${u.name}</span>
                        <span class="mono-num">造价：<b>¥${u.cost.toLocaleString()}</b></span>
                    </div>
                    <button class="btn ${active ? 'btn-secondary' : 'btn-success'}" ${active ? 'disabled' : ''} onclick="gameEngine.buyUpgrade('${u.id}')">
                        ${active ? '已完成' : '升级工坊'}
                    </button>
                `;
                list.appendChild(div);
            });
        } else {
            const filtered = this.state.upgrades.filter(u => u.category === currentCategory);
            filtered.forEach(u => {
                const div = document.createElement('div');
                div.className = 'upgrade-card';
                div.innerHTML = `
                    <div class="card-details">
                        <span class="card-main-title">${u.name}</span>
                        <span class="mono-num">建设造价：<b>¥${u.cost.toLocaleString()}</b></span>
                    </div>
                    <button class="btn ${u.unlocked ? 'btn-secondary' : 'btn-success'}" ${u.unlocked ? 'disabled' : ''} onclick="gameEngine.buyUpgrade('${u.id}')">
                        ${u.unlocked ? '已建成' : '立即投资'}
                    </button>
                `;
                list.appendChild(div);
            });
        }
    }

    renderFinanceUI() {
        document.getElementById('fin-total-rev').innerText = `¥${Math.round(this.state.finance.totalRevenue).toLocaleString()}`;
        document.getElementById('fin-total-exp').innerText = `¥${Math.round(this.state.finance.totalExpense).toLocaleString()}`;
        const net = Math.round(this.state.finance.totalRevenue - this.state.finance.totalExpense);
        const netEl = document.getElementById('fin-net-profit');
        netEl.innerText = `${net >= 0 ? '+' : ''}¥${net.toLocaleString()}`;
        netEl.className = net >= 0 ? 'text-up' : 'text-down';
        document.getElementById('fin-yesterday-storage').innerText = `¥${this.state.finance.yesterdayStorageCost}`;
    }

    renderLogs() {
        const box = document.getElementById('game-logs');
        if (!box) return;
        box.innerHTML = this.state.logs
            .map(l => `<div class="log-entry"><span class="time">[${l.time}]</span> ${l.text}</div>`)
            .join('');
    }

    onAgentLiquidation(ev) {
        if (!ev) return;
        const prodName = this.getItemName(ev.prodId);
        const dir = ev.side === 'long' ? '多头' : '空头';
        const msg = `💥 对手爆仓强平：【${ev.name}】(${ev.type}) ${prodName}${dir} ${ev.qty}kg 在 ¥${Number(ev.price).toFixed(2)} 被强平（标记价¥${Number(ev.markPrice).toFixed(2)}），剩余现金 ¥${ev.remainingCash.toLocaleString()}。`;
        this.addLog(msg);
        if (this.state.news) {
            this.state.news.unshift({ title: `💥 ${ev.name} 期货爆仓`, text: `${prodName}${dir} ${ev.qty}kg @ ¥${Number(ev.price).toFixed(2)}`, time: `第${this.state.time.totalDaysPassed}天` });
            if (this.state.news.length > 200) this.state.news.pop();
        }
        if (ev.prodId === this.currentFutureProductId && document.getElementById('tab-futures')?.classList.contains('active')) {
            this.showToast(`💥 ${ev.name} ${prodName}${dir}被强平 @ ¥${Number(ev.price).toFixed(2)}！`, 'warn', 3200);
        }
    }

    onAgentDelivery(ev) {
        if (!ev) return;
        const prodName = this.getItemName(ev.prodId);
        const icon = ev.kind === 'DELIVERY_PHYSICAL' ? '📦' : '⚠️';
        this.addLog(`${icon} 对手期货交割：【${ev.name}】(${ev.type}) ${prodName} — ${ev.detail}`);
        if (this.state.news && ev.kind === 'DELIVERY_PHYSICAL') {
            this.state.news.unshift({ title: `📦 ${ev.name} 完成实物交割`, text: `${prodName} ${ev.qty}kg · ${ev.detail}`, time: `第${this.state.time.totalDaysPassed}天` });
            if (this.state.news.length > 200) this.state.news.pop();
        }
    }

    onAgentBankrupt(ev) {
        if (!ev) return;
        const msg = `☠️ 市场淘汰破产：【${ev.name}】(${ev.type}) 净资产仅剩 ¥${ev.equity}，已强制撤销全部挂单并破产退出市场！`;
        this.addLog(msg);
        if (this.state.news) {
            this.state.news.unshift({ title: `☠️ ${ev.name} 破产退出`, text: `净资产枯竭（¥${ev.equity}），已退出交易生态`, time: `第${this.state.time.totalDaysPassed}天` });
            if (this.state.news.length > 200) this.state.news.pop();
        }
        this.showToast(`☠️ 虚拟交易者【${ev.name}】已破产退出！`, 'error', 3600);
    }

    renderParticipantsModal(filter = this.currentEcoFilter || 'all') {
        this.currentEcoFilter = filter;
        if (!this.multiAgentMarket) return;
        const snap = this.multiAgentMarket.getMarketEcologySnapshot();

        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
        setTxt('eco-active-count', `${snap.activeCount}`);
        setTxt('eco-bankrupt-count', `${snap.bankruptCount}`);
        setTxt('eco-liq-count', `${snap.totalLiquidations}`);
        setTxt('eco-delivery-count', `${snap.totalDeliveries || 0}`);
        setTxt('eco-total-cash', `¥${snap.totalCash.toLocaleString()}`);

        document.querySelectorAll('[data-eco-filter]').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.ecoFilter === filter);
        });

        const feedEl = document.getElementById('participants-liq-feed');
        if (feedEl) {
            feedEl.innerHTML = snap.liquidationFeed.length
                ? snap.liquidationFeed.slice(0, 16).map(ev => {
                    const tStr = typeof formatClock === 'function' ? formatClock(ev.ts) : '';
                    if (ev.kind === 'BANKRUPT') {
                        return `<div class="eco-feed-item bankrupt"><span class="mono-num">[${tStr}]</span> ☠️ <b>${ev.name}</b> (${ev.type}) 破产退出（净值 ¥${ev.equity}）</div>`;
                    }
                    if (ev.kind === 'DELIVERY_PHYSICAL') {
                        return `<div class="eco-feed-item delivery"><span class="mono-num">[${tStr}]</span> 📦 <b>${ev.name}</b> ${this.getItemName(ev.prodId)} — ${ev.detail}</div>`;
                    }
                    if (ev.kind === 'DELIVERY_DEFAULT') {
                        return `<div class="eco-feed-item liq"><span class="mono-num">[${tStr}]</span> ⚠️ <b>${ev.name}</b> ${this.getItemName(ev.prodId)} — ${ev.detail}</div>`;
                    }
                    return `<div class="eco-feed-item liq"><span class="mono-num">[${tStr}]</span> 💥 <b>${ev.name}</b> ${this.getItemName(ev.prodId)}${ev.side === 'long' ? '多' : '空'} ${ev.qty}kg 爆仓强平 @ ¥${Number(ev.price).toFixed(2)}</div>`;
                }).join('')
                : '<div class="sub-hint" style="padding:6px;">暂无爆仓、破产或交割事件 — 推进天数即可看到到期实物交割，拉升/砸盘期货可引爆杠杆对手盘！</div>';
        }

        const listEl = document.getElementById('participants-list');
        if (!listEl) return;

        const q = (this.currentEcoSearch || '').trim().toLowerCase();
        const sortBy = this.currentEcoSort || 'equity';
        const filtered = snap.participants.filter(p => {
            if (filter === 'bankrupt' && p.status !== 'BANKRUPT') return false;
            else if (filter !== 'all' && filter !== 'bankrupt' && p.type !== filter) return false;
            if (q && !p.name.toLowerCase().includes(q) && !p.typeLabel.toLowerCase().includes(q)) return false;
            return true;
        });

        filtered.sort((a, b) => {
            if (a.status === 'BANKRUPT' && b.status !== 'BANKRUPT' && filter !== 'bankrupt') return 1;
            if (a.status !== 'BANKRUPT' && b.status === 'BANKRUPT' && filter !== 'bankrupt') return -1;
            if (sortBy === 'pnl') return b.pnl - a.pnl;
            if (sortBy === 'liq') return b.liquidationCount - a.liquidationCount || b.equity - a.equity;
            if (sortBy === 'delivery') return (b.deliveryCount + b.defaultCount) - (a.deliveryCount + a.defaultCount) || b.equity - a.equity;
            return b.equity - a.equity;
        });

        const pageSize = this.ecoPageSize || 24;
        const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
        this.currentEcoPage = Math.max(0, Math.min(this.currentEcoPage || 0, totalPages - 1));
        const pageRows = filtered.slice(this.currentEcoPage * pageSize, (this.currentEcoPage + 1) * pageSize);

        setTxt('eco-page-info', `第 ${this.currentEcoPage + 1} / ${totalPages} 页 (共 ${filtered.length} 位)`);
        const prevBtn = document.getElementById('eco-page-prev');
        const nextBtn = document.getElementById('eco-page-next');
        if (prevBtn) prevBtn.disabled = this.currentEcoPage <= 0;
        if (nextBtn) nextBtn.disabled = this.currentEcoPage >= totalPages - 1;

        if (!pageRows.length) {
            listEl.innerHTML = '<div class="sub-hint" style="grid-column:1/-1;padding:18px;text-align:center;">未匹配到符合条件的市场参与者</div>';
            return;
        }

        listEl.innerHTML = pageRows.map(p => {
            const mName = (MARKETS_CONFIG.find(m => m.id === p.homeMarket) || {}).shortName || p.homeMarket;
            const statusCls = p.status === 'BANKRUPT' ? 'eco-status-bankrupt' : (p.liquidationCount > 0 || p.defaultCount > 0 ? 'eco-status-warn' : 'eco-status-active');
            const statusTxt = p.status === 'BANKRUPT' ? '☠️ 已破产' : (p.liquidationCount > 0 ? `⚠️ 爆仓×${p.liquidationCount}` : (p.deliveryCount > 0 ? `📦 交割×${p.deliveryCount}` : '正常交易'));
            const invTxt = p.topInv.length
                ? p.topInv.map(i => `${this.getItemIcon(i.prodId)}${this.getItemName(i.prodId)}:${i.qty}`).join(' · ')
                : '无现货库存';
            const futTxt = p.futPositions.length
                ? p.futPositions.map(fp => {
                    const cls = fp.upnl >= 0 ? 'text-up' : 'text-down';
                    return `${this.getItemName(fp.prodId)}<b class="${fp.side === 'long' ? 'text-up' : 'text-down'}">[${fp.side === 'long' ? '多' : '空'}${fp.qty}kg]</b> D-${fp.daysLeft}天 · 强平¥${Number(fp.liqPrice).toFixed(2)} (<span class="${cls}">${fp.upnl >= 0 ? '+' : ''}¥${fp.upnl}</span>)`;
                }).join('<br>')
                : '无期货持仓';

            return `<div class="eco-participant-card ${p.status === 'BANKRUPT' ? 'is-bankrupt' : ''}">
                <div class="eco-card-top">
                    <div>
                        <b style="font-size:13px;">${p.name}</b>
                        <span class="role-tag">${p.typeLabel}${p.farmPlots > 0 ? `·${p.farmPlots}亩` : ''}</span>
                        <span class="role-tag">${mName}</span>
                    </div>
                    <span class="eco-status ${statusCls}">${statusTxt}</span>
                </div>
                <div class="eco-metrics mono-num">
                    <span>可用现金: <b>¥${p.cash.toLocaleString()}</b>${p.frozenCash > 0 ? ` <small>(冻¥${p.frozenCash})</small>` : ''}</span>
                    <span>总净资产: <b style="color:var(--gold)">¥${p.equity.toLocaleString()}</b></span>
                    <span>累计盈亏: <b class="${p.pnl >= 0 ? 'text-up' : 'text-down'}">${p.pnl >= 0 ? '+' : ''}¥${p.pnl.toLocaleString()} (${p.roiPct >= 0 ? '+' : ''}${p.roiPct}%)</b></span>
                    <span>交割/成交: <b>${p.deliveryCount || 0} / ${p.tradeCount}</b></span>
                </div>
                <div class="eco-detail-row">📦 <b>库存:</b> ${invTxt}</div>
                <div class="eco-detail-row">📉 <b>期货:</b> ${futTxt}</div>
                <div class="eco-detail-row" style="opacity:.72;">🕒 ${p.lastAction}</div>
            </div>`;
        }).join('');
    }

    renderNewsLogModal() {
        const box = document.getElementById('news-log-content');
        if (!box) return;
        const news = (this.state.news || [])
            .map(n => `<div class="news-entry"><div><b>${n.title}</b><span class="time">${n.time}</span></div><div>${n.text}</div></div>`)
            .join('');
        const logs = (this.state.logs || [])
            .map(l => `<div class="log-entry"><span class="time">[${l.time}]</span> ${l.text}</div>`)
            .join('');
        box.innerHTML = `<div class="news-section"><h4>📰 市场快讯与区域政策动态</h4>${news || '<div class="sub-hint">暂无新闻</div>'}</div><div class="news-section"><h4>📒 全部经营日志</h4>${logs || '<div class="sub-hint">暂无日志</div>'}</div>`;
    }

    // ==========================================
    // 14. 事件绑定
    // ==========================================
    bindEvents() {
        const switchMainTab = (btn) => {
            if (!btn || btn.disabled) return;
            const targetTab = btn.getAttribute('data-tab');
            const target = targetTab ? document.getElementById(targetTab) : null;
            if (!target) return;

            document.querySelectorAll('#bottom-nav .nav-item').forEach(b => b.classList.toggle('active', b === btn));
            document.querySelectorAll('.tab-pane').forEach(p => p.classList.toggle('active', p === target));

            try { window.soundEngine?.playClick(); } catch (_) {}

            requestAnimationFrame(() => {
                try {
                    if (targetTab === 'tab-farm') {
                        this.resizeCanvas();
                        this.renderCanvas();
                    } else if (targetTab === 'tab-market') {
                        this._lastChartDrawKey = '';
                        this.renderMarketUI();
                    } else if (targetTab === 'tab-futures') {
                        this._lastFutChartDrawKey = '';
                        this.renderFuturesUI();
                    } else if (targetTab === 'tab-orders') {
                        this.renderOrdersUI();
                    } else if (targetTab === 'tab-warehouse') {
                        this.renderWarehouseUI();
                    } else if (targetTab === 'tab-workshop') {
                        this.renderWorkshopUI();
                    } else if (targetTab === 'tab-expansion') {
                        this.renderExpansionUI();
                    } else if (targetTab === 'tab-finance') {
                        this.renderFinanceUI();
                    }
                } catch (err) {
                    console.error('[Tab Render Error]', targetTab, err);
                }
            });
        };

        const nav = document.getElementById('bottom-nav');
        if (nav) {
            const fireNav = (btn) => {
                const now = Date.now();
                if (btn.dataset.navHandledAt && now - Number(btn.dataset.navHandledAt) < 320) return;
                btn.dataset.navHandledAt = String(now);
                switchMainTab(btn);
            };
            nav.querySelectorAll('.nav-item').forEach(btn => {
                btn.addEventListener('click', () => fireNav(btn));
                btn.addEventListener('pointerup', e => {
                    if (e.pointerType === 'mouse' && e.button !== 0) return;
                    fireNav(btn);
                });
            });
        }

        // 时间倍速按钮
        document.getElementById('btn-speed-toggle')?.addEventListener('click', () => this.toggleTimeSpeed());

        // 农田全页快捷批处理按钮
        document.getElementById('btn-batch-plant')?.addEventListener('click', () => {
            this.isBatchPlantMode = true;
            this.openSeedModal(true);
        });
        document.getElementById('btn-batch-water')?.addEventListener('click', () => this.batchPageAction('water'));
        document.getElementById('btn-batch-fertilize')?.addEventListener('click', () => this.batchPageAction('fertilize'));
        document.getElementById('btn-batch-weed')?.addEventListener('click', () => this.batchPageAction('weed'));
        document.getElementById('btn-batch-pest')?.addEventListener('click', () => this.batchPageAction('pest'));
        document.getElementById('btn-batch-harvest')?.addEventListener('click', () => this.batchPageAction('harvest'));

        // 现货市场五分类切换
        document.querySelectorAll('.spot-category-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                this.currentSpotCategory = btn.dataset.category;
                this._lastChartDrawKey = '';
                this.renderMarketUI();
            });
        });

        // K线周期切换
        document.getElementById('spot-kline-intervals')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.kline-iv-btn');
            if (!btn) return;
            this.currentSpotKlineInterval = btn.dataset.iv || '1s';
            document.querySelectorAll('#spot-kline-intervals .kline-iv-btn').forEach(b => b.classList.toggle('active', b === btn));
            this._lastChartDrawKey = '';
            this.refreshMarketQuotesOnly();
        });
        document.getElementById('fut-kline-intervals')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.kline-iv-btn');
            if (!btn) return;
            this.currentFutKlineInterval = btn.dataset.iv || '1s';
            document.querySelectorAll('#fut-kline-intervals .kline-iv-btn').forEach(b => b.classList.toggle('active', b === btn));
            this._lastFutChartDrawKey = '';
            this.refreshMarketQuotesOnly();
        });

        // 现货快捷数量芯片
        document.getElementById('spot-quick-qty-bar')?.addEventListener('click', (e) => {
            const chip = e.target.closest('.qty-chip');
            if (!chip) return;
            window.soundEngine.playClick();
            const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
            const prodId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
            const marketCfg = MARKETS_CONFIG.find(m => m.id === marketId) || MARKETS_CONFIG[0];
            const curPrice = Math.max(0.1, this.state.markets?.[marketId]?.currentPrices?.[prodId] || 10);
            const unitW = this.getItemUnitWeight(prodId);
            const freeCapUnits = Math.floor(Math.max(0, this.state.warehouse.maxWeight - this.getWarehouseTotalWeight()) / unitW);
            const maxAfford = Math.floor(this.state.cash / (curPrice * (1 + (marketCfg.transportCostRate || 0)) * 1.03));
            const maxBuy = Math.max(1, Math.min(freeCapUnits, maxAfford));
            const maxSell = Math.max(0, this.getWarehouseItemCount(prodId));

            if (chip.dataset.qty) {
                const q = parseInt(chip.dataset.qty, 10);
                document.getElementById('trade-buy-amount').value = q;
                document.getElementById('trade-sell-amount').value = Math.min(q, maxSell || q);
                document.getElementById('limit-order-qty').value = q;
            } else if (chip.dataset.mode === 'half-buy') {
                const q = Math.max(1, Math.floor(maxBuy / 2));
                document.getElementById('trade-buy-amount').value = q;
                document.getElementById('limit-order-qty').value = q;
            } else if (chip.dataset.mode === 'max-buy') {
                document.getElementById('trade-buy-amount').value = maxBuy;
                document.getElementById('limit-order-qty').value = maxBuy;
            } else if (chip.dataset.mode === 'max-sell') {
                document.getElementById('trade-sell-amount').value = maxSell;
                document.getElementById('limit-order-qty').value = maxSell || 1;
            }
            this.updateSpotTradeEstimate();
        });

        document.getElementById('trade-buy-amount')?.addEventListener('input', () => this.updateSpotTradeEstimate());
        document.getElementById('trade-sell-amount')?.addEventListener('input', () => this.updateSpotTradeEstimate());

        // 现货订单类型切换 (市价 / 限价 / 条件)
        document.querySelectorAll('[data-spot-otype]').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                this.setSpotOrderType(btn.dataset.spotOtype);
            });
        });
        // 现货账本页签切换 (当前委托 / 条件单 / 成交明细)
        document.querySelectorAll('[data-spot-ledger]').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                this.currentSpotLedgerTab = btn.dataset.spotLedger;
                this._renderSpotLedger();
            });
        });
        document.getElementById('spot-tif-select')?.addEventListener('change', () => this.updateSpotTradeEstimate());
        document.getElementById('limit-order-price')?.addEventListener('input', () => this.updateSpotTradeEstimate());
        document.getElementById('limit-order-qty')?.addEventListener('input', () => this.updateSpotTradeEstimate());

        // 限价/条件买卖与全部撤单按钮
        document.getElementById('btn-limit-buy')?.addEventListener('click', () => this.placeSpotLimitOrder('buy'));
        document.getElementById('btn-limit-sell')?.addEventListener('click', () => this.placeSpotLimitOrder('sell'));
        document.getElementById('btn-stop-buy')?.addEventListener('click', () => this.placeSpotStopOrder('buy'));
        document.getElementById('btn-stop-sell')?.addEventListener('click', () => this.placeSpotStopOrder('sell'));
        document.getElementById('btn-cancel-all-orders')?.addEventListener('click', () => this.cancelAllPlayerLimitOrders());

        // 期货下单与快捷手数
        document.getElementById('future-margin-rate')?.addEventListener('change', () => {
            this._refreshFuturesOrderPreview(this.currentFutureProductId);
        });
        document.getElementById('future-order-qty')?.addEventListener('input', () => {
            this._refreshFuturesOrderPreview(this.currentFutureProductId);
        });
        document.getElementById('fut-quick-qty-bar')?.addEventListener('click', (e) => {
            const chip = e.target.closest('.qty-chip');
            if (!chip) return;
            window.soundEngine.playClick();
            const q = this.state.futures?.quotes?.[this.currentFutureProductId];
            if (!q) return;
            const rate = this.getSelectedMarginRate();
            const marginPerLot = Math.max(1, Math.ceil(q.price * (q.contractSize || 100) * rate));
            const maxLots = Math.max(1, Math.min(999, Math.floor(this.state.cash / marginPerLot)));
            const qtyEl = document.getElementById('future-order-qty');
            if (!qtyEl) return;

            if (chip.dataset.lots) {
                qtyEl.value = parseInt(chip.dataset.lots, 10);
            } else if (chip.dataset.futMode === 'half') {
                qtyEl.value = Math.max(1, Math.floor(maxLots / 2));
            } else if (chip.dataset.futMode === 'max') {
                qtyEl.value = maxLots;
            }
            this._refreshFuturesOrderPreview(this.currentFutureProductId);
        });

        // 期货订单类型切换 (市价 / 限价 / 条件)
        document.querySelectorAll('[data-fut-otype]').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                this.setFutOrderType(btn.dataset.futOtype);
            });
        });
        // 期货账本页签切换 (持仓 / 委托 / 条件单 / 成交明细)
        document.querySelectorAll('[data-fut-ledger]').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                this.currentFutLedgerTab = btn.dataset.futLedger;
                this._renderFuturesLedger();
            });
        });
        document.getElementById('fut-limit-price')?.addEventListener('input', () => this._refreshFuturesOrderPreview(this.currentFutureProductId));
        document.getElementById('fut-tif-select')?.addEventListener('change', () => this._refreshFuturesOrderPreview(this.currentFutureProductId));
        document.getElementById('fut-stop-source')?.addEventListener('change', () => this._refreshFuturesOrderPreview(this.currentFutureProductId));
        document.getElementById('btn-fut-cancel-all-orders')?.addEventListener('click', () => this.cancelAllPlayerFuturesOrders());

        document.getElementById('btn-fut-open-long')?.addEventListener('click', () => this.submitFuturesOrder('buy'));
        document.getElementById('btn-fut-open-short')?.addEventListener('click', () => this.submitFuturesOrder('sell'));

        // 期货持仓筛选与一键全平
        document.getElementById('btn-fut-filter-all')?.addEventListener('click', (e) => {
            this.futuresPosFilter = 'all';
            document.getElementById('btn-fut-filter-all')?.classList.add('active');
            document.getElementById('btn-fut-filter-cur')?.classList.remove('active');
            this._renderFuturesPositionsList();
        });
        document.getElementById('btn-fut-filter-cur')?.addEventListener('click', (e) => {
            this.futuresPosFilter = 'cur';
            document.getElementById('btn-fut-filter-cur')?.classList.add('active');
            document.getElementById('btn-fut-filter-all')?.classList.remove('active');
            this._renderFuturesPositionsList();
        });
        document.getElementById('btn-fut-close-all')?.addEventListener('click', () => this.closeAllFuturesPositions());

        // 顶部日报与交割弹窗
        document.getElementById('btn-floating-news')?.addEventListener('click', () => {
            window.soundEngine.playClick();
            this.renderNewsLogModal();
            document.getElementById('modal-news-log').classList.remove('hidden');
        });
        document.getElementById('btn-close-news-log')?.addEventListener('click', () => {
            document.getElementById('modal-news-log').classList.add('hidden');
        });

        const openEcoModal = () => {
            window.soundEngine.playClick();
            this.renderParticipantsModal(this.currentEcoFilter || 'all');
            document.getElementById('modal-participants')?.classList.remove('hidden');
        };
        document.getElementById('btn-floating-participants')?.addEventListener('click', openEcoModal);
        document.getElementById('btn-spot-ecology')?.addEventListener('click', openEcoModal);
        document.getElementById('btn-fut-ecology')?.addEventListener('click', openEcoModal);
        document.getElementById('btn-close-participants-modal')?.addEventListener('click', () => {
            document.getElementById('modal-participants')?.classList.add('hidden');
        });
        document.querySelectorAll('[data-eco-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                this.currentEcoPage = 0;
                this.renderParticipantsModal(btn.dataset.ecoFilter);
            });
        });
        document.getElementById('eco-search-input')?.addEventListener('input', (e) => {
            this.currentEcoSearch = e.target.value || '';
            this.currentEcoPage = 0;
            this.renderParticipantsModal();
        });
        document.getElementById('eco-sort-select')?.addEventListener('change', (e) => {
            this.currentEcoSort = e.target.value || 'equity';
            this.currentEcoPage = 0;
            this.renderParticipantsModal();
        });
        document.getElementById('eco-page-prev')?.addEventListener('click', () => {
            this.currentEcoPage = Math.max(0, (this.currentEcoPage || 0) - 1);
            this.renderParticipantsModal();
        });
        document.getElementById('eco-page-next')?.addEventListener('click', () => {
            this.currentEcoPage = (this.currentEcoPage || 0) + 1;
            this.renderParticipantsModal();
        });

        document.getElementById('spot-depth-select')?.addEventListener('change', (e) => {
            this.spotOrderBookLevels = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 50));
            const marketId = document.getElementById('market-select')?.value || MARKETS_CONFIG[0].id;
            const prodId = document.getElementById('crop-market-select')?.value || Object.keys(CROPS_CONFIG)[0];
            this._renderSpotOrderBook(marketId, prodId);
        });
        document.getElementById('fut-depth-select')?.addEventListener('change', (e) => {
            this.futOrderBookLevels = Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 50));
            this._renderFutOrderBook(this.currentFutureProductId);
        });

        document.getElementById('btn-audio-toggle')?.addEventListener('click', () => {
            const isPlaying = window.soundEngine.toggleMute();
            document.getElementById('btn-audio-toggle').innerText = isPlaying ? '🔊' : '🔇';
            this.showToast(isPlaying ? '背景音乐与音效已开启' : '音频已静音', 'info', 1400);
        });

        document.querySelectorAll('.sub-nav-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                window.soundEngine.playClick();
                document.querySelectorAll('.sub-nav-btn').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                this.currentExpansionSubTab = btn.getAttribute('data-sub');
                this.renderExpansionUI();
            });
        });

        document.getElementById('btn-floating-contracts')?.addEventListener('click', () => {
            window.soundEngine.playClick();
            this.renderPendingContractsModal();
            document.getElementById('modal-pending-contracts').classList.remove('hidden');
        });
        document.getElementById('btn-close-pending-modal')?.addEventListener('click', () => {
            document.getElementById('modal-pending-contracts').classList.add('hidden');
        });

        document.getElementById('btn-close-planter-modal')?.addEventListener('click', () => {
            document.getElementById('modal-planter-config').classList.add('hidden');
        });
        document.getElementById('btn-save-planter-config')?.addEventListener('click', () => {
            this.savePlanterConfig();
        });

        document.getElementById('btn-close-harvester-modal')?.addEventListener('click', () => {
            document.getElementById('modal-harvester-config').classList.add('hidden');
        });
        document.getElementById('btn-save-harvester-config')?.addEventListener('click', () => {
            this.saveHarvesterConfig();
        });

        // 内置确认框按钮
        const closeConfirm = () => {
            document.getElementById('modal-confirm-dialog')?.classList.add('hidden');
            this._confirmCallback = null;
        };
        document.getElementById('btn-close-confirm-modal')?.addEventListener('click', closeConfirm);
        document.getElementById('btn-confirm-cancel')?.addEventListener('click', closeConfirm);
        document.getElementById('btn-confirm-ok')?.addEventListener('click', () => {
            const cb = this._confirmCallback;
            closeConfirm();
            if (typeof cb === 'function') cb();
        });

        document.getElementById('btn-next-day')?.addEventListener('click', () => {
            window.soundEngine.playClick();
            this.progressNewDay();
            this.showToast(`已跨入第 ${this.state.time.totalDaysPassed} 天 (${this.state.weather.icon}${this.state.weather.name})`, 'info', 1600);
        });

        document.getElementById('btn-close-plot-card')?.addEventListener('click', () => {
            document.getElementById('plot-action-card').classList.add('hidden');
            this.selectedPlotIndex = -1;
            this.renderCanvas();
        });

        document.getElementById('btn-action-plant')?.addEventListener('click', () => {
            this.isBatchPlantMode = false;
            this.openSeedModal(false);
        });
        document.getElementById('btn-action-water')?.addEventListener('click', () => {
            if (this.selectedPlotIndex !== -1) this.waterPlot(this.selectedPlotIndex);
        });
        document.getElementById('btn-action-fertilize')?.addEventListener('click', () => {
            if (this.selectedPlotIndex !== -1) this.fertilizePlot(this.selectedPlotIndex);
        });
        document.getElementById('btn-action-weed')?.addEventListener('click', () => {
            if (this.selectedPlotIndex !== -1) this.weedPlot(this.selectedPlotIndex);
        });
        document.getElementById('btn-action-pest')?.addEventListener('click', () => {
            if (this.selectedPlotIndex !== -1) this.pestControlPlot(this.selectedPlotIndex);
        });
        document.getElementById('btn-action-harvest')?.addEventListener('click', () => {
            if (this.selectedPlotIndex !== -1) this.harvestPlot(this.selectedPlotIndex);
        });

        document.getElementById('btn-close-seed-modal')?.addEventListener('click', () => {
            document.getElementById('modal-seed-selection').classList.add('hidden');
        });

        const farmPrev = document.getElementById('farm-page-prev');
        const farmNext = document.getElementById('farm-page-next');
        if (farmPrev) {
            farmPrev.addEventListener('click', () => {
                this.farmPage = Math.max(0, this.farmPage - 1);
                this.resizeCanvas();
                this.renderCanvas();
            });
        }
        if (farmNext) {
            farmNext.addEventListener('click', () => {
                const pages = Math.max(1, Math.ceil(this.state.plots.length / (this.farmPageSize || 48)));
                this.farmPage = Math.min(pages - 1, this.farmPage + 1);
                this.resizeCanvas();
                this.renderCanvas();
            });
        }

        // 现货买卖按钮
        document.getElementById('btn-trade-sell')?.addEventListener('click', () => {
            const marketId = document.getElementById('market-select').value;
            const cropId = document.getElementById('crop-market-select').value;
            const amount = parseInt(document.getElementById('trade-sell-amount').value, 10);
            if (isNaN(amount) || amount <= 0) {
                window.soundEngine.playError();
                this.showToast('请输入有效的市价卖出数量！', 'error');
                return;
            }
            this.sellSpotGoods(marketId, cropId, amount);
            document.getElementById('trade-sell-amount').value = '';
            this.updateSpotTradeEstimate();
        });

        document.getElementById('btn-trade-buy')?.addEventListener('click', () => {
            const marketId = document.getElementById('market-select').value;
            const cropId = document.getElementById('crop-market-select').value;
            const amount = parseInt(document.getElementById('trade-buy-amount').value, 10);
            if (isNaN(amount) || amount <= 0) {
                window.soundEngine.playError();
                this.showToast('请输入有效的市价买入数量！', 'error');
                return;
            }
            this.buySpotGoods(marketId, cropId, amount);
            document.getElementById('trade-buy-amount').value = '';
            this.updateSpotTradeEstimate();
        });

        // 物理存档操作
        document.getElementById('btn-save-manual')?.addEventListener('click', () => {
            this.saveGame();
            window.soundEngine.playCoin();
            this.showToast('经营进度已保存至本地存档！', 'success');
        });
        document.getElementById('btn-reload-save')?.addEventListener('click', () => {
            this.loadGame();
            this.rebuildWorkers();
            this.updateUI();
            window.soundEngine.playClick();
            this.showToast('已从本地存档重新载入经营数据！', 'success');
        });
        document.getElementById('btn-export-save')?.addEventListener('click', () => {
            this.exportSaveJson();
        });
        document.getElementById('btn-import-save')?.addEventListener('click', () => {
            const fileInput = document.getElementById('import-save-file');
            if (fileInput) {
                fileInput.value = '';
                fileInput.click();
            }
        });
        document.getElementById('import-save-file')?.addEventListener('change', (e) => {
            const file = e.target.files && e.target.files[0];
            if (file) this.importSaveJson(file);
        });
        document.getElementById('btn-clear-save')?.addEventListener('click', () => {
            this.clearSave();
        });

        // 弹窗点击遮罩空白处关闭
        document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
            backdrop.addEventListener('click', (e) => {
                if (e.target !== backdrop) return;
                if (backdrop.id === 'modal-confirm-dialog') {
                    this._confirmCallback = null;
                }
                backdrop.classList.add('hidden');
            });
        });

        // 键盘 Escape 快捷关闭弹窗与地块操作卡
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            const openModals = [...document.querySelectorAll('.modal-backdrop:not(.hidden)')];
            if (openModals.length) {
                const topModal = openModals[openModals.length - 1];
                if (topModal.id === 'modal-confirm-dialog') this._confirmCallback = null;
                topModal.classList.add('hidden');
                return;
            }
            const plotCard = document.getElementById('plot-action-card');
            if (plotCard && !plotCard.classList.contains('hidden')) {
                plotCard.classList.add('hidden');
                this.selectedPlotIndex = -1;
                this.renderCanvas();
            }
        });

        // 页面关闭/切后台自动存档（替代原原生返回键保存）
        window.addEventListener('beforeunload', () => this.saveGame());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.saveGame();
        });

        // 窗口尺寸变化自适应重绘 Canvas 与 K 线图
        let resizeTimer = null;
        window.addEventListener('resize', () => {
            if (resizeTimer) clearTimeout(resizeTimer);
            resizeTimer = setTimeout(() => {
                this._lastChartDrawKey = '';
                this._lastFutChartDrawKey = '';
                if (document.getElementById('tab-farm')?.classList.contains('active')) {
                    this.resizeCanvas();
                    this.renderCanvas();
                } else if (document.getElementById('tab-market')?.classList.contains('active')) {
                    this.refreshMarketQuotesOnly();
                } else if (document.getElementById('tab-futures')?.classList.contains('active')) {
                    this.refreshMarketQuotesOnly();
                }
            }, 120);
        });

        // 管理员控制台
        document.getElementById('btn-unlock-admin')?.addEventListener('click', () => {
            const pwd = document.getElementById('admin-password-input').value.trim();
            if (pwd === '715202') {
                this.isAdminUnlocked = true;
                window.soundEngine.playHarvest();
                document.getElementById('admin-lock-box').classList.add('hidden');
                document.getElementById('admin-features-box').classList.remove('hidden');
                const badge = document.getElementById('admin-status-badge');
                badge.innerText = '已授权';
                badge.className = 'badge badge-unlocked';
                document.getElementById('admin-password-input').value = '';
                this.addLog('管理员控制台：权限已通过密码验证解锁。');
                this.showToast('管理员特权已激活！', 'success');
            } else {
                window.soundEngine.playError();
                this.showToast('密码错误！默认调试密码为 715202', 'error');
            }
        });

        document.getElementById('btn-lock-admin')?.addEventListener('click', () => {
            this.isAdminUnlocked = false;
            window.soundEngine.playClick();
            document.getElementById('admin-lock-box').classList.remove('hidden');
            document.getElementById('admin-features-box').classList.add('hidden');
            const badge = document.getElementById('admin-status-badge');
            badge.innerText = '未授权';
            badge.className = 'badge badge-locked';
            this.addLog('管理员控制台：已退出特权模式。');
        });

        document.getElementById('btn-debug-cash')?.addEventListener('click', () => {
            if (!this.isAdminUnlocked) return;
            this.state.cash += 100000;
            window.soundEngine.playCoin();
            this.updateTopBarUI();
            this.addLog('【特权调试】战略注资 ¥100,000 到账。');
            this.showToast('已注资 +¥100,000！', 'success');
        });

        document.getElementById('btn-debug-items')?.addEventListener('click', () => {
            if (!this.isAdminUnlocked) return;
            SUPPLIES_CONFIG.tools.forEach(t => this.addWarehouseItem(t.id, 50, 80, '标准', true));
            SUPPLIES_CONFIG.seeds.forEach(s => this.addWarehouseItem(s.id, 50, 80, '标准', true));
            window.soundEngine.playCoin();
            this.updateUI();
            this.addLog('【特权调试】已向仓库注满全部农资道具与良种各 50 份。');
            this.showToast('已增加全品类农资与良种各 50 件！', 'success');
        });

        document.getElementById('btn-debug-mature')?.addEventListener('click', () => {
            if (!this.isAdminUnlocked) return;
            let count = 0;
            this.state.plots.forEach(p => {
                if (p.unlocked && p.crop) {
                    p.crop.growth = 100;
                    p.crop.stage = 'mature';
                    count++;
                }
            });
            window.soundEngine.playHarvest();
            this.renderCanvas();
            this.renderPlotActionCard();
            this.addLog(`【特权调试】全田 ${count} 块作物已瞬间催熟至100%成熟期。`);
            this.showToast(`已催熟全田 ${count} 块耕地作物！`, 'success');
        });

        document.getElementById('btn-debug-spoil')?.addEventListener('click', () => {
            if (!this.isAdminUnlocked) return;
            this.state.plots.forEach(p => {
                if (p.unlocked) {
                    p.soilWater = 5;
                    p.weeds = 85;
                    p.pests = 80;
                }
            });
            window.soundEngine.playError();
            this.renderCanvas();
            this.renderPlotActionCard();
            this.addLog('【特权调试】已制造全田严重干旱、荒草与病虫害。');
            this.showToast('已触发全田极端旱情与虫害！', 'warn');
        });
    }

    openSeedModal(isBatch = false) {
        this.isBatchPlantMode = isBatch;
        const modal = document.getElementById('modal-seed-selection');
        const container = document.getElementById('seed-list-container');
        const titleEl = document.getElementById('seed-modal-title');
        if (!modal || !container) return;
        container.innerHTML = '';
        if (titleEl) {
            titleEl.innerText = isBatch ? '🌱 选择全页批量播种良种' : '🌱 选择单块耕地播种良种';
        }
        modal.classList.remove('hidden');

        const curSeason = SEASONS[this.state.time.seasonIndex];
        for (let k in CROPS_CONFIG) {
            const crop = CROPS_CONFIG[k];
            const seedId = `seed_${crop.id}`;
            const seedStock = this.getWarehouseItemCount(seedId);
            const isSuit = crop.suitableSeasons.includes(curSeason);

            const div = document.createElement('div');
            div.className = 'seed-item-card';
            div.innerHTML = `
                <div>
                    <div class="title">
                        ${crop.icon} ${crop.name}
                        <small style="color:${seedStock > 0 ? '#4ec985' : '#f06568'};">(${seedStock > 0 ? '库存:' + seedStock : '无良种'})</small>
                        ${isSuit ? '<span class="badge badge-unlocked" style="font-size:9px;min-height:18px;padding:1px 6px;">当季适宜</span>' : ''}
                    </div>
                    <div class="details">适宜季节：${crop.suitableSeasons.join('/')} · 周期约 ${Math.ceil(100 / crop.baseGrowthRate)} 天 · 基准价 ¥${crop.basePrice}/kg</div>
                </div>
                <button class="btn btn-primary btn-sm" ${seedStock > 0 ? '' : 'disabled'} onclick="gameEngine.confirmPlant('${crop.id}')">${isBatch ? '全页播此种' : '选此播种'}</button>
            `;
            container.appendChild(div);
        }
    }

    confirmPlant(cropId) {
        if (this.isBatchPlantMode) {
            const ok = this.batchPlantPageWithCrop(cropId);
            if (ok) {
                document.getElementById('modal-seed-selection').classList.add('hidden');
            }
            return;
        }
        if (this.selectedPlotIndex !== -1) {
            const ok = this.plantCrop(this.selectedPlotIndex, cropId);
            if (ok) {
                document.getElementById('modal-seed-selection').classList.add('hidden');
                this.renderPlotActionCard();
                this.renderCanvas();
            }
        }
    }
}

// 15. 撮合引擎已独立重构至 js/matching-engine.js (CLOBOrderBook + MultiAgentMarket)

window.gameEngine = new GameEngine();
window.addEventListener('DOMContentLoaded', () => {
    window.gameEngine.init();
});
