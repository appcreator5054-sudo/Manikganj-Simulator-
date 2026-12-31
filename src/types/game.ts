export type Language = 'en' | 'bn';

export type ScreenMode =
  | 'menu'
  | 'playing'
  | 'paused'
  | 'garage'
  | 'map'
  | 'missions'
  | 'settings'
  | 'cloud'
  | 'about'
  | 'mission_complete';

export type PlayMode = 'career' | 'free_drive';

export type TimeOfDay = 'day' | 'sunset' | 'night';

export type WeatherType = 'clear' | 'cloudy' | 'rain';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export type TrafficDensity = 'low' | 'medium' | 'high';

export type SimTimeMode = 'quick' | 'realistic';

export type DistanceScaleMode = 'playable' | 'realistic';

export type JobTier = 'local' | 'regional' | 'long_haul';

export type UnionUpazilaId =
  | 'manikganj_sadar'
  | 'singair'
  | 'saturia'
  | 'harirampur'
  | 'shibalaya'
  | 'ghior'
  | 'daulatpur';

/** Six selectable camera modes: two cockpit views, two rear chase views, rear-facing, and 3/4 side */
export type CameraMode = 'cabin' | 'close_cabin' | 'close' | 'distant' | 'rear' | 'side';

/** Four mutually exclusive selectable steering control styles */
export type ControlStyle = 'wheel' | 'buttons' | 'joystick' | 'tilt';

export type ButtonSize = 'small' | 'medium' | 'large';

export type OrientationPref = 'auto' | 'landscape' | 'portrait';

export type GearValue = 'R' | 'N' | '1' | '2' | '3' | '4' | '5';

export type PlaceType =
  | 'upazila'
  | 'union'
  | 'village'
  | 'landmark'
  | 'fuel'
  | 'bridge'
  | 'ghat'
  | 'highway_junction';

export type EnvironmentType =
  | 'urban'
  | 'market'
  | 'residential'
  | 'rural'
  | 'highway'
  | 'bridge';

export interface MapNode {
  id: string;
  nameEn: string;
  nameBn: string;
  type: PlaceType;
  /** Local 3D world X coordinate (meters) */
  x: number;
  /** Local 3D world Z coordinate (meters) */
  z: number;
  /** Approximate real-world latitude (for reference/GeoJSON alignment only) */
  approxLat: number;
  /** Approximate real-world longitude (for reference/GeoJSON alignment only) */
  approxLng: number;
  dataQuality: 'verified_place' | 'approximate_village';
  descriptionEn: string;
  descriptionBn: string;
  hasFuel?: boolean;
  hasRepair?: boolean;
  hasHospital?: boolean;
  elevation?: number;
  envType?: EnvironmentType;
  upazilaId?: UnionUpazilaId;
  upazilaEn?: string;
  upazilaBn?: string;
  unionEn?: string;
  unionBn?: string;
  isGateway?: boolean;
  isUnionCenter?: boolean;
  searchKeywords?: string;
}

export type RoadClass = 'highway' | 'district' | 'village' | 'bridge';

export interface MapEdge {
  id: string;
  from: string;
  to: string;
  roadClass: RoadClass;
  envType: EnvironmentType;
  width: number;
  labelEn: string;
  labelBn: string;
  speedLimitKmh: number;
  dataQuality: 'approximate_geometry' | 'imported_geojson';
  /** Data source distinguishing real OSM ways from generated connectors */
  dataSource?: 'osm' | 'generated_connector';
  /** Geographic road length in km (derived from projected metric coordinates) */
  distanceKm?: number;
  /** Scaled 3D world length in units (= distanceKm * UNITS_PER_KM * GAME_SCALE_RATIO) */
  scaledLengthUnits?: number;
  waypoints?: Array<{ x: number; z: number }>;
  isBridge?: boolean;
  bridgePeakY?: number;
  oneway?: boolean;
  osmId?: string;
}

export interface VehicleConfig {
  id: string;
  nameEn: string;
  nameBn: string;
  type:
    | 'covered_truck'
    | 'open_bed'
    | 'box_body'
    | 'flatbed'
    | 'heavy_cargo'
    | 'dump_truck'
    | 'tanker_truck'
    | 'long_trailer';
  price: number;
  defaultCabColor: string;
  defaultCargoColor: string;
  maxSpeedKmh: number;
  acceleration: number;
  braking: number;
  handling: number;
  fuelCapacityL: number;
  cargoCapacityTon: number;
  /** Unladen curb mass (kg) for realistic torque/inertia acceleration */
  massKg?: number;
  /** Natural engine braking deceleration (m/s^2) when throttle is released */
  engineBraking?: number;
  /** Aerodynamic drag coefficient multiplier */
  dragCoeff?: number;
  /** Engine rated power (HP) used for tuning & UI display */
  enginePowerHp?: number;
  /** Suspension spring stiffness multiplier */
  suspensionStiffness?: number;
  /** Tire grip / traction multiplier */
  traction?: number;
  /** Base steering sensitivity multiplier */
  steeringSensitivity?: number;
  /** Optional 5 forward gear speed ratios relative to maxSpeedKmh */
  gearRatios?: [number, number, number, number, number];
  /** Per-vehicle camera offset tuning for tailored cabin & exterior framing */
  cameraOffsets?: {
    cabinEye?: [number, number, number]; // [rightOffset, height, forwardOffset]
    closeCabinEye?: [number, number, number];
    chaseDist?: number;
    chaseHeight?: number;
    sideOffset?: [number, number, number];
  };
  /** Cab-over (forward control) trucks show flat nose, no long bonnet */
  isCabOver: boolean;
  /** Optional reference-inspired truck styling metadata */
  brand?: string;
  modelBadge?: string;
  visorText?: string;
  tarpColor?: string;
  containerColor?: string;
  containerBrand?: string;
  folkArt?: boolean;
  bumperStyle?: 'standard' | 'folk' | 'hazard' | 'sport_red' | 'aero';
  grilleStyle?: 'tata' | 'mercedes' | 'volvo' | 'scania' | 'daf' | 'ud' | 'eicher' | 'hino' | 'ashok' | 'mahindra';
  cabStyle?: 'standard' | 'high_roof' | 'bonnet_pickup' | 'prime_mover';
  axleCount?: 2 | 3 | 4;
  torqueNm?: number;
  plateText?: string;
  isContainer?: boolean;
  /** True for the free starter truck that is always owned and never purchasable */
  isDefault?: boolean;
  /** Optional static preview image URL (relative to Vite public base) */
  previewImage?: string;
  customGlbPath: string;
  glbConfig: {
    scale: number;
    forwardAxis: '+z' | '-z' | '+x' | '-x';
    /** Optional target length in meters used to auto-scale normalized GLB models */
    targetLengthM?: number;
    /** Optional extra vertical grounding tweak in meters (after bounding-box min.y = 0) */
    groundOffsetY?: number;
    wheelRadius: number;
    wheelPositions: Array<[number, number, number]>;
    cameraTarget: [number, number, number];
  };
}

export type CargoCategory =
  | 'market'
  | 'agriculture'
  | 'construction'
  | 'medical'
  | 'fuel'
  | 'cold_chain'
  | 'textile'
  | 'timber'
  | 'household'
  | 'courier'
  | 'backhaul'
  | 'machinery';

export type JobDifficulty = 'easy' | 'medium' | 'hard' | 'express';

export type JobPhase = 'pickup' | 'loading' | 'deliver' | 'unloading';

export type JobState =
  | 'AVAILABLE'
  | 'ACCEPTED'
  | 'JOB_ACCEPTED'
  | 'AT_LOADING_GARAGE'
  | 'POSITIONING_FOR_LOADING'
  | 'LOADING_CARGO'
  | 'EN_ROUTE_TO_PICKUP'
  | 'ENTERING_PICKUP'
  | 'LOADING'
  | 'CARGO_LOADED'
  | 'LEAVING_GARAGE'
  | 'IN_TRANSIT'
  | 'EN_ROUTE_TO_DESTINATION'
  | 'ENTERING_DESTINATION'
  | 'UNLOADING'
  | 'DELIVERY_COMPLETED'
  | 'COMPLETED';

export interface MissionDef {
  id: string;
  titleEn: string;
  titleBn: string;
  cargoEn: string;
  cargoBn: string;
  fromNodeId: string;
  toNodeId: string;
  pickupFacilityId?: string;
  pickupFacilityNameEn?: string;
  pickupFacilityNameBn?: string;
  deliveryFacilityId?: string;
  deliveryFacilityNameEn?: string;
  deliveryFacilityNameBn?: string;
  rewardBdt: number;
  cargoWeightTon: number;
  recommendedTime?: TimeOfDay;
  category: CargoCategory;
  /** Geographic road-network distance in km (from projected route) */
  distanceKm?: number;
  /** Scaled 3D gameplay distance in world units (= distanceKm * 1000 * 0.4) */
  scaledDistanceUnits?: number;
  /** Scaled gameplay distance in km (worldUnits / 1000) */
  scaledDistanceKm?: number;
  tier?: JobTier;
  upazilaRouteBn?: string;
  upazilaRouteEn?: string;
  estimatedFuelCostBdt?: number;
  estimatedTimeSec?: number;
  timeBonusBdt?: number;
  difficulty?: JobDifficulty;
  requiredTruckType?: VehicleConfig['type'];
  isProcedural?: boolean;
  templateId?: string;
}

export interface PlayerUpgrades {
  engine: number; // 0-3
  brakes: number; // 0-3
  fuelTank: number; // 0-3
}

export interface GameSettings {
  language: Language;
  graphics: GraphicsQuality;
  controlStyle: ControlStyle;
  steeringSensitivity: number; // 0.5 - 1.6
  buttonSize: ButtonSize;
  cameraMode: CameraMode;
  orientation: OrientationPref;
  timeOfDay: TimeOfDay;
  weather: WeatherType;
  cameraDistance: number;
  cameraHeight: number;
  cameraSmoothing: number; // 0.2 (tight) .. 1.0 (ultra smooth)
  masterVolume: number;
  engineVolume: number;
  hornVolume: number;
  ambientVolume: number;
  sfxVolume: number;
  muted: boolean;
  autoGear: boolean;
  trafficDensity: TrafficDensity;
  simMode: SimTimeMode;
  /** Starting union ID across all 65 unions, or 'random' */
  startUnionId?: string;
  /** Playable compressed travel vs realistic 1.0x road km */
  distanceScale?: DistanceScaleMode;
  /** Real landscape DeviceOrientation tilt steering */
  tiltSteeringEnabled?: boolean;
  /** Tilt steering sensitivity multiplier (0.5 - 2.0) */
  tiltSensitivity?: number;
  /** Tilt steering center dead zone (0.00 - 0.25 normalized) */
  tiltDeadZone?: number;
  /** Invert tilt steering direction */
  tiltInvert?: boolean;
  /** Neutral tilt calibration offset in degrees */
  tiltOffsetDeg?: number;
}

export interface PlayerSaveData {
  moneyBdt: number;
  ownedVehicles: string[];
  selectedVehicleId: string;
  cabColor: string;
  cargoColor: string;
  upgrades: PlayerUpgrades;
  completedMissionIds: string[];
  recentJobKeys?: string[];
  completedJobTokens?: string[];
  jobBoardSeed?: number;
  totalDeliveries: number;
  totalDistanceKm: number;
  fuelPercent: number;
  damagePercent: number;
  lastSafePos: { x: number; z: number; heading: number };
  settings: GameSettings;
  updatedAtIso: string;
}

export interface ActiveMissionState {
  mission: MissionDef;
  routeNodeIds: string[];
  routeEdgeIds?: string[];
  /** Total scaled 3D route units (= geographicKm * UNITS_PER_KM * GAME_SCALE_RATIO) */
  totalDistanceM: number;
  /** Remaining scaled 3D route units */
  remainingDistanceM: number;
  /** Geographic road distance in km */
  geographicDistanceKm?: number;
  /** Monotonically tracked forward route progress (scaled world units) */
  routeProgressUnits?: number;
  /** Forward odometer driven since job start (scaled world units, excludes reverse/off-route) */
  forwardOdometerUnits?: number;
  /** Whether the truck physically entered the pickup facility gate */
  enteredPickupFacility?: boolean;
  /** Whether cargo has been physically loaded */
  cargoLoaded?: boolean;
  /** Whether the truck physically entered the destination facility gate */
  enteredDestinationFacility?: boolean;
  /** Whether the truck followed the connected road route (prevents teleport spoofing) */
  routeFollowed?: boolean;
  /** Elapsed driving seconds since accept */
  elapsedSec?: number;
  /** Pickup/destination facility IDs */
  pickupFacilityId?: string;
  deliveryFacilityId?: string;
  startedAt: number;
  collisionsDuringMission: number;
  phase?: JobPhase;
  jobState?: JobState;
  loadingProgress?: number; // 0..1
  unloadingProgress?: number; // 0..1
  jobToken?: string;
  isClosedLoop?: boolean;
  isDestinationReachable?: boolean;
  routeError?: string | null;
  /** Exact owned vehicle ID locked to this job on accept (never auto-switched) */
  assignedVehicleId?: string;
}

export interface HudSnapshot {
  speedKmh: number;
  rpmRatio: number;
  gear: GearValue;
  fuelPercent: number;
  damagePercent: number;
  engineRunning: boolean;
  overloaded: boolean;
  cargoWeightTon: number;
  maxCargoTon: number;
  headlightsOn: boolean;
  wipersOn?: boolean;
  hazardOn?: boolean;
  leftIndicatorOn?: boolean;
  rightIndicatorOn?: boolean;
  wiperPhase?: number;
  rearDoorOpen?: number;
  rainIntensity?: number;
  adaptiveScale?: number;
  handbrakeOn: boolean;
  isReversing: boolean;
  playerX: number;
  playerZ: number;
  playerHeading: number;
  nearestPlaceNameEn: string;
  nearestPlaceNameBn: string;
  currentUpazilaEn?: string;
  currentUpazilaBn?: string;
  currentEnvType: EnvironmentType;
  nearFuelStation: boolean;
  nearRepairBay: boolean;
  activeRouteNodeIds: string[];
  destinationNodeId: string | null;
  remainingDistanceM: number;
  routeDistanceKm: number;
  traveledDistanceKm: number;
  remainingDistanceKm: number;
  nextTurnDistanceKm: number | null;
  etaSec: number | null;
  simMultiplier: number;
  nextNodeNameEn: string | null;
  nextNodeNameBn: string | null;
  upazilaRouteLabelEn?: string;
  upazilaRouteLabelBn?: string;
  perfWarning?: boolean;
  activeTrafficCount?: number;
  activeMission: ActiveMissionState | null;
  cameraMode: CameraMode;
  fps: number;
  steeringAngle: number;
  isBraking: boolean;
  isAccelerating: boolean;
  loadedChunks: number;
  totalChunks: number;
  /** Toggleable developer debug telemetry (hidden from normal gameplay HUD) */
  debug?: {
    speedMs: number;
    playerLat: number;
    playerLon: number;
    currentRoadEdgeId: string;
    currentRoadSource: 'osm' | 'generated_connector' | 'unknown';
    startNodeId: string | null;
    currentNodeId: string | null;
    nextNodeId: string | null;
    routeGeoKm: number;
    routeScaledUnits: number;
    forwardOdometerUnits: number;
    remainingScaledUnits: number;
    remainingGeoKm: number;
    progressPercent: number;
    distanceToDockUnits: number | null;
    jobState: JobState | 'FREE_DRIVE';
    isClosedLoop: boolean;
    isDestinationReachable: boolean;
    canLoadCargo: boolean;
    canUnloadCargo: boolean;
    routeError: string | null;
    offRouteDistanceUnits: number;
    elapsedJobSec: number;
    osmWaysLoaded: number;
    osmTotalGeoKm: number;
    osmComponents: number;
  };
}

export interface LeaderboardEntry {
  id: string;
  userId: string;
  displayName: string;
  deliveries: number;
  distanceKm: number;
  moneyBdt: number;
  updatedAt?: unknown;
}

export interface ImportedGeoJsonFeature {
  name: string;
  points: Array<{ x: number; z: number }>;
}

export interface MissionResultSummary {
  mission: MissionDef;
  rewardBdt: number;
  bonusBdt: number;
  damagePenaltyBdt: number;
  latePenaltyBdt?: number;
  fuelEstimateBdt?: number;
  totalEarnedBdt: number;
  durationSec: number;
  distanceKm: number;
}
