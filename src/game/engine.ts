import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { doesMissionRequireCover, getCargoSpecForMission } from '../data/cargoConfig';
import {
  FACILITY_BY_ID,
  distanceToFacilityDock,
  getFacilityForNode,
  isInsideFacilityYard,
  isOnAnyFacilityApron,
  LOGISTICS_FACILITIES,
  LogisticsFacility,
} from '../data/facilities';
import {
  DEFAULT_TRUCK_AVG_KMH,
  GAME_SCALE_RATIO,
  getCachedOsmRoadDataset,
  loadOsmRoadDatasetOnce,
  MAX_DOCKING_SPEED_MS,
  worldToLatLng,
  worldUnitsToGeographicKm,
} from '../data/geoScale';
import {
  ADJACENCY,
  distanceToNearestRoad,
  distanceToRouteNodes,
  findNearestNode,
  findSafeRoadsideSpot,
  getRiverDistanceAt,
  getRoadElevationAt,
  isOnAnyBridge,
  MAP_EDGES,
  MAP_NODES,
  MAP_WORLD_BOUNDS,
  NODE_MAP,
  RIVER_PATH,
  SECONDARY_BRIDGES,
} from '../data/manikganjMap';
import {
  computeRouteProgress,
  findWeightedShortestPath,
  getSpawnPoseForNode,
} from '../data/pathfinder';
import { VEHICLES } from '../data/vehicles';
import {
  ActiveMissionState,
  CameraMode,
  GameSettings,
  GearValue,
  HudSnapshot,
  JobState,
  MissionDef,
  MissionResultSummary,
  ScreenMode,
  TrafficDensity,
  VehicleConfig,
} from '../types/game';
import { SoundEngine } from './audio';
import { ChunkManager } from './chunkManager';
import {
  createArchBridge,
  createBusStandComplex,
  createCompactRoundaboutIsland,
  createConcreteBridge,
  createFuelStation,
  createHighwayGantry,
  createHospitalBuilding,
  createManikganjRoundabout,
  createPedestrianOverpass,
  createRiverBoat,
  createRoadsideSign,
  createTrafficVehicleModel,
  createTruckModel,
  PedestrianRig,
  TrafficVehicleKind,
  TruckRig,
  tryLoadCustomGlbTruck,
} from './models';
import { generateJunctionRoadSigns } from './roadSignSystem';
import { buildProceduralTextures, ProceduralTexturePack } from './textures';

export interface DrivingInputs {
  steer: number; // -1 left .. +1 right
  throttle: boolean;
  brake: boolean;
  reverse: boolean;
  handbrake: boolean;
  horn: boolean;
}

interface ColliderBox {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

interface DividerSegment {
  midX: number;
  midZ: number;
  sinA: number;
  cosA: number;
  localStartZ: number;
  localEndZ: number;
  halfW: number;
  height: number;
}

type TrafficYieldState =
  | 'NORMAL_DRIVING'
  | 'YIELD_REQUESTED'
  | 'CHECKING_SAFETY'
  | 'YIELDING'
  | 'YIELD_HOLD'
  | 'RETURN_CHECK';

interface OrientedCollider {
  x: number;
  z: number;
  heading: number;
  halfW: number;
  halfL: number;
}

type TrafficSpeedProfile = 'slow' | 'normal' | 'fast';

interface TrafficAgent {
  mesh: THREE.Group;
  kind: TrafficVehicleKind;
  speedProfile: TrafficSpeedProfile;
  edgeIndex: number;
  t: number;
  dir: 1 | -1;
  baseSpeed: number; // target cruise speed in m/s (km/h ÷ 3.6)
  accelRate: number;
  brakeRate: number;
  speed: number;
  baseLaneOffset: number;
  laneOffset: number;
  yieldTargetOffset: number;
  yieldState: TrafficYieldState;
  yieldStateTime: number;
  hornCooldown: number;
  x: number;
  z: number;
  heading: number;
  halfW: number;
  halfL: number;
  stoppedTime: number;
}

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _v1 = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _dummy = new THREE.Object3D();

const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.1;
const MAX_SUBSTEPS = 6;

const TRUCK_HALF_W = 1.25;
const TRUCK_HALF_L = 3.92;

/** Clearly distinct, mobile-safe active traffic counts (backed by object pool). */
const TRAFFIC_COUNTS: Record<TrafficDensity, number> = {
  low: 7,
  medium: 14,
  high: 24,
};

const GEAR_SPEED_CAPS_KMH: Record<GearValue, number> = {
  R: 28,
  N: 0,
  '1': 38,
  '2': 68,
  '3': 102,
  '4': 130,
  '5': 160,
};

function makeEmptyInputs(): DrivingInputs {
  return {
    steer: 0,
    throttle: false,
    brake: false,
    reverse: false,
    handbrake: false,
    horn: false,
  };
}

/**
 * Computes minimum translation vector (MTV) to push circle/OBB-approx player truck
 * cleanly out of an oriented traffic vehicle so trucks never shake or pass through.
 */
function resolveOrientedBoxOverlap(
  px: number,
  pz: number,
  pHalfW: number,
  pHalfL: number,
  tx: number,
  tz: number,
  tHeading: number,
  tHalfW: number,
  tHalfL: number
): { pushX: number; pushZ: number; nx: number; nz: number } | null {
  const sinH = Math.sin(tHeading);
  const cosH = Math.cos(tHeading);
  // Vector from traffic center to player center
  const dx = px - tx;
  const dz = pz - tz;
  // Project into traffic local frame: right=(cosH, -sinH), fwd=(sinH, cosH)
  const localRight = dx * cosH - dz * sinH;
  const localFwd = dx * sinH + dz * cosH;

  // Approximate player footprint as slightly conservative radius perpendicular to axis
  const pPad = (pHalfW + pHalfL) * 0.44;
  const overlapR = tHalfW + pHalfW - Math.abs(localRight);
  const overlapF = tHalfL + pPad - Math.abs(localFwd);
  if (overlapR <= 0 || overlapF <= 0) return null;

  if (overlapR < overlapF) {
    const sign = localRight >= 0 ? 1 : -1;
    const nx = cosH * sign;
    const nz = -sinH * sign;
    return { pushX: nx * (overlapR + 0.08), pushZ: nz * (overlapR + 0.08), nx, nz };
  } else {
    const sign = localFwd >= 0 ? 1 : -1;
    const nx = sinH * sign;
    const nz = cosH * sign;
    return { pushX: nx * (overlapF + 0.08), pushZ: nz * (overlapF + 0.08), nx, nz };
  }
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionComplete: (summary: MissionResultSummary) => void;
  onFuelChange: (fuelPercent: number) => void;
  onDamageChange: (damagePercent: number) => void;
}

export class ManikganjEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures: ProceduralTexturePack;
  public audio = new SoundEngine();
  private isSoftwareGl: boolean;

  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private skyDome!: THREE.Mesh;
  private skyUniforms!: {
    uTopColor: { value: THREE.Color };
    uMidColor: { value: THREE.Color };
    uHorizonColor: { value: THREE.Color };
    uSunDir: { value: THREE.Vector3 };
    uSunColor: { value: THREE.Color };
    uSunGlow: { value: number };
    uTime: { value: number };
    uCloudAmt: { value: number };
    uNightAmt: { value: number };
  };
  private nightLampMaterials: THREE.MeshBasicMaterial[] = [];
  private roadMaterials: THREE.MeshStandardMaterial[] = [];
  private terrainMesh: THREE.Mesh | null = null;
  private terrainTileSize = 160;
  private osmRoadLines: THREE.LineSegments | null = null;
  private sharedRibbonMat: THREE.MeshBasicMaterial | null = null;
  private waterMesh: THREE.Mesh | null = null;
  private boatMesh: THREE.Group | null = null;
  private boatBaseX = 0;
  private boatBaseZ = 0;
  private rainPoints: THREE.LineSegments | null = null;
  private rainUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0.52 },
  };
  private destBeacon: THREE.Group;
  private destDiamond!: THREE.Mesh;
  private routeRibbonGroup = new THREE.Group();
  private cargoDepotGroup = new THREE.Group();
  private loaderArmPivot = new THREE.Group();
  private activeCargoItems: THREE.Object3D[] = [];
  private animatedCargoCount = 0;

  private truckRig: TruckRig;
  private activeVehicle: VehicleConfig = VEHICLES[0];
  private cabColor = VEHICLES[0].defaultCabColor;
  private cargoColor = VEHICLES[0].defaultCargoColor;

  // Live cockpit mirror cameras & render targets (Android-throttled, zero recursion)
  private centerMirrorRT: THREE.WebGLRenderTarget;
  private leftMirrorRT: THREE.WebGLRenderTarget;
  private rightMirrorRT: THREE.WebGLRenderTarget;
  private centerMirrorCam: THREE.PerspectiveCamera;
  private leftMirrorCam: THREE.PerspectiveCamera;
  private rightMirrorCam: THREE.PerspectiveCamera;
  private mirrorFrameCounter = 0;
  private bgColor = new THREE.Color();
  private shadowDirty = true;
  private isContextLost = false;
  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.isContextLost = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
  };
  private handleContextRestored = () => {
    this.isContextLost = false;
    this.applyQualityPixelRatio();
    this.sunLight.shadow.needsUpdate = true;
    this.lastTime = performance.now();
    this.tick();
  };

  private colliders: ColliderBox[] = [];
  private facilityColliders: OrientedCollider[] = [];
  private roundaboutIslands: Array<{ x: number; z: number; radius: number }> = [];
  private staticPedestrians: PedestrianRig[] = [];
  private hubLandmarkExclusion: Array<{ x: number; z: number; radius: number }> = [];
  private dividerSegments: DividerSegment[] = [];
  private fuelStations: Array<{ x: number; z: number; nodeId: string }> = [];
  private repairBays: Array<{ x: number; z: number; nodeId: string }> = [];
  private traffic: TrafficAgent[] = [];
  private trafficPool: TrafficAgent[] = [];
  private chunkManager!: ChunkManager;

  // Physics state (fixed-timestep accumulator + render interpolation!)
  private px = -42;
  private pz = 2;
  private py = 0;
  private heading = Math.PI / 2; // Facing East (+X) along Manikganj-Dhaka Hwy
  private prevPx = -42;
  private prevPz = 2;
  private prevPy = 0;
  private prevHeading = Math.PI / 2;
  private renderX = -42;
  private renderZ = 2;
  private renderY = 0;
  private renderHeading = Math.PI / 2;
  private speed = 0; // m/s (forward positive)
  private throttlePos = 0; // gradual pedal/fuel-rack ramp 0..1
  private shiftTimer = 0; // brief clutch dip during gear shifts
  private steerAngle = 0;
  private wheelSpin = 0;
  private gear: GearValue = '1';
  private engineRunning = true;
  private headlightsOn = false;
  private wipersOn = false;
  private hazardOn = false;
  private leftIndicatorOn = false;
  private rightIndicatorOn = false;
  private engineTempNorm = 0.42;
  private wiperCycle = 0;
  private wiperAngle = 0.08;
  private rearDoorOpen = 0;
  private handbrakeOn = false;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private roadBumpOffset = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private garageOrbitYaw = 0.58;
  private garageOrbitPitch = 0.24;
  private garageOrbitDist = 9.8;
  private isLookDragging = false;
  private lookHoldTimer = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private shakeDuration = 0.22;
  private collisionCooldown = 0;
  private physicsAccum = 0;
  private adaptiveScale = 1.0;
  private lowFpsScaleTimer = 0;
  private highFpsRecoverTimer = 0;
  private isPageHidden = false;

  // Economy & progression mirrors
  private fuelPercent = 92;
  private damagePercent = 0;
  private engineUpgrade = 0;
  private brakeUpgrade = 0;
  private fuelUpgrade = 0;
  private totalDistanceM = 0;

  // Mission, duplicate-reward guard & GPS recalculation state
  private activeMission: ActiveMissionState | null = null;
  private completedJobTokens = new Set<string>();
  private destinationNodeId: string | null = null;
  private activeRouteNodeIds: string[] = [];
  private activeRouteEdgeIds: string[] = [];
  private routeTotalWorldM = 0;
  private routeTotalKm = 0;
  private routeTraveledWorldM = 0;
  private routeProgressUnits = 0;
  private forwardOdometerUnits = 0;
  private lastOffRouteDistUnits = 0;
  private lastCurrentEdgeId = 'none';
  private lastCurrentRoadSource: 'osm' | 'generated_connector' | 'unknown' = 'unknown';
  private lastStartNodeId: string | null = null;
  private lastIsDestinationReachable = true;
  private lastRouteError: string | null = null;
  private upazilaRouteLabelBn = '';
  private upazilaRouteLabelEn = '';
  private offRouteTimer = 0;
  private currentLoadTon = 0;

  // Loop & mode state
  private screenMode: ScreenMode = 'menu';
  private cameraMode: CameraMode = 'close';
  private settings: GameSettings;
  // Separate keyboard, touch, and tilt states so releasing a key/blur NEVER cancels a held touch pedal!
  private keyboardInputs: DrivingInputs = makeEmptyInputs();
  private touchInputs: DrivingInputs = makeEmptyInputs();
  private tiltSteer = 0;
  private effectiveInputs: DrivingInputs = makeEmptyInputs();

  private callbacks: EngineCallbacks;
  private frameId = 0;
  private disposed = false;
  private lastTime = 0;
  private hudAccum = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private currentFps = 60;
  private avgFrameMs = 16.6;
  private perfWarnTimer = 0;
  private perfWarning = false;
  private elapsedTime = 0;
  private camPos = new THREE.Vector3(-55, 8, 2);
  private camLook = new THREE.Vector3(-32, 2.5, 2);

  constructor(
    container: HTMLElement,
    initialSettings: GameSettings,
    initialState: {
      vehicleId: string;
      cabColor: string;
      cargoColor: string;
      fuelPercent: number;
      damagePercent: number;
      engineUpgrade: number;
      brakeUpgrade: number;
      fuelUpgrade: number;
      lastSafePos?: { x: number; z: number; heading: number };
    },
    callbacks: EngineCallbacks
  ) {
    this.container = container;
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;
    this.fuelPercent = initialState.fuelPercent;
    this.damagePercent = initialState.damagePercent;
    this.engineUpgrade = initialState.engineUpgrade;
    this.brakeUpgrade = initialState.brakeUpgrade;
    this.fuelUpgrade = initialState.fuelUpgrade;
    this.cabColor = initialState.cabColor;
    this.cargoColor = initialState.cargoColor;
    this.cameraMode = initialSettings.cameraMode || 'close';
    this.activeVehicle = VEHICLES.find((v) => v.id === initialState.vehicleId) ?? VEHICLES[0];

    if (initialState.lastSafePos) {
      this.px = initialState.lastSafePos.x;
      this.pz = initialState.lastSafePos.z;
      this.heading = initialState.lastSafePos.heading;
    } else if (initialSettings.startUnionId && initialSettings.startUnionId !== 'random') {
      const pose = getSpawnPoseForNode(initialSettings.startUnionId);
      this.px = pose.x;
      this.pz = pose.z;
      this.heading = pose.heading;
    } else {
      const pose = getSpawnPoseForNode('manikganj_sadar');
      this.px = pose.x;
      this.pz = pose.z;
      this.heading = pose.heading;
    }
    this.prevPx = this.renderX = this.px;
    this.prevPz = this.renderZ = this.pz;
    this.prevHeading = this.renderHeading = this.heading;

    // Detect software WebGL strictly by renderer string
    this.isSoftwareGl = (() => {
      try {
        const probe = document.createElement('canvas').getContext('webgl2');
        if (!probe) return true;
        const ext = probe.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : probe.RENDERER;
        const gpu = String(probe.getParameter(param));
        probe.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    const w = Math.max(container.clientWidth, 1);
    const h = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.applyQualityPixelRatio();
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && initialSettings.graphics !== 'low';
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(w, h);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, w / h, 0.5, 1320);

    // Lightweight cockpit mirror render targets (mirrored horizontally via UV repeat/offset)
    const makeMirrorRT = (rtW: number, rtH: number) => {
      const rt = new THREE.WebGLRenderTarget(rtW, rtH, {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        generateMipmaps: false,
        depthBuffer: true,
        stencilBuffer: false,
      });
      rt.texture.wrapS = THREE.RepeatWrapping;
      rt.texture.repeat.x = -1;
      rt.texture.offset.x = 1;
      return rt;
    };
    this.centerMirrorRT = makeMirrorRT(256, 128);
    this.leftMirrorRT = makeMirrorRT(128, 160);
    this.rightMirrorRT = makeMirrorRT(128, 160);
    this.centerMirrorCam = new THREE.PerspectiveCamera(50, 2, 0.6, 190);
    this.leftMirrorCam = new THREE.PerspectiveCamera(46, 0.8, 0.6, 150);
    this.rightMirrorCam = new THREE.PerspectiveCamera(46, 0.8, 0.6, 150);

    // Subtle PBR environment reflections
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.textures = buildProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Natural Bangladeshi daylight rig (soft warm sun key + natural sky/earth hemisphere fill)
    this.hemiLight = new THREE.HemisphereLight(0xd5e4f0, 0x545d42, 0.92);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(0xfff0d4, 1.78);
    this.sunLight.position.set(80, 120, 65);
    this.sunLight.castShadow = this.renderer.shadowMap.enabled;
    const shadowRes = initialSettings.graphics === 'ultra' ? 1536 : 1024;
    this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
    this.sunLight.shadow.camera.near = 12;
    this.sunLight.shadow.camera.far = 230;
    const d = 46;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0006;
    this.sunLight.shadow.normalBias = 0.025;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Procedural atmospheric Sky Dome shader (smooth gradient + drifting FBM cumulus clouds + sun/moon glow + faint stars)
    this.skyUniforms = {
      uTopColor: { value: new THREE.Color(0x2563b8) },
      uMidColor: { value: new THREE.Color(0x70b4eb) },
      uHorizonColor: { value: new THREE.Color(0xdbeafe) },
      uSunDir: { value: new THREE.Vector3(0.48, 0.72, 0.42).normalize() },
      uSunColor: { value: new THREE.Color(0xfff4c2) },
      uSunGlow: { value: 0.95 },
      uTime: { value: 0 },
      uCloudAmt: { value: 0.48 },
      uNightAmt: { value: 0.0 },
    };
    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.skyUniforms,
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTopColor;
        uniform vec3 uMidColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform vec3 uSunColor;
        uniform float uSunGlow;
        uniform float uTime;
        uniform float uCloudAmt;
        uniform float uNightAmt;
        varying vec3 vWorldPos;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
            mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 m = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p = m * p * 2.04 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.34, h));
          col = mix(col, uTopColor, smoothstep(0.28, 0.95, h));

          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          float halo = pow(sunDot, 16.0) * 0.3 * uSunGlow;
          float disc = smoothstep(0.9965, 0.9992, sunDot) * 1.15 * uSunGlow;
          col += uSunColor * (halo + disc);

          // Drifting cumulus clouds projected on dome above horizon
          if (dir.y > 0.03) {
            vec2 cuv = (dir.xz / (dir.y + 0.19)) * 1.35 + vec2(uTime * 0.012, uTime * 0.005);
            float n = fbm(cuv);
            float thresh = mix(0.62, 0.34, clamp(uCloudAmt, 0.0, 1.0));
            float cloudMask = smoothstep(thresh, thresh + 0.24, n);
            float horizonFade = smoothstep(0.03, 0.22, dir.y);
            vec3 cloudLit = mix(vec3(0.98, 0.99, 1.0), uSunColor * 1.05, pow(sunDot, 3.0) * 0.45);
            cloudLit = mix(cloudLit, vec3(0.18, 0.24, 0.36), uNightAmt * 0.85);
            vec3 cloudShade = mix(uHorizonColor * 0.9, uTopColor * 0.78, 0.28);
            vec3 cloudCol = mix(cloudShade, cloudLit, smoothstep(0.25, 0.85, n));
            col = mix(col, cloudCol, cloudMask * horizonFade * mix(0.75, 0.42, uNightAmt));
          }

          // Subtle crisp stars at night
          if (uNightAmt > 0.2 && dir.y > 0.08) {
            vec2 suv = floor(dir.xz / (dir.y + 0.35) * 190.0);
            float st = hash21(suv);
            float spark = smoothstep(0.992, 0.9995, st) * smoothstep(0.08, 0.35, dir.y) * uNightAmt;
            col += vec3(0.85, 0.92, 1.0) * spark * 0.85;
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(1180, 28, 18), skyMat);
    this.scene.add(this.skyDome);

    // Sleek low-profile destination marker (ground ring + floating diamond, NO glaring vertical cylinder!)
    this.destBeacon = new THREE.Group();
    const outerRing = new THREE.Mesh(
      new THREE.RingGeometry(5.2, 6.0, 40),
      new THREE.MeshBasicMaterial({
        color: 0x22c55e,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      })
    );
    outerRing.rotation.x = -Math.PI / 2;
    outerRing.position.y = 0.26;
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(3.2, 3.65, 36),
      new THREE.MeshBasicMaterial({
        color: 0x86efac,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.27;
    this.destDiamond = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.15, 0),
      new THREE.MeshStandardMaterial({
        color: 0x22c55e,
        emissive: 0x16a34a,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    this.destDiamond.position.y = 6.8;
    this.destBeacon.add(outerRing, innerRing, this.destDiamond);
    this.destBeacon.visible = false;
    this.scene.add(this.destBeacon);
    this.scene.add(this.routeRibbonGroup);
    this.buildCargoDepotProp();
    this.scene.add(this.cargoDepotGroup);
    this.audio.setVehicleProfile(this.activeVehicle.id);

    // Build Manikganj District World + Dynamic Chunk Scenery Manager
    this.buildWorld();
    this.chunkManager = new ChunkManager(
      this.scene,
      this.textures,
      this.fuelStations,
      this.settings.graphics,
      this.renderer.shadowMap.enabled,
      this.hubLandmarkExclusion,
      this.renderer.capabilities.getMaxAnisotropy()
    );
    this.chunkManager.updateAround(this.px, this.pz, this.heading);
    this.buildRainSystem();
    this.spawnTraffic();

    // Build player truck
    this.truckRig = createTruckModel(
      this.activeVehicle,
      this.cabColor,
      this.cargoColor,
      this.textures,
      this.renderer.shadowMap.enabled
    );
    this.py = getRoadElevationAt(this.px, this.pz);
    this.truckRig.root.position.set(this.px, this.py, this.pz);
    this.truckRig.root.rotation.y = this.heading;
    this.bindMirrorTextures();
    this.scene.add(this.truckRig.root);
    void tryLoadCustomGlbTruck(this.activeVehicle, this.truckRig, {
      allowShadows: this.renderer.shadowMap.enabled,
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
    });

    this.applyEnvironmentMood();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.audio.applySettings(this.settings);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.lastTime = performance.now();
    this.tick();
  }

  private handleVisibilityChange = () => {
    this.isPageHidden = document.hidden;
    if (!document.hidden) {
      this.lastTime = performance.now();
    }
  };

  private applyQualityPixelRatio() {
    if (this.isSoftwareGl) {
      this.renderer.setPixelRatio(1);
      return;
    }
    const q = this.settings.graphics;
    const dpr = window.devicePixelRatio || 1;
    const baseMaxPr =
      q === 'low'
        ? Math.min(dpr, 1.25)
        : q === 'medium'
        ? Math.min(dpr, 1.65)
        : q === 'high'
        ? Math.min(dpr, 2.0)
        : Math.min(dpr, 2.25);
    const effective = Math.max(1.0, baseMaxPr * this.adaptiveScale);
    this.renderer.setPixelRatio(effective);
  }

  private buildWorld() {
    // 1. Floating Bangladeshi Plain Terrain (4000×4000 plane recentered under player snapped to tile step)
    const terrainSize = 4000;
    const terrainGeo = new THREE.PlaneGeometry(terrainSize, terrainSize);
    const grassTex = this.textures.terrainGrass.clone();
    const tilesPerSide = Math.round(terrainSize / 32);
    this.terrainTileSize = terrainSize / tilesPerSide;
    grassTex.repeat.set(tilesPerSide, tilesPerSide);
    grassTex.needsUpdate = true;
    const terrainMat = new THREE.MeshStandardMaterial({
      map: grassTex,
      roughness: 0.96,
      metalness: 0.0,
    });
    const terrain = new THREE.Mesh(terrainGeo, terrainMat);
    terrain.rotation.x = -Math.PI / 2;
    terrain.position.y = -0.22;
    terrain.receiveShadow = true;
    this.terrainMesh = terrain;
    this.scene.add(terrain);

    // 2. Green Rice Paddy Patches anchored near the projected Sadar hub
    const sadar = NODE_MAP.manikganj_sadar ?? { x: 0, z: 0 };
    const paddyMat = new THREE.MeshStandardMaterial({
      map: this.textures.ricePaddy,
      roughness: 0.9,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const paddyOffsets = [
      [-280, -250, 130, 95],
      [-310, 270, 140, 90],
      [290, -290, 125, 100],
      [270, 310, 145, 115],
      [-480, -400, 180, 130],
      [-120, -410, 140, 110],
      [190, -470, 130, 100],
      [540, -200, 160, 130],
      [-540, 250, 150, 110],
      [-110, 400, 145, 95],
      [580, 280, 170, 120],
    ];
    for (const [ox, oz, w, d] of paddyOffsets) {
      const x = sadar.x + ox;
      const z = sadar.z + oz;
      if (getRiverDistanceAt(x, z) < 25) continue;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), paddyMat);
      m.rotation.x = -Math.PI / 2;
      m.rotation.z = (Math.random() - 0.5) * 0.25;
      m.position.set(x, -0.1, z);
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // 3. Kaliganga / Dhaleshwari River Ribbon beneath the Bridges
    const riverCurve = new THREE.CatmullRomCurve3(
      RIVER_PATH.map((p) => new THREE.Vector3(p.x, -0.8, p.z))
    );
    const riverSegs = 72;
    const riverVerts: number[] = [];
    const riverUvs: number[] = [];
    const riverIdx: number[] = [];
    for (let i = 0; i <= riverSegs; i++) {
      const t = i / riverSegs;
      const pt = riverCurve.getPoint(t);
      const tan = riverCurve.getTangent(t);
      const nx = -tan.z;
      const nz = tan.x;
      const nLen = Math.hypot(nx, nz) || 1;
      const halfW = 56 + Math.sin(t * Math.PI) * 14;
      riverVerts.push(pt.x + (nx / nLen) * halfW, -0.05, pt.z + (nz / nLen) * halfW);
      riverVerts.push(pt.x - (nx / nLen) * halfW, -0.05, pt.z - (nz / nLen) * halfW);
      riverUvs.push(0, t * 12, 1, t * 12);
      if (i < riverSegs) {
        const b = i * 2;
        riverIdx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const riverGeo = new THREE.BufferGeometry();
    riverGeo.setAttribute('position', new THREE.Float32BufferAttribute(riverVerts, 3));
    riverGeo.setAttribute('uv', new THREE.Float32BufferAttribute(riverUvs, 2));
    riverGeo.setIndex(riverIdx);
    riverGeo.computeVertexNormals();
    const riverMat = new THREE.MeshStandardMaterial({
      map: this.textures.water,
      roughness: 0.12,
      metalness: 0.48,
      envMapIntensity: 1.4,
    });
    this.waterMesh = new THREE.Mesh(riverGeo, riverMat);
    this.scene.add(this.waterMesh);

    // Traditional wooden boat cruising below the Kaliganga arch bridge
    const bridgeNode = NODE_MAP.kaliganga_bridge ?? { x: sadar.x + 2070, z: sadar.z + 520 };
    this.boatBaseX = bridgeNode.x;
    this.boatBaseZ = bridgeNode.z + 90;
    this.boatMesh = createRiverBoat();
    this.boatMesh.position.set(this.boatBaseX, 0.08, this.boatBaseZ);
    this.scene.add(this.boatMesh);

    // 4. Connected Road Network with earthen/gravel shoulders & fixed world alignment!
    // NOTE: Using a parent Group rotated around Y by atan2(dx, dz) with a child Plane rotated
    // around X by -PI/2 guarantees exact geometric match between roads, nodes, bridges, and GPS!
    const shoulderMat = new THREE.MeshStandardMaterial({
      color: 0x7c6f5a,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const roadHwMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadHighway,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.025,
      roughness: 0.84,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const roadDistMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadDistrict,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.028,
      roughness: 0.86,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const roadVilMat = new THREE.MeshStandardMaterial({
      map: this.textures.roadVillage,
      bumpMap: this.textures.roadBump,
      bumpScale: 0.035,
      roughness: 0.88,
      metalness: 0.03,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.roadMaterials.push(roadHwMat, roadDistMat, roadVilMat);

    // Cache road materials by road class + coarse repeat bucket (minimizes cloned textures & GPU binds)
    const roadMatCache = new Map<string, THREE.MeshStandardMaterial>();
    const getRoadMat = (roadClass: string, repeatY: number) => {
      const cls = roadClass === 'highway' ? 'hw' : roadClass === 'district' ? 'dist' : 'vil';
      const bucket = Math.max(4, Math.min(260, Math.round(repeatY / 10) * 10));
      const key = `${cls}_${bucket}`;
      let mat = roadMatCache.get(key);
      if (!mat) {
        const baseTex =
          cls === 'hw'
            ? this.textures.roadHighway
            : cls === 'dist'
            ? this.textures.roadDistrict
            : this.textures.roadVillage;
        const baseMat = cls === 'hw' ? roadHwMat : cls === 'dist' ? roadDistMat : roadVilMat;
        const tex = baseTex.clone();
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 16);
        tex.repeat.set(1, bucket);
        tex.needsUpdate = true;
        mat = baseMat.clone();
        mat.map = tex;
        roadMatCache.set(key, mat);
        this.roadMaterials.push(mat);
      }
      return mat;
    };

    // Collect raised highway Jersey-barrier divider transforms into InstancedMesh batches
    const divBaseMatrices: THREE.Matrix4[] = [];
    const divWallMatrices: THREE.Matrix4[] = [];
    const divReflectorMatrices: THREE.Matrix4[] = [];
    const divNoseMatrices: THREE.Matrix4[] = [];

    for (let edgeIdx = 0; edgeIdx < MAP_EDGES.length; edgeIdx++) {
      const edge = MAP_EDGES[edgeIdx];
      const a = NODE_MAP[edge.from];
      const b = NODE_MAP[edge.to];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const angle = Math.atan2(dx, dz);
      const midX = (a.x + b.x) / 2;
      const midZ = (a.z + b.z) / 2;

      if (edge.isBridge) {
        const bridge = createArchBridge(len, edge.width, edge.bridgePeakY ?? 6.2, this.textures);
        bridge.position.set(midX, 0, midZ);
        bridge.rotation.y = angle;
        this.scene.add(bridge);
        continue;
      }

      const roadGroup = new THREE.Group();
      roadGroup.position.set(midX, 0, midZ);
      roadGroup.rotation.y = angle;

      // Dusty earthen/gravel shoulders framing the worn asphalt road cleanly (micro-stagger prevents coplanar flashing)
      const shoulderPad = edge.roadClass === 'highway' ? 4.4 : edge.roadClass === 'district' ? 3.2 : 2.6;
      const shoulder = new THREE.Mesh(
        new THREE.PlaneGeometry(edge.width + shoulderPad, len + 3.0),
        shoulderMat
      );
      shoulder.rotation.x = -Math.PI / 2;
      shoulder.position.y = 0.03 + (edgeIdx % 3) * 0.004;
      shoulder.receiveShadow = true;
      roadGroup.add(shoulder);

      const mat = getRoadMat(edge.roadClass, Math.max(1, Math.round(len / 28)));
      const roadGeo = new THREE.PlaneGeometry(edge.width, len + 3.0);
      const road = new THREE.Mesh(roadGeo, mat);
      road.rotation.x = -Math.PI / 2;
      road.position.y = 0.095 + (edgeIdx % 7) * 0.005;
      road.receiveShadow = true;
      roadGroup.add(road);

      // Raised concrete Jersey-barrier median divider ONLY on wide multi-lane highways!
      // District/main two-lane roads and village roads use painted markings (NO raised center concrete).
      if (edge.roadClass === 'highway' && edge.width >= 17 && len > 92) {
        const blockLen = 4.6;
        const startMargin = 32;
        const usable = len - startMargin * 2;
        const nBlocks = Math.min(480, Math.max(0, Math.floor(usable / blockLen)));
        const sinA = Math.sin(angle);
        const cosA = Math.cos(angle);
        let runStartZ: number | null = null;
        let runEndZ = 0;
        let runIdx = 0;
        const closeRun = () => {
          if (runStartZ === null) return;
          this.dividerSegments.push({
            midX,
            midZ,
            sinA,
            cosA,
            localStartZ: runStartZ,
            localEndZ: runEndZ,
            halfW: 0.44,
            height: 1.12,
          });
          // Reflective yellow safety end-cap noses so highway divider ends are clear from afar
          for (const endZ of [runStartZ, runEndZ]) {
            _dummy.position.set(midX + sinA * endZ, 0.52, midZ + cosA * endZ);
            _dummy.rotation.set(0, angle, 0);
            _dummy.scale.set(1, 1, 1);
            _dummy.updateMatrix();
            divNoseMatrices.push(_dummy.matrix.clone());
          }
          runStartZ = null;
          runIdx = 0;
        };
        for (let bi = 0; bi < nBlocks; bi++) {
          const zLocal = -len / 2 + startMargin + bi * blockLen + blockLen * 0.5;
          const wx = midX + sinA * zLocal;
          const wz = midZ + cosA * zLocal;
          const skip = isOnAnyBridge(wx, wz) || getRiverDistanceAt(wx, wz) < 12;
          if (skip) {
            closeRun();
            continue;
          }
          if (runStartZ === null) runStartZ = zLocal - 2.15;
          runEndZ = zLocal + 2.15;

          // Wide concrete footing curb (0.86m wide, 0.34m tall)
          _dummy.position.set(wx, 0.25, wz);
          _dummy.rotation.set(0, angle, 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          divBaseMatrices.push(_dummy.matrix.clone());

          // Upper tapered Jersey barrier wall (visible clearly from truck cabin!)
          _dummy.position.set(wx, 0.78, wz);
          _dummy.updateMatrix();
          divWallMatrices.push(_dummy.matrix.clone());

          // Amber reflective safety marker along top of barrier every block
          if (runIdx % 2 === 0) {
            _dummy.position.set(wx, 1.18, wz);
            _dummy.updateMatrix();
            divReflectorMatrices.push(_dummy.matrix.clone());
          }
          runIdx++;
        }
        closeRun();
      }

      this.scene.add(roadGroup);
    }

    if (divBaseMatrices.length > 0) {
      const baseGeo = new THREE.BoxGeometry(0.86, 0.34, 4.35);
      const baseMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.92 });
      const instBase = new THREE.InstancedMesh(baseGeo, baseMat, divBaseMatrices.length);
      divBaseMatrices.forEach((m, idx) => instBase.setMatrixAt(idx, m));
      instBase.computeBoundingSphere();
      this.scene.add(instBase);
    }
    if (divWallMatrices.length > 0) {
      const wallGeo = new THREE.BoxGeometry(0.46, 0.78, 4.3);
      const wallMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.84 });
      const instWall = new THREE.InstancedMesh(wallGeo, wallMat, divWallMatrices.length);
      divWallMatrices.forEach((m, idx) => instWall.setMatrixAt(idx, m));
      instWall.computeBoundingSphere();
      this.scene.add(instWall);
    }
    if (divReflectorMatrices.length > 0) {
      const refGeo = new THREE.BoxGeometry(0.24, 0.14, 0.52);
      const refMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
      const instRef = new THREE.InstancedMesh(refGeo, refMat, divReflectorMatrices.length);
      divReflectorMatrices.forEach((m, idx) => instRef.setMatrixAt(idx, m));
      instRef.computeBoundingSphere();
      this.scene.add(instRef);
    }
    if (divNoseMatrices.length > 0) {
      const noseGeo = new THREE.CylinderGeometry(0.32, 0.42, 1.04, 8);
      const noseMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.55 });
      const instNose = new THREE.InstancedMesh(noseGeo, noseMat, divNoseMatrices.length);
      divNoseMatrices.forEach((m, idx) => instNose.setMatrixAt(idx, m));
      instNose.computeBoundingSphere();
      this.scene.add(instNose);
    }

    // Secondary concrete river bridges wherever district roads cross the Kaliganga River
    for (const sb of SECONDARY_BRIDGES) {
      const bridge = createConcreteBridge(sb.length, sb.width, sb.peakY, this.textures);
      bridge.position.set(sb.midX, 0, sb.midZ);
      bridge.rotation.y = sb.angle;
      this.scene.add(bridge);
    }

    // Smooth asphalt junction pads sized to match the widened roads cleanly
    const juncMat = new THREE.MeshStandardMaterial({
      color: 0x3b424c,
      roughness: 0.86,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.roadMaterials.push(juncMat);
    for (const n of MAP_NODES) {
      if (n.type === 'bridge') continue;
      if (n.id === 'manikganj_sadar') {
        const rb = createManikganjRoundabout(this.textures, 22, 8.2);
        rb.position.set(n.x, 0, n.z);
        this.scene.add(rb);
        this.roundaboutIslands.push({ x: n.x, z: n.z, radius: 8.4 });
        this.hubLandmarkExclusion.push({ x: n.x, z: n.z, radius: 24 });
        continue;
      }
      const rad = n.type === 'upazila' ? 17.5 : 11.5;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(rad, 24), juncMat);
      disc.rotation.x = -Math.PI / 2;
      disc.position.set(n.x, 0.145, n.z);
      disc.receiveShadow = true;
      this.scene.add(disc);
      if (n.type === 'upazila') {
        const isl = createCompactRoundaboutIsland(4.0);
        isl.position.set(n.x, 0, n.z);
        this.scene.add(isl);
        this.roundaboutIslands.push({ x: n.x, z: n.z, radius: 4.2 });
        this.hubLandmarkExclusion.push({ x: n.x, z: n.z, radius: 19 });
      }
    }

    // 5. Key Static Bangladeshi Landmarks (positioned relative to real projected hubs!)
    const hospital = createHospitalBuilding(this.textures);
    const hx = sadar.x + 32;
    const hz = sadar.z - 46;
    hospital.position.set(hx, 0, hz);
    this.scene.add(hospital);
    // Collide with main building & pharmacy annex while leaving emergency gate driveway open
    this.colliders.push({ x: hx - 2, z: hz - 2.5, halfW: 17, halfD: 7.0 });
    this.colliders.push({ x: hx + 16.2, z: hz + 10.5, halfW: 5.2, halfD: 4.2 });
    this.hubLandmarkExclusion.push({ x: hx, z: hz + 6, radius: 34 });
    const hPeds = hospital.userData.pedestrians as PedestrianRig[] | undefined;
    if (hPeds) {
      for (const p of hPeds) {
        p.baseX += hx;
        p.baseZ += hz;
        this.staticPedestrians.push(p);
      }
    }

    // Manikganj Sadar Bus Stand Terminal Complex (placed cleanly off public roads & landmarks)
    let busSeed = 2026;
    const busRng = () => {
      busSeed = (busSeed * 1664525 + 1013904223) >>> 0;
      return busSeed / 4294967296;
    };
    const busCandidates: Array<[number, number, number]> = [
      [sadar.x - 42, sadar.z + 52, Math.PI],
      [sadar.x + 56, sadar.z + 56, Math.PI],
      [sadar.x - 52, sadar.z - 48, 0],
      [sadar.x + 68, sadar.z - 22, -Math.PI / 2],
      [sadar.x - 78, sadar.z + 24, Math.PI / 2],
    ];
    let bx = sadar.x - 42;
    let bz = sadar.z + 52;
    let bRot = Math.PI;
    for (const [cx, cz, crot] of busCandidates) {
      const rd = distanceToNearestRoad(cx, cz);
      const clearRoad = rd.distance >= rd.edge.width * 0.5 + 18;
      const clearHosp = Math.hypot(cx - hx, cz - hz) > 48;
      const clearFac = LOGISTICS_FACILITIES.every(
        (f) => Math.hypot(cx - f.x, cz - f.z) > Math.max(f.width, f.depth) * 0.5 + 26
      );
      if (clearRoad && clearHosp && clearFac && !isOnAnyBridge(cx, cz) && getRiverDistanceAt(cx, cz) > 22) {
        bx = cx;
        bz = cz;
        bRot = crot;
        break;
      }
    }
    const busStand = createBusStandComplex(this.textures, busRng);
    busStand.position.set(bx, 0, bz);
    busStand.rotation.y = bRot;
    this.scene.add(busStand);
    this.hubLandmarkExclusion.push({ x: bx, z: bz, radius: 34 });
    // Rear ticket counter building collider (leaves bus bays & apron open for driving!)
    const bSin = Math.sin(bRot);
    const bCos = Math.cos(bRot);
    const rearCx = bx + bSin * -12.2;
    const rearCz = bz + bCos * -12.2;
    this.colliders.push({
      x: rearCx,
      z: rearCz,
      halfW: Math.abs(bCos) > 0.5 ? 19 : 3.2,
      halfD: Math.abs(bCos) > 0.5 ? 3.2 : 19,
    });
    const bsPeds = busStand.userData.pedestrians as PedestrianRig[] | undefined;
    if (bsPeds) {
      for (const p of bsPeds) {
        const lx = p.baseX;
        const lz = p.baseZ;
        p.baseX = bx + lx * bCos + lz * bSin;
        p.baseZ = bz - lx * bSin + lz * bCos;
        const dx = p.dirX;
        const dz = p.dirZ;
        p.dirX = dx * bCos + dz * bSin;
        p.dirZ = -dx * bSin + dz * bCos;
        this.staticPedestrians.push(p);
      }
    }

    const dhakaGate = NODE_MAP.dhaka_gate;
    if (bridgeNode && NODE_MAP.manikganj_sadar) {
      const sbEdge = MAP_EDGES.find((e) => e.id === 'e_sadar_bridge');
      const hwSpan = (sbEdge?.width ?? 20) + 1.2;
      const dx = bridgeNode.x - sadar.x;
      const dz = bridgeNode.z - sadar.z;
      const ang = Math.atan2(dx, dz);
      const gantry = createHighwayGantry(this.textures, 'মানিকগঞ্জ', 'Manikganj', 'সিংগাইর', 'Singair', hwSpan);
      gantry.position.set(sadar.x + dx * 0.17, 0, sadar.z + dz * 0.17);
      gantry.rotation.y = ang;
      this.scene.add(gantry);

      const overpass = createPedestrianOverpass(this.textures, hwSpan);
      overpass.position.set(sadar.x + dx * 0.22, 0, sadar.z + dz * 0.22);
      overpass.rotation.y = ang;
      this.scene.add(overpass);
    }
    if (dhakaGate && NODE_MAP.singair) {
      const sdEdge = MAP_EDGES.find((e) => e.id === 'e_singair_dhaka');
      const hwSpan = (sdEdge?.width ?? 20) + 1.2;
      const sing = NODE_MAP.singair;
      const dx = dhakaGate.x - sing.x;
      const dz = dhakaGate.z - sing.z;
      const gantry2 = createHighwayGantry(this.textures, 'সাভার', 'Savar', 'ঢাকা', 'Dhaka', hwSpan);
      gantry2.position.set(sing.x + dx * 0.72, 0, sing.z + dz * 0.72);
      gantry2.rotation.y = Math.atan2(dx, dz);
      this.scene.add(gantry2);
    }

    // Build bounded gameplay-only Pickup & Delivery Logistics Facilities (off public road asphalt)
    this.buildLogisticsFacilities();

    // Deterministic road-graph-driven green directional signs (verified reachable branch targets only)
    const generatedSigns = generateJunctionRoadSigns(48);
    for (const sp of generatedSigns) {
      const sign = createRoadsideSign(this.textures, sp.lines);
      sign.position.set(sp.x, 0, sp.z);
      sign.rotation.y = sp.rotY;
      this.scene.add(sign);
    }

    // Load bundled OpenStreetMap GeoJSON road dataset ONCE and render cached reference overlay
    void loadOsmRoadDatasetOnce().then((ds) => {
      if (this.disposed || ds.ways.length === 0) return;
      const verts: number[] = [];
      for (let wi = 0; wi < ds.ways.length; wi++) {
        const pts = ds.ways[wi].worldPoints;
        for (let i = 1; i < pts.length; i++) {
          verts.push(pts[i - 1].x, 0.01, pts[i - 1].z, pts[i].x, 0.01, pts[i].z);
        }
      }
      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
      const lineMat = new THREE.LineBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.28,
      });
      this.osmRoadLines = new THREE.LineSegments(lineGeo, lineMat);
      this.osmRoadLines.frustumCulled = false;
      this.scene.add(this.osmRoadLines);
    });

    // Fuel Stations (and Repair Bays) strictly placed off EVERY road, bridge & river!
    for (const n of MAP_NODES) {
      if (!n.hasFuel) continue;
      const prefX = n.x + (n.id === 'manikganj_sadar' ? 24 : 22);
      const prefZ = n.z + (n.id === 'manikganj_sadar' ? 26 : -22);
      const rdCheck = distanceToNearestRoad(prefX, prefZ);
      const safe =
        rdCheck.distance >= rdCheck.edge.width * 0.5 + 10.5 &&
        !isOnAnyBridge(prefX, prefZ) &&
        getRiverDistanceAt(prefX, prefZ) >= 16
          ? { x: prefX, z: prefZ }
          : findSafeRoadsideSpot(n.x, n.z, 11.5, 22);
      const fx = safe.x;
      const fz = safe.z;
      this.fuelStations.push({ x: fx, z: fz, nodeId: n.id });
      if (n.hasRepair) {
        this.repairBays.push({ x: fx, z: fz, nodeId: n.id });
      }
      const fs = createFuelStation(this.textures);
      fs.position.set(fx, 0, fz);
      this.scene.add(fs);
      // Collide only with canopy pillars, back service office & totem pole so trucks drive freely into bays
      this.colliders.push({ x: fx - 6.0, z: fz + 1.0, halfW: 0.7, halfD: 4.0 });
      this.colliders.push({ x: fx + 6.0, z: fz + 1.0, halfW: 0.7, halfD: 4.0 });
      this.colliders.push({ x: fx, z: fz - 8.2, halfW: 6.2, halfD: 2.3 });
      this.colliders.push({ x: fx - 9.8, z: fz + 8.6, halfW: 0.6, halfD: 0.6 });
    }

    // 6. Streetlamps & Electric Poles strictly clear of ALL intersecting roads, bridges & junctions
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.75 });
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xfde68a });
    this.nightLampMaterials.push(bulbMat);

    const poleGeo = new THREE.CylinderGeometry(0.14, 0.22, 8.2, 6);
    const poleList: Array<{ x: number; z: number; rotY: number }> = [];
    for (const edge of MAP_EDGES) {
      if (edge.isBridge) continue;
      const a = NODE_MAP[edge.from];
      const b = NODE_MAP[edge.to];
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      const nx = -dz / len;
      const nz = dx / len;
      const step = edge.roadClass === 'highway' ? 110 : 165;
      const count = Math.min(28, Math.floor(len / step));
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const px = a.x + dx * t + nx * (edge.width / 2 + 2.8);
        const pz = a.z + dz * t + nz * (edge.width / 2 + 2.8);
        if (getRiverDistanceAt(px, pz) < 12) continue;
        if (isOnAnyBridge(px, pz)) continue;
        const nearAny = distanceToNearestRoad(px, pz);
        if (nearAny.distance < nearAny.edge.width * 0.5 + 1.8) continue;
        if (MAP_NODES.some((n) => n.type !== 'bridge' && Math.hypot(px - n.x, pz - n.z) < 15.5)) {
          continue;
        }
        poleList.push({ x: px, z: pz, rotY: Math.atan2(dx, dz) });
      }
    }
    const polesInst = new THREE.InstancedMesh(poleGeo, poleMat, poleList.length);
    const bulbGeo = new THREE.SphereGeometry(0.32, 6, 6);
    const bulbsInst = new THREE.InstancedMesh(bulbGeo, bulbMat, poleList.length);
    poleList.forEach((p, idx) => {
      _dummy.position.set(p.x, 4.1, p.z);
      _dummy.rotation.set(0, p.rotY, 0);
      _dummy.scale.setScalar(1);
      _dummy.updateMatrix();
      polesInst.setMatrixAt(idx, _dummy.matrix);
      _dummy.position.set(p.x, 8.2, p.z);
      _dummy.updateMatrix();
      bulbsInst.setMatrixAt(idx, _dummy.matrix);
    });
    polesInst.computeBoundingSphere();
    bulbsInst.computeBoundingSphere();
    this.scene.add(polesInst, bulbsInst);
  }

  /**
   * Builds bounded drive-through pickup & delivery logistics garages off public roads:
   * concrete apron, wide 20m gate, left-side warehouse shed & loading dock canopy,
   * interior truck Parking Bay (cyan outline), and parallel yellow Cargo Loading Zone.
   */
  private buildLogisticsFacilities() {
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x4b5563,
      roughness: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    const bayLineMat = new THREE.MeshBasicMaterial({
      color: 0xfacc15,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    const parkLineMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    const wallMat = new THREE.MeshStandardMaterial({ color: 0xb8b2a6, roughness: 0.92 });
    const shedMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.78 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.65, metalness: 0.25 });
    const dockMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85 });
    const pillarMat = new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.6 });

    for (const fac of LOGISTICS_FACILITIES) {
      const grp = new THREE.Group();
      grp.position.set(fac.x, 0, fac.z);
      grp.rotation.y = fac.rotationY;

      const sinR = Math.sin(fac.rotationY);
      const cosR = Math.cos(fac.rotationY);
      const addOrientedCol = (lx: number, lz: number, halfW: number, halfL: number) => {
        this.facilityColliders.push({
          x: fac.x + lx * cosR + lz * sinR,
          z: fac.z - lx * sinR + lz * cosR,
          heading: fac.rotationY,
          halfW,
          halfL,
        });
      };

      // Concrete turning apron & yard floor
      const apron = new THREE.Mesh(new THREE.PlaneGeometry(fac.width, fac.depth), apronMat);
      apron.rotation.x = -Math.PI / 2;
      apron.position.y = 0.06;
      apron.receiveShadow = true;
      grp.add(apron);

      // Wide entrance/exit driveway apron connecting straight out to the road edge
      const driveLen = 18;
      const driveway = new THREE.Mesh(new THREE.PlaneGeometry(fac.gateWidth - 2, driveLen), apronMat);
      driveway.rotation.x = -Math.PI / 2;
      driveway.position.set(0, 0.055, fac.depth * 0.5 + driveLen * 0.5 - 1);
      grp.add(driveway);

      // Cyan Truck Parking Bay (inside rear of yard at local x: -4.5, z: -18.5)
      const parkRing = new THREE.Mesh(new THREE.PlaneGeometry(6.8, 12.6), parkLineMat);
      parkRing.rotation.x = -Math.PI / 2;
      parkRing.position.set(-4.5, 0.072, -18.5);
      const parkInner = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 11.6), apronMat);
      parkInner.rotation.x = -Math.PI / 2;
      parkInner.position.set(-4.5, 0.077, -18.5);
      grp.add(parkRing, parkInner);

      // Yellow Cargo Loading / Unloading Zone beside warehouse dock (local x: -4.5, z: +2.5)
      const bayRing = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 15.2), bayLineMat);
      bayRing.rotation.x = -Math.PI / 2;
      bayRing.position.set(-4.5, 0.075, 2.5);
      const bayInner = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 14.0), apronMat);
      bayInner.rotation.x = -Math.PI / 2;
      bayInner.position.set(-4.5, 0.08, 2.5);
      grp.add(bayRing, bayInner);

      // Bounded low perimeter walls with wide 20m open front entrance/exit gate!
      const wallH = 1.65;
      const wallT = 0.6;
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(fac.width, wallH, wallT), wallMat);
      backWall.position.set(0, wallH * 0.5, -fac.depth * 0.5);
      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, fac.depth), wallMat);
      leftWall.position.set(-fac.width * 0.5, wallH * 0.5, 0);
      const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallT, wallH, fac.depth), wallMat);
      rightWall.position.set(fac.width * 0.5, wallH * 0.5, 0);
      grp.add(backWall, leftWall, rightWall);

      addOrientedCol(0, -fac.depth * 0.5, fac.width * 0.5, wallT * 0.5);
      addOrientedCol(-fac.width * 0.5, 0, wallT * 0.5, fac.depth * 0.5);
      addOrientedCol(fac.width * 0.5, 0, wallT * 0.5, fac.depth * 0.5);

      const halfGate = fac.gateWidth * 0.5;
      const frontSideW = Math.max(4, fac.width * 0.5 - halfGate);
      for (const side of [-1, 1]) {
        const fwX = side * (halfGate + frontSideW * 0.5);
        const fw = new THREE.Mesh(new THREE.BoxGeometry(frontSideW, wallH, wallT), wallMat);
        fw.position.set(fwX, wallH * 0.5, fac.depth * 0.5);
        const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.15, 4.0, 1.15), pillarMat);
        pillar.position.set(side * (halfGate + 0.4), 2.0, fac.depth * 0.5);
        grp.add(fw, pillar);
        addOrientedCol(fwX, fac.depth * 0.5, frontSideW * 0.5, wallT * 0.5);
      }

      // Parallel Warehouse Shed + Raised Loading Dock on left side (local x = -19.0, z = +1.5)
      const shedW = 8.4;
      const shedD = 26;
      const shedX = -fac.width * 0.5 + shedW * 0.5 + 1.8;
      const shedZ = 1.5;
      const shed = new THREE.Mesh(new THREE.BoxGeometry(shedW, 5.8, shedD), shedMat);
      shed.position.set(shedX, 2.9, shedZ);
      shed.castShadow = this.renderer.shadowMap.enabled;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(shedW + 2.8, 0.45, shedD + 1.6), roofMat);
      roof.position.set(shedX + 0.7, 6.0, shedZ);
      const dock = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.95, 18), dockMat);
      dock.position.set(shedX + shedW * 0.5 + 1.5, 0.475, 2.5);
      grp.add(shed, roof, dock);

      addOrientedCol(shedX, shedZ, shedW * 0.5, shedD * 0.5);

      this.scene.add(grp);
    }
  }

  private buildRainSystem() {
    // GPU-animated slanted rain streaks (zero per-vertex CPU updates per frame!)
    const count = 950;
    const positions = new Float32Array(count * 2 * 3);
    const seeds = new Float32Array(count * 2);
    const tops = new Float32Array(count * 2);
    const streakLen = 1.85;
    const slantX = 0.28;
    const boxW = 92;
    const boxH = 42;
    for (let i = 0; i < count; i++) {
      const rx = (Math.random() - 0.5) * boxW;
      const ry = Math.random() * boxH;
      const rz = (Math.random() - 0.5) * boxW;
      const seed = Math.random();
      const idx = i * 6;
      // Bottom endpoint
      positions[idx] = rx;
      positions[idx + 1] = ry;
      positions[idx + 2] = rz;
      // Top endpoint (wind-slanted)
      positions[idx + 3] = rx + slantX;
      positions[idx + 4] = ry + streakLen;
      positions[idx + 5] = rz + 0.14;
      seeds[i * 2] = seed;
      seeds[i * 2 + 1] = seed;
      tops[i * 2] = 0;
      tops[i * 2 + 1] = 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geo.setAttribute('aTop', new THREE.BufferAttribute(tops, 1));
    const mat = new THREE.ShaderMaterial({
      uniforms: this.rainUniforms,
      vertexShader: `
        attribute float aSeed;
        attribute float aTop;
        uniform float uTime;
        varying float vAlpha;
        void main() {
          vec3 pos = position;
          float speed = 34.0 + aSeed * 16.0;
          float h = 42.0;
          float baseY = mod(pos.y - uTime * speed, h);
          pos.y = baseY + aTop * 1.9;
          pos.x += aTop * 0.28;
          vAlpha = mix(0.24, 0.72, aTop) * smoothstep(0.0, 2.5, baseY) * smoothstep(h, h - 5.0, baseY);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying float vAlpha;
        void main() {
          gl_FragColor = vec4(0.84, 0.91, 0.98, vAlpha * uOpacity);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.rainPoints = new THREE.LineSegments(geo, mat);
    this.rainPoints.frustumCulled = false;
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);
  }

  private getTrafficDimensions(kind: TrafficVehicleKind): { halfW: number; halfL: number } {
    switch (kind) {
      case 'bus':
        return { halfW: 1.3, halfL: 4.5 };
      case 'suv':
        return { halfW: 1.02, halfL: 2.38 };
      case 'pickup':
        return { halfW: 0.86, halfL: 2.08 };
      case 'van':
        return { halfW: 0.98, halfL: 2.45 };
      case 'car':
        return { halfW: 0.95, halfL: 2.15 };
      case 'cng':
        return { halfW: 0.72, halfL: 1.28 };
      case 'rickshaw':
        return { halfW: 0.62, halfL: 1.15 };
      case 'motorcycle':
        return { halfW: 0.42, halfL: 0.98 };
      case 'bicycle':
        return { halfW: 0.36, halfL: 0.88 };
    }
  }

  /**
   * Deterministic, stable per-vehicle speed profile (km/h converted cleanly to m/s via ÷ 3.6):
   * - Slow:   25–40 km/h (non-motorized rickshaws/bicycles remain authentic slow-lane speeds)
   * - Normal: 40–65 km/h
   * - Fast:   65–90 km/h
   */
  private assignTrafficSpeedProfile(
    kind: TrafficVehicleKind,
    seed: number
  ): { profile: TrafficSpeedProfile; speedMps: number; accelRate: number; brakeRate: number } {
    const hash = Math.abs(Math.sin(seed * 12.9898 + 78.233) * 43758.5453) % 1;
    const hash2 = Math.abs(Math.sin(seed * 39.346 + 11.135) * 15731.743) % 1;

    if (kind === 'bicycle') {
      return { profile: 'slow', speedMps: (13 + hash * 5) / 3.6, accelRate: 2.4, brakeRate: 7.5 };
    }
    if (kind === 'rickshaw') {
      return { profile: 'slow', speedMps: (15 + hash * 7) / 3.6, accelRate: 2.4, brakeRate: 7.8 };
    }
    if (kind === 'cng') {
      const profile: TrafficSpeedProfile = hash < 0.5 ? 'slow' : 'normal';
      const kmh = profile === 'slow' ? 28 + hash2 * 12 : 40 + hash2 * 14;
      return { profile, speedMps: kmh / 3.6, accelRate: 3.1, brakeRate: 9.5 };
    }

    // Spread cars, SUVs, motorcycles, vans, pickups & buses clearly across Slow/Normal/Fast!
    let profile: TrafficSpeedProfile;
    if (kind === 'pickup') {
      profile = hash < 0.34 ? 'slow' : hash < 0.8 ? 'normal' : 'fast';
    } else if (kind === 'bus') {
      profile = hash < 0.22 ? 'slow' : hash < 0.65 ? 'normal' : 'fast';
    } else {
      // car, suv, van, motorcycle
      profile = hash < 0.2 ? 'slow' : hash < 0.6 ? 'normal' : 'fast';
    }

    let kmh: number;
    if (profile === 'slow') {
      kmh = 26 + hash2 * 14; // 26–40 km/h
    } else if (profile === 'normal') {
      kmh = 42 + hash2 * 23; // 42–65 km/h
    } else {
      const maxFast = kind === 'bus' ? 84 : 90;
      kmh = 66 + hash2 * (maxFast - 66); // 66–90 km/h
    }

    const accelRate = profile === 'fast' ? 4.2 : profile === 'normal' ? 3.2 : 2.3;
    const brakeRate = profile === 'fast' ? 11.5 : 9.6;
    return { profile, speedMps: kmh / 3.6, accelRate, brakeRate };
  }

  private createTrafficAgentAt(i: number): TrafficAgent {
    const kinds: TrafficVehicleKind[] = [
      'cng',
      'bus',
      'car',
      'suv',
      'pickup',
      'van',
      'rickshaw',
      'motorcycle',
      'bus',
      'car',
      'bus',
      'bicycle',
      'motorcycle',
      'suv',
      'pickup',
      'pickup',
    ];
    const edgeIdx = i % MAP_EDGES.length;
    const edge = MAP_EDGES[edgeIdx];
    const kind = kinds[i % kinds.length];
    const dims = this.getTrafficDimensions(kind);
    const spd = this.assignTrafficSpeedProfile(kind, i + 1);
    const mesh = createTrafficVehicleModel(kind, this.textures, i);
    const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
    const laneRank = Math.floor(i / (MAP_EDGES.length * 2));
    const t = 0.14 + ((laneRank * 0.31 + (edgeIdx % 3) * 0.11) % 0.74);
    const laneOffset =
      kind === 'bicycle' || kind === 'rickshaw'
        ? Math.max(2.6, edge.width * (edge.roadClass === 'highway' ? 0.38 : 0.34))
        : Math.max(2.3, edge.width * 0.24);

    const agent: TrafficAgent = {
      mesh,
      kind,
      speedProfile: spd.profile,
      edgeIndex: edgeIdx,
      t,
      dir,
      baseSpeed: spd.speedMps,
      accelRate: spd.accelRate,
      brakeRate: spd.brakeRate,
      speed: spd.speedMps,
      baseLaneOffset: laneOffset,
      laneOffset,
      yieldTargetOffset: 0,
      yieldState: 'NORMAL_DRIVING',
      yieldStateTime: 0,
      hornCooldown: 0,
      x: 0,
      z: 0,
      heading: 0,
      halfW: dims.halfW,
      halfL: dims.halfL,
      stoppedTime: 0,
    };
    this.positionTrafficAgent(agent);
    return agent;
  }

  private getTargetTrafficCount(): number {
    const density = this.settings.trafficDensity ?? 'medium';
    return TRAFFIC_COUNTS[density] ?? TRAFFIC_COUNTS.medium;
  }

  private findNearbyEdgeIndices(px: number, pz: number, maxDist: number): number[] {
    const out: number[] = [];
    for (let idx = 0; idx < MAP_EDGES.length; idx++) {
      const e = MAP_EDGES[idx];
      const a = NODE_MAP[e.from];
      const b = NODE_MAP[e.to];
      if (!a || !b) continue;
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      if (Math.hypot(midX - px, midZ - pz) <= maxDist) {
        out.push(idx);
      }
    }
    return out;
  }

  private recycleTrafficAgentNearPlayer(a: TrafficAgent, seedOffset: number) {
    const nearby = this.findNearbyEdgeIndices(this.px, this.pz, 620);
    const nearestEdge = distanceToNearestRoad(this.px, this.pz).edge;
    const playerEdgeIdx = MAP_EDGES.findIndex((e) => e.id === nearestEdge.id);

    // Collect directly connected continuation edges so high density spreads smoothly along the route
    const connectedEdgeIdxs: number[] = [];
    if (playerEdgeIdx >= 0) {
      const pe = MAP_EDGES[playerEdgeIdx];
      for (const nodeId of [pe.from, pe.to]) {
        const nbs = ADJACENCY[nodeId] ?? [];
        for (let k = 0; k < nbs.length; k++) {
          const idx = MAP_EDGES.findIndex((e) => e.id === nbs[k].edge.id);
          if (idx >= 0 && idx !== playerEdgeIdx) connectedEdgeIdxs.push(idx);
        }
      }
    }

    const pSin = Math.sin(this.heading);
    const pCos = Math.cos(this.heading);

    // Keep ~75% of active traffic visibly on the player's road corridor & connected continuation
    let chosenEdgeIdx = playerEdgeIdx;
    if (playerEdgeIdx < 0 || seedOffset % 4 === 3) {
      if (connectedEdgeIdxs.length > 0 && seedOffset % 2 === 0) {
        chosenEdgeIdx = connectedEdgeIdxs[seedOffset % connectedEdgeIdxs.length];
      } else if (nearby.length > 0) {
        chosenEdgeIdx = nearby[seedOffset % nearby.length];
      } else {
        chosenEdgeIdx = seedOffset % MAP_EDGES.length;
      }
    }

    const edge = MAP_EDGES[chosenEdgeIdx];
    const nA = NODE_MAP[edge.from];
    const nB = NODE_MAP[edge.to];
    if (!nA || !nB) return;

    const dx = nB.x - nA.x;
    const dz = nB.z - nA.z;
    const len = Math.hypot(dx, dz) || 1;
    const edgeDotPlayer = (dx / len) * pSin + (dz / len) * pCos;
    const playerDirOnEdge: 1 | -1 = edgeDotPlayer >= 0 ? 1 : -1;

    // 50/50 realistic two-way traffic balance (oncoming + same direction overtaking/following)
    const wantsOncoming = seedOffset % 2 === 0;
    a.edgeIndex = chosenEdgeIdx;
    a.dir = wantsOncoming ? (playerDirOnEdge === 1 ? -1 : 1) : playerDirOnEdge;

    const lenSq = len * len;
    const projT = THREE.MathUtils.clamp(
      ((this.px - nA.x) * dx + (this.pz - nA.z) * dz) / lenSq,
      0.08,
      0.92
    );

    const isSlowLane = a.kind === 'bicycle' || a.kind === 'rickshaw' || a.kind === 'cng';
    const baseLane = isSlowLane
      ? Math.max(2.8, edge.width * (edge.roadClass === 'highway' ? 0.38 : 0.34))
      : Math.max(2.4, edge.width * 0.24);
    a.baseLaneOffset = baseLane;
    a.laneOffset = baseLane;
    a.yieldTargetOffset = 0;
    a.yieldState = 'NORMAL_DRIVING';
    a.yieldStateTime = 0;
    a.hornCooldown = 0;
    a.stoppedTime = 0;
    a.speed = a.baseSpeed * (0.78 + ((seedOffset * 17) % 24) / 100);

    let placedCleanly = false;
    for (let tries = 0; tries < 10; tries++) {
      // Spawn cleanly inside a visible envelope (75–275m ahead, never popping < 68m in front!)
      const distM = wantsOncoming
        ? 85 + ((seedOffset * 31 + tries * 37) % 190)
        : 75 + ((seedOffset * 23 + tries * 41) % 185);
      const signAlongEdge = wantsOncoming
        ? playerDirOnEdge
        : seedOffset % 5 === 0
        ? -playerDirOnEdge
        : playerDirOnEdge;
      const tCand =
        chosenEdgeIdx === playerEdgeIdx
          ? projT + (signAlongEdge * distM) / Math.max(110, len)
          : 0.14 + (((seedOffset * 19 + tries * 29) % 72) / 100);
      a.t = THREE.MathUtils.clamp(tCand, 0.08, 0.92);
      this.positionTrafficAgent(a);

      const d = Math.hypot(a.x - this.px, a.z - this.pz);
      if (d < 68) continue;

      let overlaps = false;
      for (let j = 0; j < this.traffic.length; j++) {
        const other = this.traffic[j];
        if (other === a) continue;
        if (Math.hypot(other.x - a.x, other.z - a.z) < other.halfL + a.halfL + 8.5) {
          overlaps = true;
          break;
        }
      }
      if (!overlaps) {
        placedCleanly = true;
        break;
      }
    }
    // If crowded segment couldn't fit without overlap, fall back onto a nearby side edge cleanly
    if (!placedCleanly && nearby.length > 1) {
      const fbIdx = nearby[(seedOffset + 3) % nearby.length];
      a.edgeIndex = fbIdx;
      a.t = 0.2 + (((seedOffset * 23) % 60) / 100);
      this.positionTrafficAgent(a);
    }
    a.mesh.visible = true;
  }

  private spawnTraffic() {
    this.syncTrafficCount();
  }

  private syncTrafficCount() {
    const desired = this.getTargetTrafficCount();
    // Move excess active vehicles to reusable object pool (no GPU mesh churn!)
    while (this.traffic.length > desired) {
      const removed = this.traffic.pop();
      if (removed) {
        removed.mesh.visible = false;
        this.trafficPool.push(removed);
      }
    }
    // Pull from object pool first, creating new meshes only if pool is empty
    let idx = this.traffic.length;
    while (this.traffic.length < desired) {
      const pooled = this.trafficPool.pop();
      const agent = pooled ?? this.createTrafficAgentAt(idx);
      if (!pooled) {
        this.scene.add(agent.mesh);
      }
      this.recycleTrafficAgentNearPlayer(agent, idx + 1);
      this.traffic.push(agent);
      idx++;
    }
  }

  private positionTrafficAgent(a: TrafficAgent) {
    const edge = MAP_EDGES[a.edgeIndex];
    const nA = NODE_MAP[edge.from];
    const nB = NODE_MAP[edge.to];
    if (!nA || !nB) return;
    const dx = nB.x - nA.x;
    const dz = nB.z - nA.z;
    const len = Math.hypot(dx, dz) || 1;
    // Left-hand traffic (Bangladesh drives on the LEFT!)
    const fwdX = (dx / len) * a.dir;
    const fwdZ = (dz / len) * a.dir;
    const leftX = fwdZ;
    const leftZ = -fwdX;
    a.x = nA.x + dx * a.t + leftX * a.laneOffset;
    a.z = nA.z + dz * a.t + leftZ * a.laneOffset;
    a.heading = Math.atan2(fwdX, fwdZ);
    // Deflect NPC traffic smoothly around roundabout central islands (left-hand traffic arc!)
    for (let r = 0; r < this.roundaboutIslands.length; r++) {
      const isl = this.roundaboutIslands[r];
      const rx = a.x - isl.x;
      const rz = a.z - isl.z;
      const dist = Math.hypot(rx, rz);
      const minR = isl.radius + a.halfW + 2.2;
      if (dist > 0.01 && dist < minR) {
        const push = minR - dist;
        a.x += (rx / dist) * push;
        a.z += (rz / dist) * push;
      }
    }
    const y = getRoadElevationAt(a.x, a.z);
    a.mesh.position.set(a.x, y, a.z);
    a.mesh.rotation.y = a.heading;
  }

  private buildCargoDepotProp() {
    this.cargoDepotGroup.clear();
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(3.8, 0.22, 6.2),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.9 })
    );
    pad.position.set(0, 0.11, 0);
    pad.receiveShadow = true;
    this.cargoDepotGroup.add(pad);

    // Yellow safety border strips on staging platform
    const stripeMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.6 });
    for (const sz of [-2.95, 2.95]) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(3.84, 0.24, 0.22), stripeMat);
      strip.position.set(0, 0.12, sz);
      this.cargoDepotGroup.add(strip);
    }

    // Mini steel gantry loader crane arm
    const mastMat = new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.35, roughness: 0.55 });
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.4, 0.28), mastMat);
    mast.position.set(0.9, 2.2, -1.8);
    this.cargoDepotGroup.add(mast);

    this.loaderArmPivot.position.set(0.9, 4.25, -1.8);
    this.loaderArmPivot.clear();
    const boom = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.22, 0.22), mastMat);
    boom.position.set(-2.5, 0, 0);
    const cable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 1.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x0f172a })
    );
    cable.position.set(-4.6, -0.78, 0);
    this.loaderArmPivot.add(boom, cable);
    this.cargoDepotGroup.add(this.loaderArmPivot);
    this.cargoDepotGroup.visible = false;
  }

  private createCargoItemMesh(mission: MissionDef, idx: number): THREE.Object3D {
    const g = new THREE.Group();
    const category = mission.category;
    const tpl = mission.templateId ?? '';
    const cargoLabel = mission.cargoEn.toLowerCase();

    if (category === 'fuel') {
      const drum = new THREE.Mesh(
        new THREE.CylinderGeometry(0.36, 0.36, 0.92, 12),
        new THREE.MeshStandardMaterial({
          color: idx % 2 === 0 ? 0x1d4ed8 : 0xb91c1c,
          metalness: 0.48,
          roughness: 0.38,
        })
      );
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(0.375, 0.375, 0.14, 12),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 })
      );
      drum.castShadow = true;
      g.add(drum, band);
      return g;
    }
    if (category === 'construction') {
      if (tpl.includes('sand') || cargoLabel.includes('sand')) {
        const mound = new THREE.Mesh(
          new THREE.ConeGeometry(0.68, 0.62, 10),
          new THREE.MeshStandardMaterial({ color: 0xc2a878, roughness: 0.96 })
        );
        mound.scale.set(1.0, 0.85, 1.25);
        mound.castShadow = true;
        g.add(mound);
        return g;
      }
      if (tpl.includes('rod') || tpl.includes('rebar') || cargoLabel.includes('rod')) {
        const rebarMat = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.72, roughness: 0.42 });
        for (let r = -1; r <= 1; r++) {
          const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.28, 6), rebarMat);
          bar.rotation.x = Math.PI / 2;
          bar.position.set(r * 0.18, 0, 0);
          g.add(bar);
        }
        return g;
      }
      // Brick pallet or cement bags
      const isCement = tpl.includes('cement') || cargoLabel.includes('cement');
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.56, 1.06),
        new THREE.MeshStandardMaterial({
          color: isCement ? 0x94a3b8 : 0xb45309,
          roughness: 0.92,
        })
      );
      mesh.castShadow = true;
      g.add(mesh);
      return g;
    }
    if (category === 'cold_chain') {
      const crate = new THREE.Mesh(
        new THREE.BoxGeometry(0.88, 0.58, 1.02),
        new THREE.MeshStandardMaterial({ color: 0x0891b2, roughness: 0.42 })
      );
      const lid = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.1, 1.06),
        new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.35 })
      );
      lid.position.y = 0.28;
      crate.castShadow = true;
      g.add(crate, lid);
      return g;
    }
    if (category === 'medical') {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.82, 0.62, 0.98),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.48 })
      );
      const cross = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.14, 0.38),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 })
      );
      box.castShadow = true;
      g.add(box, cross);
      return g;
    }
    if (category === 'timber') {
      const logMat = new THREE.MeshStandardMaterial({ color: 0x7c4a21, roughness: 0.92 });
      for (const ly of [-0.14, 0.14]) {
        const log = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.24, 10), logMat);
        log.rotation.x = Math.PI / 2;
        log.position.y = ly;
        log.castShadow = true;
        g.add(log);
      }
      return g;
    }
    if (category === 'machinery') {
      const frame = new THREE.Mesh(
        new THREE.BoxGeometry(0.92, 0.68, 1.12),
        new THREE.MeshStandardMaterial({ color: 0xd97706, metalness: 0.35, roughness: 0.55 })
      );
      const top = new THREE.Mesh(
        new THREE.CylinderGeometry(0.24, 0.28, 0.36, 8),
        new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 })
      );
      top.position.y = 0.44;
      frame.castShadow = true;
      g.add(frame, top);
      return g;
    }
    if (category === 'agriculture' || category === 'market') {
      // Distinct woven paddy/rice sacks or green vegetable crates
      const isVeg = tpl.includes('veg') || cargoLabel.includes('veg');
      const mat = new THREE.MeshStandardMaterial({
        color: isVeg ? (idx % 2 === 0 ? 0x16a34a : 0xeab308) : idx % 2 === 0 ? 0xc2a878 : 0xa18456,
        roughness: 0.92,
      });
      const sack = new THREE.Mesh(
        isVeg ? new THREE.BoxGeometry(0.86, 0.52, 1.04) : new THREE.CapsuleGeometry(0.32, 0.52, 5, 8),
        mat
      );
      if (!isVeg) {
        sack.rotation.z = Math.PI / 2;
        sack.scale.set(0.82, 1.0, 1.15);
      }
      sack.castShadow = true;
      g.add(sack);
      return g;
    }
    // textile / household / courier / backhaul crates
    const mat = new THREE.MeshStandardMaterial({
      color: idx % 2 === 0 ? 0x92400e : 0x475569,
      roughness: 0.86,
    });
    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.56, 1.04), mat);
    crate.castShadow = true;
    g.add(crate);
    return g;
  }

  private clearMountedCargo() {
    this.truckRig.cargoMountGroup.clear();
    this.activeCargoItems = [];
    this.animatedCargoCount = 0;
  }

  private prepareCargoItemsForMission(mission: MissionDef) {
    this.clearMountedCargo();
    const count = this.truckRig.cargoSlots.length;
    for (let i = 0; i < count; i++) {
      const item = this.createCargoItemMesh(mission, i);
      item.visible = false;
      this.truckRig.cargoMountGroup.add(item);
      this.activeCargoItems.push(item);
    }
    // Always uncover bed before items are loaded
    this.truckRig.setCargoCovered(false);
  }

  private positionDepotBesideTruck() {
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);
    const dx = this.px + rightX * 4.8;
    const dz = this.pz + rightZ * 4.8;
    this.cargoDepotGroup.position.set(dx, getRoadElevationAt(dx, dz), dz);
    this.cargoDepotGroup.rotation.y = this.heading;
    this.cargoDepotGroup.visible = true;
  }

  private updateCargoItemAnimation(progress01: number, isUnloading: boolean) {
    if (this.truckRig.isTanker) {
      this.truckRig.setCargoCovered(false);
      const step = Math.floor(progress01 * 4);
      if (step > this.animatedCargoCount) {
        this.animatedCargoCount = step;
        this.audio.playGearShift();
      }
      return;
    }
    const slots = this.truckRig.cargoSlots;
    const n = Math.min(slots.length, this.activeCargoItems.length);
    if (n === 0) return;

    const mission = this.activeMission?.mission;
    const spec = mission ? getCargoSpecForMission(mission) : null;
    const method = spec?.loadingMethod ?? 'crane';
    const requiresCover = mission ? doesMissionRequireCover(mission) : false;

    // Container/Box truck realistic sequence:
    //   0.00 -> 0.22: swing hinged rear double doors OPEN
    //   0.22 -> 0.78: slide cargo sequentially INTO/OUT OF the hollow container cavity
    //   0.78 -> 1.00: swing hinged rear double doors CLOSED
    if (this.truckRig.hasRearDoors) {
      let doorOpen = 0;
      if (progress01 < 0.22) {
        doorOpen = progress01 / 0.22;
      } else if (progress01 <= 0.78) {
        doorOpen = 1;
      } else {
        doorOpen = Math.max(0, 1 - (progress01 - 0.78) / 0.22);
      }
      this.rearDoorOpen = doorOpen;
      this.truckRig.setRearDoorsOpen(doorOpen);
      this.loaderArmPivot.visible = false;

      const cargoPhase = THREE.MathUtils.clamp((progress01 - 0.22) / 0.56, 0, 1);
      const rearDockZ = this.truckRig.cargoCenterZ - this.truckRig.cargoLength / 2 - 1.9;
      for (let i = 0; i < n; i++) {
        const item = this.activeCargoItems[i];
        const slot = slots[i];
        const itemIdx = isUnloading ? n - 1 - i : i;
        const segStart = itemIdx / n;
        const segEnd = (itemIdx + 1) / n;
        const localT = THREE.MathUtils.clamp((cargoPhase - segStart) / (segEnd - segStart), 0, 1);
        const ease = localT * localT * (3 - 2 * localT);
        const stageX = (i % 2 === 0 ? -0.45 : 0.45);

        if (!isUnloading) {
          if (cargoPhase >= segEnd) {
            item.visible = doorOpen > 0.06 || progress01 < 0.99;
            item.position.set(slot.x, slot.y, slot.z);
          } else if (localT > 0) {
            item.visible = true;
            item.position.set(
              THREE.MathUtils.lerp(stageX, slot.x, ease),
              THREE.MathUtils.lerp(1.42, slot.y, ease),
              THREE.MathUtils.lerp(rearDockZ, slot.z, ease)
            );
          } else {
            item.visible = true;
            item.position.set(stageX, 1.42, rearDockZ - (itemIdx * 0.25));
          }
        } else {
          if (cargoPhase >= segEnd) {
            item.visible = true;
            item.position.set(stageX, 1.38, rearDockZ - (itemIdx * 0.35));
          } else if (localT > 0) {
            item.visible = true;
            item.position.set(
              THREE.MathUtils.lerp(slot.x, stageX, ease),
              THREE.MathUtils.lerp(slot.y, 1.38, ease),
              THREE.MathUtils.lerp(slot.z, rearDockZ, ease)
            );
          } else {
            item.visible = doorOpen > 0.04;
            item.position.set(slot.x, slot.y, slot.z);
          }
        }
      }
      return;
    }

    this.rearDoorOpen = 0;
    this.truckRig.setRearDoorsOpen(0);

    // Distinct animation motion profile per loading method (open-bed / covered / flatbed trucks)
    if (method === 'crane') {
      this.loaderArmPivot.visible = true;
      this.loaderArmPivot.rotation.y = Math.sin(progress01 * Math.PI * n * 2) * 0.45;
    } else if (method === 'tipper_chute') {
      this.loaderArmPivot.visible = true;
      this.loaderArmPivot.rotation.y = 0.08;
    } else {
      this.loaderArmPivot.visible = method === 'forklift';
      this.loaderArmPivot.rotation.y = Math.sin(progress01 * Math.PI * 2) * 0.16;
    }

    const peakArc =
      method === 'crane' ? 2.6 : method === 'tipper_chute' ? 1.35 : method === 'sack_stack' ? 0.85 : 1.15;

    for (let i = 0; i < n; i++) {
      const item = this.activeCargoItems[i];
      const slot = slots[i];
      const itemIdx = isUnloading ? n - 1 - i : i;
      const segStart = itemIdx / n;
      const segEnd = (itemIdx + 1) / n;
      const localT = THREE.MathUtils.clamp((progress01 - segStart) / (segEnd - segStart), 0, 1);

      const padLocalX = method === 'tipper_chute' ? 3.8 : 4.8;
      const padLocalY = method === 'tipper_chute' ? 2.6 : 0.6 + (i % 2) * 0.46;
      const padLocalZ = method === 'sack_stack' ? slot.z - 0.35 : slot.z;

      if (!isUnloading) {
        if (progress01 >= segEnd) {
          item.visible = true;
          item.position.set(slot.x, slot.y, slot.z);
        } else if (localT > 0) {
          item.visible = true;
          const ease = localT * localT * (3 - 2 * localT);
          const arcY = Math.sin(localT * Math.PI) * peakArc;
          item.position.set(
            THREE.MathUtils.lerp(padLocalX, slot.x, ease),
            THREE.MathUtils.lerp(padLocalY, slot.y, ease) + arcY,
            THREE.MathUtils.lerp(padLocalZ, slot.z, ease)
          );
        } else {
          item.visible = true;
          item.position.set(padLocalX, padLocalY, padLocalZ);
        }
      } else {
        if (progress01 >= segEnd) {
          item.visible = true;
          item.position.set(padLocalX, padLocalY, padLocalZ);
        } else if (localT > 0) {
          item.visible = true;
          const ease = localT * localT * (3 - 2 * localT);
          const arcY = Math.sin(localT * Math.PI) * peakArc;
          item.position.set(
            THREE.MathUtils.lerp(slot.x, padLocalX, ease),
            THREE.MathUtils.lerp(slot.y, padLocalY, ease) + arcY,
            THREE.MathUtils.lerp(slot.z, padLocalZ, ease)
          );
        } else {
          item.visible = true;
          item.position.set(slot.x, slot.y, slot.z);
        }
      }
    }

    // Apply cover strictly AFTER loading finishes; remove BEFORE unloading begins!
    if (!requiresCover) {
      this.truckRig.setCargoCovered(false);
    } else if (!isUnloading) {
      this.truckRig.setCargoCovered(progress01 >= 0.88);
    } else {
      this.truckRig.setCargoCovered(progress01 < 0.12);
    }

    const doneCount = Math.floor(progress01 * n);
    if (doneCount > this.animatedCargoCount) {
      this.animatedCargoCount = doneCount;
      this.audio.playGearShift();
    }
  }

  private rebuildRouteRibbon() {
    while (this.routeRibbonGroup.children.length > 0) {
      const c = this.routeRibbonGroup.children.pop()!;
      if (c instanceof THREE.Group) {
        c.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            child.geometry.dispose();
          }
        });
      } else if (c instanceof THREE.Mesh) {
        c.geometry.dispose();
      }
    }
    const ids = this.activeRouteNodeIds;
    if (ids.length < 2) {
      this.destBeacon.visible = false;
      return;
    }

    if (!this.sharedRibbonMat) {
      this.sharedRibbonMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.62,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -6,
      });
    }
    for (let i = 0; i < ids.length - 1; i++) {
      const a = NODE_MAP[ids[i]];
      const b = NODE_MAP[ids[i + 1]];
      if (!a || !b) continue;
      const segLen = Math.hypot(b.x - a.x, b.z - a.z);
      const steps = Math.min(32, Math.max(4, Math.round(segLen / 110)));
      for (let s = 0; s < steps; s++) {
        const t0 = s / steps;
        const t1 = (s + 1) / steps;
        const x0 = a.x + (b.x - a.x) * t0;
        const z0 = a.z + (b.z - a.z) * t0;
        const x1 = a.x + (b.x - a.x) * t1;
        const z1 = a.z + (b.z - a.z) * t1;
        const y0 = getRoadElevationAt(x0, z0);
        const y1 = getRoadElevationAt(x1, z1);
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz) + 0.5;
        const grp = new THREE.Group();
        grp.position.set((x0 + x1) / 2, (y0 + y1) / 2 + 0.28, (z0 + z1) / 2);
        grp.rotation.y = Math.atan2(dx, dz);
        grp.rotation.x = -Math.atan2(y1 - y0, Math.max(0.01, Math.hypot(dx, dz)));
        const m = new THREE.Mesh(new THREE.PlaneGeometry(2.2, len), this.sharedRibbonMat);
        m.rotation.x = -Math.PI / 2;
        grp.add(m);
        this.routeRibbonGroup.add(grp);
      }
    }

    const activeFac = this.getActiveTargetFacility();
    const dest = NODE_MAP[ids[ids.length - 1]];
    const hideDuringPhase =
      this.activeMission?.phase === 'loading' || this.activeMission?.phase === 'unloading';
    // Before cargo is loaded, hide the highway delivery route so the player focuses strictly on
    // driving inside the pickup Cargo Garage to the yellow Loading Zone first!
    if (this.activeMission && this.activeMission.phase === 'pickup') {
      this.routeRibbonGroup.visible = false;
    } else {
      this.routeRibbonGroup.visible = true;
    }
    if (activeFac && !hideDuringPhase) {
      this.destBeacon.position.set(activeFac.bayX, getRoadElevationAt(activeFac.bayX, activeFac.bayZ), activeFac.bayZ);
      this.destBeacon.visible = true;
    } else if (dest && !hideDuringPhase) {
      this.destBeacon.position.set(dest.x, getRoadElevationAt(dest.x, dest.z), dest.z);
      this.destBeacon.visible = true;
    } else {
      this.destBeacon.visible = false;
    }
  }

  private getActiveTargetFacility(): LogisticsFacility | undefined {
    if (!this.activeMission) return undefined;
    const p = this.activeMission.phase;
    if (p === 'pickup' || p === 'loading') {
      const id = this.activeMission.pickupFacilityId ?? this.activeMission.mission.pickupFacilityId;
      return (id ? FACILITY_BY_ID[id] : undefined) ?? getFacilityForNode(this.activeMission.mission.fromNodeId);
    }
    const id = this.activeMission.deliveryFacilityId ?? this.activeMission.mission.deliveryFacilityId;
    return (id ? FACILITY_BY_ID[id] : undefined) ?? getFacilityForNode(this.activeMission.mission.toNodeId);
  }

  public applyEnvironmentMood() {
    const tod = this.settings.timeOfDay;
    const w = this.settings.weather;

    // Realistic muted, slightly hazy warm Bangladeshi daylight (matches reference photos!)
    let skyHex = 0xa9c3d4;
    let topHex = 0x5c8ab5;
    let midHex = 0x99b8cf;
    let horHex = 0xdbe2dc;
    let sunCol = 0xfff0d1;
    let sunInt = w === 'cloudy' ? 1.1 : w === 'rain' ? 0.8 : 1.9;
    let sunGlow = w === 'clear' ? 0.72 : w === 'cloudy' ? 0.25 : 0.1;
    let fogDensity = w === 'rain' ? 0.0024 : w === 'cloudy' ? 0.00135 : 0.00072;
    let hemiSky = 0xd7e3ec;
    let hemiGround = 0x5c6648;
    let hemiInt = 0.9;

    if (tod === 'sunset') {
      skyHex = 0xd8a17a;
      topHex = 0x455378;
      midHex = 0xb98268;
      horHex = 0xecd0a8;
      sunCol = 0xffbc7a;
      sunInt = 1.5;
      sunGlow = 0.92;
      hemiSky = 0xe8c4a2;
      hemiGround = 0x47453e;
      hemiInt = 0.68;
      fogDensity = 0.00115;
      this.sunLight.position.set(-110, 36, 40);
      this.skyUniforms.uSunDir.value.set(-0.88, 0.24, 0.32).normalize();
    } else if (tod === 'night') {
      skyHex = 0x0b152a;
      topHex = 0x050a18;
      midHex = 0x0e1c36;
      horHex = 0x1e2e4f;
      sunCol = 0xcbd5e1;
      sunInt = 0.42;
      sunGlow = 0.55;
      hemiSky = 0x1e3a5f;
      hemiGround = 0x0f1624;
      hemiInt = 0.44;
      fogDensity = 0.0018;
      this.sunLight.position.set(40, 80, -60);
      this.skyUniforms.uSunDir.value.set(0.38, 0.68, -0.58).normalize();
    } else {
      if (w === 'cloudy') {
        skyHex = 0xb2bec8;
        topHex = 0x6f8091;
        midHex = 0x9aa8b6;
        horHex = 0xd2d8d9;
      } else if (w === 'rain') {
        skyHex = 0x778592;
        topHex = 0x475563;
        midHex = 0x647483;
        horHex = 0x93a0aa;
      }
      this.sunLight.position.set(80, 120, 65);
      this.skyUniforms.uSunDir.value.set(0.48, 0.72, 0.42).normalize();
    }

    this.skyUniforms.uTopColor.value.setHex(topHex);
    this.skyUniforms.uMidColor.value.setHex(midHex);
    this.skyUniforms.uHorizonColor.value.setHex(horHex);
    this.skyUniforms.uSunColor.value.setHex(sunCol);
    this.skyUniforms.uSunGlow.value = sunGlow;
    this.skyUniforms.uCloudAmt.value = w === 'rain' ? 0.92 : w === 'cloudy' ? 0.8 : tod === 'sunset' ? 0.55 : 0.48;
    this.skyUniforms.uNightAmt.value = tod === 'night' ? 1.0 : tod === 'sunset' ? 0.16 : 0.0;

    this.bgColor.setHex(skyHex);
    this.scene.background = this.bgColor;
    this.shadowDirty = true;
    this.scene.fog = new THREE.FogExp2(horHex, Math.min(0.012, Math.max(0.0004, fogDensity)));
    this.sunLight.color.setHex(sunCol);
    this.sunLight.intensity = sunInt;
    this.hemiLight.color.setHex(hemiSky);
    this.hemiLight.groundColor.setHex(hemiGround);
    this.hemiLight.intensity = hemiInt;

    for (const rm of this.roadMaterials) {
      rm.roughness = w === 'rain' ? 0.18 : 0.88;
      rm.metalness = w === 'rain' ? 0.3 : 0.02;
    }
    if (this.rainPoints) {
      this.rainPoints.visible = w === 'rain';
      this.rainUniforms.uOpacity.value = tod === 'night' ? 0.38 : 0.56;
    }
    this.nightLampMaterials.forEach((m) => {
      m.color.setHex(tod === 'night' ? 0xfef08a : tod === 'sunset' ? 0xfde68a : 0x94a3b8);
    });

    // Headlights ALWAYS respect manual user toggle (strictly OFF by default on load/reload!)
    this.syncHeadlightVisuals();
  }

  private syncHeadlightVisuals() {
    const on = this.headlightsOn;
    const isDark = this.settings.timeOfDay === 'night' || this.settings.timeOfDay === 'sunset';
    this.truckRig.headlightMeshes.forEach((m) => {
      m.emissiveIntensity = on ? 2.4 : 0.15;
    });
    const spotInt = on ? (isDark ? 95 : 18) : 0;
    this.truckRig.headlightSpotLeft.intensity = spotInt;
    this.truckRig.headlightSpotRight.intensity = spotInt;
    this.truckRig.headlightBeams.forEach((b) => {
      (b.material as THREE.MeshBasicMaterial).opacity = on && isDark ? 0.13 : 0;
    });
  }

  // --- Public Control & State API ---

  private isGameplayActive(): boolean {
    return this.screenMode === 'playing';
  }

  private recomputeEffectiveInputs() {
    const k = this.keyboardInputs;
    const t = this.touchInputs;
    const isTiltMode = this.settings.controlStyle === 'tilt';
    const activeSteer = isTiltMode
      ? Math.abs(k.steer) > 0.01
        ? k.steer
        : this.tiltSteer
      : Math.abs(t.steer) > 0.01
      ? t.steer
      : k.steer;
    this.effectiveInputs = {
      steer: activeSteer,
      throttle: k.throttle || t.throttle,
      brake: k.brake || t.brake,
      reverse: k.reverse || t.reverse,
      handbrake: k.handbrake || t.handbrake,
      horn: k.horn || t.horn,
    };
    this.audio.setHorn(this.effectiveInputs.horn && this.isGameplayActive());
  }

  public setKeyboardInputs(next: Partial<DrivingInputs>) {
    this.keyboardInputs = { ...this.keyboardInputs, ...next };
    this.recomputeEffectiveInputs();
  }

  public setTouchInputs(next: Partial<DrivingInputs>) {
    this.touchInputs = { ...this.touchInputs, ...next };
    this.recomputeEffectiveInputs();
  }

  public setTiltSteer(val: number) {
    const clamped = Number.isFinite(val) ? THREE.MathUtils.clamp(val, -1, 1) : 0;
    if (Math.abs(clamped - this.tiltSteer) < 0.0005 && clamped !== 0) return;
    this.tiltSteer = clamped;
    this.recomputeEffectiveInputs();
  }

  public setInputs(next: Partial<DrivingInputs>) {
    this.setTouchInputs(next);
  }

  public setScreenMode(mode: ScreenMode) {
    const prev = this.screenMode;
    this.screenMode = mode;
    if (mode === 'playing') {
      if (prev !== 'playing') {
        if (prev === 'paused') {
          this.audio.resumeIfAllowed(true);
        } else {
          this.audio.resetForGameplay(this.engineRunning);
        }
      }
      this.recomputeEffectiveInputs();
      this.refreshCabinGaugesNow();
    } else {
      // STRICT SILENCE whenever leaving active gameplay (menu, paused, garage, map, settings, etc.)
      this.touchInputs = makeEmptyInputs();
      this.keyboardInputs = makeEmptyInputs();
      this.tiltSteer = 0;
      this.effectiveInputs = makeEmptyInputs();
      this.isLookDragging = false;
      this.lookHoldTimer = 0;
      this.throttlePos = 0;
      this.shiftTimer = 0;
      this.audio.suspendAll();
    }
  }

  public toggleEngine(): boolean {
    this.setEngineRunning(!this.engineRunning);
    return this.engineRunning;
  }

  public setEngineRunning(on: boolean) {
    if (this.engineRunning === on) return;
    this.engineRunning = on;
    if (on && this.isGameplayActive()) {
      this.audio.startEngine(true);
    } else if (!on) {
      this.audio.stopEngine(this.isGameplayActive());
    }
  }

  public setSettings(next: GameSettings) {
    const prevGraphics = this.settings.graphics;
    const prevCam = this.settings.cameraMode;
    const prevTraffic = this.settings.trafficDensity;
    const prevControlStyle = this.settings.controlStyle;
    this.settings = { ...next };
    if (prevControlStyle !== next.controlStyle) {
      // Clear stale steering inputs immediately when switching steering modes
      this.touchInputs = { ...this.touchInputs, steer: 0 };
      this.tiltSteer = 0;
      this.recomputeEffectiveInputs();
    }
    this.audio.applySettings(next);
    if (prevCam !== next.cameraMode) {
      this.cameraMode = next.cameraMode;
    }
    if (prevGraphics !== next.graphics) {
      this.applyQualityPixelRatio();
      this.renderer.shadowMap.enabled = !this.isSoftwareGl && next.graphics !== 'low';
      this.sunLight.castShadow = this.renderer.shadowMap.enabled;
      const desiredShadow = next.graphics === 'ultra' ? 1536 : 1024;
      if (this.sunLight.shadow.mapSize.x !== desiredShadow) {
        this.sunLight.shadow.mapSize.set(desiredShadow, desiredShadow);
        this.sunLight.shadow.map?.dispose();
        this.sunLight.shadow.map = null;
      }
      this.perfWarning = false;
      this.perfWarnTimer = 0;
      this.shadowDirty = true;
      this.chunkManager.setGraphicsQuality(next.graphics);
      this.chunkManager.updateAround(this.px, this.pz, this.heading);
    }
    if (prevTraffic !== next.trafficDensity) {
      this.syncTrafficCount();
    }
    this.applyEnvironmentMood();
  }

  public spawnAtNode(nodeId: string) {
    const pose = getSpawnPoseForNode(nodeId);
    this.px = this.prevPx = this.renderX = pose.x;
    this.pz = this.prevPz = this.renderZ = pose.z;
    this.heading = this.prevHeading = this.renderHeading = pose.heading;
    this.py = this.prevPy = this.renderY = getRoadElevationAt(this.px, this.pz);
    this.speed = 0;
    this.steerAngle = 0;
    this.wheelSpin = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.syncWheelTransforms();
    this.truckRig.root.position.set(this.px, this.py, this.pz);
    this.truckRig.root.rotation.y = this.heading;
    this.camPos.set(
      this.px - Math.sin(this.heading) * 12,
      this.py + 5.8,
      this.pz - Math.cos(this.heading) * 12
    );
    this.shadowDirty = true;
    this.chunkManager.updateAround(this.px, this.pz, this.heading);
    this.traffic.forEach((a, idx) => this.recycleTrafficAgentNearPlayer(a, idx));
  }

  public toggleHeadlights() {
    this.setHeadlights(!this.headlightsOn);
  }

  public setHeadlights(on: boolean) {
    this.headlightsOn = on;
    this.syncHeadlightVisuals();
  }

  public toggleWipers(): boolean {
    this.wipersOn = !this.wipersOn;
    return this.wipersOn;
  }

  public setWipers(on: boolean) {
    this.wipersOn = on;
  }

  public toggleHazards(): boolean {
    this.hazardOn = !this.hazardOn;
    if (this.hazardOn) {
      this.leftIndicatorOn = false;
      this.rightIndicatorOn = false;
    }
    return this.hazardOn;
  }

  public setHazards(on: boolean) {
    this.hazardOn = on;
    if (on) {
      this.leftIndicatorOn = false;
      this.rightIndicatorOn = false;
    }
  }

  public toggleLeftIndicator(): boolean {
    this.leftIndicatorOn = !this.leftIndicatorOn;
    if (this.leftIndicatorOn) {
      this.rightIndicatorOn = false;
      this.hazardOn = false;
    }
    return this.leftIndicatorOn;
  }

  public toggleRightIndicator(): boolean {
    this.rightIndicatorOn = !this.rightIndicatorOn;
    if (this.rightIndicatorOn) {
      this.leftIndicatorOn = false;
      this.hazardOn = false;
    }
    return this.rightIndicatorOn;
  }

  public setGarageOrbitDelta(dxNorm: number, dyNorm: number) {
    this.garageOrbitYaw -= dxNorm * 3.1;
    this.garageOrbitPitch = THREE.MathUtils.clamp(this.garageOrbitPitch + dyNorm * 1.4, 0.08, 0.58);
  }

  public resetGarageOrbit() {
    this.garageOrbitYaw = 0.58;
    this.garageOrbitPitch = 0.24;
    this.garageOrbitDist = 9.8;
  }

  public toggleHandbrake() {
    this.handbrakeOn = !this.handbrakeOn;
  }

  public shiftGear(next: GearValue) {
    if (this.gear !== next) {
      this.gear = next;
      this.audio.playGearShift();
    }
  }

  private refreshCabinGaugesNow() {
    if (this.cameraMode !== 'cabin' && this.cameraMode !== 'close_cabin') return;
    const speedKmh = Math.abs(this.speed * 3.6);
    const rpmRatio = this.engineRunning
      ? Math.min(1.05, Math.max(0.14, speedKmh / (GEAR_SPEED_CAPS_KMH[this.gear] || 40)))
      : 0;
    const inp = this.effectiveInputs;
    const leftIndCmd = this.hazardOn || this.leftIndicatorOn || inp.steer < -0.5;
    const rightIndCmd = this.hazardOn || this.rightIndicatorOn || inp.steer > 0.5;
    this.truckRig.updateCabinGauges(
      speedKmh,
      rpmRatio,
      this.fuelPercent,
      this.gear,
      this.engineRunning,
      {
        odometerKm: worldUnitsToGeographicKm(this.forwardOdometerUnits),
        tempNorm: this.engineTempNorm,
        headlightsOn: this.headlightsOn,
        brakeOn: inp.brake,
        handbrakeOn: this.handbrakeOn || inp.handbrake,
        leftIndOn: leftIndCmd,
        rightIndOn: rightIndCmd,
        damagePercent: this.damagePercent,
        isNight: this.settings.timeOfDay === 'night',
      }
    );
  }

  public setCameraMode(mode: CameraMode) {
    this.cameraMode = mode;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.refreshCabinGaugesNow();
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['close', 'distant', 'cabin', 'close_cabin', 'rear', 'side'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.refreshCabinGaugesNow();
    return this.cameraMode;
  }

  public setLookDragging(dragging: boolean) {
    this.isLookDragging = dragging;
    if (!dragging) {
      this.lookHoldTimer = 0.45;
    }
  }

  public applyLookDelta(dxNorm: number, dyNorm: number) {
    const inCockpit = this.cameraMode === 'cabin' || this.cameraMode === 'close_cabin';
    const maxYaw = inCockpit ? 1.52 : 2.15;
    const maxPitch = inCockpit ? 0.34 : 0.42;
    const minPitch = inCockpit ? -0.26 : -0.18;
    this.lookYaw = THREE.MathUtils.clamp(this.lookYaw - dxNorm * 2.25, -maxYaw, maxYaw);
    this.lookPitch = THREE.MathUtils.clamp(this.lookPitch - dyNorm * 1.15, minPitch, maxPitch);
    this.lookHoldTimer = 0.45;
  }

  public resetCameraLook() {
    this.isLookDragging = false;
    this.lookHoldTimer = 0;
    this.lookYaw = 0;
    this.lookPitch = 0;
  }

  public setDestination(nodeId: string | null) {
    this.destinationNodeId = nodeId;
    this.routeTraveledWorldM = 0;
    this.routeProgressUnits = 0;
    this.forwardOdometerUnits = 0;
    if (!nodeId) {
      this.activeRouteNodeIds = [];
      this.activeRouteEdgeIds = [];
      this.routeTotalWorldM = 0;
      this.routeTotalKm = 0;
      this.upazilaRouteLabelBn = '';
      this.upazilaRouteLabelEn = '';
      this.lastStartNodeId = null;
      this.lastIsDestinationReachable = true;
      this.lastRouteError = null;
      this.activeMission = null;
      this.rebuildRouteRibbon();
      return;
    }
    const { node: nearest } = findNearestNode(this.px, this.pz);
    const path = findWeightedShortestPath(nearest.id, nodeId);
    this.lastStartNodeId = nearest.id;
    this.lastIsDestinationReachable = path.reachable;
    this.lastRouteError = path.error ?? null;
    this.activeRouteNodeIds = path.nodeIds;
    this.activeRouteEdgeIds = path.edgeIds;
    this.routeTotalWorldM = Math.max(0, path.totalWorldM);
    this.routeTotalKm = path.totalDistanceKm;
    this.upazilaRouteLabelBn = path.upazilaLabelBn;
    this.upazilaRouteLabelEn = path.upazilaLabelEn;
    this.rebuildRouteRibbon();
  }

  public startMission(mission: MissionDef) {
    const token = `${mission.id}_${Date.now()}`;
    const pickupFac =
      (mission.pickupFacilityId ? FACILITY_BY_ID[mission.pickupFacilityId] : undefined) ??
      getFacilityForNode(mission.fromNodeId);
    const deliveryFac =
      (mission.deliveryFacilityId ? FACILITY_BY_ID[mission.deliveryFacilityId] : undefined) ??
      getFacilityForNode(mission.toNodeId);
    const toPath = findWeightedShortestPath(mission.fromNodeId, mission.toNodeId);

    // Spawn strictly INSIDE the pickup Cargo Garage / Warehouse at the dedicated Parking Bay,
    // grounded flush on the concrete apron and facing straight toward the yellow Loading Zone!
    if (pickupFac) {
      this.px = pickupFac.parkX;
      this.pz = pickupFac.parkZ;
      this.heading = pickupFac.parkHeading;
    } else {
      const pose = getSpawnPoseForNode(mission.fromNodeId);
      this.px = pose.x;
      this.pz = pose.z;
      this.heading = pose.heading;
    }
    this.prevPx = this.renderX = this.px;
    this.prevPz = this.renderZ = this.pz;
    this.prevHeading = this.renderHeading = this.heading;
    this.py = this.prevPy = this.renderY = getRoadElevationAt(this.px, this.pz);
    this.speed = 0;
    this.throttlePos = 0;
    this.shiftTimer = 0;
    this.steerAngle = 0;
    this.gear = '1';
    this.handbrakeOn = false;

    this.lastStartNodeId = mission.fromNodeId;
    this.lastIsDestinationReachable = toPath.reachable;
    this.lastRouteError = toPath.reachable ? null : (toPath.error ?? 'Destination unreachable');
    this.destinationNodeId = toPath.reachable ? mission.toNodeId : null;
    this.activeRouteNodeIds = toPath.nodeIds;
    this.activeRouteEdgeIds = toPath.edgeIds;
    this.routeTotalWorldM = Math.max(0, toPath.totalWorldM);
    this.routeTotalKm = toPath.totalDistanceKm;
    this.upazilaRouteLabelBn = toPath.upazilaLabelBn;
    this.upazilaRouteLabelEn = toPath.upazilaLabelEn;
    this.routeTraveledWorldM = 0;
    this.routeProgressUnits = 0;
    this.forwardOdometerUnits = 0;
    this.currentLoadTon = 0;

    this.activeMission = {
      mission,
      routeNodeIds: toPath.nodeIds,
      routeEdgeIds: toPath.edgeIds,
      totalDistanceM: Math.max(0, toPath.totalWorldM),
      remainingDistanceM: pickupFac ? distanceToFacilityDock(this.px, this.pz, pickupFac) : toPath.totalWorldM,
      geographicDistanceKm: toPath.totalDistanceKm,
      routeProgressUnits: 0,
      forwardOdometerUnits: 0,
      enteredPickupFacility: Boolean(pickupFac),
      cargoLoaded: false,
      enteredDestinationFacility: false,
      routeFollowed: false,
      elapsedSec: 0,
      pickupFacilityId: pickupFac?.id,
      deliveryFacilityId: deliveryFac?.id,
      startedAt: performance.now(),
      collisionsDuringMission: 0,
      phase: 'pickup',
      jobState: pickupFac ? 'AT_LOADING_GARAGE' : 'JOB_ACCEPTED',
      loadingProgress: 0,
      unloadingProgress: 0,
      jobToken: token,
      isClosedLoop: false,
      isDestinationReachable: toPath.reachable,
      routeError: this.lastRouteError,
      assignedVehicleId: this.activeVehicle.id,
    };

    this.truckRig.root.position.set(this.px, this.py, this.pz);
    this.truckRig.root.rotation.y = this.heading;
    this.clearMountedCargo();
    // Uncover open/covered beds & close container doors prior to pickup loading!
    this.truckRig.setCargoCovered(false);
    this.rearDoorOpen = 0;
    this.truckRig.setRearDoorsOpen(0);
    this.cargoDepotGroup.visible = false;

    this.camPos.set(
      this.px - Math.sin(this.heading) * 14,
      this.py + 6.4,
      this.pz - Math.cos(this.heading) * 14
    );
    this.offRouteTimer = 0;
    this.chunkManager.updateAround(this.px, this.pz, this.heading);
    this.traffic.forEach((a, idx) => this.recycleTrafficAgentNearPlayer(a, idx));
    this.rebuildRouteRibbon();
  }

  public cancelMission() {
    this.activeMission = null;
    this.currentLoadTon = 0;
    this.destinationNodeId = null;
    this.activeRouteNodeIds = [];
    this.activeRouteEdgeIds = [];
    this.routeTotalWorldM = 0;
    this.routeTotalKm = 0;
    this.routeTraveledWorldM = 0;
    this.routeProgressUnits = 0;
    this.forwardOdometerUnits = 0;
    this.lastStartNodeId = null;
    this.lastIsDestinationReachable = true;
    this.lastRouteError = null;
    this.upazilaRouteLabelBn = '';
    this.upazilaRouteLabelEn = '';
    this.offRouteTimer = 0;
    this.cargoDepotGroup.visible = false;
    this.rearDoorOpen = 0;
    this.truckRig.setRearDoorsOpen(0);
    this.clearMountedCargo();
    this.rebuildRouteRibbon();
  }

  public resetToNearestRoad() {
    const near = distanceToNearestRoad(this.px, this.pz);
    const a = NODE_MAP[near.edge.from];
    const b = NODE_MAP[near.edge.to];
    if (a && b) {
      this.px = a.x + (b.x - a.x) * near.t;
      this.pz = a.z + (b.z - a.z) * near.t;
      this.heading = Math.atan2(b.x - a.x, b.z - a.z);
      this.py = getRoadElevationAt(this.px, this.pz);
      this.speed = 0;
      this.steerAngle = 0;
      this.wheelSpin = 0;
      this.bodyRoll = 0;
      this.bodyPitch = 0;
      this.syncWheelTransforms();
    }
  }

  private syncWheelTransforms() {
    const steerPivots = this.truckRig.frontWheelPivots;
    for (let i = 0; i < steerPivots.length; i++) {
      steerPivots[i].rotation.y = this.steerAngle;
    }
    const rollPivots = this.truckRig.wheelSpinMeshes;
    for (let i = 0; i < rollPivots.length; i++) {
      rollPivots[i].rotation.x = this.wheelSpin;
    }
  }

  public setUpgrades(engine: number, brakes: number, fuelTank: number) {
    this.engineUpgrade = engine;
    this.brakeUpgrade = brakes;
    this.fuelUpgrade = fuelTank;
  }

  private bindMirrorTextures() {
    this.truckRig.centerMirrorMat.map = this.centerMirrorRT.texture;
    this.truckRig.centerMirrorMat.color.setHex(0xffffff);
    this.truckRig.centerMirrorMat.needsUpdate = true;

    this.truckRig.leftMirrorMat.map = this.leftMirrorRT.texture;
    this.truckRig.leftMirrorMat.color.setHex(0xffffff);
    this.truckRig.leftMirrorMat.needsUpdate = true;

    this.truckRig.rightMirrorMat.map = this.rightMirrorRT.texture;
    this.truckRig.rightMirrorMat.color.setHex(0xffffff);
    this.truckRig.rightMirrorMat.needsUpdate = true;
  }

  public switchVehicle(vehicle: VehicleConfig, cabColor: string, cargoColor: string) {
    // Reuse the already-mounted GLB truck rig instead of tearing down GPU state
    if (this.activeVehicle.id === vehicle.id && this.truckRig.usesCustomGlb) {
      this.activeVehicle = vehicle;
      this.cabColor = cabColor;
      this.cargoColor = cargoColor;
      this.audio.setVehicleProfile(vehicle.id);
      return;
    }
    this.activeVehicle = vehicle;
    this.cabColor = cabColor;
    this.cargoColor = cargoColor;
    this.truckRig.gaugeTexture.dispose();
    this.scene.remove(this.truckRig.root);
    this.truckRig = createTruckModel(
      vehicle,
      cabColor,
      cargoColor,
      this.textures,
      this.renderer.shadowMap.enabled
    );
    this.bindMirrorTextures();
    this.truckRig.root.position.set(this.px, this.py, this.pz);
    this.truckRig.root.rotation.y = this.heading;
    this.scene.add(this.truckRig.root);
    this.syncHeadlightVisuals();
    this.audio.setVehicleProfile(vehicle.id);
    this.shadowDirty = true;
    if (this.activeMission && this.activeMission.phase === 'deliver') {
      this.prepareCargoItemsForMission(this.activeMission.mission);
      this.updateCargoItemAnimation(1, false);
    } else if (this.activeMission && this.activeMission.phase === 'pickup') {
      this.truckRig.setCargoCovered(false);
    }
    void tryLoadCustomGlbTruck(vehicle, this.truckRig, {
      allowShadows: this.renderer.shadowMap.enabled,
      maxAnisotropy: this.renderer.capabilities.getMaxAnisotropy(),
    });
  }

  public applyPaint(cabHex: string, cargoHex: string) {
    this.cabColor = cabHex;
    this.cargoColor = cargoHex;
    if (!this.truckRig.usesCustomGlb) {
      this.truckRig.cabMaterial.color.set(cabHex);
      this.truckRig.cargoMaterial.color.set(cargoHex);
    }
  }

  public refuelFull() {
    this.fuelPercent = 100;
    this.audio.playRefuel();
    this.callbacks.onFuelChange(100);
  }

  public repairFull() {
    this.damagePercent = 0;
    this.audio.playRefuel();
    this.callbacks.onDamageChange(0);
  }

  public getPositionSnapshot() {
    return { x: this.px, z: this.pz, heading: this.heading };
  }

  public getTotalDistanceKm() {
    return this.totalDistanceM / 1000;
  }

  // --- Simulation Step (called at fixed 60 Hz) ---

  private updatePhysics(dt: number) {
    this.prevPx = this.px;
    this.prevPz = this.pz;
    this.prevPy = this.py;
    this.prevHeading = this.heading;
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);

    const v = this.activeVehicle;
    const isOverloaded = this.currentLoadTon > v.cargoCapacityTon;
    const massKg = v.massKg ?? 6000;
    const loadKg = this.currentLoadTon * 1000;
    // Loaded trucks feel realistically heavier without killing forward launch torque
    const massRatio = Math.max(0.58, massKg / Math.max(1000, massKg + loadKg * 0.45));
    const loadRatio = Math.min(1.5, this.currentLoadTon / Math.max(1, v.cargoCapacityTon));
    const weightPenalty = isOverloaded ? Math.max(0.52, 0.88 * massRatio) : massRatio;
    const maxKmh = (v.maxSpeedKmh + this.engineUpgrade * 4.5) * (isOverloaded ? 0.88 : 1);
    const accelForce = v.acceleration * (1 + this.engineUpgrade * 0.1) * weightPenalty;
    const brakeForce = v.braking * (1 + this.brakeUpgrade * 0.12) * (isOverloaded ? 0.84 : 0.96);
    const wetFactor = this.settings.weather === 'rain' ? 0.76 : 1.0;

    const inp = this.effectiveInputs;
    const isStationaryJobPhase =
      this.activeMission?.phase === 'loading' || this.activeMission?.phase === 'unloading';
    const canDrive = this.engineRunning && this.fuelPercent > 0.1 && !isStationaryJobPhase;
    const wantsThrottle = inp.throttle && canDrive;
    const wantsReverse = inp.reverse && canDrive;
    const wantsBrake = inp.brake || isStationaryJobPhase;

    // Responsive smooth throttle pedal ramp (crisp launch without instant snap)
    this.throttlePos = THREE.MathUtils.damp(
      this.throttlePos,
      wantsThrottle || wantsReverse ? 1 : 0,
      wantsThrottle || wantsReverse ? 4.2 : 5.6,
      dt
    );
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);

    // Automatic gear helper scaled to vehicle's real maxSpeedKmh & gear ratios (no stalling around 50-60!)
    const ratios = v.gearRatios ?? [0.22, 0.41, 0.63, 0.84, 1.0];
    if (this.settings.autoGear) {
      const prevGear = this.gear;
      const kmh = Math.abs(this.speed * 3.6);
      if (wantsReverse && this.speed <= 0.7) {
        this.gear = 'R';
      } else if (wantsThrottle && (this.gear === 'R' || this.gear === 'N') && this.speed >= -0.8) {
        this.gear = '1';
      } else if (this.gear !== 'R' && this.gear !== 'N') {
        if (kmh < maxKmh * ratios[0] * 0.92) this.gear = '1';
        else if (kmh < maxKmh * ratios[1] * 0.94) this.gear = '2';
        else if (kmh < maxKmh * ratios[2] * 0.95) this.gear = '3';
        else if (kmh < maxKmh * ratios[3] * 0.96) this.gear = '4';
        else this.gear = '5';
      }
      if (this.gear !== prevGear && this.screenMode === 'playing' && Math.abs(this.speed) > 1.5) {
        this.shiftTimer = 0.16;
        this.audio.playGearShift();
      }
    }

    const gearIdx: 0 | 1 | 2 | 3 | 4 | -1 =
      this.gear === '1'
        ? 0
        : this.gear === '2'
        ? 1
        : this.gear === '3'
        ? 2
        : this.gear === '4'
        ? 3
        : this.gear === '5'
        ? 4
        : -1;
    const gearRatio = gearIdx === 0 ? ratios[0] : gearIdx === 1 ? ratios[1] : gearIdx === 2 ? ratios[2] : gearIdx === 3 ? ratios[3] : gearIdx === 4 ? ratios[4] : 0;
    const gearCapKmh =
      this.gear === 'R'
        ? GEAR_SPEED_CAPS_KMH.R
        : gearIdx >= 0
        ? Math.min(GEAR_SPEED_CAPS_KMH[this.gear], maxKmh * Math.min(1.0, gearRatio * 1.08))
        : 0;
    const gearCapMs = this.gear === 'R' ? -gearCapKmh / 3.6 : gearCapKmh / 3.6;

    const gearTorqueMul: Record<GearValue, number> = {
      R: 0.8,
      N: 0,
      '1': 1.52,
      '2': 1.24,
      '3': 1.04,
      '4': 0.9,
      '5': 0.82,
    };

    // Authentic rolling resistance + aerodynamic drag + engine braking + bridge slope gravity
    const nearRd = distanceToNearestRoad(this.px, this.pz);
    const onFacilityApron = isOnAnyFacilityApron(this.px, this.pz);
    const onRoad =
      nearRd.distance <= nearRd.edge.width * 0.72 ||
      isOnAnyBridge(this.px, this.pz) ||
      onFacilityApron;
    const elevNow = getRoadElevationAt(this.px, this.pz);
    const elevAhead = getRoadElevationAt(
      this.px + Math.sin(this.heading) * 3.0,
      this.pz + Math.cos(this.heading) * 3.0
    );
    const slopeSin = THREE.MathUtils.clamp((elevNow - elevAhead) / 3.0, -0.18, 0.18);
    const vSq = this.speed * this.speed;
    const dragC = v.dragCoeff ?? 0.00054;
    const engineBrake = v.engineBraking ?? 0.58;
    const rollingDrag = onRoad ? 0.24 + engineBrake * 0.44 + vSq * dragC : 1.55 + vSq * (dragC * 1.4);
    const inertiaFactor = 1 / (1 + loadRatio * 0.38);
    const shiftMul = this.shiftTimer > 0 ? 0.42 : 1.0;

    if (this.handbrakeOn || inp.handbrake) {
      const decel = brakeForce * 1.18 * wetFactor * (v.traction ?? 1.0) * dt;
      if (Math.abs(this.speed) <= decel) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * decel;
    } else if (wantsReverse) {
      const revMax = -GEAR_SPEED_CAPS_KMH.R / 3.6;
      if (this.speed > 0.25) {
        this.speed = Math.max(0, this.speed - brakeForce * 0.92 * wetFactor * dt);
      } else {
        this.speed = Math.max(revMax, this.speed - accelForce * this.throttlePos * 0.68 * dt);
      }
    } else if (wantsThrottle && this.gear !== 'N') {
      if (this.gear === 'R') {
        const revMax = -GEAR_SPEED_CAPS_KMH.R / 3.6;
        if (this.speed > 0.25) {
          this.speed = Math.max(0, this.speed - brakeForce * 0.85 * wetFactor * dt);
        } else {
          this.speed = Math.max(revMax, this.speed - accelForce * this.throttlePos * 0.68 * dt);
        }
      } else {
        const damageFactor = 1 - (this.damagePercent / 100) * 0.22;
        const tMul = gearTorqueMul[this.gear] * shiftMul;
        const dragNow = (onRoad ? 0.16 : 1.2) + vSq * dragC;
        const effectiveAccel =
          accelForce * this.throttlePos * damageFactor * tMul + slopeSin * 4.2 - dragNow;
        if (this.speed < 0) {
          this.speed = Math.min(0, this.speed + brakeForce * 0.88 * wetFactor * dt);
        } else if (this.speed < gearCapMs) {
          this.speed = Math.min(gearCapMs, Math.max(0, this.speed + effectiveAccel * dt));
        } else {
          this.speed = Math.max(gearCapMs, this.speed - (rollingDrag + 0.3) * dt);
        }
      }
    } else if (wantsBrake) {
      const decel = brakeForce * (0.9 + inertiaFactor * 0.1) * wetFactor * (v.traction ?? 1.0) * dt;
      if (Math.abs(this.speed) <= decel) this.speed = 0;
      else this.speed -= Math.sign(this.speed) * decel;
    } else {
      // Smooth heavy-truck coasting with engine braking & bridge slope gravity
      const slopeAccel = slopeSin * 4.1;
      const netDecel = rollingDrag * inertiaFactor;
      if (Math.abs(this.speed) <= 0.12 && Math.abs(slopeAccel) < 0.22) {
        this.speed = 0;
      } else {
        this.speed += slopeAccel * dt;
        const drop = netDecel * dt;
        if (Math.abs(this.speed) <= drop) this.speed = 0;
        else this.speed -= Math.sign(this.speed) * drop;
      }
    }

    // Clamp max reverse & forward speeds
    this.speed = THREE.MathUtils.clamp(this.speed, -GEAR_SPEED_CAPS_KMH.R / 3.6, maxKmh / 3.6);

    // Progressive speed-sensitive steering ramp & crisp self-centering (zero shake!)
    const speedRatioSteer = Math.min(1, Math.abs(this.speed) / 28);
    const maxWheelRad = 0.56 - speedRatioSteer * 0.18;
    const targetSteer = -inp.steer * maxWheelRad;
    const steerRate = Math.abs(targetSteer) > Math.abs(this.steerAngle) ? 6.8 : 9.6;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, steerRate, dt);

    if (Math.abs(this.speed) > 0.12) {
      const steerSens = (0.94 - speedRatioSteer * 0.38) * v.handling * (v.steeringSensitivity ?? 1.0);
      const wheelBase = 4.25;
      const angularVel = (this.speed / wheelBase) * Math.tan(this.steerAngle * steerSens);
      this.heading += angularVel * dt;
    }

    const prevX = this.px;
    const prevZ = this.pz;
    this.px += Math.sin(this.heading) * this.speed * dt;
    this.pz += Math.cos(this.heading) * this.speed * dt;

    // World perimeter clamp derived dynamically from projected district bounds
    this.px = THREE.MathUtils.clamp(this.px, MAP_WORLD_BOUNDS.minX, MAP_WORLD_BOUNDS.maxX);
    this.pz = THREE.MathUtils.clamp(this.pz, MAP_WORLD_BOUNDS.minZ, MAP_WORLD_BOUNDS.maxZ);

    // Full Kaliganga River water boundary check (permits driving safely across ANY bridge!)
    const elev = getRoadElevationAt(this.px, this.pz);
    if (!isOnAnyBridge(this.px, this.pz) && elev < 0.2 && getRiverDistanceAt(this.px, this.pz) < 0) {
      const impact = Math.abs(this.speed);
      this.px = prevX;
      this.pz = prevZ;
      this.speed = -this.speed * 0.22;
      if (impact > 2.2) this.triggerImpact(impact * 0.65);
    }

    // Building & structure collision detection (static landmarks + loaded chunk colliders)
    const truckR = 1.65;
    const resolveBoxList = (boxes: ColliderBox[]): boolean => {
      for (let i = 0; i < boxes.length; i++) {
        const c = boxes[i];
        const dx = this.px - c.x;
        const dz = this.pz - c.z;
        const ox = c.halfW + truckR - Math.abs(dx);
        const oz = c.halfD + truckR - Math.abs(dz);
        if (ox > 0 && oz > 0) {
          if (ox < oz) {
            this.px += Math.sign(dx || 1) * (ox + 0.04);
          } else {
            this.pz += Math.sign(dz || 1) * (oz + 0.04);
          }
          return true;
        }
      }
      return false;
    };
    let hitBuilding = resolveBoxList(this.colliders);
    if (!hitBuilding) {
      hitBuilding = resolveBoxList(this.chunkManager.getActiveColliders());
    }
    // Circular roundabout central island collision with smooth curb slide around Gol Chattor!
    for (let ri = 0; ri < this.roundaboutIslands.length; ri++) {
      const isl = this.roundaboutIslands[ri];
      const rdx = this.px - isl.x;
      const rdz = this.pz - isl.z;
      const rDist = Math.hypot(rdx, rdz);
      const minDist = isl.radius + truckR;
      if (rDist > 0.01 && rDist < minDist) {
        const nx = rdx / rDist;
        const nz = rdz / rDist;
        this.px = isl.x + nx * (minDist + 0.05);
        this.pz = isl.z + nz * (minDist + 0.05);
        hitBuilding = true;
      }
    }
    if (!hitBuilding && this.facilityColliders.length > 0) {
      for (let i = 0; i < this.facilityColliders.length; i++) {
        const fc = this.facilityColliders[i];
        // Fast radial reject before oriented MTV check
        if (Math.hypot(this.px - fc.x, this.pz - fc.z) > fc.halfW + fc.halfL + TRUCK_HALF_L + 2) {
          continue;
        }
        const hit = resolveOrientedBoxOverlap(
          this.px,
          this.pz,
          TRUCK_HALF_W,
          TRUCK_HALF_L,
          fc.x,
          fc.z,
          fc.heading,
          fc.halfW,
          fc.halfL
        );
        if (hit) {
          this.px += hit.pushX;
          this.pz += hit.pushZ;
          hitBuilding = true;
          break;
        }
      }
    }
    if (hitBuilding) {
      const impactSpeed = Math.abs(this.speed);
      // Damp speed along contact without violent rebounding oscillation
      this.speed = Math.abs(this.speed) > 1.0 ? -Math.sign(this.speed) * Math.min(2.5, impactSpeed * 0.25) : 0;
      this.triggerImpact(impactSpeed);
    }

    // Concrete Highway Road Divider Collision (prevents pass-through, vibration, or sky-launch!)
    if (this.dividerSegments.length > 0 && !isOnAnyBridge(this.px, this.pz)) {
      const truckSin = Math.sin(this.heading);
      const truckCos = Math.cos(this.heading);
      for (let di = 0; di < this.dividerSegments.length; di++) {
        const seg = this.dividerSegments[di];
        const rxSeg = this.px - seg.midX;
        const rzSeg = this.pz - seg.midZ;
        // Project truck center into divider's local frame (local Z runs along road)
        const localZ = rxSeg * seg.sinA + rzSeg * seg.cosA;
        if (localZ < seg.localStartZ - TRUCK_HALF_L || localZ > seg.localEndZ + TRUCK_HALF_L) continue;
        const localX = rxSeg * seg.cosA - rzSeg * seg.sinA;

        // Effective projected half-width of the truck perpendicular to the divider
        const relSin = truckSin * seg.cosA - truckCos * seg.sinA;
        const relCos = truckSin * seg.sinA + truckCos * seg.cosA;
        const projTruckHalfW = Math.abs(relCos) * TRUCK_HALF_W + Math.abs(relSin) * (TRUCK_HALF_L * 0.85);
        const minClearX = seg.halfW + projTruckHalfW;

        if (Math.abs(localX) < minClearX) {
          // Determine original side using previous frame so high-speed clipping NEVER tunnels across!
          const prevLocalX = (prevX - seg.midX) * seg.cosA - (prevZ - seg.midZ) * seg.sinA;
          const sideSign = prevLocalX >= 0 ? 1 : -1;
          const pushDist = minClearX - sideSign * localX + 0.04;
          if (pushDist > 0) {
            this.px += seg.cosA * (sideSign * pushDist);
            this.pz -= seg.sinA * (sideSign * pushDist);
            const vLat = truckSin * this.speed * seg.cosA - truckCos * this.speed * seg.sinA;
            const closingLat = Math.abs(vLat);
            // Smoothly deflect along barrier instead of dead-stopping or oscillating
            this.speed *= closingLat > 4.0 ? 0.78 : 0.94;
            this.bodyRoll += sideSign * Math.min(0.06, closingLat * 0.008);
            this.roadBumpOffset = Math.min(0.08, closingLat * 0.012);
            if (closingLat > 2.2) {
              this.triggerImpact(closingLat * 0.85);
            }
          }
        }
      }
    }

    // Authoritative road telemetry & forward-only odometer (ignores reverse & off-route drifting!)
    const moved = Math.hypot(this.px - prevX, this.pz - prevZ);
    this.totalDistanceM += moved;
    this.lastCurrentEdgeId = nearRd.edge.id;
    this.lastCurrentRoadSource = nearRd.edge.dataSource ?? 'generated_connector';
    const curOffRoute =
      this.activeRouteNodeIds.length >= 2
        ? distanceToRouteNodes(this.px, this.pz, this.activeRouteNodeIds)
        : 0;
    this.lastOffRouteDistUnits = curOffRoute;
    if (
      this.speed > 0.05 &&
      this.destinationNodeId &&
      (!this.activeMission || this.activeMission.phase === 'deliver') &&
      curOffRoute <= 85
    ) {
      this.forwardOdometerUnits += moved;
      this.routeTraveledWorldM = this.forwardOdometerUnits;
    }
    if (this.engineRunning) {
      const efficiency = 1 + this.fuelUpgrade * 0.16;
      const overloadBurn = this.currentLoadTon > v.cargoCapacityTon ? 1.38 : 1 + loadRatio * 0.18;
      const idleBurn = 0.005 * dt;
      const burn = ((moved * 0.011 + (wantsThrottle ? 0.028 * dt : 0)) * overloadBurn + idleBurn) / efficiency;
      this.fuelPercent = Math.max(0, this.fuelPercent - burn);
    }

    // Smooth ground height & slope pitch across bridges
    const aheadElev = getRoadElevationAt(
      this.px + Math.sin(this.heading) * 3.0,
      this.pz + Math.cos(this.heading) * 3.0
    );
    const slopePitch = Math.atan2(elev - aheadElev, 3.0);
    this.py = THREE.MathUtils.damp(this.py, elev, 16, dt);

    // Tuned chassis suspension roll, pitch & subtle off-road/bump reaction (zero flat-road jitter!)
    const suspStiff = v.suspensionStiffness ?? 1.0;
    const targetRoll = THREE.MathUtils.clamp(
      this.steerAngle * Math.min(1, Math.abs(this.speed) / 18) * (0.056 / suspStiff) * Math.sign(this.speed || 1),
      -0.065,
      0.065
    );
    const accelLean = wantsBrake ? 0.02 : wantsThrottle ? -0.008 : 0;
    const targetPitch = slopePitch + THREE.MathUtils.clamp(accelLean / suspStiff, -0.012, 0.024);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 6.8 * suspStiff, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 7.6 * suspStiff, dt);

    // Subtle procedural bump response ONLY on unpaved shoulders or during divider impacts (flat asphalt stays glass-smooth!)
    const targetBump = onRoad ? 0 : Math.sin(this.totalDistanceM * 1.4) * Math.min(0.06, Math.abs(this.speed) * 0.005);
    this.roadBumpOffset = THREE.MathUtils.damp(this.roadBumpOffset, targetBump, 10, dt);

    this.truckRig.root.position.set(this.px, this.py + this.roadBumpOffset, this.pz);
    this.truckRig.root.rotation.y = this.heading;
    this.truckRig.bodyTilt.rotation.z = this.bodyRoll;
    this.truckRig.bodyTilt.rotation.x = this.bodyPitch;

    // Wheel rolling (exact measured GLB tire radius) & independent front-wheel steering sync.
    // Right-handed +Z forward: +rotation.x rolls tire top forward; +rotation.y steers left (+X).
    const wheelRadius = Math.max(
      0.25,
      this.truckRig.wheelRadiusM || this.activeVehicle.glbConfig.wheelRadius || 0.52
    );
    const twoPi = Math.PI * 2;
    this.wheelSpin = (this.wheelSpin + (this.speed * dt) / wheelRadius) % twoPi;
    this.syncWheelTransforms();
    this.truckRig.cabinSteeringWheel.rotation.z = -this.steerAngle * 2.1;

    // Brake, reverse, indicator & hazard lights
    const isReversing = this.speed < -0.25 || this.gear === 'R';
    this.truckRig.brakeLightMat.emissiveIntensity =
      wantsBrake || this.handbrakeOn || inp.handbrake ? 2.6 : 0.35;
    this.truckRig.reverseLightMat.emissiveIntensity = isReversing ? 2.4 : 0.08;
    const blink = Math.sin(this.elapsedTime * 8.5) > 0;
    const leftIndCmd = this.hazardOn || this.leftIndicatorOn || inp.steer < -0.5;
    const rightIndCmd = this.hazardOn || this.rightIndicatorOn || inp.steer > 0.5;
    this.truckRig.leftIndicatorMat.emissiveIntensity = leftIndCmd && blink ? 2.4 : 0.12;
    this.truckRig.rightIndicatorMat.emissiveIntensity = rightIndCmd && blink ? 2.4 : 0.12;

    // Diesel engine + road roll + rain + air brakes + reverse beep audio
    const speedKmh = Math.abs(this.speed * 3.6);
    const rpmRatio = this.engineRunning
      ? Math.min(1.05, Math.max(0.14, speedKmh / (GEAR_SPEED_CAPS_KMH[this.gear] || 40)))
      : 0;
    const targetTemp = this.engineRunning
      ? Math.min(0.86, 0.44 + rpmRatio * 0.28 + (this.damagePercent / 100) * 0.2)
      : 0.1;
    this.engineTempNorm = THREE.MathUtils.damp(this.engineTempNorm, targetTemp, 0.18, dt);

    this.audio.update(
      dt,
      rpmRatio,
      speedKmh,
      wantsThrottle || wantsReverse,
      wantsBrake || this.handbrakeOn || inp.handbrake,
      isReversing,
      this.isGameplayActive(),
      this.settings.weather === 'rain',
      this.engineRunning
    );

    // Update live cockpit dashboard gauges when in either cabin view
    if (this.cameraMode === 'cabin' || this.cameraMode === 'close_cabin') {
      this.truckRig.updateCabinGauges(
        speedKmh,
        rpmRatio,
        this.fuelPercent,
        this.gear,
        this.engineRunning,
        {
          odometerKm: worldUnitsToGeographicKm(this.forwardOdometerUnits),
          tempNorm: this.engineTempNorm,
          headlightsOn: this.headlightsOn,
          brakeOn: wantsBrake || inp.brake,
          handbrakeOn: this.handbrakeOn || inp.handbrake,
          leftIndOn: leftIndCmd && blink,
          rightIndOn: rightIndCmd && blink,
          damagePercent: this.damagePercent,
          isNight: this.settings.timeOfDay === 'night',
        }
      );
    }

    // Automatic off-route GPS recalculation + clear manual free-roam pin when reached (no stuck 0.00 km Left!)
    if (this.destinationNodeId && this.activeRouteNodeIds.length >= 2) {
      if (!this.activeMission) {
        const manualDest = NODE_MAP[this.destinationNodeId];
        if (manualDest && Math.hypot(manualDest.x - this.px, manualDest.z - this.pz) <= 16) {
          this.destinationNodeId = null;
          this.activeRouteNodeIds = [];
          this.routeTotalWorldM = 0;
          this.routeTraveledWorldM = 0;
          this.rebuildRouteRibbon();
          this.audio.playRefuel();
        }
      }
      if (this.destinationNodeId) {
        const routeDist = distanceToRouteNodes(this.px, this.pz, this.activeRouteNodeIds);
        if (routeDist > 68) {
          this.offRouteTimer += dt;
          if (this.offRouteTimer > 2.2) {
            this.offRouteTimer = 0;
            const { node: nearest } = findNearestNode(this.px, this.pz);
            const newPath = findWeightedShortestPath(nearest.id, this.destinationNodeId);
            if (newPath.reachable && newPath.nodeIds.length >= 2) {
              this.activeRouteNodeIds = newPath.nodeIds;
              this.activeRouteEdgeIds = newPath.edgeIds;
              this.routeTotalKm = newPath.totalDistanceKm;
              this.upazilaRouteLabelBn = newPath.upazilaLabelBn;
              this.upazilaRouteLabelEn = newPath.upazilaLabelEn;
              if (this.activeMission) {
                this.activeMission.routeNodeIds = newPath.nodeIds;
              }
              this.rebuildRouteRibbon();
            }
          }
        } else {
          this.offRouteTimer = Math.max(0, this.offRouteTimer - dt);
        }
      }
    }

    // Strict 10-state physical job workflow:
    // ACCEPTED -> EN_ROUTE_TO_PICKUP -> ENTERING_PICKUP -> LOADING -> CARGO_LOADED
    // -> EN_ROUTE_TO_DESTINATION -> ENTERING_DESTINATION -> UNLOADING -> COMPLETED
    if (this.activeMission) {
      this.activeMission.elapsedSec = (performance.now() - this.activeMission.startedAt) / 1000;
      this.activeMission.forwardOdometerUnits = this.forwardOdometerUnits;
      const phase = this.activeMission.phase ?? 'deliver';
      const pickupFac =
        (this.activeMission.pickupFacilityId ? FACILITY_BY_ID[this.activeMission.pickupFacilityId] : undefined) ??
        getFacilityForNode(this.activeMission.mission.fromNodeId);
      const deliveryFac =
        (this.activeMission.deliveryFacilityId ? FACILITY_BY_ID[this.activeMission.deliveryFacilityId] : undefined) ??
        getFacilityForNode(this.activeMission.mission.toNodeId);

      if (phase === 'pickup') {
        if (pickupFac) {
          const inYard = isInsideFacilityYard(this.px, this.pz, pickupFac);
          const dockDist = distanceToFacilityDock(this.px, this.pz, pickupFac);
          this.activeMission.remainingDistanceM = dockDist;
          if (inYard) {
            this.activeMission.enteredPickupFacility = true;
            this.activeMission.jobState =
              dockDist <= pickupFac.dockRadius + 4 ? 'POSITIONING_FOR_LOADING' : 'AT_LOADING_GARAGE';
          } else {
            this.activeMission.jobState = 'EN_ROUTE_TO_PICKUP';
          }
          // Must be inside pickup garage, parked inside yellow Loading Zone, and stopped (<= 5 km/h)!
          if (
            this.activeMission.enteredPickupFacility &&
            dockDist <= pickupFac.dockRadius &&
            Math.abs(this.speed) <= MAX_DOCKING_SPEED_MS
          ) {
            this.speed = 0;
            this.activeMission.phase = 'loading';
            this.activeMission.jobState = 'LOADING_CARGO';
            this.activeMission.loadingProgress = 0;
            this.animatedCargoCount = 0;
            this.prepareCargoItemsForMission(this.activeMission.mission);
            this.positionDepotBesideTruck();
            this.updateCargoItemAnimation(0, false);
          }
        }
      } else if (phase === 'loading') {
        this.speed = 0;
        const nextP = Math.min(1, (this.activeMission.loadingProgress ?? 0) + dt / 4.2);
        this.activeMission.loadingProgress = nextP;
        this.updateCargoItemAnimation(nextP, false);
        if (nextP >= 1) {
          const m = this.activeMission.mission;
          const delPath = findWeightedShortestPath(m.fromNodeId, m.toNodeId);
          this.currentLoadTon = m.cargoWeightTon;
          this.cargoDepotGroup.visible = false;
          this.routeProgressUnits = 0;
          this.forwardOdometerUnits = 0;
          this.activeMission.cargoLoaded = true;
          this.activeMission.routeFollowed = false;
          this.activeMission.phase = 'deliver';
          this.activeMission.jobState = delPath.reachable ? 'LEAVING_GARAGE' : 'CARGO_LOADED';
          this.activeMission.isDestinationReachable = delPath.reachable;
          this.activeMission.routeError = delPath.reachable ? null : (delPath.error ?? 'Unreachable');
          this.activeMission.totalDistanceM = Math.max(0, delPath.totalWorldM);
          this.activeMission.remainingDistanceM = delPath.totalWorldM;
          this.activeMission.geographicDistanceKm = delPath.totalDistanceKm;
          this.activeMission.routeNodeIds = delPath.nodeIds;
          this.activeMission.routeEdgeIds = delPath.edgeIds;
          this.activeRouteNodeIds = delPath.nodeIds;
          this.activeRouteEdgeIds = delPath.edgeIds;
          this.routeTotalWorldM = Math.max(0, delPath.totalWorldM);
          this.routeTotalKm = delPath.totalDistanceKm;
          this.upazilaRouteLabelBn = delPath.upazilaLabelBn;
          this.upazilaRouteLabelEn = delPath.upazilaLabelEn;
          this.destinationNodeId = delPath.reachable ? m.toNodeId : null;
          this.rebuildRouteRibbon();
          this.audio.playRefuel();
        }
      } else if (phase === 'deliver') {
        // Track monotonically clamped forward route progress along real polyline
        if (this.activeRouteNodeIds.length >= 2 && this.routeTotalWorldM > 0) {
          const prog = computeRouteProgress(
            this.px,
            this.pz,
            this.activeRouteNodeIds,
            this.activeRouteEdgeIds
          );
          const candidateProgress = Math.max(0, this.routeTotalWorldM - prog.remainingWorldM);
          if (candidateProgress > this.routeProgressUnits) {
            this.routeProgressUnits = Math.min(this.routeTotalWorldM, candidateProgress);
          }
          const remUnits = Math.max(0, this.routeTotalWorldM - this.routeProgressUnits);
          this.activeMission.routeProgressUnits = this.routeProgressUnits;
          this.activeMission.remainingDistanceM = remUnits;
        }
        // Mark route followed once genuine forward driving distance is logged (blocks teleport spoofing)
        const minFollowUnits = Math.min(80, this.activeMission.totalDistanceM * 0.25);
        if (this.forwardOdometerUnits >= minFollowUnits) {
          this.activeMission.routeFollowed = true;
        }

        const stillInPickupGarage = pickupFac ? isInsideFacilityYard(this.px, this.pz, pickupFac) : false;
        if (deliveryFac) {
          const inYard = isInsideFacilityYard(this.px, this.pz, deliveryFac);
          const dockDist = distanceToFacilityDock(this.px, this.pz, deliveryFac);
          if (inYard && this.activeMission.cargoLoaded) {
            this.activeMission.enteredDestinationFacility = true;
            this.activeMission.jobState = 'ENTERING_DESTINATION';
          } else if (stillInPickupGarage) {
            this.activeMission.jobState = 'LEAVING_GARAGE';
          } else {
            this.activeMission.jobState = 'IN_TRANSIT';
          }
          // Strict physical validation before unloading starts!
          const canUnload =
            Boolean(this.activeMission.cargoLoaded) &&
            Boolean(this.activeMission.routeFollowed) &&
            Boolean(this.activeMission.enteredDestinationFacility) &&
            dockDist <= deliveryFac.dockRadius &&
            Math.abs(this.speed) <= MAX_DOCKING_SPEED_MS;
          if (canUnload) {
            this.speed = 0;
            this.activeMission.phase = 'unloading';
            this.activeMission.jobState = 'UNLOADING';
            this.activeMission.unloadingProgress = 0;
            this.animatedCargoCount = 0;
            this.positionDepotBesideTruck();
            this.updateCargoItemAnimation(0, true);
          }
        }
      } else if (phase === 'unloading') {
        this.speed = 0;
        const nextU = Math.min(1, (this.activeMission.unloadingProgress ?? 0) + dt / 3.6);
        this.activeMission.unloadingProgress = nextU;
        this.updateCargoItemAnimation(nextU, true);
        if (nextU >= 1) {
          const m = this.activeMission.mission;
          const tok = this.activeMission.jobToken ?? m.id;
          this.cargoDepotGroup.visible = false;
          this.clearMountedCargo();
          if (
            this.activeMission.cargoLoaded &&
            this.activeMission.enteredDestinationFacility &&
            !this.completedJobTokens.has(tok)
          ) {
            this.completedJobTokens.add(tok);
            const durationSec = Math.max(
              1,
              (performance.now() - this.activeMission.startedAt) / 1000
            );
            const cleanBonus =
              this.activeMission.collisionsDuringMission === 0
                ? Math.round(m.rewardBdt * 0.18)
                : 0;
            const timeLimit =
              m.estimatedTimeSec ?? Math.max(90, this.activeMission.totalDistanceM * 0.1);
            const onTimeBonus =
              durationSec <= timeLimit ? Math.round(m.timeBonusBdt ?? m.rewardBdt * 0.12) : 0;
            const latePenalty =
              durationSec > timeLimit * 1.45 ? Math.round(m.rewardBdt * 0.12) : 0;
            const dmgPenalty = Math.round(this.activeMission.collisionsDuringMission * 650);
            const totalEarned = Math.max(
              Math.round(m.rewardBdt * 0.5),
              m.rewardBdt + cleanBonus + onTimeBonus - dmgPenalty - latePenalty
            );
            const geoDistanceKm = Number(
              worldUnitsToGeographicKm(this.activeMission.totalDistanceM).toFixed(2)
            );
            const summary: MissionResultSummary = {
              mission: m,
              rewardBdt: m.rewardBdt,
              bonusBdt: cleanBonus + onTimeBonus,
              damagePenaltyBdt: dmgPenalty,
              latePenaltyBdt: latePenalty,
              fuelEstimateBdt: m.estimatedFuelCostBdt,
              totalEarnedBdt: totalEarned,
              durationSec,
              distanceKm: geoDistanceKm,
            };
            this.activeMission.jobState = 'COMPLETED';
            this.activeMission = null;
            this.currentLoadTon = 0;
            this.destinationNodeId = null;
            this.activeRouteNodeIds = [];
            this.activeRouteEdgeIds = [];
            this.routeTotalWorldM = 0;
            this.routeTotalKm = 0;
            this.routeProgressUnits = 0;
            this.forwardOdometerUnits = 0;
            this.rebuildRouteRibbon();
            this.audio.playSuccess();
            this.callbacks.onMissionComplete(summary);
          }
        }
      }
    }
  }

  private triggerImpact(speedMs: number) {
    if (this.collisionCooldown > 0 || speedMs < 2.2) return;
    this.collisionCooldown = 0.55;
    const intensity = Math.min(1, speedMs / 18);
    this.shakeDuration = 0.22;
    this.shakeTimer = this.shakeDuration;
    this.shakeMag = 0.1 + intensity * 0.24;
    const dmgAdd = 2 + intensity * 8;
    this.damagePercent = Math.min(100, this.damagePercent + dmgAdd);
    if (this.activeMission) this.activeMission.collisionsDuringMission++;
    this.audio.playCollision(intensity);
    this.callbacks.onDamageChange(Math.round(this.damagePercent));
  }

  private updateTraffic(dt: number) {
    const count = this.traffic.length;
    const pSin = Math.sin(this.heading);
    const pCos = Math.cos(this.heading);

    for (let i = 0; i < count; i++) {
      const a = this.traffic[i];
      // Tighter keep-alive envelope so Low/Med/High traffic stays visibly active near the player!
      const toAx = a.x - this.px;
      const toAz = a.z - this.pz;
      const distA = Math.hypot(toAx, toAz);
      const aheadDot = (toAx * pSin + toAz * pCos) / Math.max(1, distA);
      if (
        distA > 320 ||
        (distA > 190 && aheadDot < -0.22) ||
        (a.stoppedTime > 10 && distA > 45)
      ) {
        this.recycleTrafficAgentNearPlayer(a, i + Math.floor(this.elapsedTime * 3) + 1);
      }
      const edge = MAP_EDGES[a.edgeIndex];
      const nA = NODE_MAP[edge.from];
      const nB = NODE_MAP[edge.to];
      if (!nA || !nB) continue;
      const len = Math.hypot(nB.x - nA.x, nB.z - nA.z) || 1;
      const aSin = Math.sin(a.heading);
      const aCos = Math.cos(a.heading);

      // Road-class speed envelope (keep distinct slow/normal/fast profiles alive on highways!)
      const trafficMode = this.settings.trafficDensity ?? 'medium';
      const headwayPad = trafficMode === 'low' ? 10.0 : trafficMode === 'high' ? 4.8 : 6.8;
      const roadSpeedScale =
        edge.roadClass === 'highway' ? 1.0 : edge.roadClass === 'district' ? 0.84 : 0.62;
      let targetSpeed = a.baseSpeed * roadSpeedScale;

      // 1. Follow traffic vehicles ahead on the same edge & direction (maintain safe headway!)
      for (let j = 0; j < count; j++) {
        if (i === j) continue;
        const b = this.traffic[j];
        if (b.edgeIndex !== a.edgeIndex || b.dir !== a.dir) continue;
        const dtSeg = (b.t - a.t) * a.dir;
        if (dtSeg <= 0) continue;
        const gapM = dtSeg * len;
        const minGap = a.halfL + b.halfL + headwayPad;
        if (Math.abs(a.laneOffset - b.laneOffset) > 1.85) continue;
        if (gapM < minGap) {
          targetSpeed = 0;
          break;
        } else if (gapM < minGap + 18) {
          targetSpeed = Math.min(targetSpeed, b.speed * 0.92);
        }
      }

      // 2. Gentle junction slowdown right near intersections only (no artificial highway crawl!)
      if (a.t > 0.93 || a.t < 0.07) {
        targetSpeed = Math.min(targetSpeed, 11.5);
      }

      // 3. React to player truck ahead in same lane (brake & stop smoothly instead of ramming!)
      if (this.isGameplayActive()) {
        const toPx = this.px - a.x;
        const toPz = this.pz - a.z;
        const ahead = toPx * aSin + toPz * aCos;
        const lateral = Math.abs(toPx * aCos - toPz * aSin);
        const stopDist = a.halfL + TRUCK_HALF_L + 4.5;
        if (ahead > 0 && ahead < stopDist + 14 && lateral < a.halfW + TRUCK_HALF_W + 0.9) {
          if (ahead < stopDist) {
            targetSpeed = 0;
          } else {
            targetSpeed = Math.min(targetSpeed, a.baseSpeed * ((ahead - stopDist) / 14));
          }
        }
      }

      // 4. Safe Overtaking Yield State Machine (persistent state — NEVER returns blindly into player truck!)
      //    NORMAL_DRIVING -> YIELD_REQUESTED -> CHECKING_SAFETY -> YIELDING -> YIELD_HOLD -> RETURN_CHECK -> NORMAL_DRIVING
      if (a.hornCooldown > 0) a.hornCooldown = Math.max(0, a.hornCooldown - dt);
      a.yieldStateTime += dt;

      const setYieldState = (next: TrafficYieldState) => {
        if (a.yieldState !== next) {
          a.yieldState = next;
          a.yieldStateTime = 0;
        }
      };

      // Player relative position in the NPC's local coordinate frame (+ahead = player in front of NPC)
      const relPx = this.px - a.x;
      const relPz = this.pz - a.z;
      const playerAheadOfNpc = relPx * aSin + relPz * aCos;
      const playerLatFromNpc = Math.abs(relPx * aCos - relPz * aSin);
      const distToPlayer = Math.hypot(relPx, relPz);
      const sameRoughHeading = aSin * pSin + aCos * pCos > 0.35;
      const maxSafeOffset = Math.max(a.baseLaneOffset, edge.width * 0.5 - a.halfW - 0.55);

      const isLaneOffsetClear = (targetOffset: number, minAlongPad: number): boolean => {
        for (let j = 0; j < count; j++) {
          if (i === j) continue;
          const b = this.traffic[j];
          if (b.edgeIndex !== a.edgeIndex || b.dir !== a.dir) continue;
          const along = Math.abs((b.t - a.t) * len);
          if (
            along < a.halfL + b.halfL + minAlongPad &&
            Math.abs(b.laneOffset - targetOffset) < a.halfW + b.halfW + 0.75
          ) {
            return false;
          }
        }
        return true;
      };

      // Player truck closing speed along NPC heading (positive = player catching up from behind)
      const pVelAlongNpc = this.speed * (pSin * aSin + pCos * aCos);
      const closingSpeed = pVelAlongNpc - a.speed;
      const playerNearOrPassing =
        this.isGameplayActive() &&
        distToPlayer < 64 &&
        playerLatFromNpc < edge.width * 0.85 &&
        playerAheadOfNpc > -46 &&
        playerAheadOfNpc < a.halfL + TRUCK_HALF_L + 16;

      switch (a.yieldState) {
        case 'NORMAL_DRIVING': {
          a.yieldTargetOffset = 0;
          if (this.effectiveInputs.horn && this.isGameplayActive() && a.hornCooldown <= 0) {
            // Only vehicles ahead in the same corridor & heading respond to player's horn
            const npcAheadOfPlayer = -playerAheadOfNpc;
            const npcLatFromPlayer = Math.abs(-relPx * pCos + relPz * pSin);
            if (
              sameRoughHeading &&
              npcAheadOfPlayer > 4 &&
              npcAheadOfPlayer < 66 &&
              npcLatFromPlayer < Math.max(5.5, edge.width * 0.52)
            ) {
              setYieldState('YIELD_REQUESTED');
            }
          }
          break;
        }
        case 'YIELD_REQUESTED': {
          // Brief deliberate reaction pause before initiating safety check
          if (a.yieldStateTime >= 0.12) {
            setYieldState('CHECKING_SAFETY');
          }
          break;
        }
        case 'CHECKING_SAFETY': {
          const availableYield = maxSafeOffset - a.baseLaneOffset;
          const candidateOffset = a.baseLaneOffset + Math.min(2.6, availableYield);
          const wideEnough = edge.width >= 9.2 && availableYield >= 0.7;
          const safeFromJunction = a.t > 0.08 && a.t < 0.92;
          const shoulderClear = isLaneOffsetClear(candidateOffset, 6.5);
          if (wideEnough && safeFromJunction && shoulderClear) {
            a.yieldTargetOffset = candidateOffset - a.baseLaneOffset;
            setYieldState('YIELDING');
          } else {
            // Unsafe road width, intersection, or blocked shoulder -> do NOT force drift!
            a.yieldTargetOffset = 0;
            a.hornCooldown = 1.6;
            setYieldState('NORMAL_DRIVING');
          }
          break;
        }
        case 'YIELDING': {
          // Gentle speed dip so player truck can overtake smoothly; keep going even if horn released!
          targetSpeed = Math.min(targetSpeed, a.baseSpeed * 0.76);
          const desiredYield = a.baseLaneOffset + a.yieldTargetOffset;
          if (Math.abs(a.laneOffset - desiredYield) < 0.16 || a.yieldStateTime > 2.8) {
            setYieldState('YIELD_HOLD');
          }
          break;
        }
        case 'YIELD_HOLD': {
          // Stay safely toward outer edge while overtaking truck is behind, alongside, or just ahead!
          targetSpeed = Math.min(targetSpeed, a.baseSpeed * 0.8);
          const playerSafelyClearedAhead = playerAheadOfNpc >= a.halfL + TRUCK_HALF_L + 16;
          const playerGoneOrStoppedFarBehind =
            distToPlayer > 68 ||
            (playerAheadOfNpc < -24 && Math.abs(this.speed) < 1.2 && a.yieldStateTime > 7.0);
          if (playerSafelyClearedAhead || playerGoneOrStoppedFarBehind) {
            setYieldState('RETURN_CHECK');
          }
          break;
        }
        case 'RETURN_CHECK': {
          targetSpeed = Math.min(targetSpeed, a.baseSpeed * 0.88);
          // Abort return IMMEDIATELY and hold shoulder if player approaches again or return lane is blocked!
          const returnLaneClear = isLaneOffsetClear(a.baseLaneOffset, 8.5);
          const playerStillClear =
            distToPlayer > 65 ||
            playerAheadOfNpc >= a.halfL + TRUCK_HALF_L + 16 ||
            (playerAheadOfNpc < -30 && closingSpeed < 3.0);
          if (!playerStillClear || playerNearOrPassing || !returnLaneClear) {
            setYieldState('YIELD_HOLD');
          } else if (a.yieldStateTime >= 0.7) {
            a.yieldTargetOffset = 0;
            a.hornCooldown = 1.4;
            setYieldState('NORMAL_DRIVING');
          }
          break;
        }
      }

      const desiredLaneOffset = THREE.MathUtils.clamp(
        a.baseLaneOffset + a.yieldTargetOffset,
        a.baseLaneOffset,
        maxSafeOffset
      );
      const latDampRate =
        a.yieldState === 'YIELDING' ? 1.65 : a.yieldState === 'NORMAL_DRIVING' ? 0.85 : 1.3;
      a.laneOffset = THREE.MathUtils.damp(a.laneOffset, desiredLaneOffset, latDampRate, dt);

      // Smooth per-vehicle acceleration & braking (realistic speed variations without jerk!)
      const rate = targetSpeed < a.speed ? a.brakeRate : a.accelRate;
      a.speed = THREE.MathUtils.damp(a.speed, targetSpeed, rate, dt);

      // Performance LOD: only spin individual wheel meshes when within 145m of the camera/truck
      if (distA < 145) {
        const wheels = a.mesh.userData?.wheels as THREE.Object3D[] | undefined;
        if (wheels && wheels.length > 0 && a.speed > 0.05) {
          for (let wi = 0; wi < wheels.length; wi++) {
            const w = wheels[wi];
            const wr = (w.userData?.wheelRadius as number) || 0.35;
            w.rotation.x += (a.speed / wr) * dt;
          }
        }
      }

      if (a.speed < 0.25) a.stoppedTime += dt;
      else a.stoppedTime = 0;

      // Graph-based route continuation: NEVER do random 180-degree U-turns on highways!
      a.t += (a.speed * a.dir * dt) / len;
      if (a.t >= 0.97 || a.t <= 0.03) {
        const arrivedNodeId = a.dir === 1 ? edge.to : edge.from;
        const incomingFromId = a.dir === 1 ? edge.from : edge.to;
        const neighbors = ADJACENCY[arrivedNodeId] ?? [];
        const continuing = neighbors.filter((nb) => nb.neighborId !== incomingFromId);
        const pool = continuing.length > 0 ? continuing : neighbors;

        if (pool.length > 0) {
          // Prefer edges roughly continuing forward along the vehicle's heading (no sudden reversals!)
          let bestChoice = pool[0];
          let bestScore = -Infinity;
          const nodeHere = NODE_MAP[arrivedNodeId];
          for (let ci = 0; ci < pool.length; ci++) {
            const cand = pool[ci];
            const nodeNext = NODE_MAP[cand.neighborId];
            if (!nodeHere || !nodeNext) continue;
            const cdx = nodeNext.x - nodeHere.x;
            const cdz = nodeNext.z - nodeHere.z;
            const clen = Math.hypot(cdx, cdz) || 1;
            const dot = (cdx / clen) * aSin + (cdz / clen) * aCos;
            // Deterministic varied score per vehicle so traffic spreads across all routes naturally
            const tieBias = Math.sin((i * 1.9 + ci * 2.7 + this.elapsedTime * 0.2) * 1.3) * 0.45;
            const score = dot + tieBias;
            if (score > bestScore) {
              bestScore = score;
              bestChoice = cand;
            }
          }
          const nextEdgeIdx = MAP_EDGES.findIndex((e) => e.id === bestChoice.edge.id);
          if (nextEdgeIdx >= 0) {
            a.edgeIndex = nextEdgeIdx;
            if (bestChoice.edge.from === arrivedNodeId) {
              a.dir = 1;
              a.t = 0.04;
            } else {
              a.dir = -1;
              a.t = 0.96;
            }
            const nextEdge = MAP_EDGES[nextEdgeIdx];
            const nextBaseLane =
              a.kind === 'bicycle' || a.kind === 'rickshaw'
                ? Math.max(2.6, nextEdge.width * (nextEdge.roadClass === 'highway' ? 0.38 : 0.34))
                : Math.max(2.3, nextEdge.width * 0.24);
            a.baseLaneOffset = nextBaseLane;
            a.yieldTargetOffset = 0;
            a.yieldState = 'NORMAL_DRIVING';
            a.yieldStateTime = 0;
            a.laneOffset = nextBaseLane;
            a.speed = Math.min(a.speed, a.baseSpeed * 0.72);
          }
        }
      }
      this.positionTrafficAgent(a);

      // 3. Oriented MTV separating collision against player truck (NO shaking, NO pass-through!)
      if (a.mesh.visible && this.isGameplayActive()) {
        const hit = resolveOrientedBoxOverlap(
          this.px,
          this.pz,
          TRUCK_HALF_W,
          TRUCK_HALF_L,
          a.x,
          a.z,
          a.heading,
          a.halfW,
          a.halfL
        );
        if (hit) {
          // Immediately separate positions so overlap cannot persist across frames!
          this.px += hit.pushX;
          this.pz += hit.pushZ;
          this.truckRig.root.position.set(this.px, this.py, this.pz);

          // Relative velocity along contact normal (damp out closing speed cleanly)
          const pVx = pSin * this.speed;
          const pVz = pCos * this.speed;
          const aVx = aSin * a.speed;
          const aVz = aCos * a.speed;
          const relVn = (pVx - aVx) * hit.nx + (pVz - aVz) * hit.nz;
          if (relVn < 0) {
            const closing = -relVn;
            const pDotN = pSin * hit.nx + pCos * hit.nz;
            // Remove approaching component softly (gentle bounce only at high speed)
            const impulse = closing * (closing > 6 ? 0.55 : 0.95);
            this.speed += pDotN * impulse * 0.5;
            if (Math.abs(pDotN) > 0.35 && closing > 3.5) {
              this.speed *= 0.65;
            }
            a.speed = 0;
            if (closing > 2.4) {
              this.triggerImpact(closing);
            }
          }
        }
      }
    }
  }

  private updateCamera(dt: number) {
    const isCockpit = this.cameraMode === 'cabin' || this.cameraMode === 'close_cabin';
    const isCloseCockpit = this.cameraMode === 'close_cabin';
    const inCabinView =
      isCockpit &&
      this.screenMode !== 'menu' &&
      this.screenMode !== 'garage' &&
      !this.truckRig.usesCustomGlb;

    this.truckRig.cabinInterior.visible = inCabinView;
    this.truckRig.exteriorCabUpper.visible = !inCabinView;

    // Reference spec:
    //   cabin (Driver Seat View): BOTH dual wing mirrors + top center mirror
    //   close_cabin (Cockpit View): DRIVER-SIDE (right) dual mirror ONLY!
    this.truckRig.centerMirrorGroup.visible = inCabinView && !isCloseCockpit;
    this.truckRig.leftMirrorGroup.visible = inCabinView && !isCloseCockpit;
    this.truckRig.rightMirrorGroup.visible = inCabinView;

    // Crisp smooth auto-center spring after a brief glance hold
    if (!this.isLookDragging) {
      if (this.lookHoldTimer > 0) {
        this.lookHoldTimer = Math.max(0, this.lookHoldTimer - dt);
      } else {
        this.lookYaw = THREE.MathUtils.damp(this.lookYaw, 0, 7.5, dt);
        this.lookPitch = THREE.MathUtils.damp(this.lookPitch, 0, 7.5, dt);
        if (Math.abs(this.lookYaw) < 0.002) this.lookYaw = 0;
        if (Math.abs(this.lookPitch) < 0.002) this.lookPitch = 0;
      }
    }

    const rx = this.renderX;
    const ry = this.renderY;
    const rz = this.renderZ;
    const rh = this.renderHeading;

    if (this.screenMode === 'menu' || this.screenMode === 'garage') {
      // FIXED stationary hero camera on Dashboard/Menu (ZERO circular spinning!)
      // User-controlled drag-to-orbit on Garage (stationary until dragged, never auto-spins!)
      const angle = this.screenMode === 'garage' ? rh + this.garageOrbitYaw : rh + 0.62;
      const pitch = this.screenMode === 'garage' ? this.garageOrbitPitch : 0.22;
      const rad = this.screenMode === 'garage' ? this.garageOrbitDist : 11.8;
      const horiz = rad * Math.cos(pitch);
      const targetX = rx + Math.sin(angle) * horiz;
      const targetZ = rz + Math.cos(angle) * horiz;
      const targetY = ry + 1.9 + rad * Math.sin(pitch);
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, targetX, 6.5, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, targetY, 6.5, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, targetZ, 6.5, dt);
      this.camera.position.copy(this.camPos);
      if (this.screenMode === 'menu') {
        const rightX = -Math.cos(angle);
        const rightZ = Math.sin(angle);
        _v1.set(rx + rightX * 2.1, ry + 2.05, rz + rightZ * 2.1);
      } else {
        _v1.set(rx, ry + 1.85, rz);
      }
      this.camera.lookAt(_v1);
      if (Math.abs(this.camera.fov - 54) > 0.05) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 5.0, dt);
        this.camera.updateProjectionMatrix();
      }
      this.skyDome.position.set(rx, ry, rz);
      if (this.terrainMesh) {
        const snap = this.terrainTileSize;
        this.terrainMesh.position.x = Math.round(rx / snap) * snap;
        this.terrainMesh.position.z = Math.round(rz / snap) * snap;
      }
      this.sunLight.target.position.set(rx, ry, rz);
      const sunOff = this.settings.timeOfDay === 'sunset' ? [-90, 34, 40] : [60, 100, 50];
      this.sunLight.position.set(rx + sunOff[0], ry + sunOff[1], rz + sunOff[2]);
      return;
    }

    const vOffsets = this.activeVehicle.cameraOffsets;
    const sinH = Math.sin(rh);
    const cosH = Math.cos(rh);
    const rightX = -cosH;
    const rightZ = sinH;
    const lookYaw = rh + this.lookYaw;
    const sinLY = Math.sin(lookYaw);
    const cosLY = Math.cos(lookYaw);

    let desiredPos: THREE.Vector3;
    let desiredLook: THREE.Vector3;

    if (inCabinView) {
      const eye = isCloseCockpit
        ? (vOffsets?.closeCabinEye ?? [0.55, 2.66, 2.38])
        : (vOffsets?.cabinEye ?? [0.54, 2.74, 2.22]);
      desiredPos = _v1.set(
        rx + sinH * eye[2] + rightX * eye[0],
        ry + eye[1] - this.bodyPitch * 0.45,
        rz + cosH * eye[2] + rightZ * eye[0]
      );
      const lookDist = 28;
      desiredLook = _v2.set(
        desiredPos.x + sinLY * lookDist,
        desiredPos.y - (isCloseCockpit ? 0.56 : 0.62) + Math.tan(this.lookPitch) * 18 - this.bodyPitch * 3.5,
        desiredPos.z + cosLY * lookDist
      );
      this.camPos.copy(desiredPos);
      this.camLook.copy(desiredLook);
    } else if (isCockpit && this.truckRig.usesCustomGlb) {
      // Unobstructed forward windshield/hood dash cam for unified exterior GLB trucks
      const eye = isCloseCockpit
        ? (vOffsets?.closeCabinEye ?? [0.46, 2.48, 4.24])
        : (vOffsets?.cabinEye ?? [0.46, 2.52, 4.18]);
      desiredPos = _v1.set(
        rx + sinH * eye[2] + rightX * eye[0],
        ry + eye[1] - this.bodyPitch * 0.45,
        rz + cosH * eye[2] + rightZ * eye[0]
      );
      const lookDist = 30;
      desiredLook = _v2.set(
        desiredPos.x + sinLY * lookDist,
        desiredPos.y - 0.55 + Math.tan(this.lookPitch) * 18 - this.bodyPitch * 3.5,
        desiredPos.z + cosLY * lookDist
      );
      this.camPos.copy(desiredPos);
      this.camLook.copy(desiredLook);
    } else if (this.cameraMode === 'rear') {
      // Dedicated rear-facing camera looking straight back behind the truck
      desiredPos = _v1.set(
        rx - sinH * 4.4,
        ry + 3.45,
        rz - cosH * 4.4
      );
      desiredLook = _v2.set(
        rx - sinLY * 32,
        ry + 2.0 + Math.tan(this.lookPitch) * 14,
        rz - cosLY * 32
      );
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredPos.x, 12, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredPos.y, 12, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredPos.z, 12, dt);
      this.camLook.copy(desiredLook);
    } else if (this.cameraMode === 'side') {
      // 3/4 angled showcase side view (matching attached reference panel)
      const sOff = vOffsets?.sideOffset ?? [-6.6, 3.05, -3.6];
      const orbitX = sOff[2] * Math.sin(this.lookYaw) + sOff[0] * Math.cos(this.lookYaw);
      const orbitZ = sOff[2] * Math.cos(this.lookYaw) - sOff[0] * Math.sin(this.lookYaw);
      desiredPos = _v1.set(
        rx + sinH * orbitZ + rightX * orbitX,
        ry + sOff[1] + Math.sin(this.lookPitch) * 2.4,
        rz + cosH * orbitZ + rightZ * orbitX
      );
      desiredLook = _v2.set(
        rx + sinH * 0.9,
        ry + 2.05,
        rz + cosH * 0.9
      );
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredPos.x, 8.5, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredPos.y, 8.5, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredPos.z, 8.5, dt);
      this.camLook.x = THREE.MathUtils.damp(this.camLook.x, desiredLook.x, 10.5, dt);
      this.camLook.y = THREE.MathUtils.damp(this.camLook.y, desiredLook.y, 10.5, dt);
      this.camLook.z = THREE.MathUtils.damp(this.camLook.z, desiredLook.z, 10.5, dt);
    } else {
      const isClose = this.cameraMode === 'close';
      const baseDist = vOffsets?.chaseDist ?? this.settings.cameraDistance;
      const baseH = vOffsets?.chaseHeight ?? this.settings.cameraHeight;
      const dist = isClose
        ? Math.min(baseDist, this.settings.cameraDistance * 0.78)
        : Math.max(baseDist * 1.28, this.settings.cameraDistance * 1.22);
      const height = isClose
        ? Math.min(baseH, this.settings.cameraHeight * 0.78)
        : Math.max(baseH * 1.22, this.settings.cameraHeight * 1.18);
      desiredPos = _v1.set(
        rx - sinLY * dist,
        ry + height + Math.sin(this.lookPitch) * dist * 0.42,
        rz - cosLY * dist
      );
      desiredLook = _v2.set(
        rx + sinH * (isClose ? 9 : 13),
        ry + (isClose ? 2.25 : 2.55),
        rz + cosH * (isClose ? 9 : 13)
      );
      const smoothPref = THREE.MathUtils.clamp(this.settings.cameraSmoothing ?? 0.7, 0.2, 1.0);
      const posDamp = THREE.MathUtils.lerp(13.5, 5.8, smoothPref);
      const lookDamp = THREE.MathUtils.lerp(16.5, 8.0, smoothPref);
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, desiredPos.x, posDamp, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, desiredPos.y, posDamp, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, desiredPos.z, posDamp, dt);
      this.camLook.x = THREE.MathUtils.damp(this.camLook.x, desiredLook.x, lookDamp, dt);
      this.camLook.y = THREE.MathUtils.damp(this.camLook.y, desiredLook.y, lookDamp, dt);
      this.camLook.z = THREE.MathUtils.damp(this.camLook.z, desiredLook.z, lookDamp, dt);
    }

    const groundY = getRoadElevationAt(this.camPos.x, this.camPos.z);
    if (this.camPos.y < groundY + 1.2) this.camPos.y = groundY + 1.2;

    let sx = 0;
    let sy = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const fade = this.shakeTimer / Math.max(0.01, this.shakeDuration);
      sx = (Math.random() - 0.5) * this.shakeMag * fade;
      sy = (Math.random() - 0.5) * this.shakeMag * fade;
    }

    _v3.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.position.copy(_v3);
    this.camera.lookAt(this.camLook);

    // Subtle damped speed-based FOV expansion for highway sense of speed
    const targetFov = isCloseCockpit
      ? 62
      : inCabinView
      ? 64
      : this.cameraMode === 'side'
      ? 52
      : 56 + THREE.MathUtils.clamp((Math.abs(this.speed) * 3.6) / 130, 0, 1) * 8.5;
    if (Math.abs(this.camera.fov - targetFov) > 0.08) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 4.5, dt);
      this.camera.updateProjectionMatrix();
    }

    this.skyDome.position.set(rx, ry, rz);
    if (this.terrainMesh) {
      const snap = this.terrainTileSize;
      this.terrainMesh.position.x = Math.round(rx / snap) * snap;
      this.terrainMesh.position.z = Math.round(rz / snap) * snap;
    }
    this.sunLight.target.position.set(rx, ry, rz);
    const offset = this.settings.timeOfDay === 'sunset' ? [-90, 34, 40] : [60, 100, 50];
    this.sunLight.position.set(rx + offset[0], ry + offset[1], rz + offset[2]);
  }

  private updateAmbientEffects(dt: number) {
    this.skyUniforms.uTime.value = this.elapsedTime;
    if (this.waterMesh) {
      this.textures.water.offset.y -= dt * 0.095;
      this.textures.water.offset.x = Math.sin(this.elapsedTime * 0.28) * 0.04;
    }
    if (this.boatMesh) {
      this.boatMesh.position.z = this.boatBaseZ + Math.sin(this.elapsedTime * 0.14) * 58;
      this.boatMesh.rotation.z = Math.sin(this.elapsedTime * 1.1) * 0.035;
    }
    if (this.rainPoints && this.rainPoints.visible) {
      this.rainPoints.position.set(this.px, 0, this.pz);
      this.rainUniforms.uTime.value = this.elapsedTime;
    }
    // Functional twin windshield wipers (sweep smoothly when ON, park cleanly at rest when OFF)
    if (this.wipersOn) {
      this.wiperCycle += dt * 4.4;
      const sweepNorm = (1 - Math.cos(this.wiperCycle)) * 0.5; // 0..1 smooth sinusoidal sweep
      this.wiperAngle = 0.06 + sweepNorm * 1.48;
      this.truckRig.setWiperAngle(this.wiperAngle);
    } else if (Math.abs(this.wiperAngle - 0.06) > 0.005) {
      this.wiperAngle = THREE.MathUtils.damp(this.wiperAngle, 0.06, 8.5, dt);
      this.wiperCycle = 0;
      this.truckRig.setWiperAngle(this.wiperAngle);
    }
    if (this.destBeacon.visible) {
      const s = 1 + Math.sin(this.elapsedTime * 2.8) * 0.05;
      this.destBeacon.children[0].scale.set(s, s, 1);
      this.destDiamond.position.y = 6.6 + Math.sin(this.elapsedTime * 2.4) * 0.65;
      this.destDiamond.rotation.y += dt * 1.4;
    }
    if (this.truckRig.helperGroup && this.truckRig.cabinInterior.visible) {
      this.truckRig.helperGroup.scale.y = 1 + Math.sin(this.elapsedTime * 2.1) * 0.012;
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed || this.isContextLost) return;
    if (this.isPageHidden) {
      this.frameId = window.setTimeout(this.tick, 250);
      return;
    }
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const frameDt = Math.min(rawDt, MAX_FRAME_DT);
    this.elapsedTime += frameDt;

    // Fixed-timestep accumulator + smooth alpha interpolation eliminates refresh-rate micro-jitter!
    if (this.isGameplayActive()) {
      this.physicsAccum += frameDt;
      let steps = 0;
      while (this.physicsAccum >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.updatePhysics(FIXED_DT);
        this.physicsAccum -= FIXED_DT;
        steps++;
      }
      if (steps === MAX_SUBSTEPS) this.physicsAccum = 0;
      const alpha = Math.min(1, this.physicsAccum / FIXED_DT);
      this.renderX = this.prevPx + (this.px - this.prevPx) * alpha;
      this.renderY = this.prevPy + (this.py - this.prevPy) * alpha;
      this.renderZ = this.prevPz + (this.pz - this.prevPz) * alpha;
      // Shortest-angle wrap prevents 360-degree camera spin/jitter across ±PI
      const dHeading = Math.atan2(
        Math.sin(this.heading - this.prevHeading),
        Math.cos(this.heading - this.prevHeading)
      );
      this.renderHeading = this.prevHeading + dHeading * alpha;
      this.truckRig.root.position.set(this.renderX, this.renderY, this.renderZ);
      this.truckRig.root.rotation.y = this.renderHeading;
    } else {
      this.physicsAccum = 0;
      this.renderX = this.px;
      this.renderY = this.py;
      this.renderZ = this.pz;
      this.renderHeading = this.heading;
    }

    if (this.screenMode !== 'paused') {
      this.chunkManager.updateAround(this.px, this.pz, this.heading);
      this.chunkManager.updatePedestrians(this.elapsedTime, this.px, this.pz);
      // Animate grounded hub NPCs at Bus Stand & Hospital (culled beyond 140m for Android FPS)
      for (let pi = 0; pi < this.staticPedestrians.length; pi++) {
        const p = this.staticPedestrians[pi];
        const pdx = p.baseX - this.px;
        const pdz = p.baseZ - this.pz;
        if (pdx * pdx + pdz * pdz > 140 * 140) continue;
        const phasePos = this.elapsedTime * p.speed * 0.22 + p.phase;
        const s = Math.sin(phasePos);
        const walkDir = Math.cos(phasePos) >= 0 ? 1 : -1;
        const off = s * p.range;
        p.group.position.x = p.baseX + p.dirX * off;
        p.group.position.z = p.baseZ + p.dirZ * off;
        const stride = this.elapsedTime * p.speed * 4.2 + p.phase;
        p.group.rotation.y = Math.atan2(p.dirX * walkDir, p.dirZ * walkDir);
        const swing = Math.sin(stride) * 0.36;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        p.leftArm.rotation.x = -swing * 0.6;
        p.rightArm.rotation.x = swing * 0.6;
      }
      this.updateTraffic(frameDt);
      this.updateAmbientEffects(frameDt);
    }
    this.updateCamera(frameDt);

    // Live rear-view & side mirrors rendered ONLY in cockpit views via round-robin
    // (1 mirror camera per cycle instead of slamming 3 full-scene renders in a single frame!)
    const renderMirrors =
      (this.cameraMode === 'cabin' || this.cameraMode === 'close_cabin') &&
      this.screenMode === 'playing' &&
      !this.truckRig.usesCustomGlb &&
      !this.isSoftwareGl;
    const mirrorEvery = this.settings.graphics === 'ultra' ? 2 : 3;
    if (renderMirrors && ++this.mirrorFrameCounter % mirrorEvery === 0) {
      const slot = Math.floor(this.mirrorFrameCounter / mirrorEvery) % 3;
      this.renderCabinMirrors(slot);
    }

    // Only re-render shadow maps every frame while actively driving; in static Menu/Garage/Paused
    // only refresh once when lighting/graphics/position actually changed.
    if (this.screenMode === 'playing') {
      this.renderer.shadowMap.autoUpdate = true;
    } else {
      this.renderer.shadowMap.autoUpdate = false;
      if (this.shadowDirty) {
        this.renderer.shadowMap.needsUpdate = true;
        this.shadowDirty = false;
      }
    }
    this.renderer.render(this.scene, this.camera);

    // Adaptive internal resolution scaling & hysteresis low-FPS warning (never changes user's preset label!)
    this.avgFrameMs = this.avgFrameMs * 0.92 + rawDt * 1000 * 0.08;
    const isHeavyTier = this.settings.graphics === 'high' || this.settings.graphics === 'ultra';
    if (!this.isSoftwareGl && this.isGameplayActive() && isHeavyTier) {
      if (this.avgFrameMs > 42) {
        this.lowFpsScaleTimer += frameDt;
        this.highFpsRecoverTimer = 0;
        if (this.lowFpsScaleTimer > 3.6 && this.adaptiveScale > 0.85) {
          this.adaptiveScale = Math.max(0.85, Number((this.adaptiveScale - 0.05).toFixed(2)));
          this.applyQualityPixelRatio();
          this.lowFpsScaleTimer = 0;
        }
      } else if (this.avgFrameMs < 24 && this.adaptiveScale < 1.0) {
        this.highFpsRecoverTimer += frameDt;
        if (this.highFpsRecoverTimer > 5.0) {
          this.adaptiveScale = Math.min(1.0, Number((this.adaptiveScale + 0.05).toFixed(2)));
          this.applyQualityPixelRatio();
          this.highFpsRecoverTimer = 0;
        }
      }

      if (this.avgFrameMs > 46) {
        this.perfWarnTimer += frameDt;
        if (this.perfWarnTimer > 6.0) this.perfWarning = true;
      } else if (this.avgFrameMs < 35) {
        this.perfWarnTimer = Math.max(0, this.perfWarnTimer - frameDt * 1.2);
        if (this.perfWarnTimer === 0) this.perfWarning = false;
      }
    } else {
      this.perfWarnTimer = 0;
      this.perfWarning = false;
    }

    this.fpsAccum += rawDt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    // Throttled HUD updates (~11 Hz keeps React DOM churn minimal)
    this.hudAccum += frameDt;
    if (this.hudAccum >= 0.09) {
      this.hudAccum = 0;
      this.emitHud();
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  private emitHud() {
    const { node: nearest } = findNearestNode(this.px, this.pz);
    const nearRd = distanceToNearestRoad(this.px, this.pz);
    const chunkStats = this.chunkManager.getStats();
    const nearFuelStation = this.fuelStations.some((s) => {
      const dx = s.x - this.px;
      const dz = s.z - this.pz;
      return dx * dx + dz * dz < 256;
    });
    const nearRepairBay = this.repairBays.some((s) => {
      const dx = s.x - this.px;
      const dz = s.z - this.pz;
      return dx * dx + dz * dz < 324;
    });

    let remainingDistanceM = 0;
    let remainingRoadKm = 0;
    let nextNodeId: string | null = null;
    let nextTurnKmRaw = 0;
    if (this.destinationNodeId && this.activeRouteNodeIds.length >= 2) {
      const progress = computeRouteProgress(
        this.px,
        this.pz,
        this.activeRouteNodeIds,
        this.activeRouteEdgeIds
      );
      if (this.activeMission && this.activeMission.phase === 'deliver' && this.routeTotalWorldM > 0) {
        remainingDistanceM = Math.max(0, this.routeTotalWorldM - this.routeProgressUnits);
        remainingRoadKm = Number(worldUnitsToGeographicKm(remainingDistanceM).toFixed(3));
      } else {
        remainingDistanceM = progress.remainingWorldM;
        remainingRoadKm = progress.remainingKm;
      }
      nextNodeId = progress.nextNodeId;
      nextTurnKmRaw = progress.nextTurnDistanceKm;
    } else if (this.destinationNodeId && NODE_MAP[this.destinationNodeId]) {
      const dest = NODE_MAP[this.destinationNodeId];
      remainingDistanceM = Math.hypot(dest.x - this.px, dest.z - this.pz);
      remainingRoadKm = Number(worldUnitsToGeographicKm(remainingDistanceM).toFixed(3));
      nextNodeId = this.destinationNodeId;
      nextTurnKmRaw = remainingRoadKm;
    }

    const routeDistanceKm = this.destinationNodeId
      ? this.routeTotalKm > 0
        ? this.routeTotalKm
        : Number(worldUnitsToGeographicKm(this.routeTotalWorldM).toFixed(3))
      : 0;
    const remainingDistanceKm = this.destinationNodeId ? remainingRoadKm : 0;
    const nextTurnDistanceKm =
      this.destinationNodeId && nextNodeId ? nextTurnKmRaw : null;
    const traveledDistanceKm = this.destinationNodeId
      ? Math.max(0, routeDistanceKm - remainingDistanceKm)
      : 0;

    // Single-source ETA from scaled 3D units & physical m/s velocity (never fake 26×!)
    const speedMs = Math.abs(this.speed);
    const speedKmhNum = speedMs * 3.6;
    const etaSpeedMs = speedKmhNum > 10 ? speedMs : DEFAULT_TRUCK_AVG_KMH / 3.6;
    const etaSec =
      this.destinationNodeId && remainingDistanceM > 5
        ? Math.max(1, remainingDistanceM / etaSpeedMs)
        : null;
    const nextNode = nextNodeId ? NODE_MAP[nextNodeId] : null;

    const speedKmh = Math.round(speedKmhNum);
    const cap = GEAR_SPEED_CAPS_KMH[this.gear] || 40;
    const baseRpm = this.effectiveInputs.throttle || this.effectiveInputs.reverse ? 0.28 : 0.08;
    const rpmRatio = Math.min(1, Math.max(baseRpm, speedKmh / cap));

    // Debug telemetry payload (read only when Developer Debug HUD is toggled ON)
    const activeFac = this.getActiveTargetFacility();
    const dockDist = activeFac ? distanceToFacilityDock(this.px, this.pz, activeFac) : null;
    const geo = worldToLatLng(this.px, this.pz);
    const osmDs = getCachedOsmRoadDataset();
    const canLoadCargo = Boolean(
      this.activeMission &&
        this.activeMission.phase === 'pickup' &&
        activeFac &&
        this.activeMission.enteredPickupFacility &&
        dockDist !== null &&
        dockDist <= activeFac.dockRadius &&
        speedMs <= MAX_DOCKING_SPEED_MS
    );
    const canUnloadCargo = Boolean(
      this.activeMission &&
        this.activeMission.phase === 'deliver' &&
        this.activeMission.cargoLoaded &&
        this.activeMission.routeFollowed &&
        activeFac &&
        this.activeMission.enteredDestinationFacility &&
        dockDist !== null &&
        dockDist <= activeFac.dockRadius &&
        speedMs <= MAX_DOCKING_SPEED_MS
    );
    const progressPct =
      this.routeTotalWorldM > 0
        ? Math.min(100, Math.max(0, (this.routeProgressUnits / this.routeTotalWorldM) * 100))
        : 0;
    const jobState: JobState | 'FREE_DRIVE' = this.activeMission?.jobState ?? 'FREE_DRIVE';

    this.callbacks.onHudUpdate({
      speedKmh,
      rpmRatio,
      gear: this.gear,
      fuelPercent: Math.round(this.fuelPercent),
      damagePercent: Math.round(this.damagePercent),
      engineRunning: this.engineRunning,
      overloaded: this.currentLoadTon > this.activeVehicle.cargoCapacityTon,
      cargoWeightTon: this.currentLoadTon,
      maxCargoTon: this.activeVehicle.cargoCapacityTon,
      headlightsOn: this.headlightsOn,
      wipersOn: this.wipersOn,
      hazardOn: this.hazardOn,
      leftIndicatorOn: this.leftIndicatorOn,
      rightIndicatorOn: this.rightIndicatorOn,
      wiperPhase: (this.wiperAngle - 0.06) / 1.48,
      rearDoorOpen: this.rearDoorOpen,
      rainIntensity: this.settings.weather === 'rain' ? 1 : 0,
      adaptiveScale: this.adaptiveScale,
      handbrakeOn: this.handbrakeOn,
      isReversing: this.speed < -0.25 || this.gear === 'R',
      playerX: this.px,
      playerZ: this.pz,
      playerHeading: this.heading,
      nearestPlaceNameEn: nearest.nameEn,
      nearestPlaceNameBn: nearest.nameBn,
      currentUpazilaEn: nearest.upazilaEn,
      currentUpazilaBn: nearest.upazilaBn,
      currentEnvType: (() => {
        const distToNearest = Math.hypot(nearest.x - this.px, nearest.z - this.pz);
        if (nearest.envType === 'urban' && distToNearest < 110) return 'urban';
        if (nearest.envType === 'market' && distToNearest < 82) return 'market';
        if (nearest.envType === 'residential' && distToNearest < 80) return 'residential';
        return nearRd.edge.envType;
      })(),
      nearFuelStation,
      nearRepairBay,
      activeRouteNodeIds: this.activeRouteNodeIds,
      destinationNodeId: this.destinationNodeId,
      remainingDistanceM,
      routeDistanceKm,
      traveledDistanceKm,
      remainingDistanceKm,
      nextTurnDistanceKm,
      etaSec,
      simMultiplier: GAME_SCALE_RATIO,
      nextNodeNameEn: nextNode?.nameEn ?? null,
      nextNodeNameBn: nextNode?.nameBn ?? null,
      upazilaRouteLabelEn: this.upazilaRouteLabelEn,
      upazilaRouteLabelBn: this.upazilaRouteLabelBn,
      perfWarning: this.perfWarning,
      activeTrafficCount: this.traffic.length,
      activeMission: this.activeMission ? { ...this.activeMission } : null,
      cameraMode: this.cameraMode,
      fps: this.currentFps,
      steeringAngle: this.steerAngle,
      isBraking: this.effectiveInputs.brake,
      isAccelerating: this.effectiveInputs.throttle,
      loadedChunks: chunkStats.loadedChunks,
      totalChunks: chunkStats.totalChunks,
      debug: {
        speedMs,
        playerLat: geo.lat,
        playerLon: geo.lon,
        currentRoadEdgeId: this.lastCurrentEdgeId,
        currentRoadSource: this.lastCurrentRoadSource,
        startNodeId: this.lastStartNodeId,
        currentNodeId: nearest.id,
        nextNodeId,
        routeGeoKm: routeDistanceKm,
        routeScaledUnits: this.routeTotalWorldM,
        forwardOdometerUnits: this.forwardOdometerUnits,
        remainingScaledUnits: remainingDistanceM,
        remainingGeoKm: remainingDistanceKm,
        progressPercent: progressPct,
        distanceToDockUnits: dockDist,
        jobState,
        isClosedLoop: false,
        isDestinationReachable: this.lastIsDestinationReachable,
        canLoadCargo,
        canUnloadCargo,
        routeError: this.lastRouteError,
        offRouteDistanceUnits: this.lastOffRouteDistUnits,
        elapsedJobSec: this.activeMission?.elapsedSec ?? 0,
        osmWaysLoaded: osmDs?.ways.length ?? 0,
        osmTotalGeoKm: osmDs?.totalGeographicKm ?? 0,
        osmComponents: osmDs?.componentCount ?? 0,
      },
    });
  }

  /** Renders 1 visible cabin mirror per cycle (round-robin, shadow-map update skipped) to eliminate frame spikes. */
  private renderCabinMirrors(slot = 0) {
    const sinH = Math.sin(this.heading);
    const cosH = Math.cos(this.heading);
    const rightX = -cosH;
    const rightZ = sinH;
    const showAllMirrors = this.cameraMode === 'cabin';

    const prevTarget = this.renderer.getRenderTarget();
    const prevShadowAuto = this.renderer.shadowMap.autoUpdate;
    const prevAutoClear = this.renderer.autoClear;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.autoClear = true;

    // Hide mirror planes briefly so reflections never recurse or clip the cab
    this.truckRig.centerMirrorMesh.visible = false;
    this.truckRig.leftMirrorMesh.visible = false;
    this.truckRig.rightMirrorMesh.visible = false;

    const activeSlot = showAllMirrors ? slot : 2;
    if (activeSlot === 0) {
      // 1. Center Rear-View Mirror (positioned above rear cargo edge looking straight back)
      this.centerMirrorCam.position.set(
        this.px - sinH * 4.2,
        this.py + 3.45,
        this.pz - cosH * 4.2
      );
      _v1.set(this.px - sinH * 64, this.py + 2.2, this.pz - cosH * 64);
      this.centerMirrorCam.lookAt(_v1);
      this.renderer.setRenderTarget(this.centerMirrorRT);
      this.renderer.render(this.scene, this.centerMirrorCam);
    } else if (activeSlot === 1) {
      // 2. Left Side Wing Mirror (+X local left when facing +Z)
      this.leftMirrorCam.position.set(
        this.px + sinH * 2.5 - rightX * 1.55,
        this.py + 2.55,
        this.pz + cosH * 2.5 - rightZ * 1.55
      );
      _v1.set(
        this.px - sinH * 46 - rightX * 6.5,
        this.py + 1.5,
        this.pz - cosH * 46 - rightZ * 6.5
      );
      this.leftMirrorCam.lookAt(_v1);
      this.renderer.setRenderTarget(this.leftMirrorRT);
      this.renderer.render(this.scene, this.leftMirrorCam);
    } else {
      // 3. Right Side Wing Mirror (-X local right when facing +Z — driver side RHD)
      this.rightMirrorCam.position.set(
        this.px + sinH * 2.5 + rightX * 1.55,
        this.py + 2.55,
        this.pz + cosH * 2.5 + rightZ * 1.55
      );
      _v1.set(
        this.px - sinH * 46 + rightX * 6.5,
        this.py + 1.5,
        this.pz - cosH * 46 + rightZ * 6.5
      );
      this.rightMirrorCam.lookAt(_v1);
      this.renderer.setRenderTarget(this.rightMirrorRT);
      this.renderer.render(this.scene, this.rightMirrorCam);
    }

    this.renderer.setRenderTarget(prevTarget);
    this.renderer.shadowMap.autoUpdate = prevShadowAuto;
    this.renderer.autoClear = prevAutoClear;
    this.truckRig.centerMirrorMesh.visible = true;
    this.truckRig.leftMirrorMesh.visible = true;
    this.truckRig.rightMirrorMesh.visible = true;
  }

  private handleResize = () => {
    const w = Math.max(this.container.clientWidth, 1);
    const h = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.applyQualityPixelRatio();
    this.renderer.setSize(w, h);
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    if (this.rainPoints) {
      this.rainPoints.geometry.dispose();
      (this.rainPoints.material as THREE.Material).dispose();
      this.rainPoints = null;
    }
    this.centerMirrorRT.dispose();
    this.leftMirrorRT.dispose();
    this.rightMirrorRT.dispose();
    this.skyDome.geometry.dispose();
    (this.skyDome.material as THREE.Material).dispose();
    if (this.osmRoadLines) {
      this.osmRoadLines.geometry.dispose();
      (this.osmRoadLines.material as THREE.Material).dispose();
      this.osmRoadLines = null;
    }
    if (this.sharedRibbonMat) {
      this.sharedRibbonMat.dispose();
      this.sharedRibbonMat = null;
    }
    if (this.scene.environment) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
    this.truckRig.gaugeTexture.dispose();
    this.truckRig.root.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.userData?.sharedAsset) {
        obj.geometry?.dispose();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m?.dispose();
        }
      }
    });
    this.chunkManager.dispose();
    this.audio.dispose();
    this.textures.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
