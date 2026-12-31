import { DistanceScaleMode, EnvironmentType, MapEdge, MapNode, UnionUpazilaId } from '../types/game';
import { GAME_SCALE_RATIO, latLngToWorld } from './geoScale';

/**
 * Complete 65-Union Manikganj District Connected Road Graph.
 *
 * Official union-to-upazila breakdown verified against manikganj.gov.bd:
 *  - Manikganj Sadar (মানিকগঞ্জ সদর): 10 unions
 *  - Singair         (সিংগাইর):       11 unions
 *  - Saturia         (সাটুরিয়া):       9 unions
 *  - Harirampur      (হরিরামপুর):      13 unions
 *  - Shibalaya       (শিবালয়):        7 unions
 *  - Ghior           (ঘিওর):           7 unions
 *  - Daulatpur       (দৌলতপুর):        8 unions
 *  TOTAL = 65 unique unions (ALL supplied Bengali names preserved verbatim!).
 *
 * Distinct spelling preserved intentionally:
 *  - বায়রা (Singair Upazila) vs বয়রা (Harirampur Upazila) — NEVER merged.
 *
 * Coordinate projection:
 *  Every node's 3D world position (x, z) is computed ONCE by projecting (approxLat, approxLng)
 *  through `latLngToWorld()` with `GAME_SCALE_RATIO = 0.4` (`SCALED_UNITS_PER_KM = 400`).
 *  Rural union coordinates are approximate village centers flagged as `approximate_village`.
 */

export const GAME_DISTANCE_SCALE: Record<DistanceScaleMode, number> = {
  playable: GAME_SCALE_RATIO,
  realistic: 1.0,
};

export function scaleDistanceKm(roadKm: number, mode: DistanceScaleMode = 'playable'): number {
  const factor = GAME_DISTANCE_SCALE[mode] ?? GAME_SCALE_RATIO;
  return roadKm * factor;
}

export interface UpazilaMeta {
  id: UnionUpazilaId;
  nameEn: string;
  nameBn: string;
  hubNodeId: string;
  anchorX: number;
  anchorZ: number;
  expectedCount: number;
}

export const UPAZILA_LIST: UpazilaMeta[] = [
  { id: 'manikganj_sadar', nameEn: 'Manikganj Sadar', nameBn: 'মানিকগঞ্জ সদর', hubNodeId: 'manikganj_sadar', anchorX: 0, anchorZ: 0, expectedCount: 10 },
  { id: 'singair', nameEn: 'Singair', nameBn: 'সিংগাইর', hubNodeId: 'singair', anchorX: 620, anchorZ: 120, expectedCount: 11 },
  { id: 'saturia', nameEn: 'Saturia', nameBn: 'সাটুরিয়া', hubNodeId: 'saturia', anchorX: 110, anchorZ: -440, expectedCount: 9 },
  { id: 'harirampur', nameEn: 'Harirampur', nameBn: 'হরিরামপুর', hubNodeId: 'harirampur', anchorX: -180, anchorZ: 600, expectedCount: 13 },
  { id: 'shibalaya', nameEn: 'Shibalaya', nameBn: 'শিবালয়', hubNodeId: 'shibalaya', anchorX: -720, anchorZ: 30, expectedCount: 7 },
  { id: 'ghior', nameEn: 'Ghior', nameBn: 'ঘিওর', hubNodeId: 'ghior', anchorX: -360, anchorZ: -175, expectedCount: 7 },
  { id: 'daulatpur', nameEn: 'Daulatpur', nameBn: 'দৌলতপুর', hubNodeId: 'daulatpur', anchorX: -520, anchorZ: -540, expectedCount: 8 },
];

export const UPAZILA_META_MAP: Record<UnionUpazilaId, UpazilaMeta> = Object.fromEntries(
  UPAZILA_LIST.map((u) => [u.id, u])
) as Record<UnionUpazilaId, UpazilaMeta>;

export interface UnionEntry {
  /** Stable graph node ID */
  id: string;
  /** Verbatim supplied Bengali name — NEVER altered or merged */
  nameBn: string;
  nameEn: string;
  upazila: UnionUpazilaId;
  x: number;
  z: number;
  envType: EnvironmentType;
  isGateway?: boolean;
  hasFuel?: boolean;
  dataConfidence: 'verified_place' | 'approximate_village';
  approxLat: number;
  approxLng: number;
  /** Existing node ID alias when this union shares its hub with an upazila center */
  reuseNodeId?: string;
}

/**
 * ALL 65 VERBATIM SUPPLIED MANIKGANJ UNIONS (in verified upazila groups).
 * Every single Bengali string matches the user's supplied list character-for-character.
 */
export const MANIKGANJ_65_UNIONS: UnionEntry[] = [
  // === 1. Manikganj Sadar Upazila (10) ===
  { id: 'u_betila_mitra', nameBn: 'বেতিলা-মিতরা', nameEn: 'Betila-Mitra', upazila: 'manikganj_sadar', x: 92, z: 120, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.81, approxLng: 90.02 },
  { id: 'u_jagir', nameBn: 'জাগীর', nameEn: 'Jagir', upazila: 'manikganj_sadar', x: 118, z: -118, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.88, approxLng: 90.04 },
  { id: 'u_atigram', nameBn: 'আটিগ্রাম', nameEn: 'Atigram', upazila: 'manikganj_sadar', x: 175, z: 170, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.80, approxLng: 90.06 },
  { id: 'u_dighi', nameBn: 'দিঘী', nameEn: 'Dighi', upazila: 'manikganj_sadar', x: -128, z: -78, envType: 'market', isGateway: true, hasFuel: true, dataConfidence: 'approximate_village', approxLat: 23.87, approxLng: 89.97 },
  { id: 'u_putail', nameBn: 'পুটাইল', nameEn: 'Putail', upazila: 'manikganj_sadar', x: -145, z: 145, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.81, approxLng: 89.97 },
  { id: 'u_hatipara', nameBn: 'হাটিপাড়া', nameEn: 'Hatipara', upazila: 'manikganj_sadar', x: -55, z: 245, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.77, approxLng: 89.99 },
  { id: 'u_bhararia', nameBn: 'ভাড়ারিয়া', nameEn: 'Bhararia', upazila: 'manikganj_sadar', x: 65, z: 295, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.76, approxLng: 90.03 },
  { id: 'u_nabagram', nameBn: 'নবগ্রাম', nameEn: 'Nabagram', upazila: 'manikganj_sadar', x: -190, z: 30, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.84, approxLng: 89.94 },
  { id: 'u_garpara', nameBn: 'গড়পাড়া', nameEn: 'Garpara', upazila: 'manikganj_sadar', x: -10, z: -185, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.90, approxLng: 90.00 },
  { id: 'u_krishnapur', nameBn: 'কৃষ্ণপুর', nameEn: 'Krishnapur', upazila: 'manikganj_sadar', x: 165, z: -215, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.91, approxLng: 90.05 },

  // === 2. Singair Upazila (11) ===
  { id: 'u_singair', reuseNodeId: 'singair', nameBn: 'সিংগাইর', nameEn: 'Singair Union', upazila: 'singair', x: 495, z: 115, envType: 'urban', isGateway: true, hasFuel: true, dataConfidence: 'verified_place', approxLat: 23.8167, approxLng: 90.15 },
  { id: 'u_bayra_singair', nameBn: 'বায়রা', nameEn: 'Bayra (Singair)', upazila: 'singair', x: 425, z: -70, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.86, approxLng: 90.12 },
  { id: 'u_baldhara', nameBn: 'বলধারা', nameEn: 'Baldhara', upazila: 'singair', x: 440, z: 270, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.77, approxLng: 90.13 },
  { id: 'u_chandhar', nameBn: 'চান্দহর', nameEn: 'Chandhar', upazila: 'singair', x: 565, z: 325, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.75, approxLng: 90.17 },
  { id: 'u_charigram', nameBn: 'চারিগ্রাম', nameEn: 'Charigram', upazila: 'singair', x: 410, z: 390, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.74, approxLng: 90.11 },
  { id: 'u_jamirta', nameBn: 'জামির্তা', nameEn: 'Jamirta', upazila: 'singair', x: 645, z: 245, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.78, approxLng: 90.19 },
  { id: 'u_joymantap', nameBn: 'জয়মন্টপ', nameEn: 'Joymantap', upazila: 'singair', x: 595, z: -25, envType: 'market', dataConfidence: 'approximate_village', approxLat: 23.84, approxLng: 90.18 },
  { id: 'u_jamsha', nameBn: 'জামশা', nameEn: 'Jamsha', upazila: 'singair', x: 750, z: 185, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.79, approxLng: 90.22 },
  { id: 'u_sayesta', nameBn: 'শায়েস্তা', nameEn: 'Sayesta', upazila: 'singair', x: 545, z: -160, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.89, approxLng: 90.16 },
  { id: 'u_talebpur', nameBn: 'তালেবপুর', nameEn: 'Talebpur', upazila: 'singair', x: 690, z: -135, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.88, approxLng: 90.20 },
  { id: 'u_dhalla', nameBn: 'ধল্লা', nameEn: 'Dhalla', upazila: 'singair', x: 845, z: 105, envType: 'highway', isGateway: true, hasFuel: true, dataConfidence: 'approximate_village', approxLat: 23.82, approxLng: 90.25 },

  // === 3. Saturia Upazila (9) ===
  { id: 'u_baraid', nameBn: 'বরাইদ', nameEn: 'Baraid', upazila: 'saturia', x: -30, z: -480, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.00, approxLng: 89.91 },
  { id: 'u_dighulia', nameBn: 'দিঘুলিয়া', nameEn: 'Dighulia', upazila: 'saturia', x: 185, z: -505, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.01, approxLng: 89.96 },
  { id: 'u_daragram', nameBn: 'দড়গ্রাম', nameEn: 'Daragram', upazila: 'saturia', x: 10, z: -610, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.03, approxLng: 89.92 },
  { id: 'u_saturia', reuseNodeId: 'saturia', nameBn: 'সাটুরিয়া', nameEn: 'Saturia Union', upazila: 'saturia', x: 105, z: -340, envType: 'market', isGateway: true, hasFuel: true, dataConfidence: 'verified_place', approxLat: 23.9667, approxLng: 89.9333 },
  { id: 'u_hargaz', nameBn: 'হরগজ', nameEn: 'Hargaz', upazila: 'saturia', x: 155, z: -660, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.05, approxLng: 89.95 },
  { id: 'u_fukurhati', nameBn: 'ফুকুরহাটি', nameEn: 'Fukurhati', upazila: 'saturia', x: 265, z: -395, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.97, approxLng: 89.98 },
  { id: 'u_dhankora', nameBn: 'ধানকোড়া', nameEn: 'Dhankora', upazila: 'saturia', x: 350, z: -265, envType: 'highway', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.93, approxLng: 90.02 },
  { id: 'u_tilli', nameBn: 'তিল্লী', nameEn: 'Tilli', upazila: 'saturia', x: -75, z: -360, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.95, approxLng: 89.89 },
  { id: 'u_baliati', nameBn: 'বালিয়াটি', nameEn: 'Baliati', upazila: 'saturia', x: 275, z: -585, envType: 'market', dataConfidence: 'approximate_village', approxLat: 24.02, approxLng: 89.99 },

  // === 4. Harirampur Upazila (13) ===
  { id: 'u_gala', nameBn: 'গালা', nameEn: 'Gala', upazila: 'harirampur', x: -245, z: 365, envType: 'rural', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.74, approxLng: 89.90 },
  { id: 'u_harukandi', nameBn: 'হারুকান্দি', nameEn: 'Harukandi', upazila: 'harirampur', x: -375, z: 455, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.71, approxLng: 89.86 },
  { id: 'u_gopinathpur', nameBn: 'গোপীনাথপুর', nameEn: 'Gopinathpur', upazila: 'harirampur', x: -365, z: 615, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.66, approxLng: 89.87 },
  { id: 'u_ramkrishnapur', nameBn: 'রামকৃষ্ণপুর', nameEn: 'Ramkrishnapur', upazila: 'harirampur', x: -245, z: 690, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.63, approxLng: 89.90 },
  { id: 'u_chala', nameBn: 'চালা', nameEn: 'Chala', upazila: 'harirampur', x: -110, z: 625, envType: 'market', dataConfidence: 'approximate_village', approxLat: 23.65, approxLng: 89.94 },
  { id: 'u_azimnagar', nameBn: 'আজিমনগর', nameEn: 'Azimnagar', upazila: 'harirampur', x: -135, z: 815, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.59, approxLng: 89.93 },
  { id: 'u_boyra_harirampur', nameBn: 'বয়রা', nameEn: 'Boyra (Harirampur)', upazila: 'harirampur', x: -35, z: 510, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.69, approxLng: 89.96 },
  { id: 'u_balla', nameBn: 'বাল্লা', nameEn: 'Balla', upazila: 'harirampur', x: -65, z: 390, envType: 'rural', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.73, approxLng: 89.95 },
  { id: 'u_kanchanpur', nameBn: 'কাঞ্চনপুর', nameEn: 'Kanchanpur', upazila: 'harirampur', x: -505, z: 560, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.67, approxLng: 89.82 },
  { id: 'u_balra', nameBn: 'বলড়া', nameEn: 'Balra', upazila: 'harirampur', x: 75, z: 465, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.71, approxLng: 89.99 },
  { id: 'u_sutaluri', nameBn: 'সুতালড়ী', nameEn: 'Sutaluri', upazila: 'harirampur', x: -490, z: 715, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.62, approxLng: 89.83 },
  { id: 'u_dhulsura', nameBn: 'ধূলশুড়া', nameEn: 'Dhulsura', upazila: 'harirampur', x: 55, z: 650, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.64, approxLng: 89.98 },
  { id: 'u_lesraganj', nameBn: 'লেছড়াগঞ্জ', nameEn: 'Lesraganj', upazila: 'harirampur', x: -345, z: 790, envType: 'market', dataConfidence: 'approximate_village', approxLat: 23.60, approxLng: 89.87 },

  // === 5. Shibalaya Upazila (7) ===
  { id: 'u_shibalaya', reuseNodeId: 'shibalaya', nameBn: 'শিবালয়', nameEn: 'Shibalaya Union', upazila: 'shibalaya', x: -650, z: 20, envType: 'urban', isGateway: true, hasFuel: true, dataConfidence: 'verified_place', approxLat: 23.85, approxLng: 89.7833 },
  { id: 'u_teota', nameBn: 'তেওতা', nameEn: 'Teota', upazila: 'shibalaya', x: -820, z: -135, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.89, approxLng: 89.73 },
  { id: 'u_uthuli', nameBn: 'উথলী', nameEn: 'Uthuli', upazila: 'shibalaya', x: -535, z: 120, envType: 'highway', isGateway: true, hasFuel: true, dataConfidence: 'approximate_village', approxLat: 23.82, approxLng: 89.82 },
  { id: 'u_shimulia', nameBn: 'শিমুলিয়া', nameEn: 'Shimulia', upazila: 'shibalaya', x: -845, z: 125, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.81, approxLng: 89.72 },
  { id: 'u_mahadebpur', nameBn: 'মহাদেবপুর', nameEn: 'Mahadebpur', upazila: 'shibalaya', x: -460, z: -30, envType: 'market', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.86, approxLng: 89.85 },
  { id: 'u_ulail', nameBn: 'উলাইল', nameEn: 'Ulail', upazila: 'shibalaya', x: -640, z: 235, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.78, approxLng: 89.78 },
  { id: 'u_arua', nameBn: 'আরুয়া', nameEn: 'Arua', upazila: 'shibalaya', x: -790, z: 265, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.77, approxLng: 89.74 },

  // === 6. Ghior Upazila (7) ===
  { id: 'u_ghior', reuseNodeId: 'ghior', nameBn: 'ঘিওর', nameEn: 'Ghior Union', upazila: 'ghior', x: -315, z: -165, envType: 'market', isGateway: true, hasFuel: true, dataConfidence: 'verified_place', approxLat: 23.9, approxLng: 89.9 },
  { id: 'u_baniajuri', nameBn: 'বানিয়াজুরী', nameEn: 'Baniajuri', upazila: 'ghior', x: -245, z: -65, envType: 'highway', isGateway: true, hasFuel: true, dataConfidence: 'approximate_village', approxLat: 23.87, approxLng: 89.92 },
  { id: 'u_bortia', nameBn: 'বড়টিয়া', nameEn: 'Bortia', upazila: 'ghior', x: -475, z: -160, envType: 'rural', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.90, approxLng: 89.85 },
  { id: 'u_baliakhora', nameBn: 'বালিয়াখোড়া', nameEn: 'Baliakhora', upazila: 'ghior', x: -195, z: -265, envType: 'rural', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.93, approxLng: 89.94 },
  { id: 'u_poyla', nameBn: 'পয়লা', nameEn: 'Poyla', upazila: 'ghior', x: -380, z: -285, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.94, approxLng: 89.88 },
  { id: 'u_nali', nameBn: 'নালী', nameEn: 'Nali', upazila: 'ghior', x: -555, z: -275, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.94, approxLng: 89.82 },
  { id: 'u_singjuri', nameBn: 'সিংজুরী', nameEn: 'Singjuri', upazila: 'ghior', x: -235, z: -365, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.96, approxLng: 89.92 },

  // === 7. Daulatpur Upazila (8) ===
  { id: 'u_chakmirpur', reuseNodeId: 'daulatpur', nameBn: 'চকমিরপুর', nameEn: 'Chakmirpur', upazila: 'daulatpur', x: -445, z: -455, envType: 'market', isGateway: true, hasFuel: true, dataConfidence: 'verified_place', approxLat: 24.0, approxLng: 89.85 },
  { id: 'u_dhamsar', reuseNodeId: 'dhamsar', nameBn: 'ধামশ্বর', nameEn: 'Dhamsar', upazila: 'daulatpur', x: -315, z: -600, envType: 'market', isGateway: true, hasFuel: true, dataConfidence: 'verified_place', approxLat: 24.012, approxLng: 89.878 },
  { id: 'u_khalshi', nameBn: 'খলশী', nameEn: 'Khalshi', upazila: 'daulatpur', x: -565, z: -425, envType: 'rural', isGateway: true, dataConfidence: 'approximate_village', approxLat: 23.98, approxLng: 89.82 },
  { id: 'u_baghutia', nameBn: 'বাঘুটিয়া', nameEn: 'Baghutia', upazila: 'daulatpur', x: -805, z: -435, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 23.99, approxLng: 89.74 },
  { id: 'u_jionpur', nameBn: 'জিয়নপুর', nameEn: 'Jionpur', upazila: 'daulatpur', x: -720, z: -565, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.02, approxLng: 89.77 },
  { id: 'u_bachamara', nameBn: 'বাচামারা', nameEn: 'Bachamara', upazila: 'daulatpur', x: -890, z: -640, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.05, approxLng: 89.71 },
  { id: 'u_kalia', nameBn: 'কলিয়া', nameEn: 'Kalia', upazila: 'daulatpur', x: -210, z: -765, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.07, approxLng: 89.91 },
  { id: 'u_charkatari', nameBn: 'চরকাটারী', nameEn: 'Charkatari', upazila: 'daulatpur', x: -965, z: -790, envType: 'rural', dataConfidence: 'approximate_village', approxLat: 24.10, approxLng: 89.68 },
];

/**
 * Helper to resolve a union's runtime MapNode ID (reusing core hub IDs where mapped so
 * saved progress, bridges, hospital, fuel stations & Dhamsar landmarks stay seamless).
 */
export function resolveUnionNodeId(entry: UnionEntry): string {
  return entry.reuseNodeId ?? entry.id;
}

/** Build the 60 additional union MapNodes projected ONCE from approxLat/approxLng via GAME_SCALE_RATIO = 0.4. */
export const EXTRA_UNION_NODES: MapNode[] = MANIKGANJ_65_UNIONS.filter((u) => !u.reuseNodeId).map((u) => {
  const up = UPAZILA_META_MAP[u.upazila];
  const world = latLngToWorld(u.approxLat, u.approxLng);
  return {
    id: u.id,
    nameEn: u.nameEn,
    nameBn: u.nameBn,
    type: 'union',
    envType: u.envType,
    x: Number(world.x.toFixed(1)),
    z: Number(world.z.toFixed(1)),
    approxLat: u.approxLat,
    approxLng: u.approxLng,
    dataQuality: u.dataConfidence,
    upazilaId: u.upazila,
    upazilaEn: up.nameEn,
    upazilaBn: up.nameBn,
    unionEn: u.nameEn,
    unionBn: u.nameBn,
    isGateway: u.isGateway,
    isUnionCenter: true,
    hasFuel: u.hasFuel,
    searchKeywords: `${u.nameEn} ${u.nameBn} ${up.nameEn} ${up.nameBn} union`,
    descriptionEn: `${u.nameEn} Union, ${up.nameEn} Upazila (projected at 1:${GAME_SCALE_RATIO} scale).`,
    descriptionBn: `${u.nameBn} ইউনিয়ন, ${up.nameBn} উপজেলা (১:${GAME_SCALE_RATIO} স্কেলে প্রজেক্টকৃত)।`,
  };
});

/**
 * Sparse, realistic road corridors connecting ALL 65 unions to their upazila hubs,
 * neighboring unions, and inter-upazila gateways (no giant clique, no single loop!).
 * Every distanceKm is a provisional gameplay road-distance target (km).
 */
type RoadTuple = [
  from: string,
  to: string,
  distanceKm: number,
  roadClass: MapEdge['roadClass'],
  envType: EnvironmentType,
  labelEn: string,
  labelBn: string,
];

const UNION_ROAD_TUPLES: RoadTuple[] = [
  // --- Manikganj Sadar (10 unions + hub) ---
  ['manikganj_sadar', 'u_betila_mitra', 3.4, 'district', 'rural', 'Sadar–Betila Road', 'সদর–বেতিলা-মিতরা সড়ক'],
  ['u_betila_mitra', 'u_atigram', 3.8, 'village', 'rural', 'Betila–Atigram Road', 'বেতিলা–আটিগ্রাম সড়ক'],
  ['u_atigram', 'singair', 8.2, 'district', 'rural', 'Atigram–Singair Link', 'আটিগ্রাম–সিংগাইর সংযোগ'],
  ['manikganj_sadar', 'u_jagir', 3.6, 'district', 'market', 'Sadar–Jagir Road', 'সদর–জাগীর সড়ক'],
  ['u_jagir', 'u_krishnapur', 4.2, 'village', 'rural', 'Jagir–Krishnapur Road', 'জাগীর–কৃষ্ণপুর সড়ক'],
  ['u_krishnapur', 'saturia', 7.4, 'district', 'rural', 'Krishnapur–Saturia Link', 'কৃষ্ণপুর–সাটুরিয়া সংযোগ'],
  ['u_jagir', 'kaliganga_bridge', 4.1, 'district', 'market', 'Jagir–Kaliganga Link', 'জাগীর–কালিগঙ্গা সংযোগ'],
  ['manikganj_sadar', 'u_dighi', 3.9, 'highway', 'market', 'Sadar–Dighi Hwy', 'সদর–দিঘী মহাসড়ক'],
  ['u_dighi', 'u_baniajuri', 4.6, 'highway', 'highway', 'Dighi–Baniajuri (N5)', 'দিঘী–বানিয়াজুরী মহাসড়ক'],
  ['u_dighi', 'u_nabagram', 3.4, 'village', 'rural', 'Dighi–Nabagram Road', 'দিঘী–নবগ্রাম সড়ক'],
  ['u_nabagram', 'u_putail', 3.9, 'village', 'rural', 'Nabagram–Putail Road', 'নবগ্রাম–পুটাইল সড়ক'],
  ['manikganj_sadar', 'u_putail', 4.8, 'district', 'rural', 'Sadar–Putail Road', 'সদর–পুটাইল সড়ক'],
  ['u_putail', 'u_hatipara', 4.1, 'village', 'rural', 'Putail–Hatipara Road', 'পুটাইল–হাটিপাড়া সড়ক'],
  ['u_betila_mitra', 'u_hatipara', 4.4, 'village', 'rural', 'Betila–Hatipara Link', 'বেতিলা–হাটিপাড়া সড়ক'],
  ['u_hatipara', 'u_bhararia', 3.7, 'village', 'rural', 'Hatipara–Bhararia Road', 'হাটিপাড়া–ভাড়ারিয়া সড়ক'],
  ['u_bhararia', 'u_atigram', 4.9, 'village', 'rural', 'Bhararia–Atigram Link', 'ভাড়ারিয়া–আটিগ্রাম সড়ক'],
  ['manikganj_sadar', 'u_garpara', 4.5, 'district', 'market', 'Sadar–Garpara Road', 'সদর–গড়পাড়া সড়ক'],
  ['u_garpara', 'u_krishnapur', 4.4, 'village', 'rural', 'Garpara–Krishnapur Road', 'গড়পাড়া–কৃষ্ণপুর সড়ক'],
  ['u_garpara', 'saturia', 9.2, 'district', 'rural', 'Garpara–Saturia Road', 'গড়পাড়া–সাটুরিয়া সড়ক'],
  ['u_nabagram', 'u_mahadebpur', 7.8, 'district', 'rural', 'Nabagram–Mahadebpur Link', 'নবগ্রাম–মহাদেবপুর সড়ক'],

  // --- Singair (11 unions) ---
  ['singair', 'u_bayra_singair', 5.2, 'district', 'market', 'Singair–Bayra Road', 'সিংগাইর–বায়রা সড়ক'],
  ['u_bayra_singair', 'kaliganga_bridge', 6.8, 'district', 'rural', 'Bayra–Kaliganga Link', 'বায়রা–কালিগঙ্গা সংযোগ'],
  ['u_bayra_singair', 'u_sayesta', 4.8, 'village', 'rural', 'Bayra–Sayesta Road', 'বায়রা–শায়েস্তা সড়ক'],
  ['u_sayesta', 'u_joymantap', 4.2, 'village', 'rural', 'Sayesta–Joymantap Road', 'শায়েস্তা–জয়মন্টপ সড়ক'],
  ['u_joymantap', 'singair', 4.6, 'district', 'market', 'Joymantap–Singair Road', 'জয়মন্টপ–সিংগাইর সড়ক'],
  ['u_sayesta', 'u_talebpur', 4.9, 'village', 'rural', 'Sayesta–Talebpur Road', 'শায়েস্তা–তালেবপুর সড়ক'],
  ['u_talebpur', 'dhaka_gate', 5.4, 'district', 'highway', 'Talebpur–Dhaka Gate', 'তালেবপুর–ঢাকা গেট সড়ক'],
  ['u_joymantap', 'dhaka_gate', 4.1, 'district', 'highway', 'Joymantap–Dhaka Hwy', 'জয়মন্টপ–ঢাকা সংযোগ'],
  ['dhaka_gate', 'u_dhalla', 3.8, 'highway', 'highway', 'Dhalla Highway (R812)', 'ধল্লা মহাসড়ক'],
  ['u_dhalla', 'u_jamsha', 4.7, 'village', 'rural', 'Dhalla–Jamsha Road', 'ধল্লা–জামশা সড়ক'],
  ['u_jamsha', 'u_jamirta', 4.3, 'village', 'rural', 'Jamsha–Jamirta Road', 'জামশা–জামির্তা সড়ক'],
  ['u_jamirta', 'singair', 5.1, 'district', 'rural', 'Jamirta–Singair Road', 'জামির্তা–সিংগাইর সড়ক'],
  ['singair', 'u_baldhara', 4.8, 'district', 'rural', 'Singair–Baldhara Road', 'সিংগাইর–বলধারা সড়ক'],
  ['u_baldhara', 'u_chandhar', 4.2, 'village', 'rural', 'Baldhara–Chandhar Road', 'বলধারা–চান্দহর সড়ক'],
  ['u_chandhar', 'u_jamirta', 3.9, 'village', 'rural', 'Chandhar–Jamirta Road', 'চান্দহর–জামির্তা সড়ক'],
  ['u_baldhara', 'u_charigram', 3.8, 'village', 'rural', 'Baldhara–Charigram Road', 'বলধারা–চারিগ্রাম সড়ক'],
  ['u_charigram', 'u_bhararia', 8.9, 'district', 'rural', 'Charigram–Bhararia Link', 'চারিগ্রাম–ভাড়ারিয়া সংযোগ'],
  ['u_charigram', 'u_balra', 9.2, 'district', 'rural', 'Charigram–Balra Link', 'চারিগ্রাম–বলড়া সড়ক'],

  // --- Saturia (9 unions) ---
  ['saturia', 'u_baraid', 4.1, 'district', 'rural', 'Saturia–Baraid Road', 'সাটুরিয়া–বরাইদ সড়ক'],
  ['u_baraid', 'u_daragram', 4.3, 'village', 'rural', 'Baraid–Daragram Road', 'বরাইদ–দড়গ্রাম সড়ক'],
  ['u_daragram', 'u_hargaz', 4.6, 'village', 'rural', 'Daragram–Hargaz Road', 'দড়গ্রাম–হরগজ সড়ক'],
  ['u_hargaz', 'u_dighulia', 4.8, 'village', 'rural', 'Hargaz–Dighulia Road', 'হরগজ–দিঘুলিয়া সড়ক'],
  ['u_dighulia', 'saturia', 4.2, 'district', 'rural', 'Dighulia–Saturia Road', 'দিঘুলিয়া–সাটুরিয়া সড়ক'],
  ['u_dighulia', 'u_baliati', 3.9, 'village', 'market', 'Dighulia–Baliati Road', 'দিঘুলিয়া–বালিয়াটি সড়ক'],
  ['u_baliati', 'u_fukurhati', 5.2, 'district', 'rural', 'Baliati–Fukurhati Road', 'বালিয়াটি–ফুকুরহাটি সড়ক'],
  ['saturia', 'u_fukurhati', 4.6, 'district', 'market', 'Saturia–Fukurhati Road', 'সাটুরিয়া–ফুকুরহাটি সড়ক'],
  ['u_fukurhati', 'u_dhankora', 4.9, 'district', 'highway', 'Fukurhati–Dhankora Road', 'ফুকুরহাটি–ধানকোড়া সড়ক'],
  ['u_dhankora', 'u_sayesta', 7.2, 'district', 'rural', 'Dhankora–Sayesta Link', 'ধানকোড়া–শায়েস্তা সংযোগ'],
  ['u_dhankora', 'u_bayra_singair', 6.9, 'district', 'rural', 'Dhankora–Bayra Link', 'ধানকোড়া–বায়রা সড়ক'],
  ['saturia', 'u_tilli', 4.7, 'district', 'rural', 'Saturia–Tilli Road', 'সাটুরিয়া–তিল্লী সড়ক'],
  ['u_tilli', 'u_baraid', 3.8, 'village', 'rural', 'Tilli–Baraid Road', 'তিল্লী–বরাইদ সড়ক'],
  ['u_tilli', 'u_singjuri', 5.4, 'district', 'rural', 'Tilli–Singjuri Link', 'তিল্লী–সিংজুরী সংযোগ'],
  ['u_baraid', 'betua', 3.6, 'village', 'rural', 'Baraid–Betua Link', 'বরাইদ–বেতুয়া সংযোগ'],

  // --- Harirampur (13 unions) ---
  ['u_hatipara', 'u_balla', 4.4, 'district', 'rural', 'Hatipara–Balla Road', 'হাটিপাড়া–বাল্লা সড়ক'],
  ['u_hatipara', 'u_gala', 5.1, 'district', 'rural', 'Hatipara–Gala Road', 'হাটিপাড়া–গালা সড়ক'],
  ['u_gala', 'u_balla', 4.6, 'village', 'rural', 'Gala–Balla Road', 'গালা–বাল্লা সড়ক'],
  ['u_balla', 'u_boyra_harirampur', 4.2, 'district', 'market', 'Balla–Boyra Road', 'বাল্লা–বয়রা সড়ক'],
  ['u_boyra_harirampur', 'harirampur', 4.4, 'district', 'market', 'Boyra–Harirampur Road', 'বয়রা–হরিরামপুর সড়ক'],
  ['u_boyra_harirampur', 'u_balra', 4.5, 'village', 'rural', 'Boyra–Balra Road', 'বয়রা–বলড়া সড়ক'],
  ['u_balra', 'u_dhulsura', 5.8, 'village', 'rural', 'Balra–Dhulsura Road', 'বলড়া–ধূলশুড়া সড়ক'],
  ['u_dhulsura', 'u_chala', 5.2, 'village', 'rural', 'Dhulsura–Chala Road', 'ধূলশুড়া–চালা সড়ক'],
  ['u_chala', 'harirampur', 4.6, 'district', 'market', 'Chala–Harirampur Road', 'চালা–হরিরামপুর সড়ক'],
  ['u_chala', 'u_azimnagar', 5.6, 'village', 'rural', 'Chala–Azimnagar Road', 'চালা–আজিমনগর সড়ক'],
  ['u_azimnagar', 'u_lesraganj', 6.4, 'village', 'market', 'Azimnagar–Lesraganj Road', 'আজিমনগর–লেছড়াগঞ্জ সড়ক'],
  ['u_azimnagar', 'u_ramkrishnapur', 5.1, 'village', 'rural', 'Azimnagar–Ramkrishnapur', 'আজিমনগর–রামকৃষ্ণপুর'],
  ['u_ramkrishnapur', 'harirampur', 5.5, 'village', 'rural', 'Ramkrishnapur–Harirampur', 'রামকৃষ্ণপুর–হরিরামপুর'],
  ['u_ramkrishnapur', 'u_lesraganj', 4.7, 'village', 'market', 'Ramkrishnapur–Lesraganj', 'রামকৃষ্ণপুর–লেছড়াগঞ্জ'],
  ['u_lesraganj', 'u_sutaluri', 5.3, 'village', 'rural', 'Lesraganj–Sutaluri Road', 'লেছড়াগঞ্জ–সুতালড়ী সড়ক'],
  ['u_sutaluri', 'u_gopinathpur', 4.8, 'village', 'rural', 'Sutaluri–Gopinathpur', 'সুতালড়ী–গোপীনাথপুর'],
  ['u_gopinathpur', 'harirampur', 5.6, 'district', 'rural', 'Gopinathpur–Harirampur', 'গোপীনাথপুর–হরিরামপুর'],
  ['u_gopinathpur', 'u_kanchanpur', 4.6, 'village', 'rural', 'Gopinathpur–Kanchanpur', 'গোপীনাথপুর–কাঞ্চনপুর'],
  ['u_kanchanpur', 'u_harukandi', 4.8, 'village', 'rural', 'Kanchanpur–Harukandi', 'কাঞ্চনপুর–হারুকান্দি'],
  ['u_harukandi', 'u_gala', 4.9, 'village', 'rural', 'Harukandi–Gala Road', 'হারুকান্দি–গালা সড়ক'],
  ['u_harukandi', 'harirampur', 6.2, 'district', 'rural', 'Harukandi–Harirampur', 'হারুকান্দি–হরিরামপুর'],
  ['u_kanchanpur', 'u_ulail', 8.9, 'district', 'rural', 'Kanchanpur–Ulail Link', 'কাঞ্চনপুর–উলাইল সংযোগ'],

  // --- Shibalaya (7 unions) ---
  ['shibalaya', 'u_teota', 6.2, 'district', 'market', 'Shibalaya–Teota Road', 'শিবালয়–তেওতা সড়ক'],
  ['shibalaya', 'u_shimulia', 6.1, 'district', 'rural', 'Shibalaya–Shimulia Road', 'শিবালয়–শিমুলিয়া সড়ক'],
  ['u_shimulia', 'u_arua', 5.1, 'village', 'rural', 'Shimulia–Arua Road', 'শিমুলিয়া–আরুয়া সড়ক'],
  ['u_arua', 'u_ulail', 4.8, 'village', 'rural', 'Arua–Ulail Road', 'আরুয়া–উলাইল সড়ক'],
  ['u_ulail', 'u_uthuli', 4.6, 'district', 'rural', 'Ulail–Uthuli Road', 'উলাইল–উথলী সড়ক'],
  ['u_uthuli', 'shibalaya', 4.9, 'highway', 'highway', 'Uthuli–Shibalaya (N5)', 'উথলী–শিবালয় মহাসড়ক'],
  ['u_uthuli', 'u_mahadebpur', 5.6, 'highway', 'highway', 'Uthuli–Mahadebpur (N5)', 'উথলী–মহাদেবপুর মহাসড়ক'],
  ['u_mahadebpur', 'u_baniajuri', 6.2, 'highway', 'highway', 'Mahadebpur–Baniajuri', 'মহাদেবপুর–বানিয়াজুরী সড়ক'],
  ['u_mahadebpur', 'ghior', 5.5, 'district', 'market', 'Mahadebpur–Ghior Road', 'মহাদেবপুর–ঘিওর সড়ক'],
  ['u_teota', 'u_baghutia', 8.8, 'district', 'rural', 'Teota–Baghutia Link', 'তেওতা–বাঘুটিয়া সড়ক'],

  // --- Ghior (7 unions) ---
  ['ghior', 'u_baniajuri', 4.1, 'district', 'highway', 'Ghior–Baniajuri Road', 'ঘিওর–বানিয়াজুরী সড়ক'],
  ['ghior', 'u_bortia', 4.8, 'district', 'rural', 'Ghior–Bortia Road', 'ঘিওর–বড়টিয়া সড়ক'],
  ['u_bortia', 'u_mahadebpur', 4.3, 'village', 'rural', 'Bortia–Mahadebpur Road', 'বড়টিয়া–মহাদেবপুর সড়ক'],
  ['u_bortia', 'u_nali', 4.4, 'village', 'rural', 'Bortia–Nali Road', 'বড়টিয়া–নালী সড়ক'],
  ['u_nali', 'u_poyla', 5.1, 'village', 'rural', 'Nali–Poyla Road', 'নালী–পয়লা সড়ক'],
  ['u_poyla', 'ghior', 4.3, 'district', 'rural', 'Poyla–Ghior Road', 'পয়লা–ঘিওর সড়ক'],
  ['u_poyla', 'u_singjuri', 4.7, 'village', 'rural', 'Poyla–Singjuri Road', 'পয়লা–সিংজুরী সড়ক'],
  ['u_singjuri', 'u_baliakhora', 4.1, 'village', 'rural', 'Singjuri–Baliakhora', 'সিংজুরী–বালিয়াখোড়া'],
  ['u_baliakhora', 'ghior', 4.6, 'district', 'rural', 'Baliakhora–Ghior Road', 'বালিয়াখোড়া–ঘিওর সড়ক'],
  ['u_baliakhora', 'u_garpara', 6.4, 'district', 'rural', 'Baliakhora–Garpara Link', 'বালিয়াখোড়া–গড়পাড়া সড়ক'],
  ['u_poyla', 'dalua', 4.6, 'village', 'rural', 'Poyla–Dalua Link', 'পয়লা–ডালুয়া সংযোগ'],

  // --- Daulatpur (8 unions) ---
  ['daulatpur', 'u_khalshi', 4.3, 'district', 'rural', 'Daulatpur–Khalshi Road', 'দৌলতপুর–খলশী সড়ক'],
  ['u_khalshi', 'u_nali', 4.8, 'district', 'rural', 'Khalshi–Nali Link', 'খলশী–নালী সংযোগ'],
  ['u_khalshi', 'u_baghutia', 6.8, 'district', 'rural', 'Khalshi–Baghutia Road', 'খলশী–বাঘুটিয়া সড়ক'],
  ['u_baghutia', 'u_jionpur', 5.2, 'village', 'rural', 'Baghutia–Jionpur Road', 'বাঘুটিয়া–জিয়নপুর সড়ক'],
  ['u_jionpur', 'daulatpur', 7.4, 'district', 'rural', 'Jionpur–Daulatpur Road', 'জিয়নপুর–দৌলতপুর সড়ক'],
  ['u_jionpur', 'u_bachamara', 5.8, 'village', 'rural', 'Jionpur–Bachamara Road', 'জিয়নপুর–বাচামারা সড়ক'],
  ['u_bachamara', 'u_charkatari', 5.6, 'village', 'rural', 'Bachamara–Charkatari', 'বাচামারা–চরকাটারী সড়ক'],
  ['u_kalia', 'bankara', 3.4, 'village', 'rural', 'Kalia–Bankara Road', 'কলিয়া–বানকারা সড়ক'],
  ['u_kalia', 'dhamsar', 4.9, 'village', 'rural', 'Kalia–Dhamsar Road', 'কলিয়া–ধামশ্বর সড়ক'],
  ['u_kalia', 'u_daragram', 6.5, 'district', 'rural', 'Kalia–Daragram Link', 'কলিয়া–দড়গ্রাম সংযোগ'],
  ['u_jionpur', 'paranpur', 4.6, 'village', 'rural', 'Jionpur–Paranpur Road', 'জিয়নপুর–পরানপুর সড়ক'],
  ['u_baghutia', 'ghoshpara', 5.2, 'village', 'rural', 'Baghutia–Ghoshpara Road', 'বাঘুটিয়া–ঘোষপাড়া সড়ক'],
];

export const EXTRA_UNION_EDGES: MapEdge[] = UNION_ROAD_TUPLES.map(
  ([from, to, _provisionalKm, roadClass, envType, labelEn, labelBn], idx) => ({
    id: `eu_${idx}_${from}_${to}`,
    from,
    to,
    roadClass,
    envType,
    width: roadClass === 'highway' ? 19.0 : roadClass === 'district' ? 14.5 : 11.8,
    labelEn,
    labelBn,
    speedLimitKmh: roadClass === 'highway' ? 75 : roadClass === 'district' ? 55 : 42,
    dataQuality: 'approximate_geometry',
    dataSource: 'generated_connector',
  })
);
