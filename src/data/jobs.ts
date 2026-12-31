import { getFacilityForNode } from './facilities';
import {
  DEFAULT_TRUCK_AVG_KMH,
  estimateTravelTimeSec,
  SCALED_UNITS_PER_KM,
  UNITS_PER_KM,
} from './geoScale';
import { MAP_NODES, NODE_MAP } from './manikganjMap';
import { findWeightedShortestPath } from './pathfinder';
import {
  CargoCategory,
  DistanceScaleMode,
  JobDifficulty,
  JobTier,
  MissionDef,
  TimeOfDay,
  VehicleConfig,
} from '../types/game';

/**
 * Data-Driven Infinite Job & Contract Template Library for ManikganjSimulator.
 * Uses verified Manikganj upazilas & 8 No. Dhamsar Union villages (incl. Boro Hatkora)
 * and real A* pathfinding distances to generate unlimited non-repetitive freight jobs.
 */

export interface CargoJobTemplate {
  id: string;
  category: CargoCategory;
  cargoEn: string;
  cargoBn: string;
  titlePrefixEn: string;
  titlePrefixBn: string;
  minTon: number;
  maxTon: number;
  ratePerKmPerTon: number;
  basePayBdt: number;
  difficulty: JobDifficulty;
  requiredTruckType?: VehicleConfig['type'];
  recommendedTime?: TimeOfDay;
  preferredFromTypes?: Array<'upazila' | 'village' | 'landmark' | 'highway_junction'>;
  preferredToTypes?: Array<'upazila' | 'village' | 'landmark' | 'highway_junction'>;
}

export const CARGO_TEMPLATES: CargoJobTemplate[] = [
  {
    id: 'rice_sacks',
    category: 'agriculture',
    cargoEn: 'Miniket Rice Sacks',
    cargoBn: 'মিনিকেট চালের বস্তা',
    titlePrefixEn: 'Rice Mill Haul',
    titlePrefixBn: 'চালকল পরিবহন',
    minTon: 4,
    maxTon: 9,
    ratePerKmPerTon: 480,
    basePayBdt: 3800,
    difficulty: 'easy',
  },
  {
    id: 'paddy_harvest',
    category: 'agriculture',
    cargoEn: 'Fresh Golden Paddy',
    cargoBn: 'তাজা সোনালি ধান',
    titlePrefixEn: 'Harvest Dispatch',
    titlePrefixBn: 'ধান সংগ্রহ',
    minTon: 3.5,
    maxTon: 7.5,
    ratePerKmPerTon: 460,
    basePayBdt: 3200,
    difficulty: 'easy',
  },
  {
    id: 'vegetables_bazar',
    category: 'market',
    cargoEn: 'Fresh Green Vegetables',
    cargoBn: 'তাজা শাকসবজি',
    titlePrefixEn: 'Bazaar Morning Supply',
    titlePrefixBn: 'বাজারের সবজি সরবরাহ',
    minTon: 2.5,
    maxTon: 5.5,
    ratePerKmPerTon: 560,
    basePayBdt: 3600,
    difficulty: 'express',
    recommendedTime: 'day',
  },
  {
    id: 'seasonal_fruit',
    category: 'market',
    cargoEn: 'Mango & Jackfruit Crates',
    cargoBn: 'আম ও কাঁঠালের ঝুড়ি',
    titlePrefixEn: 'Orchard Delivery',
    titlePrefixBn: 'ফলমূল পরিবহন',
    minTon: 2,
    maxTon: 5,
    ratePerKmPerTon: 540,
    basePayBdt: 3500,
    difficulty: 'easy',
  },
  {
    id: 'fish_cold',
    category: 'cold_chain',
    cargoEn: 'Iced Hilsa & River Fish',
    cargoBn: 'বরফায়িত ইলিশ ও নদীর মাছ',
    titlePrefixEn: 'Cold Chain Express',
    titlePrefixBn: 'কোল্ড-চেইন মাছ পরিবহন',
    minTon: 2,
    maxTon: 4.5,
    ratePerKmPerTon: 760,
    basePayBdt: 5200,
    difficulty: 'express',
    requiredTruckType: 'covered_truck',
    recommendedTime: 'sunset',
  },
  {
    id: 'dairy_sweets',
    category: 'cold_chain',
    cargoEn: 'Milk Cans & Sweet Crates',
    cargoBn: 'দুধের ক্যান ও মিষ্টির কার্টন',
    titlePrefixEn: 'Dairy Run',
    titlePrefixBn: 'দুগ্ধজাত পণ্য সরবরাহ',
    minTon: 1.8,
    maxTon: 4,
    ratePerKmPerTon: 680,
    basePayBdt: 4200,
    difficulty: 'medium',
    requiredTruckType: 'covered_truck',
  },
  {
    id: 'bricks',
    category: 'construction',
    cargoEn: 'Kiln-Fired Red Bricks',
    cargoBn: 'ভাটার লাল ইট',
    titlePrefixEn: 'Brick Kiln Freight',
    titlePrefixBn: 'ইট ভাটার চালান',
    minTon: 6,
    maxTon: 12,
    ratePerKmPerTon: 510,
    basePayBdt: 4400,
    difficulty: 'hard',
    requiredTruckType: 'open_bed',
  },
  {
    id: 'cement_bags',
    category: 'construction',
    cargoEn: 'Portland Cement Bags',
    cargoBn: 'সিমেন্টের বস্তা',
    titlePrefixEn: 'Site Cement Load',
    titlePrefixBn: 'সিমেন্ট পরিবহন',
    minTon: 5,
    maxTon: 11,
    ratePerKmPerTon: 530,
    basePayBdt: 4800,
    difficulty: 'medium',
  },
  {
    id: 'river_sand',
    category: 'construction',
    cargoEn: 'Kaliganga River Sand',
    cargoBn: 'কালিগঙ্গা নদীর বালু',
    titlePrefixEn: 'Sand Tipper Run',
    titlePrefixBn: 'বালু পরিবহন',
    minTon: 6.5,
    maxTon: 13,
    ratePerKmPerTon: 440,
    basePayBdt: 4000,
    difficulty: 'hard',
    requiredTruckType: 'open_bed',
  },
  {
    id: 'steel_rebar',
    category: 'construction',
    cargoEn: 'Construction Steel Rods',
    cargoBn: 'নির্মাণ কাজের রড',
    titlePrefixEn: 'Rebar Heavy Haul',
    titlePrefixBn: 'ভারী রড পরিবহন',
    minTon: 7,
    maxTon: 13.5,
    ratePerKmPerTon: 590,
    basePayBdt: 6200,
    difficulty: 'hard',
    requiredTruckType: 'heavy_cargo',
  },
  {
    id: 'timber_logs',
    category: 'timber',
    cargoEn: 'Sawmill Timber & Bamboo',
    cargoBn: 'স’মিলের কাঠ ও বাঁশ',
    titlePrefixEn: 'Timber Haulage',
    titlePrefixBn: 'কাঠ ও বাঁশ পরিবহন',
    minTon: 4.5,
    maxTon: 9.5,
    ratePerKmPerTon: 500,
    basePayBdt: 4100,
    difficulty: 'medium',
    requiredTruckType: 'open_bed',
  },
  {
    id: 'furniture',
    category: 'household',
    cargoEn: 'Wooden Furniture Sets',
    cargoBn: 'কাঠের আসবাবপত্র',
    titlePrefixEn: 'Furniture Transport',
    titlePrefixBn: 'আসবাবপত্র পরিবহন',
    minTon: 2.5,
    maxTon: 5.5,
    ratePerKmPerTon: 590,
    basePayBdt: 4300,
    difficulty: 'medium',
    requiredTruckType: 'covered_truck',
  },
  {
    id: 'shop_supplies',
    category: 'market',
    cargoEn: 'Grocery & Tea Shop Goods',
    cargoBn: 'মুদি ও চায়ের দোকানের মালামাল',
    titlePrefixEn: 'Shop Restock',
    titlePrefixBn: 'দোকান সরবরাহ',
    minTon: 2.5,
    maxTon: 6,
    ratePerKmPerTon: 510,
    basePayBdt: 3600,
    difficulty: 'easy',
  },
  {
    id: 'textile_bales',
    category: 'textile',
    cargoEn: 'Handloom Cotton & Textiles',
    cargoBn: 'তাঁত ও কাপড়ের বেল',
    titlePrefixEn: 'Textile Freight',
    titlePrefixBn: 'বস্ত্র পরিবহন',
    minTon: 3,
    maxTon: 7,
    ratePerKmPerTon: 620,
    basePayBdt: 4900,
    difficulty: 'medium',
    requiredTruckType: 'covered_truck',
  },
  {
    id: 'household_move',
    category: 'household',
    cargoEn: 'Household Shifting Cargo',
    cargoBn: 'বাসা বদলের মালামাল',
    titlePrefixEn: 'Family Move Contract',
    titlePrefixBn: 'বাসা বদল কন্ট্রাক্ট',
    minTon: 2,
    maxTon: 4.5,
    ratePerKmPerTon: 570,
    basePayBdt: 3900,
    difficulty: 'easy',
    requiredTruckType: 'covered_truck',
  },
  {
    id: 'livestock_feed',
    category: 'agriculture',
    cargoEn: 'Poultry & Cattle Feed',
    cargoBn: 'পোল্ট্রি ও গবাদি পশুর খাদ্য',
    titlePrefixEn: 'Farm Feed Supply',
    titlePrefixBn: 'খামার খাদ্য সরবরাহ',
    minTon: 4,
    maxTon: 8.5,
    ratePerKmPerTon: 490,
    basePayBdt: 3900,
    difficulty: 'easy',
  },
  {
    id: 'fertilizer',
    category: 'agriculture',
    cargoEn: 'Urea & Agricultural Fertilizer',
    cargoBn: 'ইউরিয়া ও কৃষি সার',
    titlePrefixEn: 'Agro Input Dispatch',
    titlePrefixBn: 'কৃষি সার চালান',
    minTon: 4.5,
    maxTon: 9,
    ratePerKmPerTon: 510,
    basePayBdt: 4200,
    difficulty: 'medium',
  },
  {
    id: 'courier_parcels',
    category: 'courier',
    cargoEn: 'Express Courier Parcels',
    cargoBn: 'এক্সপ্রেস কুরিয়ার পার্সেল',
    titlePrefixEn: 'Priority Parcel Run',
    titlePrefixBn: 'জরুরি পার্সেল পরিবহন',
    minTon: 1.5,
    maxTon: 3.5,
    ratePerKmPerTon: 780,
    basePayBdt: 4600,
    difficulty: 'express',
    requiredTruckType: 'covered_truck',
  },
  {
    id: 'fuel_drums',
    category: 'fuel',
    cargoEn: 'Diesel & Lubricant Drums',
    cargoBn: 'ডিজেল ও লুব্রিক্যান্ট ড্রাম',
    titlePrefixEn: 'Fuel Depot Supply',
    titlePrefixBn: 'জ্বালানি ডিপো সরবরাহ',
    minTon: 5,
    maxTon: 10,
    ratePerKmPerTon: 650,
    basePayBdt: 5800,
    difficulty: 'hard',
    recommendedTime: 'sunset',
  },
  {
    id: 'medical_supply',
    category: 'medical',
    cargoEn: 'Hospital Medical Supplies',
    cargoBn: 'হাসপাতালের জরুরি ওষুধ ও সরঞ্জাম',
    titlePrefixEn: 'Urgent Medical Run',
    titlePrefixBn: 'জরুরি মেডিকেল সরবরাহ',
    minTon: 1.5,
    maxTon: 3.5,
    ratePerKmPerTon: 820,
    basePayBdt: 6400,
    difficulty: 'express',
    requiredTruckType: 'covered_truck',
    recommendedTime: 'night',
  },
  {
    id: 'backhaul_crates',
    category: 'backhaul',
    cargoEn: 'Return Empty Crates & Pallets',
    cargoBn: 'ফিরতি খালি ঝুড়ি ও প্যালেট',
    titlePrefixEn: 'Backhaul Contract',
    titlePrefixBn: 'ফিরতি ভাড়া (ব্যাকহল)',
    minTon: 1.5,
    maxTon: 3.2,
    ratePerKmPerTon: 430,
    basePayBdt: 2800,
    difficulty: 'easy',
  },
  {
    id: 'agro_machinery',
    category: 'machinery',
    cargoEn: 'Power Tiller & Water Pump',
    cargoBn: 'পাওয়ার টিলার ও সেচ পাম্প',
    titlePrefixEn: 'Heavy Machinery Delivery',
    titlePrefixBn: 'কৃষি যন্ত্রপাতি পরিবহন',
    minTon: 6,
    maxTon: 12,
    ratePerKmPerTon: 660,
    basePayBdt: 6900,
    difficulty: 'hard',
    requiredTruckType: 'heavy_cargo',
  },
];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function classifyJobTier(roadKm: number, fromUpazilaId?: string, toUpazilaId?: string): JobTier {
  if (fromUpazilaId && toUpazilaId && fromUpazilaId === toUpazilaId && roadKm <= 14) {
    return 'local';
  }
  if (roadKm <= 13) return 'local';
  if (roadKm <= 26) return 'regional';
  return 'long_haul';
}

/**
 * Generates a fresh, deduplicated board of procedural freight jobs connected
 * across ALL 7 Manikganj upazilas, ALL 65 unions, and 8 No. Dhamsar Union villages.
 * Uses weighted Dijkstra road distances (never Euclidean straight-line km),
 * guarantees a healthy mix of LOCAL, REGIONAL, and LONG-HAUL tiers from the player's
 * origin union, and records dynamic Bengali/English upazila route labels.
 */
export function generateJobBoard(
  nearNodeId: string,
  recentKeys: string[] = [],
  seed = 1,
  count = 16,
  distanceScale: DistanceScaleMode = 'playable'
): MissionDef[] {
  const rng = mulberry32(seed * 2654435761 + 1013904223);
  const recentSet = new Set(recentKeys);
  const jobs: MissionDef[] = [];
  const usedPairs = new Set<string>();

  const originId = NODE_MAP[nearNodeId] && NODE_MAP[nearNodeId].type !== 'bridge'
    ? nearNodeId
    : 'manikganj_sadar';
  const originNode = NODE_MAP[originId];

  const playableNodes = MAP_NODES.filter((n) => n.type !== 'bridge' && n.id !== originId);

  // Target balanced mix of tiers across the board
  const tierTargets: JobTier[] = [
    'local',
    'local',
    'local',
    'regional',
    'regional',
    'regional',
    'long_haul',
    'long_haul',
    'long_haul',
  ];

  // Precompute road distance candidates from origin for instant accurate tier matching
  const candidatesFromOrigin = playableNodes
    .map((dest) => {
      const route = findWeightedShortestPath(originId, dest.id);
      if (!route.reachable || route.totalDistanceKm < 2.2) return null;
      return {
        node: dest,
        route,
        tier: classifyJobTier(route.totalDistanceKm, originNode?.upazilaId, dest.upazilaId),
      };
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  const byTier: Record<JobTier, typeof candidatesFromOrigin> = {
    local: candidatesFromOrigin.filter((c) => c.tier === 'local'),
    regional: candidatesFromOrigin.filter((c) => c.tier === 'regional'),
    long_haul: candidatesFromOrigin.filter((c) => c.tier === 'long_haul'),
  };

  const makeJob = (
    fromId: string,
    toId: string,
    tpl: CargoJobTemplate,
    route: ReturnType<typeof findWeightedShortestPath>,
    tier: JobTier
  ): MissionDef => {
    const toNode = NODE_MAP[toId];
    const pickupFac = getFacilityForNode(fromId);
    const deliveryFac = getFacilityForNode(toId);
    const roadKm = route.totalDistanceKm;
    const scaledDistanceUnits = Number(
      (route.totalWorldM > 0 ? route.totalWorldM : roadKm * SCALED_UNITS_PER_KM).toFixed(1)
    );
    const scaledDistanceKm = Number((scaledDistanceUnits / UNITS_PER_KM).toFixed(2));
    const cargoWeightTon = Number(
      (tpl.minTon + rng() * (tpl.maxTon - tpl.minTon)).toFixed(1)
    );
    const tierMult = tier === 'long_haul' ? 1.28 : tier === 'regional' ? 1.12 : 1.0;
    const difficultyMult =
      tpl.difficulty === 'express'
        ? 1.22
        : tpl.difficulty === 'hard'
        ? 1.16
        : tpl.difficulty === 'medium'
        ? 1.08
        : 1.0;

    const rewardBdt = Math.round(
      (tpl.basePayBdt + roadKm * cargoWeightTon * tpl.ratePerKmPerTon * 0.42) *
        difficultyMult *
        tierMult
    );
    const estimatedFuelCostBdt = Math.round(roadKm * (95 + cargoWeightTon * 14));
    // Single-source ETA derived strictly from scaled 3D gameplay distance:
    //   5 km geo = 2,000 units @ 45 km/h => 160 s (+ 25 s yard/turn padding)
    //   10 km geo = 4,000 units @ 45 km/h => 320 s (+ 25 s yard/turn padding)
    const avgKmh = tpl.difficulty === 'express' ? 50 : DEFAULT_TRUCK_AVG_KMH;
    const estimatedTimeSec = Math.round(estimateTravelTimeSec(roadKm, avgKmh, 25));
    const timeBonusBdt = Math.round(rewardBdt * (tpl.difficulty === 'express' ? 0.22 : 0.12));

    // Keep parameter referenced for backward compatibility with callers
    void distanceScale;

    return {
      id: `job_${seed}_${jobs.length}_${tpl.id}`,
      templateId: tpl.id,
      isProcedural: true,
      category: tpl.category,
      titleEn: `${tpl.titlePrefixEn} → ${toNode.nameEn}`,
      titleBn: `${tpl.titlePrefixBn} → ${toNode.nameBn}`,
      cargoEn: tpl.cargoEn,
      cargoBn: tpl.cargoBn,
      fromNodeId: fromId,
      toNodeId: toId,
      pickupFacilityId: pickupFac?.id,
      pickupFacilityNameEn: pickupFac?.nameEn,
      pickupFacilityNameBn: pickupFac?.nameBn,
      deliveryFacilityId: deliveryFac?.id,
      deliveryFacilityNameEn: deliveryFac?.nameEn,
      deliveryFacilityNameBn: deliveryFac?.nameBn,
      rewardBdt,
      cargoWeightTon,
      distanceKm: roadKm,
      scaledDistanceUnits,
      scaledDistanceKm,
      tier,
      upazilaRouteBn: route.upazilaLabelBn,
      upazilaRouteEn: route.upazilaLabelEn,
      estimatedFuelCostBdt,
      estimatedTimeSec,
      timeBonusBdt,
      difficulty: tpl.difficulty,
      requiredTruckType: tpl.requiredTruckType,
      recommendedTime: tpl.recommendedTime,
    };
  };

  // Phase 1: Fill guaranteed tier slots starting right from originId (player's union!)
  for (let s = 0; s < tierTargets.length && jobs.length < count; s++) {
    const desiredTier = tierTargets[s];
    const pool =
      byTier[desiredTier].length > 0
        ? byTier[desiredTier]
        : candidatesFromOrigin;
    if (pool.length === 0) continue;
    for (let attempt = 0; attempt < 10; attempt++) {
      const pick = pool[Math.floor(rng() * pool.length)];
      const tpl = CARGO_TEMPLATES[Math.floor(rng() * CARGO_TEMPLATES.length)];
      const dedupKey = `${tpl.id}:${originId}:${pick.node.id}`;
      if (usedPairs.has(dedupKey) || (attempt < 6 && recentSet.has(dedupKey))) continue;
      usedPairs.add(dedupKey);
      jobs.push(makeJob(originId, pick.node.id, tpl, pick.route, pick.tier));
      break;
    }
  }

  // Phase 2: Fill remaining board with diverse union-to-union jobs across the whole district
  let attempts = 0;
  while (jobs.length < count && attempts < count * 8) {
    attempts++;
    const tpl = CARGO_TEMPLATES[Math.floor(rng() * CARGO_TEMPLATES.length)];
    // Bias 50% of remaining jobs to start near origin so player always has ample immediate contracts
    const fromId =
      rng() < 0.5
        ? originId
        : playableNodes[Math.floor(rng() * playableNodes.length)].id;
    const toNode = playableNodes[Math.floor(rng() * playableNodes.length)];
    const toId = toNode.id;
    if (fromId === toId) continue;

    const dedupKey = `${tpl.id}:${fromId}:${toId}`;
    if (usedPairs.has(dedupKey) || recentSet.has(dedupKey)) continue;

    const route = findWeightedShortestPath(fromId, toId);
    if (!route.reachable || route.totalDistanceKm < 2.2) continue;

    const fromNode = NODE_MAP[fromId];
    if (!fromNode || !toNode) continue;
    const tier = classifyJobTier(route.totalDistanceKm, fromNode.upazilaId, toNode.upazilaId);
    usedPairs.add(dedupKey);
    jobs.push(makeJob(fromId, toId, tpl, route, tier));
  }

  return jobs;
}
