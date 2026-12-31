import { VehicleConfig } from '../types/game';

/**
 * Single playable vehicle fleet powered exclusively by the user's uploaded 3D GLB model.
 * All legacy code-generated/procedural trucks have been removed so only the real GLB
 * truck appears across Garage and Driving Mode with verified +Z forward orientation.
 *
 * Raw GLB orientation proof (`public/assets/trucks/truck-01/truck 3d.glb`):
 * - Bounds: X [-0.344, +0.337], Y [-0.409, +0.408], Z [-0.996, +0.989]
 * - Rear tandem axles: Z ≈ -0.55 and -0.25; front steer axle: Z ≈ +0.65
 * - Side mirrors (|X| > 0.315): 132 vertices on +Z side vs 9 on -Z side
 * - Protruding bumper/bullbar at +Z; tall flat cargo rear at -Z
 * - Engine forward heading at heading = 0 is +Z (sin(heading), cos(heading))
 * -> forwardAxis: '+z' (0° Y rotation), grounded flush at Y = 0 (-scaledBox.min.y).
 */
export const VEHICLES: VehicleConfig[] = [
  {
    id: 'manikganj_express',
    nameEn: 'Manikganj Express (TATA 1613)',
    nameBn: 'মানিকগঞ্জ এক্সপ্রেস (টাটা ১৬১৩)',
    type: 'covered_truck',
    price: 0,
    defaultCabColor: '#f5c400',
    defaultCargoColor: '#1d4ed8',
    tarpColor: '#1e3a8a',
    brand: 'TATA',
    modelBadge: 'LPT 1613',
    visorText: 'মা বাবার দোয়া',
    folkArt: true,
    bumperStyle: 'folk',
    grilleStyle: 'tata',
    cabStyle: 'standard',
    axleCount: 3,
    torqueNm: 590,
    plateText: '১১-৫৮৪২',
    maxSpeedKmh: 104,
    acceleration: 2.05,
    braking: 5.5,
    handling: 0.96,
    fuelCapacityL: 160,
    cargoCapacityTon: 14,
    massKg: 5800,
    enginePowerHp: 155,
    engineBraking: 0.58,
    dragCoeff: 0.00056,
    suspensionStiffness: 1.0,
    traction: 1.0,
    steeringSensitivity: 1.0,
    gearRatios: [0.22, 0.41, 0.63, 0.84, 1.0],
    cameraOffsets: {
      cabinEye: [0.46, 2.52, 4.18],
      closeCabinEye: [0.46, 2.48, 4.24],
      chaseDist: 10.8,
      chaseHeight: 4.5,
      sideOffset: [-6.8, 3.05, -3.8],
    },
    isCabOver: true,
    isDefault: true,
    previewImage: './assets/trucks/truck-01/1798708173768.jpg',
    customGlbPath: './assets/trucks/truck-01/truck%203d.glb',
    glbConfig: {
      scale: 3.95,
      forwardAxis: '+z',
      targetLengthM: 7.84,
      groundOffsetY: 0,
      wheelRadius: 0.56,
      wheelPositions: [
        [-1.12, 0.56, 2.57],
        [1.12, 0.56, 2.57],
        [-1.12, 0.56, -0.99],
        [1.12, 0.56, -0.99],
        [-1.12, 0.56, -2.17],
        [1.12, 0.56, -2.17],
      ],
      cameraTarget: [0, 1.65, 0],
    },
  },
];

export type VehicleCategoryKey =
  | 'small_open'
  | 'covered'
  | 'dump'
  | 'tanker'
  | 'container'
  | 'heavy_trailer';

export interface VehicleCategoryMeta {
  key: VehicleCategoryKey;
  labelEn: string;
  labelBn: string;
  badgeColor: string;
}

export function getVehicleCategoryMeta(v: VehicleConfig): VehicleCategoryMeta {
  if (v.type === 'dump_truck') {
    return {
      key: 'dump',
      labelEn: 'Dump Truck',
      labelBn: 'ডাম্প ট্রাক',
      badgeColor: 'bg-amber-600/80 text-amber-50',
    };
  }
  if (v.type === 'tanker_truck') {
    return {
      key: 'tanker',
      labelEn: 'Tanker Truck',
      labelBn: 'ট্যাংকার ট্রাক',
      badgeColor: 'bg-rose-600/80 text-rose-50',
    };
  }
  if (v.type === 'long_trailer') {
    return {
      key: 'heavy_trailer',
      labelEn: 'Long Trailer',
      labelBn: 'লং ট্রেইলার',
      badgeColor: 'bg-teal-600/80 text-teal-50',
    };
  }
  if (v.isContainer || v.type === 'box_body') {
    return {
      key: 'container',
      labelEn: 'Container',
      labelBn: 'কন্টেইনার',
      badgeColor: 'bg-sky-600/80 text-sky-50',
    };
  }
  if (v.type === 'heavy_cargo') {
    return {
      key: 'heavy_trailer',
      labelEn: 'Heavy Cargo',
      labelBn: 'ভারী কার্গো',
      badgeColor: 'bg-indigo-600/80 text-indigo-50',
    };
  }
  if (v.type === 'open_bed' || v.type === 'flatbed') {
    return {
      key: 'small_open',
      labelEn: v.cargoCapacityTon <= 3.5 ? 'Small Cargo' : v.type === 'flatbed' ? 'Flatbed' : 'Open Body',
      labelBn: v.cargoCapacityTon <= 3.5 ? 'ছোট কার্গো' : v.type === 'flatbed' ? 'ফ্ল্যাটবেড' : 'খোলা বডি',
      badgeColor: 'bg-emerald-700/80 text-emerald-50',
    };
  }
  return {
    key: 'covered',
    labelEn: 'Covered Truck',
    labelBn: 'ঢাকা ট্রাক',
    badgeColor: 'bg-blue-700/80 text-blue-50',
  };
}

export const CAB_PAINT_SWATCHES = [
  { id: 'gold', name: 'Taxi Gold', hex: '#f5c400' },
  { id: 'white', name: 'Arctic White', hex: '#f8fafc' },
  { id: 'red', name: 'Padma Crimson', hex: '#dc2626' },
  { id: 'cobalt', name: 'Scania Blue', hex: '#1d4ed8' },
  { id: 'orange', name: 'Eicher Saffron', hex: '#ea580c' },
  { id: 'emerald', name: 'Bengal Green', hex: '#047857' },
  { id: 'teal', name: 'Jamuna Teal', hex: '#0f766e' },
  { id: 'sky', name: 'River Blue', hex: '#0284c7' },
];

export const CARGO_PAINT_SWATCHES = [
  { id: 'royal', name: 'Royal Blue', hex: '#1d4ed8' },
  { id: 'maersk', name: 'Maersk Sky', hex: '#0ea5e9' },
  { id: 'rust', name: 'Container Rust', hex: '#8c3329' },
  { id: 'crimson', name: 'Scania Red', hex: '#b91c1c' },
  { id: 'forest', name: 'Forest Green', hex: '#166534' },
  { id: 'slate', name: 'Steel Grey', hex: '#334155' },
  { id: 'silver', name: 'Freight Silver', hex: '#cbd5e1' },
  { id: 'amber', name: 'Ochre Canvas', hex: '#ea580c' },
];
