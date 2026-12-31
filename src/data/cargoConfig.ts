import { CargoCategory, MissionDef, VehicleConfig } from '../types/game';
import { VEHICLES } from './vehicles';

/**
 * Single Source of Truth for Cargo-to-Truck Compatibility,
 * Visible vs Covered Cargo Rules, and Cargo-Specific Loading Methods.
 *
 * Only real vehicles defined in `src/data/vehicles.ts` are selected.
 * No unavailable truck models are invented or substituted silently.
 */

export type CargoLoadingMethod = 'crane' | 'forklift' | 'sack_stack' | 'tipper_chute';

export interface CargoConfigSpec {
  category: CargoCategory;
  /** True ONLY for goods needing weather/moisture protection (tarpaulin/box) */
  requiresCover: boolean;
  /** Friendly cover description shown in notifications & cargo UI */
  coverStyle: 'none' | 'tarpaulin' | 'enclosed_box';
  /** Best matching truck body types in priority order */
  preferredTruckTypes: VehicleConfig['type'][];
  /** Animation method used during loading & unloading */
  loadingMethod: CargoLoadingMethod;
  reasonEn: string;
  reasonBn: string;
}

export const CARGO_CONFIGS: Record<CargoCategory, CargoConfigSpec> = {
  agriculture: {
    category: 'agriculture',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['open_bed', 'covered_truck', 'flatbed', 'long_trailer', 'dump_truck', 'heavy_cargo'],
    loadingMethod: 'sack_stack',
    reasonEn: 'Visible stacked rice/paddy jute sacks suited for open, covered, dump, or trailer cargo beds.',
    reasonBn: 'খোলা বেড, ঢাকা ট্রাক, ডাম্প বা ট্রেইলারে ধান/চালের বস্তা পরিবহনের উপযোগী।',
  },
  market: {
    category: 'market',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['open_bed', 'covered_truck', 'box_body', 'long_trailer'],
    loadingMethod: 'sack_stack',
    reasonEn: 'Fresh produce crates remain visible and ventilated on an open or light cargo bed.',
    reasonBn: 'তাজা বাজারপণ্য ও সবজির ঝুড়ি দৃশ্যমান অবস্থায় পরিবহন করা হবে।',
  },
  construction: {
    category: 'construction',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['dump_truck', 'open_bed', 'flatbed', 'long_trailer', 'heavy_cargo', 'covered_truck'],
    loadingMethod: 'tipper_chute',
    reasonEn: 'Bulk bricks, sand & rebar load uncovered into a dump truck, open-bed, trailer, or heavy carrier.',
    reasonBn: 'ইট, বালু ও রড ডাম্প ট্রাক, খোলা বেড, ট্রেইলার বা ভারী ক্যারিয়ারে লোড হবে।',
  },
  timber: {
    category: 'timber',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['long_trailer', 'flatbed', 'open_bed', 'heavy_cargo'],
    loadingMethod: 'crane',
    reasonEn: 'Long timber logs & bamboo require a flatbed, long trailer, or open-bed truck.',
    reasonBn: 'দীর্ঘ কাঠ ও বাঁশ ফ্ল্যাটবেড, লং ট্রেইলার বা খোলা বেড ট্রাকে লোড হবে।',
  },
  machinery: {
    category: 'machinery',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['long_trailer', 'heavy_cargo', 'flatbed', 'open_bed'],
    loadingMethod: 'crane',
    reasonEn: 'Heavy agricultural/industrial machinery requires a high-capacity trailer or heavy carrier.',
    reasonBn: 'ভারী যন্ত্রপাতির জন্য লং ট্রেইলার বা অধিক ধারণক্ষমতার ক্যারিয়ার প্রয়োজন।',
  },
  fuel: {
    category: 'fuel',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['tanker_truck', 'open_bed', 'flatbed', 'long_trailer', 'heavy_cargo', 'covered_truck'],
    loadingMethod: 'crane',
    reasonEn: 'Bulk fuel rides in a tanker truck; sealed steel drums fit open, flatbed, or heavy decks.',
    reasonBn: 'জ্বালানি তেল ট্যাংকার ট্রাকে অথবা সিল করা ড্রামে খোলা/ভারী ট্রাকে পরিবহন করা যায়।',
  },
  backhaul: {
    category: 'backhaul',
    requiresCover: false,
    coverStyle: 'none',
    preferredTruckTypes: ['open_bed', 'covered_truck', 'flatbed', 'long_trailer', 'dump_truck'],
    loadingMethod: 'sack_stack',
    reasonEn: 'Empty return crates & pallets travel uncovered for rapid turnaround.',
    reasonBn: 'ফিরতি খালি ঝুড়ি ও প্যালেট দ্রুত লোড-আনলোডের জন্য খোলা রাখা হবে।',
  },
  cold_chain: {
    category: 'cold_chain',
    requiresCover: true,
    coverStyle: 'enclosed_box',
    preferredTruckTypes: ['box_body', 'covered_truck', 'heavy_cargo', 'tanker_truck'],
    loadingMethod: 'forklift',
    reasonEn: 'Temperature-sensitive fish & dairy require an enclosed box, covered body, or milk tanker.',
    reasonBn: 'মাছ ও দুগ্ধজাত পণ্য সুরক্ষিত বক্স, ত্রিপল-আবৃত ট্রাক বা ট্যাংকারে পরিবহন করা হবে।',
  },
  medical: {
    category: 'medical',
    requiresCover: true,
    coverStyle: 'enclosed_box',
    preferredTruckTypes: ['box_body', 'covered_truck'],
    loadingMethod: 'forklift',
    reasonEn: 'Medical supplies require a weatherproof enclosed or covered truck.',
    reasonBn: 'জরুরি ওষুধ ও চিকিৎসা সামগ্রীর জন্য ঢাকনাযুক্ত সুরক্ষিত ট্রাক প্রয়োজন।',
  },
  textile: {
    category: 'textile',
    requiresCover: true,
    coverStyle: 'tarpaulin',
    preferredTruckTypes: ['covered_truck', 'box_body', 'heavy_cargo'],
    loadingMethod: 'forklift',
    reasonEn: 'Handloom & cotton bales must be covered to protect against moisture and dust.',
    reasonBn: 'কাপড় ও সুতার বেল ধুলা ও বৃষ্টি থেকে রক্ষায় ত্রিপল দিয়ে ঢেকে নেওয়া হবে।',
  },
  household: {
    category: 'household',
    requiresCover: true,
    coverStyle: 'tarpaulin',
    preferredTruckTypes: ['covered_truck', 'box_body', 'open_bed'],
    loadingMethod: 'forklift',
    reasonEn: 'Furniture & household shifting cargo is protected under a secured tarpaulin.',
    reasonBn: 'আসবাবপত্র ও বাসা বদলের মালামাল ত্রিপল দিয়ে সুরক্ষিত করা হবে।',
  },
  courier: {
    category: 'courier',
    requiresCover: true,
    coverStyle: 'enclosed_box',
    preferredTruckTypes: ['box_body', 'covered_truck'],
    loadingMethod: 'forklift',
    reasonEn: 'Express parcels & electronics require an enclosed box or covered truck.',
    reasonBn: 'পার্সেল ও ইলেকট্রনিক্স পণ্যের জন্য বদ্ধ বক্স বা ঢাকনাযুক্ত ট্রাক প্রয়োজন।',
  },
};

/**
 * Resolves exact cover requirement for a specific mission (handles special templates
 * like cement bags inside `construction` which genuinely require moisture protection!).
 */
export function doesMissionRequireCover(mission: MissionDef): boolean {
  const tid = (mission.templateId ?? '').toLowerCase();
  const en = mission.cargoEn.toLowerCase();
  if (tid === 'cement_bags' || en.includes('cement') || en.includes('fertilizer') || tid === 'fertilizer') {
    return true;
  }
  return CARGO_CONFIGS[mission.category]?.requiresCover ?? false;
}

export function getCargoSpecForMission(mission: MissionDef): CargoConfigSpec {
  const base = CARGO_CONFIGS[mission.category];
  if (doesMissionRequireCover(mission) && !base.requiresCover) {
    return {
      ...base,
      requiresCover: true,
      coverStyle: 'tarpaulin',
      preferredTruckTypes: ['covered_truck', 'box_body', 'heavy_cargo'],
      loadingMethod: 'forklift',
      reasonEn: 'Moisture-sensitive bagged cargo requires a weatherproof tarpaulin cover.',
      reasonBn: 'আর্দ্রতা-সংবেদনশীল বস্তাজাত পণ্যের জন্য ত্রিপল আবরণ প্রয়োজন।',
    };
  }
  return base;
}

export function isTruckCompatibleWithMission(
  vehicle: VehicleConfig,
  mission: MissionDef,
  ownedVehicleIds?: string[]
): { ok: boolean; reasonEn: string; reasonBn: string } {
  if (ownedVehicleIds && !ownedVehicleIds.includes(vehicle.id)) {
    return {
      ok: false,
      reasonEn: `You don't own ${vehicle.nameEn}. Buy or select an owned truck in the Garage.`,
      reasonBn: `${vehicle.nameBn} আপনার মালিকানাধীন নয়। গ্যারেজ থেকে কিনে বা নির্বাচিত ট্রাক ব্যবহার করুন।`,
    };
  }
  if (mission.cargoWeightTon > vehicle.cargoCapacityTon) {
    return {
      ok: false,
      reasonEn: `${vehicle.nameEn} capacity (${vehicle.cargoCapacityTon}t) is below job weight (${mission.cargoWeightTon}t).`,
      reasonBn: `${vehicle.nameBn}-এর ধারণক্ষমতা (${vehicle.cargoCapacityTon} টন) পণ্যের ওজন (${mission.cargoWeightTon} টন)-এর কম।`,
    };
  }

  // Tanker trucks are specialized for liquid fuel / bulk dairy liquids — block solid crates/timber/construction
  if (vehicle.type === 'tanker_truck') {
    const isMilkOrLiquid =
      mission.category === 'fuel' ||
      (mission.category === 'cold_chain' &&
        (mission.cargoEn.toLowerCase().includes('milk') ||
          mission.cargoEn.toLowerCase().includes('dairy') ||
          mission.cargoEn.toLowerCase().includes('oil')));
    if (!isMilkOrLiquid) {
      return {
        ok: false,
        reasonEn: `Tanker trucks only haul liquid fuel or bulk dairy — use a cargo truck for ${mission.cargoEn}.`,
        reasonBn: `ট্যাংকার ট্রাকে শুধু জ্বালানি তেল বা তরল পণ্য নেওয়া যায় — ${mission.cargoBn}-এর জন্য কার্গো ট্রাক নিন।`,
      };
    }
    return {
      ok: true,
      reasonEn: 'Bulk liquid cargo sealed safely inside the tanker.',
      reasonBn: 'তরল পণ্য নিরাপদভাবে ট্যাংকারে ভরে পরিবহন করা হবে।',
    };
  }

  // Dump trucks are built for bulk materials (construction sand/brick/aggregates, bulk grain, backhaul)
  if (vehicle.type === 'dump_truck') {
    const dumpBlocked: CargoCategory[] = ['medical', 'cold_chain', 'courier', 'textile', 'household', 'fuel'];
    if (dumpBlocked.includes(mission.category) || doesMissionRequireCover(mission)) {
      return {
        ok: false,
        reasonEn: `Dump trucks cannot safely carry ${mission.cargoEn} — select a covered or box truck.`,
        reasonBn: `ডাম্প ট্রাকে ${mission.cargoBn} নিরাপদ নয় — ঢাকনাযুক্ত বা বক্স ট্রাক নির্বাচন করুন।`,
      };
    }
    return {
      ok: true,
      reasonEn: 'Bulk material loaded directly inside the reinforced tipper bed.',
      reasonBn: 'ভারী মালামাল সরাসরি ডাম্প ট্রাকের স্টিল হপারে লোড করা হবে।',
    };
  }

  const spec = getCargoSpecForMission(mission);
  if (VEHICLES.length === 1) {
    return {
      ok: true,
      reasonEn: spec.reasonEn,
      reasonBn: spec.reasonBn,
    };
  }
  if (
    spec.requiresCover &&
    (vehicle.type === 'open_bed' || vehicle.type === 'flatbed' || vehicle.type === 'long_trailer')
  ) {
    return {
      ok: false,
      reasonEn: `${mission.cargoEn} requires a covered/enclosed truck.`,
      reasonBn: `${mission.cargoBn} পরিবহনে ঢাকনাযুক্ত বা বক্স ট্রাক প্রয়োজন।`,
    };
  }

  if (mission.requiredTruckType && vehicle.type !== mission.requiredTruckType) {
    // Realistic compatibility allowances when cover & weight already pass
    const allowFlex =
      (mission.requiredTruckType === 'open_bed' &&
        (vehicle.type === 'flatbed' ||
          vehicle.type === 'heavy_cargo' ||
          vehicle.type === 'long_trailer' ||
          (vehicle.type === 'covered_truck' && !spec.requiresCover))) ||
      (mission.requiredTruckType === 'covered_truck' &&
        (vehicle.type === 'box_body' || vehicle.type === 'heavy_cargo')) ||
      (mission.requiredTruckType === 'heavy_cargo' &&
        (vehicle.type === 'long_trailer' || vehicle.type === 'flatbed' || vehicle.type === 'box_body'));
    if (!allowFlex) {
      return {
        ok: false,
        reasonEn: `Needs a ${mission.requiredTruckType.replace('_', ' ')} or compatible covered/heavy truck.`,
        reasonBn: `এই জবের জন্য ${mission.requiredTruckType.replace('_', ' ')} বা উপযোগী ট্রাক প্রয়োজন।`,
      };
    }
  }
  return {
    ok: true,
    reasonEn: spec.reasonEn,
    reasonBn: spec.reasonBn,
  };
}

export interface AutoTruckSelectionResult {
  vehicle: VehicleConfig | null;
  switched: boolean;
  requiresCover: boolean;
  reasonEn: string;
  reasonBn: string;
  errorEn?: string;
  errorBn?: string;
}

/**
 * Automatically selects the best compatible truck from the real fleet (`VEHICLES`)
 * prioritizing owned trucks first, then compatible fleet trucks assigned for the contract.
 * Never silently assigns an incompatible truck.
 */
export function selectBestTruckForCargo(
  mission: MissionDef,
  currentVehicleId: string,
  ownedVehicleIds: string[]
): AutoTruckSelectionResult {
  const spec = getCargoSpecForMission(mission);
  const ownedSet = new Set(ownedVehicleIds);
  const current = VEHICLES.find((v) => v.id === currentVehicleId) ?? VEHICLES[0];

  // 1. Keep current vehicle if already fully compatible & preferred
  const curCheck = isTruckCompatibleWithMission(current, mission);
  if (curCheck.ok && spec.preferredTruckTypes[0] === current.type) {
    return {
      vehicle: current,
      switched: false,
      requiresCover: spec.requiresCover,
      reasonEn: curCheck.reasonEn,
      reasonBn: curCheck.reasonBn,
    };
  }

  // 2. Score every vehicle in VEHICLES by preference order, owned bonus & exact-fit capacity
  const candidates = VEHICLES.filter((v) => isTruckCompatibleWithMission(v, mission).ok);
  if (candidates.length === 0) {
    // Fallback strictly to highest-capacity covered/open truck only if weight exceeds all trucks
    return {
      vehicle: null,
      switched: false,
      requiresCover: spec.requiresCover,
      reasonEn: spec.reasonEn,
      reasonBn: spec.reasonBn,
      errorEn: `No available truck can safely haul ${mission.cargoWeightTon}t of ${mission.cargoEn}.`,
      errorBn: `${mission.cargoWeightTon} টন ${mission.cargoBn} বহনের উপযোগী কোনো ট্রাক পাওয়া যায়নি।`,
    };
  }

  candidates.sort((a, b) => {
    const aPref = spec.preferredTruckTypes.indexOf(a.type);
    const bPref = spec.preferredTruckTypes.indexOf(b.type);
    const rankA = aPref === -1 ? 99 : aPref;
    const rankB = bPref === -1 ? 99 : bPref;
    if (rankA !== rankB) return rankA - rankB;
    const ownA = ownedSet.has(a.id) ? 0 : 1;
    const ownB = ownedSet.has(b.id) ? 0 : 1;
    if (ownA !== ownB) return ownA - ownB;
    return a.cargoCapacityTon - b.cargoCapacityTon;
  });

  const chosen = candidates[0];
  return {
    vehicle: chosen,
    switched: chosen.id !== current.id,
    requiresCover: spec.requiresCover,
    reasonEn: spec.reasonEn,
    reasonBn: spec.reasonBn,
  };
}
