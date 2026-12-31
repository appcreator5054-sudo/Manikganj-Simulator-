/**
 * Central mapping of selectable trucks to the user's real uploaded engine recordings.
 *
 * Source recordings copied into public/assets/audio/ for Vite, GitHub Pages,
 * Cloudflare Pages, and Android APK bundling:
 * - diesel_heavy_idle.mp3  <- manshaofficial-diesel-car-engine-sound-111994_7a06ae30.mp3 (~30s steady heavy diesel chug)
 * - engine_cruise.mp3      <- spinopel-car-engine-noise-321224_6fc8b5ea.mp3 (~21s steady higher-RPM engine cruise)
 * - truck_start_moving.mp3 <- spinopel-truck-start-moving-290808_b8d1fa24.mp3 (~14s start-up & pull-away)
 * - vintage_truck_rev.mp3  <- spinopel-vintage-truck-driving-626427_cc41f1ff.mp3 (~3s vintage truck rev/driving burst)
 */
export interface TruckAudioProfile {
  vehicleId: string;
  labelEn: string;
  idleUrl: string;
  cruiseUrl: string;
  launchUrl: string;
  revUrl: string;
  basePitch: number;
  maxPitch: number;
  cruiseBasePitch: number;
  cruiseMaxPitch: number;
  idleGainScale: number;
  cruiseGainScale: number;
  launchGainScale: number;
  revGainScale: number;
}

export const AUDIO_ASSET_URLS = {
  dieselHeavyIdle: './assets/audio/diesel_heavy_idle.mp3',
  engineCruise: './assets/audio/engine_cruise.mp3',
  truckStartMoving: './assets/audio/truck_start_moving.mp3',
  vintageTruckRev: './assets/audio/vintage_truck_rev.mp3',
} as const;

export const TRUCK_AUDIO_PROFILES: Record<string, TruckAudioProfile> = {
  manikganj_express: {
    vehicleId: 'manikganj_express',
    labelEn: 'Heavy Diesel (Idle + Cruise + Start + Vintage Rev)',
    idleUrl: AUDIO_ASSET_URLS.dieselHeavyIdle,
    cruiseUrl: AUDIO_ASSET_URLS.engineCruise,
    launchUrl: AUDIO_ASSET_URLS.truckStartMoving,
    revUrl: AUDIO_ASSET_URLS.vintageTruckRev,
    basePitch: 0.9,
    maxPitch: 1.52,
    cruiseBasePitch: 0.78,
    cruiseMaxPitch: 1.48,
    idleGainScale: 0.95,
    cruiseGainScale: 0.72,
    launchGainScale: 0.85,
    revGainScale: 0.75,
  },
};

export function getTruckAudioProfile(vehicleId: string): TruckAudioProfile {
  return TRUCK_AUDIO_PROFILES[vehicleId] ?? TRUCK_AUDIO_PROFILES.manikganj_express;
}
