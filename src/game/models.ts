import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { VehicleConfig } from '../types/game';
import { ProceduralTexturePack } from './textures';

export type TrafficVehicleKind =
  | 'cng'
  | 'bus'
  | 'car'
  | 'suv'
  | 'pickup'
  | 'van'
  | 'rickshaw'
  | 'motorcycle'
  | 'bicycle';

export interface TruckRig {
  root: THREE.Group;
  bodyTilt: THREE.Group;
  cabMaterial: THREE.MeshPhysicalMaterial;
  cargoMaterial: THREE.MeshStandardMaterial;
  frontWheelPivots: THREE.Group[];
  wheelSpinMeshes: THREE.Object3D[];
  headlightMeshes: THREE.MeshStandardMaterial[];
  headlightSpotLeft: THREE.SpotLight;
  headlightSpotRight: THREE.SpotLight;
  brakeLightMat: THREE.MeshStandardMaterial;
  reverseLightMat: THREE.MeshStandardMaterial;
  leftIndicatorMat: THREE.MeshStandardMaterial;
  rightIndicatorMat: THREE.MeshStandardMaterial;
  headlightBeams: THREE.Mesh[];
  cabinInterior: THREE.Group;
  cabinSteeringWheel: THREE.Group;
  helperGroup: THREE.Group;
  exteriorCabUpper: THREE.Group;
  centerMirrorGroup: THREE.Group;
  centerMirrorMesh: THREE.Mesh;
  centerMirrorMat: THREE.MeshBasicMaterial;
  leftMirrorGroup: THREE.Group;
  leftMirrorMesh: THREE.Mesh;
  leftMirrorMat: THREE.MeshBasicMaterial;
  rightMirrorGroup: THREE.Group;
  rightMirrorMesh: THREE.Mesh;
  rightMirrorMat: THREE.MeshBasicMaterial;
  gaugeTexture: THREE.CanvasTexture;
  updateCabinGauges: (
    speedKmh: number,
    rpmRatio: number,
    fuelPercent: number,
    gear: string,
    engineOn: boolean,
    opts?: {
      odometerKm?: number;
      tempNorm?: number;
      headlightsOn?: boolean;
      brakeOn?: boolean;
      handbrakeOn?: boolean;
      leftIndOn?: boolean;
      rightIndOn?: boolean;
      damagePercent?: number;
      isNight?: boolean;
    }
  ) => void;
  cargoMountGroup: THREE.Group;
  cargoCoverGroup: THREE.Group;
  setCargoCovered: (covered: boolean) => void;
  rearDoorLeftPivot: THREE.Group | null;
  rearDoorRightPivot: THREE.Group | null;
  hasRearDoors: boolean;
  setRearDoorsOpen: (open01: number) => void;
  setWiperAngle: (angleRad: number) => void;
  cargoSlots: Array<{ x: number; y: number; z: number }>;
  cargoCenterZ: number;
  cargoLength: number;
  isTanker?: boolean;
  usesCustomGlb: boolean;
  wheelRadiusM: number;
}

export interface PedestrianRig {
  group: THREE.Group;
  leftLeg: THREE.Object3D;
  rightLeg: THREE.Object3D;
  leftArm: THREE.Object3D;
  rightArm: THREE.Object3D;
  baseX: number;
  baseZ: number;
  dirX: number;
  dirZ: number;
  range: number;
  speed: number;
  phase: number;
}

/**
 * Lightweight GLB-only TruckRig host.
 * Zero procedural truck geometry (cab, cargo, wheels, interior, tarp, or folk art)
 * is created at runtime. Only the contact shadow, real headlights, and empty stub
 * anchors required by the engine interface are initialized until the uploaded GLB
 * mounts into `bodyTilt`.
 */
export function createTruckModel(
  vehicle: VehicleConfig,
  cabHex: string,
  cargoHex: string,
  textures: ProceduralTexturePack,
  _allowShadows: boolean
): TruckRig {
  const root = new THREE.Group();
  root.name = `truck_rig_${vehicle.id}`;
  root.userData.glbLoaded = false;
  root.userData.glbError = false;

  const bodyTilt = new THREE.Group();
  root.add(bodyTilt);

  // Soft radial contact shadow flush with ground (scaled to match normalized GLB bounds on mount)
  const shadowGeo = new THREE.PlaneGeometry(3.8, 8.6);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: textures.contactShadow,
    transparent: true,
    depthWrite: false,
    opacity: 0.72,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.rotation.x = -Math.PI / 2;
  shadowMesh.position.set(0, 0.04, 0);
  shadowMesh.userData.isContactShadow = true;
  root.add(shadowMesh);

  // Real directional spotlights + additive volumetric beams aligned to +Z front bumper
  const frontZ = (vehicle.glbConfig.targetLengthM ?? 7.84) * 0.5 + 0.06;
  const beamHalfX = 0.84;
  const headlightSpotLeft = new THREE.SpotLight(0xfff1c4, 0, 72, Math.PI / 5.2, 0.55, 1.35);
  headlightSpotLeft.position.set(-beamHalfX, 1.18, frontZ);
  headlightSpotLeft.target.position.set(-beamHalfX - 0.2, 0, frontZ + 22);
  bodyTilt.add(headlightSpotLeft, headlightSpotLeft.target);

  const headlightSpotRight = new THREE.SpotLight(0xfff1c4, 0, 72, Math.PI / 5.2, 0.55, 1.35);
  headlightSpotRight.position.set(beamHalfX, 1.18, frontZ);
  headlightSpotRight.target.position.set(beamHalfX + 0.2, 0, frontZ + 22);
  bodyTilt.add(headlightSpotRight, headlightSpotRight.target);

  const beamGeo = new THREE.ConeGeometry(3.8, 18, 12, 1, true);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0, 9);
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff5cc,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const headlightBeams: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(side * beamHalfX, 1.15, frontZ);
    beam.rotation.x = 0.08;
    bodyTilt.add(beam);
    headlightBeams.push(beam);
  }

  // Lightweight stub materials/anchors for interface compatibility (zero procedural geometry)
  const cabMaterial = new THREE.MeshPhysicalMaterial({ color: cabHex });
  const cargoMaterial = new THREE.MeshStandardMaterial({ color: cargoHex });
  const brakeLightMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c });
  const reverseLightMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc });
  const leftIndicatorMat = new THREE.MeshStandardMaterial({ color: 0xd97706 });
  const rightIndicatorMat = new THREE.MeshStandardMaterial({ color: 0xd97706 });

  const cabinInterior = new THREE.Group();
  cabinInterior.visible = false;
  const cabinSteeringWheel = new THREE.Group();
  const helperGroup = new THREE.Group();
  helperGroup.visible = false;
  const exteriorCabUpper = new THREE.Group();

  const makeEmptyMirror = () => {
    const group = new THREE.Group();
    group.visible = false;
    const mat = new THREE.MeshBasicMaterial({ color: 0x0f172a });
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(), mat);
    mesh.visible = false;
    return { group, mesh, mat };
  };
  const centerMirror = makeEmptyMirror();
  const leftMirror = makeEmptyMirror();
  const rightMirror = makeEmptyMirror();

  const tinyCanvas = document.createElement('canvas');
  tinyCanvas.width = 1;
  tinyCanvas.height = 1;
  const gaugeTexture = new THREE.CanvasTexture(tinyCanvas);

  const cargoMountGroup = new THREE.Group();
  cargoMountGroup.visible = false;
  const cargoCoverGroup = new THREE.Group();
  cargoCoverGroup.visible = false;

  return {
    root,
    bodyTilt,
    cabMaterial,
    cargoMaterial,
    frontWheelPivots: [],
    wheelSpinMeshes: [],
    headlightMeshes: [],
    headlightSpotLeft,
    headlightSpotRight,
    brakeLightMat,
    reverseLightMat,
    leftIndicatorMat,
    rightIndicatorMat,
    headlightBeams,
    cabinInterior,
    cabinSteeringWheel,
    helperGroup,
    exteriorCabUpper,
    centerMirrorGroup: centerMirror.group,
    centerMirrorMesh: centerMirror.mesh,
    centerMirrorMat: centerMirror.mat,
    leftMirrorGroup: leftMirror.group,
    leftMirrorMesh: leftMirror.mesh,
    leftMirrorMat: leftMirror.mat,
    rightMirrorGroup: rightMirror.group,
    rightMirrorMesh: rightMirror.mesh,
    rightMirrorMat: rightMirror.mat,
    gaugeTexture,
    updateCabinGauges: () => {},
    cargoMountGroup,
    cargoCoverGroup,
    setCargoCovered: () => {},
    rearDoorLeftPivot: null,
    rearDoorRightPivot: null,
    hasRearDoors: false,
    setRearDoorsOpen: () => {},
    setWiperAngle: () => {},
    cargoSlots: [],
    cargoCenterZ: -1.15,
    cargoLength: 4.9,
    isTanker: false,
    usesCustomGlb: true,
    wheelRadiusM: vehicle.glbConfig.wheelRadius || 0.52,
  };
}

interface CachedGlbTruck {
  scene: THREE.Group;
  size: THREE.Vector3;
  wheelRadiusM: number;
  hasSeparateWheels: boolean;
}

const glbTruckCache = new Map<string, CachedGlbTruck>();
const glbTruckInFlight = new Map<string, Promise<CachedGlbTruck | null>>();
let glbRigTokenSeq = 1;

interface CombinedWheelSpec {
  name: string;
  steerable: boolean;
  cx: number;
  cy: number;
  cz: number;
  r: number;
  xMin: number;
  xMax: number;
  zMin: number;
  zMax: number;
}

/**
 * Exact raw-mesh wheel cylinder bounds measured from `public/assets/trucks/truck-01/truck 3d.glb`
 * (3-axle TATA covered truck: single front steer axle + dual rear tandem axles).
 * Body mesh stays completely intact; only wheel triangles inside tight radii are extracted.
 */
const TATA_1613_GLB_WHEEL_SPECS: CombinedWheelSpec[] = [
  { name: 'wheel_FL', steerable: true,  cx:  0.228, cy: -0.278, cz:  0.654, r: 0.136, xMin:  0.174, xMax:  0.320, zMin:  0.505, zMax:  0.805 },
  { name: 'wheel_FR', steerable: true,  cx: -0.231, cy: -0.278, cz:  0.652, r: 0.136, xMin: -0.320, xMax: -0.174, zMin:  0.505, zMax:  0.805 },
  { name: 'wheel_ML', steerable: false, cx:  0.211, cy: -0.278, cz: -0.264, r: 0.136, xMin:  0.128, xMax:  0.320, zMin: -0.394, zMax: -0.115 },
  { name: 'wheel_MR', steerable: false, cx: -0.214, cy: -0.278, cz: -0.262, r: 0.136, xMin: -0.320, xMax: -0.128, zMin: -0.394, zMax: -0.115 },
  { name: 'wheel_RL', steerable: false, cx:  0.210, cy: -0.278, cz: -0.527, r: 0.136, xMin:  0.128, xMax:  0.320, zMin: -0.675, zMax: -0.394 },
  { name: 'wheel_RR', steerable: false, cx: -0.213, cy: -0.278, cz: -0.527, r: 0.136, xMin: -0.320, xMax: -0.128, zMin: -0.675, zMax: -0.394 },
];

function buildSubGeometryFromTriangles(
  srcGeo: THREE.BufferGeometry,
  triVertexIndices: number[],
  shiftX = 0,
  shiftY = 0,
  shiftZ = 0
): THREE.BufferGeometry {
  const posAttr = srcGeo.getAttribute('position');
  const normAttr = srcGeo.getAttribute('normal');
  const uvAttr = srcGeo.getAttribute('uv');
  const count = triVertexIndices.length;

  const positions = new Float32Array(count * 3);
  const normals = normAttr ? new Float32Array(count * 3) : null;
  const uvs = uvAttr ? new Float32Array(count * 2) : null;

  for (let i = 0; i < count; i++) {
    const vi = triVertexIndices[i];
    positions[i * 3] = posAttr.getX(vi) - shiftX;
    positions[i * 3 + 1] = posAttr.getY(vi) - shiftY;
    positions[i * 3 + 2] = posAttr.getZ(vi) - shiftZ;
    if (normals && normAttr) {
      normals[i * 3] = normAttr.getX(vi);
      normals[i * 3 + 1] = normAttr.getY(vi);
      normals[i * 3 + 2] = normAttr.getZ(vi);
    }
    if (uvs && uvAttr) {
      uvs[i * 2] = uvAttr.getX(vi);
      uvs[i * 2 + 1] = uvAttr.getY(vi);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  if (normals) out.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  if (uvs) out.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  out.computeBoundingSphere();
  out.computeBoundingBox();
  return out;
}

function attachSeparateWheelPivotsFromNamedNodes(
  rawScene: THREE.Group,
  scale: number
): { found: boolean; avgRadiusM: number } {
  const wheelCandidates: Array<{ mesh: THREE.Object3D; isFront: boolean }> = [];
  rawScene.traverse((obj) => {
    const nm = (obj.name || '').toLowerCase();
    if (!nm || obj === rawScene) return;
    if (/(wheel|tyre|tire|rim)/.test(nm) && obj instanceof THREE.Mesh) {
      const isFront = /(front|fl|fr|_f_|steer)/.test(nm) || obj.position.z > 0.1;
      wheelCandidates.push({ mesh: obj, isFront });
    }
  });
  if (wheelCandidates.length < 4) {
    return { found: false, avgRadiusM: 0 };
  }

  const box = new THREE.Box3();
  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  let radiusSum = 0;
  let radiusCount = 0;

  for (const { mesh, isFront } of wheelCandidates) {
    const parent = mesh.parent;
    if (!parent) continue;
    box.setFromObject(mesh);
    box.getCenter(center);
    box.getSize(size);
    const localCenter = parent.worldToLocal(center.clone());
    const radiusM = Math.max(0.25, ((size.y + size.z) * 0.25) * scale);
    radiusSum += radiusM;
    radiusCount++;

    const rollPivot = new THREE.Group();
    rollPivot.name = `${mesh.name}_roll`;
    rollPivot.userData.wheelRole = 'roll';

    if (isFront) {
      const steerPivot = new THREE.Group();
      steerPivot.name = `${mesh.name}_steer`;
      steerPivot.userData.wheelRole = 'steer';
      steerPivot.position.copy(localCenter);
      parent.add(steerPivot);
      steerPivot.add(rollPivot);
      mesh.position.sub(localCenter);
      rollPivot.add(mesh);
    } else {
      rollPivot.position.copy(localCenter);
      parent.add(rollPivot);
      mesh.position.sub(localCenter);
      rollPivot.add(mesh);
    }
  }

  return { found: true, avgRadiusM: radiusCount > 0 ? radiusSum / radiusCount : 0 };
}

function splitCombinedGlbWheels(
  sourceMesh: THREE.Mesh,
  specs: CombinedWheelSpec[],
  scale: number
): { ok: boolean; avgRadiusM: number } {
  const srcGeo = sourceMesh.geometry;
  const posAttr = srcGeo.getAttribute('position');
  const idxAttr = srcGeo.getIndex();
  const parent = sourceMesh.parent;
  if (!posAttr || !idxAttr || !parent) return { ok: false, avgRadiusM: 0 };

  const triCount = Math.floor(idxAttr.count / 3);
  const bodyIndices: number[] = [];
  const wheelBuckets: number[][] = specs.map(() => []);

  // Track exact vertex min/max per extracted wheel for true geometric axle center & radius
  const bounds = specs.map(() => ({
    minX: Infinity, maxX: -Infinity,
    minY: Infinity, maxY: -Infinity,
    minZ: Infinity, maxZ: -Infinity,
  }));

  for (let t = 0; t < triCount; t++) {
    const a = idxAttr.getX(t * 3);
    const b = idxAttr.getX(t * 3 + 1);
    const c = idxAttr.getX(t * 3 + 2);

    const ax = posAttr.getX(a), ay = posAttr.getY(a), az = posAttr.getZ(a);
    const bx = posAttr.getX(b), by = posAttr.getY(b), bz = posAttr.getZ(b);
    const cx = posAttr.getX(c), cy = posAttr.getY(c), cz = posAttr.getZ(c);

    const mx = (ax + bx + cx) / 3;
    const my = (ay + by + cy) / 3;
    const mz = (az + bz + cz) / 3;

    let hitIdx = -1;
    if (my <= -0.145) {
      const maxVy = Math.max(ay, by, cy);
      if (maxVy <= -0.136) {
        for (let w = 0; w < specs.length; w++) {
          const s = specs[w];
          if (mx < s.xMin || mx > s.xMax || mz < s.zMin || mz > s.zMax) continue;
          const dc = Math.hypot(my - s.cy, mz - s.cz);
          if (dc > s.r) continue;
          // Reject stretched chassis/fender triangles protruding past the circular tire rim
          const maxVertR = Math.max(
            Math.hypot(ay - s.cy, az - s.cz),
            Math.hypot(by - s.cy, bz - s.cz),
            Math.hypot(cy - s.cy, cz - s.cz)
          );
          if (maxVertR <= s.r + 0.012) {
            hitIdx = w;
            break;
          }
        }
      }
    }

    if (hitIdx >= 0) {
      const bucket = wheelBuckets[hitIdx];
      bucket.push(a, b, c);
      const bd = bounds[hitIdx];
      for (const [vx, vy, vz] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
        if (vx < bd.minX) bd.minX = vx;
        if (vx > bd.maxX) bd.maxX = vx;
        if (vy < bd.minY) bd.minY = vy;
        if (vy > bd.maxY) bd.maxY = vy;
        if (vz < bd.minZ) bd.minZ = vz;
        if (vz > bd.maxZ) bd.maxZ = vz;
      }
    } else {
      bodyIndices.push(a, b, c);
    }
  }

  // Safety check: only commit split if every wheel extracted substantial geometry
  for (let w = 0; w < specs.length; w++) {
    if (wheelBuckets[w].length < 300) {
      return { ok: false, avgRadiusM: 0 };
    }
  }

  const sharedMat = sourceMesh.material;
  const bodyGeo = buildSubGeometryFromTriangles(srcGeo, bodyIndices);

  // Build all 6 wheel geometries BEFORE disposing srcGeo so original positions/normals/UVs are preserved
  const innerTireMat = new THREE.MeshStandardMaterial({
    color: 0x15181e,
    roughness: 0.94,
    metalness: 0.05,
  });

  // Note: GLB raw space uses +Z forward, +Y up, +X left — wheel axle lies along X.
  const builtWheels: Array<{
    spec: CombinedWheelSpec;
    geo: THREE.BufferGeometry;
    cx: number;
    cy: number;
    cz: number;
    widthX: number;
    radiusRaw: number;
  }> = [];

  let radiusSum = 0;
  for (let w = 0; w < specs.length; w++) {
    const spec = specs[w];
    const bd = bounds[w];
    const cx = (bd.minX + bd.maxX) * 0.5;
    const cy = (bd.minY + bd.maxY) * 0.5;
    const cz = (bd.minZ + bd.maxZ) * 0.5;
    const widthX = Math.max(0.08, bd.maxX - bd.minX);
    const radiusRaw = Math.max(0.11, ((bd.maxY - bd.minY) + (bd.maxZ - bd.minZ)) * 0.25);
    radiusSum += radiusRaw * scale;

    const wheelGeo = buildSubGeometryFromTriangles(srcGeo, wheelBuckets[w], cx, cy, cz);
    builtWheels.push({ spec, geo: wheelGeo, cx, cy, cz, widthX, radiusRaw });
  }

  // Commit split onto body mesh and free original combined buffer
  sourceMesh.geometry = bodyGeo;
  sourceMesh.name = 'truck_body_static';
  srcGeo.dispose();

  for (const item of builtWheels) {
    const { spec, geo, cx, cy, cz, widthX, radiusRaw } = item;

    const wheelMesh = new THREE.Mesh(geo, sharedMat);
    wheelMesh.name = spec.name;
    wheelMesh.userData.isGlbAsset = true;
    wheelMesh.userData.sharedAsset = true;

    // Solid dark inner tire drum keeps single-sided scanned tires looking solid from every angle
    const innerDrumGeo = new THREE.CylinderGeometry(
      radiusRaw * 0.88,
      radiusRaw * 0.88,
      Math.max(0.04, widthX * 0.78),
      16
    );
    innerDrumGeo.rotateZ(Math.PI / 2);
    const innerDrum = new THREE.Mesh(innerDrumGeo, innerTireMat);
    innerDrum.name = `${spec.name}_inner_drum`;
    innerDrum.position.set(cx < 0 ? widthX * 0.06 : -widthX * 0.06, 0, 0);
    innerDrum.userData.isGlbAsset = true;
    innerDrum.userData.sharedAsset = true;

    // Rolling pivot centered on exact wheel axle; rotates purely around local X
    const rollPivot = new THREE.Group();
    rollPivot.name = `${spec.name}_roll`;
    rollPivot.userData.wheelRole = 'roll';
    rollPivot.add(wheelMesh);
    rollPivot.add(innerDrum);

    if (spec.steerable) {
      // Fixed inner wheel-well backing disc attached to body so steering to full lock never exposes sky
      const wellGeo = new THREE.CylinderGeometry(radiusRaw * 1.02, radiusRaw * 1.02, 0.02, 16);
      wellGeo.rotateZ(Math.PI / 2);
      const wellMesh = new THREE.Mesh(wellGeo, innerTireMat);
      wellMesh.name = `${spec.name}_well_backing`;
      wellMesh.position.set(cx < 0 ? cx + widthX * 0.56 : cx - widthX * 0.56, cy, cz);
      wellMesh.userData.isGlbAsset = true;
      wellMesh.userData.sharedAsset = true;
      parent.add(wellMesh);

      // Front steering pivot rotates purely around local Y; rollPivot rides inside it!
      const steerPivot = new THREE.Group();
      steerPivot.name = `${spec.name}_steer`;
      steerPivot.userData.wheelRole = 'steer';
      steerPivot.position.set(cx, cy, cz);
      steerPivot.add(rollPivot);
      parent.add(steerPivot);
    } else {
      // Rear tandem wheels roll only (no rear steering)
      rollPivot.position.set(cx, cy, cz);
      parent.add(rollPivot);
    }
  }

  return { ok: true, avgRadiusM: radiusSum / builtWheels.length };
}

function normalizeGlbTruckScene(
  rawScene: THREE.Group,
  vehicle: VehicleConfig,
  maxAnisotropy: number
): CachedGlbTruck {
  const axisRot =
    vehicle.glbConfig.forwardAxis === '-z'
      ? Math.PI
      : vehicle.glbConfig.forwardAxis === '+x'
      ? -Math.PI / 2
      : vehicle.glbConfig.forwardAxis === '-x'
      ? Math.PI / 2
      : 0;

  const orientedWrapper = new THREE.Group();
  rawScene.rotation.set(0, axisRot, 0);
  orientedWrapper.add(rawScene);
  orientedWrapper.updateMatrixWorld(true);

  const rawBox = new THREE.Box3().setFromObject(orientedWrapper);
  const rawSize = new THREE.Vector3();
  rawBox.getSize(rawSize);

  const scale =
    vehicle.glbConfig.targetLengthM && rawSize.z > 0.001
      ? vehicle.glbConfig.targetLengthM / rawSize.z
      : vehicle.glbConfig.scale;

  // 1. Prefer real separate named wheel nodes if the GLB contains them
  let wheelRadiusM = vehicle.glbConfig.wheelRadius || 0.52;
  let hasSeparateWheels = false;
  const namedResult = attachSeparateWheelPivotsFromNamedNodes(rawScene, scale);
  if (namedResult.found) {
    hasSeparateWheels = true;
    if (namedResult.avgRadiusM > 0.1) wheelRadiusM = namedResult.avgRadiusM;
  } else {
    // 2. Combined single-mesh image-to-3D GLB: safely extract the 6 cylindrical wheel shells
    //    into separate steering (FL/FR) and rolling (all 6) pivots while preserving exact UVs/material
    let singleMesh: THREE.Mesh | null = null;
    let meshCount = 0;
    rawScene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        singleMesh = obj;
      }
    });
    if (meshCount === 1 && singleMesh) {
      const splitRes = splitCombinedGlbWheels(singleMesh, TATA_1613_GLB_WHEEL_SPECS, scale);
      if (splitRes.ok) {
        hasSeparateWheels = true;
        if (splitRes.avgRadiusM > 0.1) wheelRadiusM = splitRes.avgRadiusM;
      }
    }
  }

  orientedWrapper.scale.setScalar(scale);
  orientedWrapper.updateMatrixWorld(true);

  const scaledBox = new THREE.Box3().setFromObject(orientedWrapper);
  const scaledCenter = new THREE.Vector3();
  const scaledSize = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  scaledBox.getSize(scaledSize);

  orientedWrapper.position.set(
    -scaledCenter.x,
    -scaledBox.min.y + (vehicle.glbConfig.groundOffsetY ?? 0),
    -scaledCenter.z
  );

  const normalizedRoot = new THREE.Group();
  normalizedRoot.name = `glb_truck_${vehicle.id}`;
  normalizedRoot.add(orientedWrapper);

  normalizedRoot.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.isGlbAsset = true;
      obj.userData.sharedAsset = true;
      obj.receiveShadow = true;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
          m.envMapIntensity = 0.72;
          if (m.map) {
            m.map.colorSpace = THREE.SRGBColorSpace;
            m.map.anisotropy = Math.max(1, maxAnisotropy);
            m.map.needsUpdate = true;
          }
          if (m.normalMap) m.normalMap.anisotropy = Math.max(1, maxAnisotropy);
          if (m.roughnessMap) m.roughnessMap.anisotropy = Math.max(1, maxAnisotropy);
          if (m.metalnessMap) m.metalnessMap.anisotropy = Math.max(1, maxAnisotropy);
          m.needsUpdate = true;
        }
      }
    }
  });

  normalizedRoot.updateMatrixWorld(true);
  return { scene: normalizedRoot, size: scaledSize, wheelRadiusM, hasSeparateWheels };
}

function loadCachedGlbTruck(
  vehicle: VehicleConfig,
  maxAnisotropy: number
): Promise<CachedGlbTruck | null> {
  const url = vehicle.customGlbPath;
  const cached = glbTruckCache.get(url);
  if (cached) return Promise.resolve(cached);
  const pending = glbTruckInFlight.get(url);
  if (pending) return pending;

  const task = (async (): Promise<CachedGlbTruck | null> => {
    try {
      const loader = new GLTFLoader();
      const gltf = await loader.loadAsync(url);
      if (!gltf?.scene) {
        console.error(`[ManikganjSimulator] GLB contained no scene: ${url}`);
        return null;
      }
      const entry = normalizeGlbTruckScene(gltf.scene, vehicle, maxAnisotropy);
      glbTruckCache.set(url, entry);
      return entry;
    } catch (err) {
      console.error(`[ManikganjSimulator] Failed to load truck GLB (${url}):`, err);
      return null;
    } finally {
      glbTruckInFlight.delete(url);
    }
  })();

  glbTruckInFlight.set(url, task);
  return task;
}

export async function tryLoadCustomGlbTruck(
  vehicle: VehicleConfig,
  rig: TruckRig,
  opts?: { allowShadows?: boolean; maxAnisotropy?: number }
): Promise<boolean> {
  if (!vehicle.customGlbPath) {
    console.error(`[ManikganjSimulator] Vehicle ${vehicle.id} has no GLB path configured.`);
    rig.root.userData.glbError = true;
    return false;
  }
  const token = ++glbRigTokenSeq;
  rig.root.userData.glbRequestToken = token;

  const cached = await loadCachedGlbTruck(vehicle, opts?.maxAnisotropy ?? 4);
  if (!cached) {
    rig.root.userData.glbError = true;
    console.error(`[ManikganjSimulator] GLB truck failed to load (${vehicle.customGlbPath}). Procedural fallback is disabled.`);
    return false;
  }

  // Abort if this rig was replaced/detached while the GLB was still downloading
  if (rig.root.userData.glbRequestToken !== token || !rig.root.parent) {
    return false;
  }

  const allowShadows = Boolean(opts?.allowShadows);
  const modelClone = cached.scene.clone(true);
  const steerPivots: THREE.Group[] = [];
  const rollPivots: THREE.Object3D[] = [];
  modelClone.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.castShadow = allowShadows;
      obj.receiveShadow = true;
    }
    if (obj instanceof THREE.Group && obj.userData?.wheelRole === 'steer') {
      steerPivots.push(obj);
    } else if (obj.userData?.wheelRole === 'roll') {
      rollPivots.push(obj);
    }
  });

  // Preserve headlights & beams while hiding any old children on bodyTilt
  const keepOnBodyTilt = new Set<THREE.Object3D>([
    rig.headlightSpotLeft,
    rig.headlightSpotLeft.target,
    rig.headlightSpotRight,
    rig.headlightSpotRight.target,
    ...rig.headlightBeams,
  ]);
  for (const child of rig.bodyTilt.children) {
    if (!keepOnBodyTilt.has(child)) {
      child.visible = false;
    }
  }

  for (const child of rig.root.children) {
    if (child !== rig.bodyTilt && !child.userData?.isContactShadow) {
      child.visible = false;
    }
    if (child.userData?.isContactShadow && child instanceof THREE.Mesh) {
      child.scale.set(
        Math.max(0.85, (cached.size.x * 1.38) / 3.8),
        Math.max(0.85, (cached.size.z * 1.08) / 8.6),
        1
      );
      child.position.set(0, 0.04, 0);
    }
  }

  // Align headlight beams & spotlights to the front bumper face of the normalized GLB
  const frontZ = cached.size.z * 0.5 + 0.06;
  const beamHalfX = Math.max(0.62, cached.size.x * 0.31);
  rig.headlightSpotLeft.position.set(-beamHalfX, 1.18, frontZ);
  rig.headlightSpotLeft.target.position.set(-beamHalfX - 0.2, 0, frontZ + 22);
  rig.headlightSpotRight.position.set(beamHalfX, 1.18, frontZ);
  rig.headlightSpotRight.target.position.set(beamHalfX + 0.2, 0, frontZ + 22);
  rig.headlightBeams.forEach((beam, idx) => {
    const side = idx === 0 ? -1 : 1;
    beam.position.set(side * beamHalfX, 1.15, frontZ);
  });

  // Remove any previously mounted GLB clone on this rig (defensive)
  const prevGlb = rig.bodyTilt.getObjectByName(`glb_truck_${vehicle.id}`);
  if (prevGlb) rig.bodyTilt.remove(prevGlb);

  rig.bodyTilt.add(modelClone);
  rig.frontWheelPivots = steerPivots;
  rig.wheelSpinMeshes = rollPivots;
  rig.wheelRadiusM = cached.wheelRadiusM;
  rig.usesCustomGlb = true;
  rig.root.userData.glbLoaded = true;
  rig.root.userData.glbError = false;
  rig.root.userData.hasAnimatedWheels = cached.hasSeparateWheels;
  return true;
}

export async function tryLoadCustomTrafficGlb(kind: TrafficVehicleKind, host: THREE.Group): Promise<boolean> {
  try {
    const path = `./assets/models/traffic_${kind}.glb`;
    const head = await fetch(path, { method: 'HEAD' });
    const ct = head.headers.get('content-type') || '';
    if (!head.ok || ct.includes('text/html')) return false;
    const loader = new GLTFLoader();
    const gltf = await loader.loadAsync(path);
    host.clear();
    host.add(gltf.scene);
    return true;
  } catch {
    return false;
  }
}

const trafficWheelGeoCache = new Map<
  string,
  {
    tireGeo: THREE.BufferGeometry;
    bandGeo: THREE.BufferGeometry;
    rimGeo: THREE.BufferGeometry;
    discGeo: THREE.BufferGeometry;
    hubGeo: THREE.BufferGeometry;
  }
>();

function getTrafficWheelGeos(radius: number, width: number) {
  const key = `${radius.toFixed(3)}:${width.toFixed(3)}`;
  const hit = trafficWheelGeoCache.get(key);
  if (hit) return hit;
  const hw = width / 2;
  const pts = [
    new THREE.Vector2(radius * 0.56, -hw * 0.88),
    new THREE.Vector2(radius * 0.74, -hw * 1.02),
    new THREE.Vector2(radius * 0.92, -hw * 0.96),
    new THREE.Vector2(radius, -hw * 0.66),
    new THREE.Vector2(radius, hw * 0.66),
    new THREE.Vector2(radius * 0.92, hw * 0.96),
    new THREE.Vector2(radius * 0.74, hw * 1.02),
    new THREE.Vector2(radius * 0.56, hw * 0.88),
  ];
  const tireGeo = new THREE.LatheGeometry(pts, 14);
  tireGeo.rotateZ(Math.PI / 2);
  const bandGeo = new THREE.CylinderGeometry(radius + 0.003, radius + 0.003, width * 0.72, 14, 1, true);
  bandGeo.rotateZ(Math.PI / 2);
  const rimGeo = new THREE.CylinderGeometry(radius * 0.57, radius * 0.57, width * 0.92, 12);
  rimGeo.rotateZ(Math.PI / 2);
  const discGeo = new THREE.CircleGeometry(radius * 0.56, 14);
  const hubGeo = new THREE.CylinderGeometry(radius * 0.18, radius * 0.2, width * 1.05, 8);
  hubGeo.rotateZ(Math.PI / 2);
  const entry = { tireGeo, bandGeo, rimGeo, discGeo, hubGeo };
  trafficWheelGeoCache.set(key, entry);
  return entry;
}

function addWheelWithRim(
  parent: THREE.Group,
  x: number,
  y: number,
  z: number,
  radius: number,
  width: number,
  tireMat: THREE.Material,
  rimMat: THREE.Material,
  sidewallMat?: THREE.Material,
  rimFaceMat?: THREE.Material
): THREE.Group {
  const wg = new THREE.Group();
  wg.position.set(x, y, z);
  wg.userData.wheelRadius = radius;
  const geos = getTrafficWheelGeos(radius, width);
  wg.add(new THREE.Mesh(geos.tireGeo, sidewallMat ?? tireMat));
  wg.add(new THREE.Mesh(geos.bandGeo, tireMat));
  wg.add(new THREE.Mesh(geos.rimGeo, rimMat));
  const faceMat = rimFaceMat ?? rimMat;
  for (const dir of [-1, 1]) {
    const disc = new THREE.Mesh(geos.discGeo, faceMat);
    disc.position.x = dir * (width * 0.475);
    disc.rotation.y = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    wg.add(disc);
  }
  wg.add(new THREE.Mesh(geos.hubGeo, rimMat));
  parent.add(wg);
  if (!Array.isArray(parent.userData.wheels)) {
    parent.userData.wheels = [];
  }
  parent.userData.wheels.push(wg);
  return wg;
}

/**
 * Builds detailed Bangladeshi local traffic vehicles informed by the user's reference sheets:
 * - Buses: Shyamoli (yellow/red), Hanif (magenta/white), Green Line (white/green/red)
 * - Trucks: Ashok Leyland (blue cab + tarp), Eicher (lime-green cab + open slats), Tata (yellow cab + blue slats/tarp)
 * - Motorcycles: Yamaha (red sportbike), Suzuki (blue sportbike), Royal Enfield (black cruiser), red commuter
 * - Bicycles: Giant-style green MTB & black classic commuter
 * - Auto Rickshaw (green/yellow), CNG Auto (green + black hood), colorful cycle Rickshaw
 * - Private Cars: Toyota Premio (white), Honda Civic (blue), silver sedan
 * - SUV: Mitsubishi Pajero-style silver SUV
 * - Mini Pickup: Yellow Tata mini pickup
 * - Microbus/Van: Hiace-style van
 *
 * Uses deterministic `variantSeed` instead of Math.random(), and registers wheel groups
 * on `g.userData.wheels` for speed-synced wheel rotation.
 */
export function createTrafficVehicleModel(
  kind: TrafficVehicleKind,
  textures?: ProceduralTexturePack,
  variantSeed = 0
): THREE.Group {
  const g = new THREE.Group();
  const seed = Math.abs(Math.floor(variantSeed));
  const tireMat = new THREE.MeshStandardMaterial({
    color: textures ? 0xffffff : 0x15181e,
    map: textures?.tireTread,
    bumpMap: textures?.tireBump,
    bumpScale: 0.022,
    roughness: 0.92,
    metalness: 0.04,
  });
  const sidewallMat = new THREE.MeshStandardMaterial({
    color: 0x171a20,
    roughness: 0.9,
    metalness: 0.04,
  });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.32, metalness: 0.78 });
  const rimSteelMat = textures
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.wheelRimSteel,
        roughness: 0.34,
        metalness: 0.72,
      })
    : rimMat;
  const rimAlloyMat = textures
    ? new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: textures.wheelRimAlloy,
        roughness: 0.28,
        metalness: 0.78,
      })
    : rimMat;
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.62, metalness: 0.45 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x162235,
    roughness: 0.1,
    metalness: 0.35,
    clearcoat: 0.9,
  });
  const hlMat = new THREE.MeshStandardMaterial({
    color: 0xfffbeb,
    emissive: new THREE.Color(0xfef08a),
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  const tlMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    emissive: new THREE.Color(0xef4444),
    emissiveIntensity: 0.48,
    roughness: 0.3,
  });
  const chromeMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.9 });
  const plateMat = textures
    ? new THREE.MeshStandardMaterial({ map: textures.bdPlate, roughness: 0.42, metalness: 0.08 })
    : trimMat;

  const addTrafficShadow = (sw: number, sl: number, zOff = 0, opacity = 0.64) => {
    if (!textures) return;
    const sh = new THREE.Mesh(
      new THREE.PlaneGeometry(sw, sl),
      new THREE.MeshBasicMaterial({
        map: textures.contactShadow,
        transparent: true,
        depthWrite: false,
        opacity,
      })
    );
    sh.rotation.x = -Math.PI / 2;
    sh.position.set(0, 0.032, zOff);
    g.add(sh);
  };

  if (kind === 'cng') {
    const isYellowTop = seed % 3 === 1;
    const greenMat = new THREE.MeshPhysicalMaterial({
      color: 0x15803d,
      roughness: 0.36,
      metalness: 0.2,
      clearcoat: 0.42,
    });
    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.44 });
    const canopyMat = new THREE.MeshStandardMaterial({
      color: isYellowTop ? 0xeab308 : 0x1f2937,
      roughness: 0.82,
    });

    const body = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.66, 1.92), greenMat);
    body.position.set(0, 0.6, -0.12);
    g.add(body);
    const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 0.72, 10), greenMat);
    nose.position.set(0, 0.64, 0.96);
    nose.scale.set(0.95, 1, 0.72);
    g.add(nose);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.38, 0.16, 1.95), yellowMat);
    stripe.position.set(0, 0.56, -0.12);
    g.add(stripe);

    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(-0.67, 0);
    hoodShape.lineTo(0.67, 0);
    hoodShape.quadraticCurveTo(0.65, 0.38, 0, 0.44);
    hoodShape.quadraticCurveTo(-0.65, 0.38, -0.67, 0);
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: 1.72, bevelEnabled: false });
    hoodGeo.translate(0, 0, -0.86);
    const hood = new THREE.Mesh(hoodGeo, canopyMat);
    hood.position.set(0, 1.38, -0.18);
    g.add(hood);

    // Side safety wire grille bars & pillars
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [0.64, -0.94]) {
        const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.64, 6), trimMat);
        pillar.position.set(sx, 1.18, sz);
        g.add(pillar);
      }
      for (const gy of [0.98, 1.12]) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.025, 1.56), trimMat);
        bar.position.set(sx, gy, -0.15);
        g.add(bar);
      }
      const rearLight = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.1, 0.05), tlMat);
      rearLight.position.set(sx * 0.85, 0.66, -1.09);
      g.add(rearLight);
    }

    const screen = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.54, 0.06), glassMat);
    screen.position.set(0, 1.24, 0.84);
    screen.rotation.x = -0.26;
    g.add(screen);
    const headLight = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), hlMat);
    headLight.rotation.x = Math.PI / 2;
    headLight.position.set(0, 0.72, 1.38);
    g.add(headLight);
    const frontFender = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.18, 0.5), isYellowTop ? greenMat : yellowMat);
    frontFender.position.set(0, 0.42, 1.04);
    g.add(frontFender);

    addTrafficShadow(1.85, 2.75, 0.04, 0.56);
    // Side mirrors & windshield rubber frame
    for (const sx of [-0.72, 0.72]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.14, 0.08), trimMat);
      m.position.set(sx, 1.18, 0.82);
      g.add(m);
    }
    const rPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.12), plateMat);
    rPlate.position.set(0, 0.5, -1.095);
    rPlate.rotation.y = Math.PI;
    g.add(rPlate);
    addWheelWithRim(g, 0, 0.24, 1.02, 0.24, 0.14, tireMat, rimMat, sidewallMat, rimSteelMat);
    addWheelWithRim(g, -0.62, 0.24, -0.78, 0.24, 0.14, tireMat, rimMat, sidewallMat, rimSteelMat);
    addWheelWithRim(g, 0.62, 0.24, -0.78, 0.24, 0.14, tireMat, rimMat, sidewallMat, rimSteelMat);
  } else if (kind === 'bus') {
    // Authentic BD inter-district coaches matching reference sheet: Shyamoli / Hanif / Green Line
    const operator = seed % 3; // 0 = Green Line, 1 = Shyamoli, 2 = Hanif
    const baseHex = operator === 1 ? 0xfacc15 : operator === 2 ? 0xdb2777 : 0xf8fafc;
    const roofHex = operator === 1 ? 0xfde047 : operator === 2 ? 0xbe185d : 0x15803d;
    const liveryTex = textures
      ? operator === 1
        ? textures.busLiveryShyamoli
        : operator === 2
        ? textures.busLiveryHanif
        : textures.busLiveryGreen
      : undefined;

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: baseHex,
      roughness: 0.3,
      metalness: 0.2,
      clearcoat: 0.68,
    });
    const upperMat = new THREE.MeshStandardMaterial({ color: roofHex, roughness: 0.36 });

    const lower = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.38, 9.0), bodyMat);
    lower.position.y = 1.22;
    g.add(lower);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(2.44, 1.32, 8.9), operator === 0 ? bodyMat : upperMat);
    upper.position.y = 2.48;
    g.add(upper);

    if (liveryTex) {
      const liveryMat = new THREE.MeshPhysicalMaterial({
        map: liveryTex,
        roughness: 0.26,
        metalness: 0.12,
        clearcoat: 0.72,
      });
      for (const sx of [-1.26, 1.26]) {
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(8.94, 1.44), liveryMat);
        panel.position.set(sx, 1.26, 0);
        panel.rotation.y = sx > 0 ? Math.PI / 2 : -Math.PI / 2;
        g.add(panel);
      }
      const destColor = operator === 1 ? 0x111827 : operator === 2 ? 0xffffff : 0xa3e635;
      const destBoard = new THREE.Mesh(
        new THREE.PlaneGeometry(1.55, 0.26),
        new THREE.MeshBasicMaterial({ color: destColor })
      );
      destBoard.position.set(0, 2.96, 4.49);
      g.add(destBoard);
    }

    const roofCap = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.24, 8.75, 10), operator === 0 ? bodyMat : upperMat);
    roofCap.rotation.x = Math.PI / 2;
    roofCap.scale.set(1.02, 0.26, 1);
    roofCap.position.y = 3.16;
    g.add(roofCap);

    // Roof luggage rails + AC pod
    for (const sx of [-0.95, 0.95]) {
      const rack = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 6.2), chromeMat);
      rack.position.set(sx, 3.42, -0.4);
      g.add(rack);
    }
    const acPod = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.28, 2.4), new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 }));
    acPod.position.set(0, 3.48, 0.6);
    g.add(acPod);

    const winBand = new THREE.Mesh(new THREE.BoxGeometry(2.48, 0.86, 7.9), glassMat);
    winBand.position.set(0, 2.46, 0.2);
    g.add(winBand);
    for (let z = -3.4; z <= 3.6; z += 1.4) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2.51, 0.88, 0.14), trimMat);
      m.position.set(0, 2.46, z);
      g.add(m);
    }
    const frontGlass = new THREE.Mesh(new THREE.PlaneGeometry(2.26, 1.12), glassMat);
    frontGlass.position.set(0, 2.38, 4.48);
    g.add(frontGlass);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.44, 0.08), trimMat);
    grille.position.set(0, 1.1, 4.52);
    g.add(grille);

    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.28, 0.24), trimMat);
    fBumper.position.set(0, 0.68, 4.52);
    g.add(fBumper);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(2.58, 0.28, 0.24), trimMat);
    rBumper.position.set(0, 0.68, -4.52);
    g.add(rBumper);

    for (const sx of [-0.95, 0.95]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.2, 0.08), hlMat);
      hl.position.set(sx, 1.02, 4.53);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.08), tlMat);
      tl.position.set(sx, 1.15, -4.53);
      g.add(tl);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.42, 0.18), operator === 0 ? tlMat : trimMat);
      mir.position.set(sx * 1.4, 2.28, 4.28);
      g.add(mir);
    }

    addTrafficShadow(3.35, 10.2, 0, 0.68);
    // Twin front wipers & license plates on coach bus
    for (const wx of [-0.46, 0.36]) {
      const wp = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.03, 0.04), trimMat);
      wp.position.set(wx + 0.16, 1.88, 4.5);
      wp.rotation.z = 0.08;
      g.add(wp);
    }
    const bfPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.18), plateMat);
    bfPlate.position.set(0, 0.68, 4.65);
    g.add(bfPlate);
    const brPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.18), plateMat);
    brPlate.position.set(0, 0.68, -4.65);
    brPlate.rotation.y = Math.PI;
    g.add(brPlate);
    for (const sx of [-1.14, 1.14]) {
      addWheelWithRim(g, sx, 0.5, 2.75, 0.5, 0.3, tireMat, rimMat, sidewallMat, rimSteelMat);
      addWheelWithRim(g, sx, 0.5, -2.55, 0.5, 0.34, tireMat, rimMat, sidewallMat, rimSteelMat);
    }
  } else if (kind === 'van') {
    const vanColors = [0xf8fafc, 0xcbd5e1, 0x334155, 0x0f766e];
    const vMat = new THREE.MeshPhysicalMaterial({
      color: vanColors[seed % vanColors.length],
      roughness: 0.32,
      metalness: 0.28,
      clearcoat: 0.6,
    });
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.92, 1.08, 4.8), vMat);
    base.position.set(0, 0.92, 0);
    g.add(base);
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.86, 4.45), vMat);
    cabin.position.set(0, 1.82, -0.1);
    g.add(cabin);
    const glass = new THREE.Mesh(new THREE.BoxGeometry(1.89, 0.6, 3.85), glassMat);
    glass.position.set(0, 1.84, -0.05);
    g.add(glass);
    const fWind = new THREE.Mesh(new THREE.PlaneGeometry(1.66, 0.72), glassMat);
    fWind.position.set(0, 1.78, 2.15);
    fWind.rotation.x = -0.32;
    g.add(fWind);
    const fBump = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.24, 0.22), trimMat);
    fBump.position.set(0, 0.52, 2.42);
    g.add(fBump);
    const rBump = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.24, 0.22), trimMat);
    rBump.position.set(0, 0.52, -2.42);
    g.add(rBump);
    for (const sx of [-0.72, 0.72]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), hlMat);
      hl.position.set(sx, 0.86, 2.42);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.08), tlMat);
      tl.position.set(sx, 0.98, -2.42);
      g.add(tl);
    }
    addTrafficShadow(2.55, 5.4, 0, 0.62);
    for (const sx of [-1.03, 1.03]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 0.1), trimMat);
      m.position.set(sx, 1.56, 1.78);
      g.add(m);
    }
    const vfPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.14), plateMat);
    vfPlate.position.set(0, 0.52, 2.54);
    g.add(vfPlate);
    for (const sx of [-0.88, 0.88]) {
      addWheelWithRim(g, sx, 0.34, 1.48, 0.34, 0.22, tireMat, rimMat, sidewallMat, rimAlloyMat);
      addWheelWithRim(g, sx, 0.34, -1.42, 0.34, 0.22, tireMat, rimMat, sidewallMat, rimAlloyMat);
    }
  } else if (kind === 'suv') {
    // Mitsubishi Pajero-style silver SUV with roof rails & rear spare wheel
    const suvColors = [0xcbd5e1, 0x334155, 0xf8fafc, 0x1e3a5f];
    const sMat = new THREE.MeshPhysicalMaterial({
      color: suvColors[seed % suvColors.length],
      roughness: 0.26,
      metalness: 0.5,
      clearcoat: 0.85,
    });
    const lower = new THREE.Mesh(new THREE.BoxGeometry(1.98, 0.86, 4.7), sMat);
    lower.position.set(0, 0.84, 0);
    g.add(lower);
    const upper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.78, 3.25), sMat);
    upper.position.set(0, 1.62, -0.46);
    g.add(upper);
    const winBand = new THREE.Mesh(new THREE.BoxGeometry(1.92, 0.58, 3.05), glassMat);
    winBand.position.set(0, 1.6, -0.42);
    g.add(winBand);
    for (const sx of [-0.72, 0.72]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.08, 2.75), chromeMat);
      rail.position.set(sx, 2.06, -0.5);
      g.add(rail);
    }
    const spare = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.22, 12), tireMat);
    spare.rotation.x = Math.PI / 2;
    spare.position.set(0, 1.18, -2.42);
    g.add(spare);
    const fBump = new THREE.Mesh(new THREE.BoxGeometry(2.04, 0.26, 0.2), trimMat);
    fBump.position.set(0, 0.48, 2.38);
    g.add(fBump);
    for (const sx of [-0.74, 0.74]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.08), hlMat);
      hl.position.set(sx, 0.88, 2.38);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.08), tlMat);
      tl.position.set(sx, 1.0, -2.38);
      g.add(tl);
    }
    addTrafficShadow(2.65, 5.3, 0, 0.64);
    for (const sx of [-1.05, 1.05]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.12), trimMat);
      m.position.set(sx, 1.38, 0.82);
      g.add(m);
    }
    const sfPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.14), plateMat);
    sfPlate.position.set(0, 0.48, 2.49);
    g.add(sfPlate);
    for (const sx of [-0.94, 0.94]) {
      addWheelWithRim(g, sx, 0.4, 1.48, 0.4, 0.26, tireMat, rimMat, sidewallMat, rimAlloyMat);
      addWheelWithRim(g, sx, 0.4, -1.42, 0.4, 0.26, tireMat, rimMat, sidewallMat, rimAlloyMat);
    }
  } else if (kind === 'pickup') {
    // Yellow Tata mini pickup with open cargo bed & steel headboard
    const pColors = [0xfacc15, 0xf8fafc, 0x0284c7];
    const pMat = new THREE.MeshPhysicalMaterial({
      color: pColors[seed % pColors.length],
      roughness: 0.34,
      metalness: 0.25,
      clearcoat: 0.6,
    });
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.58, 0.24, 4.15), trimMat);
    chassis.position.set(0, 0.56, 0);
    g.add(chassis);
    const cab = new THREE.Mesh(new THREE.BoxGeometry(1.66, 1.38, 1.48), pMat);
    cab.position.set(0, 1.32, 1.24);
    g.add(cab);
    const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.48, 0.66), glassMat);
    wind.position.set(0, 1.56, 1.99);
    g.add(wind);
    const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.14, 2.38), pMat);
    bedFloor.position.set(0, 0.72, -0.78);
    g.add(bedFloor);
    for (const sx of [-0.8, 0.8]) {
      const sideWall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.46, 2.38), pMat);
      sideWall.position.set(sx, 0.98, -0.78);
      g.add(sideWall);
    }
    const rearWall = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.46, 0.1), pMat);
    rearWall.position.set(0, 0.98, -1.92);
    g.add(rearWall);
    const grille = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.34, 0.08), trimMat);
    grille.position.set(0, 0.86, 2.01);
    g.add(grille);
    for (const sx of [-0.62, 0.62]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, 0.08), hlMat);
      hl.position.set(sx, 0.86, 2.02);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.08), tlMat);
      tl.position.set(sx, 0.78, -2.01);
      g.add(tl);
    }
    addTrafficShadow(2.25, 4.7, 0, 0.6);
    // Steel headboard rack behind cab & side mirrors
    const hb = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.56, 0.06), trimMat);
    hb.position.set(0, 1.48, 0.44);
    g.add(hb);
    for (const sx of [-0.92, 0.92]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.08), trimMat);
      m.position.set(sx, 1.48, 1.72);
      g.add(m);
    }
    const pfPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.13), plateMat);
    pfPlate.position.set(0, 0.62, 2.09);
    g.add(pfPlate);
    for (const sx of [-0.8, 0.8]) {
      addWheelWithRim(g, sx, 0.32, 1.24, 0.32, 0.2, tireMat, rimMat, sidewallMat, rimSteelMat);
      addWheelWithRim(g, sx, 0.32, -1.16, 0.32, 0.2, tireMat, rimMat, sidewallMat, rimSteelMat);
    }
  } else if (kind === 'rickshaw') {
    const colors = [0xe11d48, 0x0284c7, 0xf59e0b, 0x7c3aed, 0x16a34a];
    const hoodCol = colors[seed % colors.length];
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x047857, roughness: 0.45, metalness: 0.4 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.34, 0.9), new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.62 }));
    seat.position.set(0, 0.68, -0.45);
    g.add(seat);
    const footDeck = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.12, 0.75), frameMat);
    footDeck.position.set(0, 0.46, 0.18);
    g.add(footDeck);
    const hoodShape = new THREE.Shape();
    hoodShape.moveTo(0, 0);
    hoodShape.quadraticCurveTo(0.5, 0.04, 0.56, 0.48);
    hoodShape.quadraticCurveTo(0.28, 0.86, -0.25, 0.84);
    hoodShape.lineTo(-0.34, 0);
    hoodShape.closePath();
    const hGeo = new THREE.ExtrudeGeometry(hoodShape, { depth: 1.08, bevelEnabled: false });
    hGeo.rotateY(Math.PI / 2);
    hGeo.translate(-0.54, 0, 0);
    const hood = new THREE.Mesh(
      hGeo,
      new THREE.MeshStandardMaterial({ color: hoodCol, roughness: 0.62 })
    );
    hood.position.set(0, 0.82, -0.58);
    g.add(hood);

    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.78, 6), chromeMat);
    fork.position.set(0, 0.68, 0.9);
    fork.rotation.x = -0.18;
    g.add(fork);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.04, 0.04), chromeMat);
    bar.position.set(0, 1.06, 0.8);
    g.add(bar);

    const shirt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.2, 0.52, 8),
      new THREE.MeshStandardMaterial({ color: seed % 2 === 0 ? 0xe2e8f0 : 0x38bdf8, roughness: 0.84 })
    );
    shirt.position.set(0, 1.18, 0.36);
    shirt.rotation.x = 0.22;
    g.add(shirt);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 10, 10),
      new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.85 })
    );
    head.position.set(0, 1.54, 0.44);
    g.add(head);

    const makeSpokedWheel = (x: number, y: number, z: number) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.userData.wheelRadius = 0.34;
      const rwGeo = new THREE.TorusGeometry(0.32, 0.036, 6, 14);
      rwGeo.rotateY(Math.PI / 2);
      wg.add(new THREE.Mesh(rwGeo, tireMat));
      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.6, 0.02), chromeMat);
        spoke.rotation.x = (s / 3) * Math.PI;
        wg.add(spoke);
      }
      g.add(wg);
      if (!Array.isArray(g.userData.wheels)) g.userData.wheels = [];
      g.userData.wheels.push(wg);
    };
    addTrafficShadow(1.65, 2.3, 0.05, 0.46);
    const rLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 8), hlMat);
    rLamp.rotation.x = Math.PI / 2;
    rLamp.position.set(0, 0.92, 0.92);
    g.add(rLamp);
    makeSpokedWheel(0, 0.34, 0.94);
    makeSpokedWheel(-0.56, 0.34, -0.45);
    makeSpokedWheel(0.56, 0.34, -0.45);
  } else if (kind === 'motorcycle') {
    // 0: Yamaha (red sportbike), 1: Suzuki (blue sportbike), 2: Royal Enfield (black cruiser), 3: red commuter
    const style = seed % 4;
    const bikeColors = [0xdc2626, 0x1d4ed8, 0x111827, 0xb91c1c];
    const bikeMat = new THREE.MeshPhysicalMaterial({
      color: bikeColors[style],
      roughness: 0.26,
      metalness: 0.58,
      clearcoat: 0.78,
    });
    addTrafficShadow(0.92, 2.15, 0, 0.45);
    addWheelWithRim(g, 0, 0.32, 0.68, 0.32, 0.12, tireMat, rimMat, sidewallMat, rimAlloyMat);
    addWheelWithRim(g, 0, 0.32, -0.68, 0.32, 0.14, tireMat, rimMat, sidewallMat, rimAlloyMat);
    // Twin front fork tubes & rear taillight
    for (const fx of [-0.09, 0.09]) {
      const fTube = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.56, 6), chromeMat);
      fTube.position.set(fx, 0.62, 0.56);
      fTube.rotation.x = -0.35;
      g.add(fTube);
    }
    const mTail = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.07, 0.06), tlMat);
    mTail.position.set(0, 0.84, -0.78);
    g.add(mTail);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.28, 1.22), trimMat);
    frame.position.set(0, 0.6, 0);
    g.add(frame);
    const tank = new THREE.Mesh(new THREE.CapsuleGeometry(style < 2 ? 0.18 : 0.15, 0.42, 6, 10), bikeMat);
    tank.rotation.x = Math.PI / 2;
    tank.position.set(0, 0.86, 0.2);
    g.add(tank);
    if (style < 2) {
      // Sportbike front fairing
      const fairing = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.44), bikeMat);
      fairing.position.set(0, 0.9, 0.56);
      fairing.rotation.x = -0.35;
      g.add(fairing);
    }
    const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.68, 8), chromeMat);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.2, 0.46, -0.45);
    g.add(exhaust);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.05, 0.05), chromeMat);
    handle.position.set(0, 1.04, 0.46);
    g.add(handle);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 8), hlMat);
    hl.position.set(0, 0.92, 0.72);
    g.add(hl);
    const rider = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.16, 0.38, 6, 8),
      new THREE.MeshStandardMaterial({ color: style === 2 ? 0x1e293b : 0x334155, roughness: 0.82 })
    );
    rider.position.set(0, 1.28, -0.05);
    rider.rotation.x = style < 2 ? 0.42 : 0.2;
    g.add(rider);
    const helmet = new THREE.Mesh(
      new THREE.SphereGeometry(0.17, 10, 10),
      new THREE.MeshPhysicalMaterial({ color: style === 0 ? 0xfacc15 : style === 1 ? 0xe2e8f0 : 0x111827, roughness: 0.2, clearcoat: 0.9 })
    );
    helmet.position.set(0, 1.66, 0.08);
    g.add(helmet);
  } else if (kind === 'bicycle') {
    // 0: Giant-style green MTB, 1: black classic commuter bicycle
    const isMtb = seed % 2 === 0;
    const frameMat = new THREE.MeshStandardMaterial({
      color: isMtb ? 0x16a34a : 0x111827,
      roughness: 0.42,
      metalness: 0.52,
    });
    const makeBikeWheel = (z: number) => {
      const wg = new THREE.Group();
      wg.position.set(0, 0.36, z);
      wg.userData.wheelRadius = 0.36;
      const wGeo = new THREE.TorusGeometry(0.34, isMtb ? 0.044 : 0.03, 6, 14);
      wGeo.rotateY(Math.PI / 2);
      wg.add(new THREE.Mesh(wGeo, tireMat));
      for (let s = 0; s < 3; s++) {
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.64, 0.018), chromeMat);
        spoke.rotation.x = (s / 3) * Math.PI;
        wg.add(spoke);
      }
      g.add(wg);
      if (!Array.isArray(g.userData.wheels)) g.userData.wheels = [];
      g.userData.wheels.push(wg);
    };
    addTrafficShadow(0.66, 1.75, 0, 0.38);
    makeBikeWheel(0.58);
    makeBikeWheel(-0.58);

    const frame = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 1.08, 6), frameMat);
    frame.rotation.x = Math.PI / 2;
    frame.position.set(0, 0.72, 0);
    g.add(frame);
    const seatPost = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.06, 0.26), trimMat);
    seatPost.position.set(0, 0.88, -0.18);
    g.add(seatPost);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.04, 0.04), chromeMat);
    bar.position.set(0, 0.98, 0.48);
    g.add(bar);
    const rider = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.14, 0.36, 6, 8),
      new THREE.MeshStandardMaterial({ color: isMtb ? 0x0284c7 : 0x475569, roughness: 0.85 })
    );
    rider.position.set(0, 1.24, -0.06);
    rider.rotation.x = 0.2;
    g.add(rider);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.135, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0x8d5524, roughness: 0.85 })
    );
    head.position.set(0, 1.6, 0);
    g.add(head);
  } else {
    // Contoured Sedan Car: white Toyota Premio, blue Honda Civic, silver sedan
    const carColors = [0xf8fafc, 0x2563eb, 0x94a3b8, 0x1e293b, 0xbe123c];
    const cMat = new THREE.MeshPhysicalMaterial({
      color: carColors[seed % carColors.length],
      roughness: 0.26,
      metalness: 0.42,
      clearcoat: 0.86,
      clearcoatRoughness: 0.14,
    });
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-2.1, 0.36);
    bodyShape.lineTo(2.05, 0.36);
    bodyShape.lineTo(2.12, 0.72);
    bodyShape.lineTo(1.22, 0.86);
    bodyShape.lineTo(0.62, 1.44);
    bodyShape.lineTo(-0.88, 1.44);
    bodyShape.lineTo(-1.46, 0.92);
    bodyShape.lineTo(-2.08, 0.84);
    bodyShape.closePath();

    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.06,
      bevelSegments: 2,
    });
    bodyGeo.rotateY(-Math.PI / 2);
    bodyGeo.translate(0.86, 0, 0);
    const bodyMesh = new THREE.Mesh(bodyGeo, cMat);
    g.add(bodyMesh);

    const sideWin = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.44, 1.88), glassMat);
    sideWin.position.set(0, 1.18, -0.14);
    g.add(sideWin);
    const fBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 0.14), trimMat);
    fBumper.position.set(0, 0.42, 2.16);
    g.add(fBumper);
    const rBumper = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.18, 0.14), trimMat);
    rBumper.position.set(0, 0.42, -2.14);
    g.add(rBumper);

    for (const sx of [-0.66, 0.66]) {
      const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.08), hlMat);
      hl.position.set(sx, 0.7, 2.18);
      g.add(hl);
      const tl = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.08), tlMat);
      tl.position.set(sx, 0.74, -2.14);
      g.add(tl);
    }
    addTrafficShadow(2.45, 4.9, 0, 0.62);
    for (const sx of [-1.0, 1.0]) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.12, 0.1), cMat);
      m.position.set(sx, 1.0, 0.68);
      g.add(m);
    }
    const cfPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.13), plateMat);
    cfPlate.position.set(0, 0.42, 2.24);
    g.add(cfPlate);
    for (const sx of [-0.9, 0.9]) {
      addWheelWithRim(g, sx, 0.32, 1.32, 0.32, 0.22, tireMat, rimMat, sidewallMat, rimAlloyMat);
      addWheelWithRim(g, sx, 0.32, -1.32, 0.32, 0.22, tireMat, rimMat, sidewallMat, rimAlloyMat);
    }
  }

  return g;
}

// ============================================================
// MODULAR BANGLADESHI URBAN & RURAL ENVIRONMENT BUILDERS
// ============================================================

/**
 * 2- to 6-storey Bangladeshi concrete commercial/apartment building with:
 * - Ground-floor shopfronts, roll-up metal shutters & colorful awnings
 * - Authentic Bengali shop signage
 * - Projecting concrete balconies on upper floors
 * - Roof parapet & overhead water tank
 */
export function createUrbanBuilding(
  textures: ProceduralTexturePack,
  floors: number,
  width: number,
  depth: number,
  rng: () => number,
  allowShadows: boolean
): THREE.Group {
  const g = new THREE.Group();
  const floorH = 3.25;
  const totalH = floors * floorH;
  const facadeTex = textures.buildingFacades[Math.floor(rng() * textures.buildingFacades.length)];
  const wallMat = new THREE.MeshStandardMaterial({
    map: facadeTex,
    roughness: 0.84,
    metalness: 0.04,
  });
  const concreteMat = new THREE.MeshStandardMaterial({
    color: 0x9ca3af,
    roughness: 0.9,
    metalness: 0.02,
  });

  // Main multi-storey volume
  const body = new THREE.Mesh(new THREE.BoxGeometry(width, totalH, depth), wallMat);
  body.position.y = totalH / 2;
  body.castShadow = allowShadows;
  body.receiveShadow = true;
  g.add(body);

  // Ground-floor shopfront shutters (+Z faces street)
  const shutterMat = new THREE.MeshStandardMaterial({
    map: textures.shutterDoor,
    roughness: 0.55,
    metalness: 0.45,
  });
  const shopCount = Math.max(2, Math.floor(width / 3.8));
  const shopW = width / shopCount;
  const awningColors = [0x0284c7, 0xdc2626, 0x059669, 0xd97706, 0x7c3aed];
  for (let i = 0; i < shopCount; i++) {
    const sx = -width / 2 + shopW * (i + 0.5);
    const shutter = new THREE.Mesh(new THREE.PlaneGeometry(shopW * 0.72, 2.5), shutterMat);
    shutter.position.set(sx, 1.35, depth / 2 + 0.05);
    g.add(shutter);

    // Colorful angled shop awning
    const awningCol = awningColors[Math.floor(rng() * awningColors.length)];
    const awning = new THREE.Mesh(
      new THREE.BoxGeometry(shopW * 0.92, 0.12, 1.35),
      new THREE.MeshStandardMaterial({ color: awningCol, roughness: 0.78 })
    );
    awning.position.set(sx, 2.85, depth / 2 + 0.62);
    awning.rotation.x = 0.28;
    g.add(awning);

    // Bengali shop sign above shutter
    if (rng() < 0.85) {
      const signTex = textures.shopSigns[Math.floor(rng() * textures.shopSigns.length)];
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(shopW * 0.9, 0.78),
        new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
      );
      sign.position.set(sx, 3.42, depth / 2 + 0.08);
      g.add(sign);
    }
  }

  // Projecting concrete balconies on upper floors
  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55, metalness: 0.45 });
  for (let fl = 1; fl < floors; fl++) {
    const y = fl * floorH + 0.22;
    const balcony = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, 0.22, 1.05), concreteMat);
    balcony.position.set(0, y, depth / 2 + 0.5);
    g.add(balcony);
    const rail = new THREE.Mesh(new THREE.BoxGeometry(width * 0.86, 0.88, 0.08), railMat);
    rail.position.set(0, y + 0.54, depth / 2 + 0.98);
    g.add(rail);
  }

  // Roof parapet wall
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(width + 0.2, 0.75, depth + 0.2), concreteMat);
  parapet.position.y = totalH + 0.35;
  g.add(parapet);

  // Rooftop black/blue plastic water tank (ubiquitous in Bangladesh!)
  const tankCol = rng() > 0.4 ? 0x1e293b : 0x0369a1;
  const tank = new THREE.Mesh(
    new THREE.CylinderGeometry(0.85, 0.85, 1.55, 10),
    new THREE.MeshStandardMaterial({ color: tankCol, roughness: 0.5 })
  );
  tank.position.set((rng() - 0.5) * (width * 0.4), totalH + 1.4, (rng() - 0.5) * (depth * 0.35));
  g.add(tank);

  return g;
}

/**
 * 1- to 3-storey residential plaster/brick building with compound wall & gate
 */
export function createResidentialBuilding(
  textures: ProceduralTexturePack,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const floors = rng() > 0.55 ? 2 : rng() > 0.25 ? 1 : 3;
  const w = 7.5 + rng() * 3.5;
  const d = 6.2 + rng() * 2.5;
  const h = floors * 3.1;
  const wallMat =
    rng() > 0.45
      ? new THREE.MeshStandardMaterial({
          map: textures.buildingFacades[Math.floor(rng() * textures.buildingFacades.length)],
          roughness: 0.86,
        })
      : new THREE.MeshStandardMaterial({ map: textures.brickWall, roughness: 0.92 });

  const house = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  house.position.y = h / 2;
  g.add(house);

  // Flat concrete roof slab with parapet
  const slab = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, 0.45, d + 0.4),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88 })
  );
  slab.position.y = h + 0.2;
  g.add(slab);

  // Compound boundary wall & steel gate in front courtyard
  const boundaryMat = new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.9 });
  const frontL = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 1.45, 0.22), boundaryMat);
  frontL.position.set(-w * 0.35, 0.72, d / 2 + 2.6);
  g.add(frontL);
  const frontR = new THREE.Mesh(new THREE.BoxGeometry(w * 0.42, 1.45, 0.22), boundaryMat);
  frontR.position.set(w * 0.35, 0.72, d / 2 + 2.6);
  g.add(frontR);
  const gate = new THREE.Mesh(
    new THREE.BoxGeometry(w * 0.24, 1.5, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.6 })
  );
  gate.position.set(0, 0.75, d / 2 + 2.6);
  g.add(gate);

  return g;
}

/**
 * Local roadside tea stall / bazaar market shop with Bengali sign & umbrella
 */
export function createMarketStall(textures: ProceduralTexturePack, rng: () => number): THREE.Group {
  const g = new THREE.Group();
  const colors = [0x0284c7, 0xd97706, 0x059669, 0xe11d48, 0xf59e0b];
  const wallMat = new THREE.MeshStandardMaterial({
    color: colors[Math.floor(rng() * colors.length)],
    roughness: 0.82,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.tinRoof,
    roughness: 0.55,
    metalness: 0.35,
  });

  const w = 4.6 + rng() * 2.2;
  const d = 4.0 + rng() * 1.4;
  const h = 3.0;
  const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  base.position.y = h / 2;
  g.add(base);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.9, 0.16, d + 1.5), roofMat);
  roof.position.set(0, h + 0.28, 0.45);
  roof.rotation.x = 0.14;
  g.add(roof);

  // Shopfront shutter or open counter (mix open vs closed for authentic street life)
  const isClosed = rng() < 0.28;
  const shutter = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.78, 2.15),
    isClosed
      ? new THREE.MeshStandardMaterial({ map: textures.shutterDoor, roughness: 0.55, metalness: 0.45 })
      : new THREE.MeshStandardMaterial({ color: 0x261d17, roughness: 0.9 })
  );
  shutter.position.set(0, 1.15, d / 2 + 0.04);
  g.add(shutter);

  // Subtle concrete ground plinth so stall sits flush on ground
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(w + 0.4, 0.22, d + 0.5),
    new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.92 })
  );
  plinth.position.set(0, 0.11, 0.15);
  g.add(plinth);

  // Bengali shop signboard
  const signTex = textures.shopSigns[Math.floor(rng() * textures.shopSigns.length)];
  const sign = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 0.94, 0.72),
    new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.5 })
  );
  sign.position.set(0, h + 0.05, d / 2 + 0.85);
  g.add(sign);

  // Open shopfront display crates (fruits, vegetables, goods) & tea stall bench
  if (!isClosed && rng() < 0.75) {
    const crateCols = [0x22c55e, 0xf97316, 0xeab308, 0xef4444, 0x0ea5e9];
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 });
    for (let ci = -1; ci <= 1; ci += 2) {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.48, 0.62), woodMat);
      box.position.set(ci * (w * 0.22), 0.34, d / 2 + 0.55);
      g.add(box);
      const goods = new THREE.Mesh(
        new THREE.BoxGeometry(0.84, 0.2, 0.52),
        new THREE.MeshStandardMaterial({
          color: crateCols[Math.floor(rng() * crateCols.length)],
          roughness: 0.78,
        })
      );
      goods.position.set(ci * (w * 0.22), 0.62, d / 2 + 0.55);
      g.add(goods);
    }
  }

  // Colorful bazaar umbrella + wooden bench outside tea stalls
  if (rng() < 0.7) {
    const umbCol = rng() > 0.5 ? 0xef4444 : 0x2563eb;
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x3f2a1d })
    );
    pole.position.set(w * 0.52, 1.3, d * 0.62);
    g.add(pole);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(1.9, 0.78, 8),
      new THREE.MeshStandardMaterial({ color: umbCol, roughness: 0.75 })
    );
    canopy.position.set(w * 0.52, 2.72, d * 0.62);
    g.add(canopy);
  }
  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 0.42, 0.48),
    new THREE.MeshStandardMaterial({ color: 0x78350f, roughness: 0.9 })
  );
  bench.position.set(-w * 0.25, 0.21, d / 2 + 1.05);
  g.add(bench);

  return g;
}

/**
 * Covered Bangladeshi roadside Bus Stand shelter
 */
export function createBusStand(): THREE.Group {
  const g = new THREE.Group();
  const metalMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.45, metalness: 0.5 });
  const concMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.42 });

  const pad = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.2, 3.6), concMat);
  pad.position.y = 0.1;
  g.add(pad);

  const roof = new THREE.Mesh(new THREE.BoxGeometry(9.0, 0.28, 3.4), roofMat);
  roof.position.y = 3.25;
  g.add(roof);

  for (const px of [-3.9, 0, 3.9]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 3.2, 8), metalMat);
    col.position.set(px, 1.65, -1.25);
    g.add(col);
  }
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.1, 0.18), concMat);
  backWall.position.set(0, 1.25, -1.4);
  g.add(backWall);

  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.45, 0.58),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 })
  );
  bench.position.set(0, 0.42, -0.75);
  g.add(bench);

  return g;
}

/**
 * Proportional articulated Bangladeshi pedestrian figure grounded at y=0 for footpaths & markets.
 */
export function createPedestrian(rng: () => number): PedestrianRig {
  const group = new THREE.Group();
  const isFemale = rng() > 0.62;
  const shirtCols = [0x0284c7, 0xdc2626, 0x059669, 0xf59e0b, 0x7c3aed, 0xf1f5f9, 0x0f766e, 0xbe123c, 0x1d4ed8];
  const lowerCols = [0x1e3a8a, 0x0f766e, 0x334155, 0x7f1d1d, 0x166534, 0x475569, 0x3f2e21];
  const skinPalette = [0x8d5524, 0xa06434, 0x75441d, 0xb07544];
  const skinMat = new THREE.MeshStandardMaterial({
    color: skinPalette[Math.floor(rng() * skinPalette.length)],
    roughness: 0.84,
  });
  const topColor = shirtCols[Math.floor(rng() * shirtCols.length)];
  const topMat = new THREE.MeshStandardMaterial({
    color: topColor,
    roughness: 0.82,
  });
  const legMat = new THREE.MeshStandardMaterial({
    color: lowerCols[Math.floor(rng() * lowerCols.length)],
    roughness: 0.88,
  });
  const hairMat = new THREE.MeshStandardMaterial({
    color: 0x171412,
    roughness: 0.9,
  });
  const shoeMat = new THREE.MeshStandardMaterial({
    color: rng() > 0.4 ? 0x1f2937 : 0x5c3a21,
    roughness: 0.78,
  });

  // Hip base & slightly tapered natural torso
  const pelvis = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.2), legMat);
  pelvis.position.y = 0.88;
  group.add(pelvis);

  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(isFemale ? 0.15 : 0.19, isFemale ? 0.16 : 0.155, 0.48, 8),
    topMat
  );
  torso.scale.set(1.12, 1, 0.68);
  torso.position.y = 1.18;
  group.add(torso);

  // Subtle shoulders cap
  const shoulders = new THREE.Mesh(new THREE.BoxGeometry(isFemale ? 0.36 : 0.42, 0.1, 0.2), topMat);
  shoulders.position.y = 1.38;
  group.add(shoulders);

  // Traditional scarf / kurta hem accent for cultural authenticity
  if (isFemale) {
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 0.44, 8), topMat);
    skirt.position.y = 0.72;
    group.add(skirt);
    const dupatta = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.36, 0.22),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, roughness: 0.85 })
    );
    dupatta.position.set(0, 1.28, 0.01);
    dupatta.scale.set(1.06, 0.55, 1.04);
    group.add(dupatta);
  } else if (rng() > 0.52) {
    // Panjabi long tunic hem
    const hem = new THREE.Mesh(new THREE.CylinderGeometry(0.165, 0.195, 0.28, 8), topMat);
    hem.position.y = 0.86;
    group.add(hem);
  }

  // Neck + rounded head + hair / optional white cap (tupi)
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.062, 0.09, 7), skinMat);
  neck.position.y = 1.46;
  group.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 10, 9), skinMat);
  head.scale.set(0.95, 1.08, 1.02);
  head.position.y = 1.61;
  group.add(head);

  const hairCap = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.58),
    !isFemale && rng() > 0.78
      ? new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.85 })
      : isFemale
      ? new THREE.MeshStandardMaterial({ color: topColor, roughness: 0.86 })
      : hairMat
  );
  hairCap.position.set(0, 1.62, -0.008);
  group.add(hairCap);

  // Articulated legs grounded cleanly at y = 0 with feet/shoes
  const makeLeg = (xOff: number): THREE.Group => {
    const legPivot = new THREE.Group();
    legPivot.position.set(xOff, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.056, 0.4, 7), legMat);
    thigh.position.y = -0.2;
    legPivot.add(thigh);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.044, 0.37, 7), isFemale ? legMat : rng() > 0.4 ? legMat : skinMat);
    shin.position.y = -0.58;
    legPivot.add(shin);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.19), shoeMat);
    foot.position.set(0, -0.805, 0.04);
    legPivot.add(foot);

    return legPivot;
  };
  const leftLeg = makeLeg(-0.095);
  const rightLeg = makeLeg(0.095);
  group.add(leftLeg, rightLeg);

  // Articulated arms with sleeves + bare forearms/hands
  const makeArm = (xOff: number): THREE.Group => {
    const armPivot = new THREE.Group();
    armPivot.position.set(xOff, 1.37, 0);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.25, 7), topMat);
    upperArm.position.y = -0.125;
    armPivot.add(upperArm);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.036, 0.26, 7), skinMat);
    forearm.position.y = -0.37;
    armPivot.add(forearm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.038, 6, 6), skinMat);
    hand.position.y = -0.51;
    armPivot.add(hand);

    return armPivot;
  };
  const leftArm = makeArm(isFemale ? -0.21 : -0.245);
  const rightArm = makeArm(isFemale ? 0.21 : 0.245);
  group.add(leftArm, rightArm);

  // Subtle height variation so crowds feel organic
  const heightScale = (isFemale ? 0.92 : 0.96) + rng() * 0.12;
  group.scale.setScalar(heightScale);

  return {
    group,
    leftLeg,
    rightLeg,
    leftArm,
    rightArm,
    baseX: 0,
    baseZ: 0,
    dirX: 1,
    dirZ: 0,
    range: 8,
    speed: 1.05 + rng() * 0.55,
    phase: rng() * Math.PI * 2,
  };
}

/** Tall Bangladeshi Coconut Palm tree with curved bark trunk and alpha-cutout feathery fronds */
export function createCoconutPalm(rng: () => number, textures?: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const h = 9.2 + rng() * 4.8;
  const leanX = (rng() - 0.5) * 1.6;
  const leanZ = (rng() - 0.5) * 1.6;
  const trunkMat = new THREE.MeshStandardMaterial({
    color: textures ? 0xffffff : 0x6b5344,
    map: textures?.barkTex,
    roughness: 0.92,
  });
  const frondMat = new THREE.MeshStandardMaterial({
    color: rng() > 0.5 ? 0xeefce8 : 0xd9f99d,
    map: textures?.palmFrondTex,
    alphaTest: 0.38,
    roughness: 0.78,
    side: THREE.DoubleSide,
  });
  const segs = 4;
  let cx = 0;
  let cz = 0;
  let cy = 0;
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs;
    const t1 = (s + 1) / segs;
    const nx = leanX * t1 * t1;
    const nz = leanZ * t1 * t1;
    const ny = h * t1;
    const dx = nx - cx;
    const dy = ny - cy;
    const dz = nz - cz;
    const segLen = Math.hypot(dx, dy, dz);
    const rBot = 0.34 - t0 * 0.14;
    const rTop = 0.34 - t1 * 0.15;
    const seg = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, segLen + 0.14, 7), trunkMat);
    seg.position.set((cx + nx) * 0.5, (cy + ny) * 0.5, (cz + nz) * 0.5);
    seg.rotation.z = -Math.atan2(dx, dy);
    seg.rotation.x = Math.atan2(dz, dy);
    g.add(seg);
    cx = nx;
    cy = ny;
    cz = nz;
  }

  // Coconut cluster beneath crown
  const nutMat = new THREE.MeshStandardMaterial({ color: 0x5c7c28, roughness: 0.75 });
  for (let n = 0; n < 4; n++) {
    const na = (n / 4) * Math.PI * 2;
    const nut = new THREE.Mesh(new THREE.SphereGeometry(0.2, 6, 6), nutMat);
    nut.position.set(cx + Math.cos(na) * 0.28, cy - 0.32, cz + Math.sin(na) * 0.28);
    g.add(nut);
  }

  // Arched feathered alpha-cutout palm frond cards
  const frondCount = 9;
  const frondGeo = new THREE.PlaneGeometry(1.6, 4.4, 1, 3);
  const posAttr = frondGeo.attributes.position as THREE.BufferAttribute;
  for (let vi = 0; vi < posAttr.count; vi++) {
    const vz = posAttr.getY(vi) + 2.2;
    const u = vz / 4.4;
    const archY = Math.sin(u * Math.PI) * 0.72 - u * u * 1.45;
    posAttr.setXYZ(vi, posAttr.getX(vi), archY, vz);
  }
  frondGeo.computeVertexNormals();
  for (let i = 0; i < frondCount; i++) {
    const a = (i / frondCount) * Math.PI * 2 + rng() * 0.25;
    const frond = new THREE.Mesh(frondGeo, frondMat);
    frond.position.set(cx, cy, cz);
    frond.rotation.y = a;
    frond.rotation.x = -0.18 + (i % 3) * 0.14;
    g.add(frond);
  }
  return g;
}

/** Tropical Banana Plant cluster common in rural Manikganj with arched curved leaves */
export function createBananaCluster(rng: () => number, textures?: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x65a30d, roughness: 0.88 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0x4d9a2a,
    map: textures?.palmFrondTex,
    alphaTest: 0.25,
    roughness: 0.76,
    side: THREE.DoubleSide,
  });
  const leafGeo = new THREE.PlaneGeometry(0.95, 2.55, 1, 3);
  const posAttr = leafGeo.attributes.position as THREE.BufferAttribute;
  for (let vi = 0; vi < posAttr.count; vi++) {
    const u = (posAttr.getY(vi) + 1.275) / 2.55;
    posAttr.setXYZ(vi, posAttr.getX(vi), Math.sin(u * Math.PI) * 0.48 - u * u * 0.85, u * 2.55);
  }
  leafGeo.computeVertexNormals();

  const count = 2 + Math.floor(rng() * 2);
  for (let i = 0; i < count; i++) {
    const h = 2.5 + rng() * 1.4;
    const ox = (rng() - 0.5) * 1.4;
    const oz = (rng() - 0.5) * 1.4;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.19, h, 6), stemMat);
    stem.position.set(ox, h / 2, oz);
    g.add(stem);
    for (let j = 0; j < 5; j++) {
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.set(ox, h - 0.1, oz);
      leaf.rotation.y = (j / 5) * Math.PI * 2 + rng() * 0.45;
      leaf.rotation.x = 0.08 + (j % 2) * 0.2;
      g.add(leaf);
    }
  }
  return g;
}

/** Dense Bamboo grove cluster with arching segmented culms and layered alpha-cutout twig sprays */
export function createBambooCluster(rng: () => number, textures?: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const culmMat = new THREE.MeshStandardMaterial({ color: 0x6f8c3a, roughness: 0.72 });
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xd9f99d,
    map: textures?.leafClusterTex,
    alphaTest: 0.4,
    roughness: 0.82,
    side: THREE.DoubleSide,
  });
  const cardGeo = new THREE.PlaneGeometry(3.6, 3.2);
  for (let i = 0; i < 7; i++) {
    const h = 6.8 + rng() * 4.6;
    const ox = (rng() - 0.5) * 2.5;
    const oz = (rng() - 0.5) * 2.5;
    const tilt = (rng() - 0.5) * 0.24;
    const culm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.11, h, 5), culmMat);
    culm.position.set(ox, h / 2, oz);
    culm.rotation.z = tilt;
    culm.rotation.x = (rng() - 0.5) * 0.14;
    g.add(culm);
    if (i % 2 === 0) {
      const topX = ox - Math.sin(tilt) * h * 0.42;
      const topY = h * 0.82;
      for (let c = 0; c < 2; c++) {
        const card = new THREE.Mesh(cardGeo, leafMat);
        card.position.set(topX, topY, oz);
        card.rotation.y = c * Math.PI * 0.5 + rng() * 0.4;
        g.add(card);
      }
    }
  }
  return g;
}

/** Realistic broad-canopy Mango / Rain tree with branching bark trunk and layered alpha-cutout foliage cards */
export function createMangoTree(rng: () => number, textures?: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const s = 0.85 + rng() * 0.55;
  const trunkMat = new THREE.MeshStandardMaterial({
    color: textures ? 0xffffff : 0x5c4033,
    map: textures?.barkTex,
    roughness: 0.94,
  });
  const leafPalette = [0xffffff, 0xeefce8, 0xd9f99d, 0xbef264];
  const leafMat = new THREE.MeshStandardMaterial({
    color: leafPalette[Math.floor(rng() * leafPalette.length)],
    map: textures?.leafClusterTex,
    alphaTest: 0.42,
    roughness: 0.82,
    side: THREE.DoubleSide,
  });

  // Main tapered bark trunk + root flare
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26 * s, 0.56 * s, 4.4 * s, 7), trunkMat);
  trunk.position.y = 2.2 * s;
  g.add(trunk);

  // 3 outward structural branches supporting layered crossed leaf cluster cards (zero cartoon blobs!)
  const cardGeo = new THREE.PlaneGeometry(4.4 * s, 3.8 * s);
  const addFoliageCluster = (cx: number, cy: number, cz: number, scale: number) => {
    for (let c = 0; c < 3; c++) {
      const card = new THREE.Mesh(cardGeo, leafMat);
      card.position.set(cx, cy, cz);
      card.rotation.set((c - 1) * 0.28, (c / 3) * Math.PI + rng() * 0.3, (rng() - 0.5) * 0.2);
      card.scale.setScalar(scale);
      g.add(card);
    }
  };

  for (let b = 0; b < 3; b++) {
    const ba = (b / 3) * Math.PI * 2 + rng() * 0.5;
    const bx = Math.cos(ba) * 1.45 * s;
    const bz = Math.sin(ba) * 1.45 * s;
    const branch = new THREE.Mesh(new THREE.CylinderGeometry(0.11 * s, 0.2 * s, 2.7 * s, 5), trunkMat);
    branch.position.set(bx * 0.5, 4.2 * s, bz * 0.5);
    branch.rotation.z = -Math.cos(ba) * 0.58;
    branch.rotation.x = Math.sin(ba) * 0.58;
    g.add(branch);
    addFoliageCluster(bx * 1.15, (5.25 + rng() * 0.65) * s, bz * 1.15, 0.85 + rng() * 0.25);
  }
  addFoliageCluster(0, 6.25 * s, 0, 1.05);
  return g;
}

/** Rural village pond / pukur with earthen bank */
export function createPond(w: number, d: number, waterTex: THREE.CanvasTexture): THREE.Group {
  const g = new THREE.Group();
  const bank = new THREE.Mesh(
    new THREE.BoxGeometry(w + 2.8, 0.18, d + 2.8),
    new THREE.MeshStandardMaterial({ color: 0x6b5b43, roughness: 0.95 })
  );
  bank.position.y = 0.01;
  g.add(bank);
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(w, d),
    new THREE.MeshStandardMaterial({
      map: waterTex,
      roughness: 0.14,
      metalness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.145;
  g.add(pool);
  return g;
}

/**
 * Kaliganga Steel Arch Bridge
 */
export function createArchBridge(
  length: number,
  width: number,
  peakY: number,
  textures: ProceduralTexturePack
): THREE.Group {
  const group = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xb6bec8, roughness: 0.82, metalness: 0.08 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.36, metalness: 0.68 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.55 });
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.roadHighway,
    roughness: 0.82,
    metalness: 0.04,
  });

  const segments = 24;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const z0 = (t0 - 0.5) * length;
    const z1 = (t1 - 0.5) * length;
    const y0 = Math.sin(t0 * Math.PI) * peakY;
    const y1 = Math.sin(t1 * Math.PI) * peakY;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);

    const slab = new THREE.Mesh(new THREE.BoxGeometry(width + 1.4, 0.85, segLen + 0.15), concreteMat);
    slab.position.set(0, (y0 + y1) / 2 - 0.38, (z0 + z1) / 2);
    slab.rotation.x = -pitch;
    slab.receiveShadow = true;
    group.add(slab);

    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width, segLen + 0.12), roadMat);
    surface.position.set(0, (y0 + y1) / 2 + 0.06, (z0 + z1) / 2);
    surface.rotation.x = -Math.PI / 2 - pitch;
    surface.receiveShadow = true;
    group.add(surface);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, 1.05, segLen + 0.1), railMat);
      rail.position.set(side * (width / 2 + 0.45), (y0 + y1) / 2 + 0.55, (z0 + z1) / 2);
      rail.rotation.x = -pitch;
      group.add(rail);
    }
  }

  const archHalfSpan = length * 0.28;
  const archTopY = peakY + 22;
  for (const side of [-1, 1]) {
    const pts: THREE.Vector3[] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      const z = (u - 0.5) * archHalfSpan * 2;
      const y = peakY * 0.65 + Math.sin(u * Math.PI) * (archTopY - peakY * 0.65);
      pts.push(new THREE.Vector3(side * (width / 2 + 0.85), y, z));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, 28, 0.92, 8, false);
    const archMesh = new THREE.Mesh(tubeGeo, steelMat);
    group.add(archMesh);

    for (let i = 2; i < steps - 1; i += 2) {
      const u = i / steps;
      const z = (u - 0.5) * archHalfSpan * 2;
      const topY = peakY * 0.65 + Math.sin(u * Math.PI) * (archTopY - peakY * 0.65);
      const tDeck = z / length + 0.5;
      const botY = Math.sin(tDeck * Math.PI) * peakY;
      const h = Math.max(0.5, topY - botY);
      const hanger = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, h, 6), steelMat);
      hanger.position.set(side * (width / 2 + 0.85), botY + h / 2, z);
      group.add(hanger);
    }
  }

  for (let i = 4; i <= 20; i += 4) {
    const u = i / 24;
    const z = (u - 0.5) * archHalfSpan * 2;
    const y = peakY * 0.65 + Math.sin(u * Math.PI) * (archTopY - peakY * 0.65);
    const beam = new THREE.Mesh(new THREE.BoxGeometry(width + 2.2, 0.65, 0.65), steelMat);
    beam.position.set(0, y, z);
    group.add(beam);
  }

  for (const pz of [-archHalfSpan, 0, archHalfSpan]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(width + 4.2, 16, 4.2), concreteMat);
    pier.position.set(0, -4.5, pz);
    group.add(pier);
  }

  return group;
}

/**
 * Concrete district river bridge deck with parapet railings & piers
 * placed automatically where district roads cross the Kaliganga river.
 */
export function createConcreteBridge(
  length: number,
  width: number,
  peakY: number,
  textures: ProceduralTexturePack
): THREE.Group {
  const group = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.86, metalness: 0.05 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.7, metalness: 0.1 });
  const roadMat = new THREE.MeshStandardMaterial({
    map: textures.roadVillage,
    roughness: 0.84,
    metalness: 0.04,
  });

  const segments = 16;
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const z0 = (t0 - 0.5) * length;
    const z1 = (t1 - 0.5) * length;
    const y0 = Math.sin(t0 * Math.PI) * peakY;
    const y1 = Math.sin(t1 * Math.PI) * peakY;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const pitch = Math.atan2(y1 - y0, z1 - z0);

    const slab = new THREE.Mesh(new THREE.BoxGeometry(width + 1.2, 0.75, segLen + 0.16), concreteMat);
    slab.position.set(0, (y0 + y1) / 2 - 0.34, (z0 + z1) / 2);
    slab.rotation.x = -pitch;
    slab.receiveShadow = true;
    group.add(slab);

    const surface = new THREE.Mesh(new THREE.PlaneGeometry(width, segLen + 0.14), roadMat);
    surface.position.set(0, (y0 + y1) / 2 + 0.06, (z0 + z1) / 2);
    surface.rotation.x = -Math.PI / 2 - pitch;
    surface.receiveShadow = true;
    group.add(surface);

    for (const side of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.96, segLen + 0.1), railMat);
      rail.position.set(side * (width / 2 + 0.42), (y0 + y1) / 2 + 0.52, (z0 + z1) / 2);
      rail.rotation.x = -pitch;
      group.add(rail);
    }
  }

  for (const frac of [-0.28, 0, 0.28]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(width + 2.4, 12, 2.8), concreteMat);
    pier.position.set(0, -4.2, frac * length);
    group.add(pier);
  }
  return group;
}

/**
 * Manikganj Sadar Hospital landmark building
 */
export function createHospitalBuilding(textures: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const wallMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.78 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.55 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.48 });
  const winMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.22, metalness: 0.45 });
  const yardMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.92 });
  const boundaryMat = new THREE.MeshStandardMaterial({ color: 0xdbeafe, roughness: 0.85 });

  // Paved hospital campus courtyard & entry driveway
  const yard = new THREE.Mesh(new THREE.BoxGeometry(46, 0.16, 36), yardMat);
  yard.position.set(0, 0.08, 6);
  yard.receiveShadow = true;
  g.add(yard);

  // Low campus perimeter wall with wide open front Emergency Gate
  const backW = new THREE.Mesh(new THREE.BoxGeometry(46, 1.5, 0.45), boundaryMat);
  backW.position.set(0, 0.75, -12);
  g.add(backW);
  for (const sx of [-23, 23]) {
    const sideW = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.5, 36), boundaryMat);
    sideW.position.set(sx, 0.75, 6);
    g.add(sideW);
  }
  for (const side of [-1, 1]) {
    const fw = new THREE.Mesh(new THREE.BoxGeometry(15, 1.5, 0.45), boundaryMat);
    fw.position.set(side * 15.5, 0.75, 24);
    g.add(fw);
    const gatePost = new THREE.Mesh(new THREE.BoxGeometry(1.1, 3.6, 1.1), trimMat);
    gatePost.position.set(side * 7.8, 1.8, 24);
    g.add(gatePost);
  }

  // Main 3-storey Hospital Building
  const main = new THREE.Mesh(new THREE.BoxGeometry(34, 15, 14), wallMat);
  main.position.set(-2, 7.5, -2.5);
  g.add(main);

  // Roof parapet & rooftop water tanks
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(34.6, 0.7, 14.6), trimMat);
  parapet.position.set(-2, 15.2, -2.5);
  g.add(parapet);
  for (const tx of [-12, -8]) {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(0.9, 0.9, 1.7, 10),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.48 })
    );
    tank.position.set(tx, 16.3, -4);
    g.add(tank);
  }

  for (const y of [5, 10, 14.6]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(34.4, 0.55, 14.4), trimMat);
    band.position.set(-2, y, -2.5);
    g.add(band);
  }
  for (let row = 0; row < 3; row++) {
    for (let col = -5; col <= 4; col++) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(2.1, 1.8, 0.25), winMat);
      w.position.set(col * 3 + 0.2, 2.8 + row * 4.7, 4.6);
      g.add(w);
    }
  }
  // Crisp hospital banner on facade
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(31, 4.8),
    new THREE.MeshStandardMaterial({ map: textures.hospitalBanner, roughness: 0.5 })
  );
  banner.position.set(-2, 7.6, 4.75);
  g.add(banner);

  // Emergency Entrance Canopy with red cross emblem
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(11, 0.48, 5.8), trimMat);
  canopy.position.set(-2, 4.1, 7.3);
  g.add(canopy);
  const redStripe = new THREE.Mesh(new THREE.BoxGeometry(11.1, 0.22, 0.16), redMat);
  redStripe.position.set(-2, 4.25, 10.22);
  g.add(redStripe);
  for (const px of [-6.6, 2.6]) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 4.1, 8), wallMat);
    col.position.set(px, 2.05, 9.6);
    g.add(col);
  }

  // Painted Emergency Ambulance Bay pad
  const ambBayBorder = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 8.8),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, polygonOffset: true, polygonOffsetFactor: -1 })
  );
  ambBayBorder.rotation.x = -Math.PI / 2;
  ambBayBorder.position.set(-2, 0.17, 13.5);
  g.add(ambBayBorder);
  const ambBayInner = new THREE.Mesh(
    new THREE.PlaneGeometry(4.8, 8.0),
    yardMat
  );
  ambBayInner.rotation.x = -Math.PI / 2;
  ambBayInner.position.set(-2, 0.175, 13.5);
  g.add(ambBayInner);

  // Detailed composite parked Ambulance in the bay (white body, red stripe, blue/red roof beacon)
  const amb = new THREE.Group();
  const ambWhite = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.38, metalness: 0.15 });
  const ambBody = new THREE.Mesh(new THREE.BoxGeometry(2.15, 1.95, 4.8), ambWhite);
  ambBody.position.y = 1.45;
  amb.add(ambBody);
  const ambHood = new THREE.Mesh(new THREE.BoxGeometry(2.05, 1.05, 1.15), ambWhite);
  ambHood.position.set(0, 1.02, 2.85);
  amb.add(ambHood);
  const ambBand = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.28, 4.9), redMat);
  ambBand.position.set(0, 1.18, 0.02);
  amb.add(ambBand);
  const ambGlass = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.72, 0.14), winMat);
  ambGlass.position.set(0, 1.88, 2.42);
  amb.add(ambGlass);
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.7, 0.16), redMat);
  crossV.position.set(1.12, 1.72, -0.4);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.7), redMat);
  crossH.position.set(1.12, 1.72, -0.4);
  const crossV2 = crossV.clone();
  crossV2.position.x = -1.12;
  const crossH2 = crossH.clone();
  crossH2.position.x = -1.12;
  amb.add(crossV, crossH, crossV2, crossH2);
  const sirenRed = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.28), new THREE.MeshBasicMaterial({ color: 0xef4444 }));
  sirenRed.position.set(-0.35, 2.52, 1.65);
  const sirenBlue = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.28), new THREE.MeshBasicMaterial({ color: 0x3b82f6 }));
  sirenBlue.position.set(0.35, 2.52, 1.65);
  amb.add(sirenRed, sirenBlue);
  const tireMat = new THREE.MeshStandardMaterial({ color: 0x171717, roughness: 0.9 });
  for (const wx of [-1.05, 1.05]) {
    for (const wz of [-1.45, 2.05]) {
      const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 10), tireMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(wx, 0.42, wz);
      amb.add(wheel);
    }
  }
  amb.position.set(-2, 0.16, 13.5);
  amb.rotation.y = Math.PI * 0.08;
  g.add(amb);

  // Adjacent Pharmacy & Diagnostic Center Annex Wing on right side of courtyard
  const annex = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 4.4, 8.5),
    new THREE.MeshStandardMaterial({ color: 0xecfdf5, roughness: 0.82 })
  );
  annex.position.set(16.2, 2.2, 10.5);
  g.add(annex);
  const annexRoof = new THREE.Mesh(
    new THREE.BoxGeometry(11.1, 0.35, 9.2),
    new THREE.MeshStandardMaterial({ color: 0x065f46, roughness: 0.5 })
  );
  annexRoof.position.set(16.2, 4.55, 10.5);
  g.add(annexRoof);
  const clinicSign = new THREE.Mesh(
    new THREE.PlaneGeometry(10.2, 2.1),
    new THREE.MeshStandardMaterial({ map: textures.clinicBanner, roughness: 0.45 })
  );
  clinicSign.position.set(16.2, 3.35, 14.85);
  g.add(clinicSign);
  const annexShutter = new THREE.Mesh(
    new THREE.PlaneGeometry(7.2, 2.3),
    new THREE.MeshStandardMaterial({ map: textures.shutterDoor, roughness: 0.55, metalness: 0.4 })
  );
  annexShutter.position.set(16.2, 1.2, 14.78);
  g.add(annexShutter);

  // Waiting patient & visitor NPCs near Emergency & Pharmacy entrance
  const peds: PedestrianRig[] = [];
  let pSeed = 41;
  const prng = () => {
    pSeed = (pSeed * 1664525 + 1013904223) >>> 0;
    return pSeed / 4294967296;
  };
  const pedSpots: Array<[number, number, number]> = [
    [-11.5, 10.5, 0.3],
    [-9.8, 12.2, -0.4],
    [7.2, 11.4, -0.5],
    [13.8, 16.5, 0.1],
    [18.1, 16.2, -0.2],
  ];
  for (const [px, pz, ry] of pedSpots) {
    const ped = createPedestrian(prng);
    ped.baseX = px;
    ped.baseZ = pz;
    ped.dirX = Math.sin(ry);
    ped.dirZ = Math.cos(ry);
    ped.range = 1.6;
    ped.group.position.set(px, 0.16, pz);
    ped.group.rotation.y = ry;
    g.add(ped.group);
    peds.push(ped);
  }
  g.userData.pedestrians = peds;

  // Green courtyard shade trees & parked waiting rickshaw outside gate
  const leftTree = createMangoTree(prng, textures);
  leftTree.position.set(-18.5, 0.12, 17.5);
  leftTree.scale.setScalar(0.85);
  g.add(leftTree);

  const waitingRickshaw = createTrafficVehicleModel('rickshaw', textures, 3);
  waitingRickshaw.position.set(-12.5, 0.16, 20.5);
  waitingRickshaw.rotation.y = Math.PI * 0.42;
  g.add(waitingRickshaw);

  return g;
}

/**
 * Upgraded Bangladeshi multi-island Fuel & Service Station
 */
export function createFuelStation(textures: ProceduralTexturePack): THREE.Group {
  const g = new THREE.Group();
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.88 });
  const redMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.45 });
  const yellowMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.55 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.5 });

  // Expanded paved forecourt with separate entry & exit driving lanes
  const pad = new THREE.Mesh(new THREE.BoxGeometry(24, 0.16, 22), concreteMat);
  pad.position.y = 0.08;
  pad.receiveShadow = true;
  g.add(pad);

  // Subtle painted entry/exit lane dividers on forecourt
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, polygonOffset: true, polygonOffsetFactor: -1 });
  for (const lz of [-8.8, 8.8]) {
    const laneStripe = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.25), lineMat);
    laneStripe.rotation.x = -Math.PI / 2;
    laneStripe.position.set(0, 0.17, lz);
    g.add(laneStripe);
  }

  // Main canopy roof
  const roof = new THREE.Mesh(new THREE.BoxGeometry(16, 1.45, 13.5), whiteMat);
  roof.position.set(0, 6.2, 1.0);
  g.add(roof);
  const soffit = new THREE.Mesh(
    new THREE.BoxGeometry(15.6, 0.12, 13.1),
    new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4, emissive: 0x334155, emissiveIntensity: 0.25 })
  );
  soffit.position.set(0, 5.45, 1.0);
  g.add(soffit);

  const fasciaMat = new THREE.MeshStandardMaterial({ map: textures.fuelBanner, roughness: 0.4 });
  for (const rotY of [0, Math.PI, Math.PI / 2, -Math.PI / 2]) {
    const banner = new THREE.Mesh(
      new THREE.PlaneGeometry(rotY % Math.PI === 0 ? 16 : 13.5, 1.65),
      fasciaMat
    );
    banner.position.set(
      Math.sin(rotY) * (rotY % Math.PI === 0 ? 0 : 8.06),
      6.2,
      1.0 + Math.cos(rotY) * (rotY % Math.PI === 0 ? 6.81 : 0)
    );
    banner.rotation.y = rotY;
    g.add(banner);
  }

  // Canopy pillars with yellow protective safety bollards
  for (const px of [-6.0, 6.0]) {
    for (const pz of [-2.8, 4.8]) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.68, 6.2, 0.68), whiteMat);
      pillar.position.set(px, 3.1, pz);
      g.add(pillar);
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.58, 0.9, 8), yellowMat);
      collar.position.set(px, 0.55, pz);
      g.add(collar);
    }
  }

  // 3 Fuel Pump Islands (Diesel / Petrol / Octane) with dispenser screens & hose accents
  const headCols = [0x16a34a, 0xf59e0b, 0xdc2626];
  [-3.8, 0, 3.8].forEach((px, idx) => {
    const island = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.28, 3.8), redMat);
    island.position.set(px, 0.22, 1.0);
    g.add(island);
    const pump = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.9, 0.78), whiteMat);
    pump.position.set(px, 1.3, 1.0);
    g.add(pump);
    const screen = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 0.42, 0.82),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 })
    );
    screen.position.set(px, 1.55, 1.0);
    g.add(screen);
    const pumpTop = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.46, 0.82),
      new THREE.MeshStandardMaterial({ color: headCols[idx], roughness: 0.45 })
    );
    pumpTop.position.set(px, 2.15, 1.0);
    g.add(pumpTop);
  });

  // Back Service Office & Convenience Shop + Air/Water Bay
  const shop = new THREE.Mesh(
    new THREE.BoxGeometry(12.5, 3.8, 4.6),
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.75 })
  );
  shop.position.set(0, 1.9, -8.2);
  g.add(shop);
  const shopStripe = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.75, 4.7), redMat);
  shopStripe.position.set(0, 3.6, -8.2);
  g.add(shopStripe);
  const shopShutter = new THREE.Mesh(
    new THREE.PlaneGeometry(5.4, 2.3),
    new THREE.MeshStandardMaterial({ map: textures.shutterDoor, roughness: 0.5, metalness: 0.4 })
  );
  shopShutter.position.set(-2.5, 1.25, -5.85);
  g.add(shopShutter);
  const shopGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(3.8, 2.0),
    new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.15, metalness: 0.55 })
  );
  shopGlass.position.set(3.2, 1.55, -5.85);
  g.add(shopGlass);

  // Tall roadside Diesel / Petrol / Octane price totem signboard
  const totemPole = new THREE.Mesh(
    new THREE.BoxGeometry(0.32, 6.4, 0.32),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.55 })
  );
  totemPole.position.set(-9.8, 3.2, 8.6);
  g.add(totemPole);
  const totemMat = new THREE.MeshStandardMaterial({ map: textures.fuelTotemTex, roughness: 0.38 });
  const totemBoard = new THREE.Mesh(new THREE.BoxGeometry(2.6, 4.8, 0.34), [
    redMat,
    redMat,
    redMat,
    redMat,
    totemMat,
    totemMat,
  ]);
  totemBoard.position.set(-9.8, 5.2, 8.6);
  g.add(totemBoard);

  // Refuel zone ring guide (matches existing engine refuel detection)
  const bayMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
  });
  const bay = new THREE.Mesh(new THREE.RingGeometry(4.8, 5.4, 32), bayMat);
  bay.rotation.x = -Math.PI / 2;
  bay.position.set(0, 0.19, 1.0);
  g.add(bay);

  return g;
}

/**
 * Typical Bangladeshi rural tin-roof / brick house
 */
export function createVillageHouse(
  textures: ProceduralTexturePack,
  variant: 'brick' | 'tin' | 'shop'
): THREE.Group {
  const g = new THREE.Group();
  const wallMat =
    variant === 'brick'
      ? new THREE.MeshStandardMaterial({ map: textures.brickWall, roughness: 0.9 })
      : variant === 'shop'
      ? new THREE.MeshStandardMaterial({
          color: [0x0284c7, 0xd97706, 0x059669, 0xe11d48][Math.floor(Math.random() * 4)],
          roughness: 0.78,
        })
      : new THREE.MeshStandardMaterial({ color: 0xe7e5e4, roughness: 0.85 });

  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.tinRoof,
    roughness: 0.55,
    metalness: 0.35,
  });

  const w = variant === 'shop' ? 6.2 : 9.2;
  const d = variant === 'shop' ? 5.2 : 6.4;
  const h = variant === 'shop' ? 3.4 : 3.8;

  const base = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMat);
  base.position.y = h / 2;
  g.add(base);

  const slopeGeo = new THREE.BoxGeometry(w + 1.2, 0.18, d * 0.68);
  const roofL = new THREE.Mesh(slopeGeo, roofMat);
  roofL.position.set(0, h + 0.75, -d * 0.25);
  roofL.rotation.x = 0.36;
  g.add(roofL);

  const roofR = new THREE.Mesh(slopeGeo, roofMat);
  roofR.position.set(0, h + 0.75, d * 0.25);
  roofR.rotation.x = -0.36;
  g.add(roofR);

  const darkMat = new THREE.MeshStandardMaterial({ color: 0x3f2a1d, roughness: 0.9 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.2, 0.12), darkMat);
  door.position.set(0, 1.1, d / 2 + 0.04);
  g.add(door);

  if (variant === 'shop') {
    const umbCol = Math.random() > 0.5 ? 0xef4444 : 0x2563eb;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.8, 6), darkMat);
    pole.position.set(w * 0.55, 1.4, d * 0.65);
    g.add(pole);
    const canopy = new THREE.Mesh(
      new THREE.ConeGeometry(2.1, 0.85, 8),
      new THREE.MeshStandardMaterial({ color: umbCol, roughness: 0.75 })
    );
    canopy.position.set(w * 0.55, 2.95, d * 0.65);
    g.add(canopy);
  }

  return g;
}

/**
 * Overhead Highway Gantry sign (Manikganj ↑ | Dhaka ↑)
 */
export function createHighwayGantry(
  textures: ProceduralTexturePack,
  leftBn: string,
  leftEn: string,
  rightBn: string,
  rightEn: string,
  roadWidth: number
): THREE.Group {
  const g = new THREE.Group();
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.45, metalness: 0.65 });
  const span = roadWidth + 5.2;

  for (const sx of [-span / 2, span / 2]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 9.2, 8), steelMat);
    leg.position.set(sx, 4.6, 0);
    g.add(leg);
  }
  const crossbar = new THREE.Mesh(new THREE.BoxGeometry(span + 0.8, 0.55, 0.55), steelMat);
  crossbar.position.set(0, 8.6, 0);
  g.add(crossbar);

  const boardTex = textures.createGantryTexture(leftBn, leftEn, rightBn, rightEn);
  const boardMat = new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.45 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(12.2, 3.0, 0.25), [
    steelMat,
    steelMat,
    steelMat,
    steelMat,
    boardMat,
    boardMat,
  ]);
  board.position.set(0, 8.1, 0.25);
  g.add(board);

  return g;
}

/**
 * Blue Bangladesh highway directional roadside sign (Bengali & English)
 */
export function createRoadsideSign(
  textures: ProceduralTexturePack,
  lines: Array<{ bn: string; en: string; arrow?: '↑' | '←' | '→' }>
): THREE.Group {
  const g = new THREE.Group();
  const poleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6 });
  const redBandMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.6 });
  const boardH = lines.length * 1.15 + 0.3;

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.12, 4.2, 8), poleMat);
  pole.position.y = 2.1;
  g.add(pole);

  for (let i = 0; i < 3; i++) {
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.28, 8), redBandMat);
    band.position.y = 0.6 + i * 0.62;
    g.add(band);
  }

  const signTex = textures.createRoadSignTexture(lines);
  const signMat = new THREE.MeshStandardMaterial({ map: signTex, roughness: 0.45 });
  const board = new THREE.Mesh(new THREE.BoxGeometry(4.4, boardH, 0.14), [
    poleMat,
    poleMat,
    poleMat,
    poleMat,
    signMat,
    signMat,
  ]);
  board.position.set(0, 3.4 + boardH * 0.22, 0.08);
  g.add(board);

  return g;
}

/**
 * Traditional wooden Bangladeshi river boat drifting below the arch bridge
 */
export function createRiverBoat(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.88 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.9 });
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.85, 11.5), hullMat);
  hull.position.y = 0.2;
  g.add(hull);
  const bow = new THREE.Mesh(new THREE.ConeGeometry(1.45, 3.2, 4), hullMat);
  bow.rotation.x = Math.PI / 2;
  bow.rotation.y = Math.PI / 4;
  bow.position.set(0, 0.35, 7.1);
  g.add(bow);
  const cabin = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 4.6, 8, 1, false, 0, Math.PI), roofMat);
  cabin.rotation.z = Math.PI / 2;
  cabin.rotation.y = Math.PI / 2;
  cabin.position.set(0, 0.65, -0.4);
  g.add(cabin);
  return g;
}

/**
 * Iconic Manikganj District Steel Pedestrian Overpass spanning the highway
 * with twin concrete piers, staircase ramps on both shoulders, and dual-sided banner.
 */
export function createPedestrianOverpass(
  textures: ProceduralTexturePack,
  roadWidth: number
): THREE.Group {
  const g = new THREE.Group();
  const span = roadWidth + 5.6;
  const deckY = 6.9;
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.88, metalness: 0.05 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.48, metalness: 0.68 });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.62 });

  // Twin concrete support piers positioned outside the shoulders
  for (const sx of [-span / 2, span / 2]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(1.15, deckY + 0.5, 2.5), concreteMat);
    pier.position.set(sx, (deckY + 0.5) * 0.5, 0);
    pier.receiveShadow = true;
    g.add(pier);

    // Pedestal footing block
    const footing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.7, 3.0), concreteMat);
    footing.position.set(sx, 0.35, 0);
    g.add(footing);

    // Steel staircase ramp descending off to the side shoulder
    const stairLen = 9.4;
    const stair = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.38, stairLen), steelMat);
    stair.position.set(sx + (sx > 0 ? 1.55 : -1.55), deckY * 0.5, -2.8);
    stair.rotation.x = Math.atan2(deckY, stairLen * 0.82);
    g.add(stair);
    const stairRail = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.95, stairLen), railMat);
    stairRail.position.set(sx + (sx > 0 ? 2.2 : -2.2), deckY * 0.5 + 0.6, -2.8);
    stairRail.rotation.x = Math.atan2(deckY, stairLen * 0.82);
    g.add(stairRail);
  }

  // Horizontal walkway deck
  const deck = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.55, 2.6), steelMat);
  deck.position.set(0, deckY, 0);
  g.add(deck);

  // Side safety truss railings along the deck
  for (const sz of [-1.24, 1.24]) {
    const topRail = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.14, 0.12), railMat);
    topRail.position.set(0, deckY + 1.45, sz);
    g.add(topRail);
    const midRail = new THREE.Mesh(new THREE.BoxGeometry(span + 1.4, 0.1, 0.1), railMat);
    midRail.position.set(0, deckY + 0.88, sz);
    g.add(midRail);
    for (let px = -span / 2; px <= span / 2; px += 2.2) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.35, 0.12), railMat);
      post.position.set(px, deckY + 0.85, sz);
      g.add(post);
    }
  }

  // Prominent "Manikganj District · Bangladesh" overhead banner with flag emblem on both faces
  const bannerMat = new THREE.MeshStandardMaterial({
    map: textures.overpassBanner,
    roughness: 0.42,
    metalness: 0.08,
  });
  const bannerBox = new THREE.Mesh(new THREE.BoxGeometry(11.6, 2.15, 0.24), [
    steelMat,
    steelMat,
    steelMat,
    steelMat,
    bannerMat,
    bannerMat,
  ]);
  bannerBox.position.set(0, deckY + 0.92, 1.36);
  g.add(bannerBox);

  const bannerBack = bannerBox.clone();
  bannerBack.position.set(0, deckY + 0.92, -1.36);
  bannerBack.rotation.y = Math.PI;
  g.add(bannerBack);

  return g;
}

/**
 * Iconic Manikganj Sadar Gol Chattor (Roundabout) with asphalt ring markings,
 * alternating black-and-white curbstones, landscaped turf mound, flower beds,
 * stepped monument pillar with Bangladesh green/red emblem, palms & bollards.
 */
export function createManikganjRoundabout(
  textures: ProceduralTexturePack,
  outerRadius = 22,
  islandRadius = 8.2
): THREE.Group {
  const g = new THREE.Group();

  // Outer paved circular asphalt apron
  const asphalt = new THREE.Mesh(
    new THREE.CircleGeometry(outerRadius, 40),
    new THREE.MeshStandardMaterial({
      color: 0x353c46,
      roughness: 0.88,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.y = 0.14;
  asphalt.receiveShadow = true;
  g.add(asphalt);

  // Dashed white lane divider ring halfway around the roundabout roadway
  const laneMarkMat = new THREE.MeshBasicMaterial({
    color: 0xf1f5f9,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  const laneR = (outerRadius + islandRadius) * 0.5;
  const dashCount = 24;
  for (let i = 0; i < dashCount; i++) {
    const ang = (i / dashCount) * Math.PI * 2;
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 2.3), laneMarkMat);
    dash.rotation.x = -Math.PI / 2;
    dash.rotation.z = -ang;
    dash.position.set(Math.sin(ang) * laneR, 0.155, Math.cos(ang) * laneR);
    g.add(dash);
  }

  // Painted yellow inner safety ring line
  const innerLine = new THREE.Mesh(
    new THREE.RingGeometry(islandRadius + 0.45, islandRadius + 0.82, 36),
    new THREE.MeshBasicMaterial({ color: 0xfacc15, polygonOffset: true, polygonOffsetFactor: -4 })
  );
  innerLine.rotation.x = -Math.PI / 2;
  innerLine.position.y = 0.155;
  g.add(innerLine);

  // Alternating black-and-white curbstones around the central island (classic BD Gol Chattor!)
  const whiteCurb = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 });
  const darkCurb = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const curbBlocks = 28;
  for (let i = 0; i < curbBlocks; i++) {
    const ang = (i / curbBlocks) * Math.PI * 2;
    const blk = new THREE.Mesh(
      new THREE.BoxGeometry(1.75, 0.5, 0.58),
      i % 2 === 0 ? whiteCurb : darkCurb
    );
    blk.position.set(Math.sin(ang) * (islandRadius - 0.15), 0.28, Math.cos(ang) * (islandRadius - 0.15));
    blk.rotation.y = ang;
    g.add(blk);
  }

  // Lush raised landscaped lawn island
  const turf = new THREE.Mesh(
    new THREE.CylinderGeometry(islandRadius - 0.65, islandRadius - 0.25, 0.42, 32),
    new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.94 })
  );
  turf.position.y = 0.24;
  turf.receiveShadow = true;
  g.add(turf);

  // Ornamental flower bed ring
  const flowerCols = [0xef4444, 0xfacc15, 0xf97316, 0xf472b6];
  for (let i = 0; i < 16; i++) {
    const ang = (i / 16) * Math.PI * 2;
    const bed = new THREE.Mesh(
      new THREE.CylinderGeometry(0.62, 0.72, 0.34, 8),
      new THREE.MeshStandardMaterial({ color: flowerCols[i % flowerCols.length], roughness: 0.85 })
    );
    bed.position.set(Math.sin(ang) * (islandRadius - 2.3), 0.52, Math.cos(ang) * (islandRadius - 2.3));
    g.add(bed);
  }

  // Stepped central Gol Chattor monument with BD green & red motifs
  const concMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.72 });
  const bdGreen = new THREE.MeshStandardMaterial({ color: 0x006a4e, roughness: 0.55 });
  const bdRed = new THREE.MeshStandardMaterial({ color: 0xf42a41, roughness: 0.48 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, roughness: 0.35, metalness: 0.65 });

  const plinth1 = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 3.6, 0.65, 8), concMat);
  plinth1.position.y = 0.75;
  const plinth2 = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.5, 0.9, 8), bdGreen);
  plinth2.position.y = 1.5;
  const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 1.15, 4.6, 6), concMat);
  spire.position.y = 4.2;
  const sunDisc = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 12), bdRed);
  sunDisc.scale.set(1, 1, 0.42);
  sunDisc.position.y = 6.9;
  const finial = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 8), goldMat);
  finial.position.y = 8.15;
  g.add(plinth1, plinth2, spire, sunDisc, finial);

  // Ornamental decorative arches around the central pedestal
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 3.2, 1.1), bdGreen);
    fin.position.set(Math.sin(ang) * 1.45, 3.1, Math.cos(ang) * 1.45);
    fin.rotation.y = ang;
    g.add(fin);
  }

  // 4 compact ornamental palm trees & glowing streetlamp bollards
  let s = 17;
  const rng = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2;
    const palm = createCoconutPalm(rng, textures);
    palm.scale.setScalar(0.58);
    palm.position.set(Math.sin(ang) * 4.6, 0.35, Math.cos(ang) * 4.6);
    g.add(palm);

    const lampPost = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.11, 2.4, 6),
      darkCurb
    );
    lampPost.position.set(Math.sin(ang + 0.39) * 6.8, 1.5, Math.cos(ang + 0.39) * 6.8);
    const globe = new THREE.Mesh(
      new THREE.SphereGeometry(0.26, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfef08a })
    );
    globe.position.set(Math.sin(ang + 0.39) * 6.8, 2.85, Math.cos(ang + 0.39) * 6.8);
    g.add(lampPost, globe);
  }

  return g;
}

/**
 * Compact landscaped traffic island for secondary upazila hubs
 */
export function createCompactRoundaboutIsland(islandRadius = 4.2): THREE.Group {
  const g = new THREE.Group();
  const whiteCurb = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.72 });
  const darkCurb = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.78 });
  const segs = 14;
  for (let i = 0; i < segs; i++) {
    const ang = (i / segs) * Math.PI * 2;
    const blk = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.42, 0.48),
      i % 2 === 0 ? whiteCurb : darkCurb
    );
    blk.position.set(Math.sin(ang) * islandRadius, 0.24, Math.cos(ang) * islandRadius);
    blk.rotation.y = ang;
    g.add(blk);
  }
  const turf = new THREE.Mesh(
    new THREE.CylinderGeometry(islandRadius - 0.3, islandRadius - 0.1, 0.36, 20),
    new THREE.MeshStandardMaterial({ color: 0x2f7d32, roughness: 0.94 })
  );
  turf.position.y = 0.2;
  g.add(turf);
  const centerPillar = new THREE.Mesh(
    new THREE.CylinderGeometry(0.45, 0.7, 2.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x006a4e, roughness: 0.6 })
  );
  centerPillar.position.y = 1.4;
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(0.4, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0xfef08a })
  );
  globe.position.y = 2.75;
  g.add(centerPillar, globe);
  return g;
}

/**
 * Bustling Manikganj Sadar Bus Stand Terminal Complex:
 * - Wide concrete apron with 4 painted angled Bus Bays & boarding island
 * - Multi-bay covered passenger terminal shed with Bengali/English signboard
 * - Ticket counters, dispatch office, tea/fruit/snack stalls with umbrellas
 * - Parked local & intercity Bangladeshi buses + waiting CNG & rickshaws
 * - Grounded animated passenger & helper NPCs (returned in userData.pedestrians)
 */
export function createBusStandComplex(
  textures: ProceduralTexturePack,
  rng: () => number
): THREE.Group {
  const g = new THREE.Group();
  const concMat = new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.92 });
  const platMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.86 });
  const blueMat = new THREE.MeshStandardMaterial({ color: 0x0f3d7a, roughness: 0.45, metalness: 0.3 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.44, metalness: 0.35 });
  const lineMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, polygonOffset: true, polygonOffsetFactor: -1 });

  // Terminal apron (46m wide x 30m deep)
  const apron = new THREE.Mesh(new THREE.BoxGeometry(46, 0.16, 30), concMat);
  apron.position.y = 0.08;
  apron.receiveShadow = true;
  g.add(apron);

  // Raised Passenger Boarding Platform running along the rear
  const platform = new THREE.Mesh(new THREE.BoxGeometry(42, 0.34, 6.2), platMat);
  platform.position.set(0, 0.22, -10.8);
  platform.receiveShadow = true;
  g.add(platform);

  // Multi-bay covered terminal shed over the boarding platform
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(36, 0.38, 6.8), roofMat);
  canopy.position.set(0, 4.65, -10.8);
  g.add(canopy);
  for (let px = -16; px <= 16; px += 8) {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.18, 4.4, 8), blueMat);
    col.position.set(px, 2.4, -12.6);
    g.add(col);
    const colF = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.16, 4.4, 8), blueMat);
    colF.position.set(px, 2.4, -8.4);
    g.add(colF);
  }

  // Prominent Bus Stand Header Signboard facing the main road (+Z)
  const bannerMat = new THREE.MeshStandardMaterial({ map: textures.busStandBanner, roughness: 0.42 });
  const signBoard = new THREE.Mesh(new THREE.BoxGeometry(20, 2.6, 0.3), [
    blueMat,
    blueMat,
    blueMat,
    blueMat,
    bannerMat,
    bannerMat,
  ]);
  signBoard.position.set(0, 5.9, -7.55);
  g.add(signBoard);

  // Row of Ticket Counters & Dispatch Office behind the platform
  const counterCols = [0x1d4ed8, 0x059669, 0xd97706, 0xdc2626];
  for (let i = 0; i < 4; i++) {
    const cx = -12 + i * 8;
    const booth = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 3.1, 3.2),
      new THREE.MeshStandardMaterial({ color: counterCols[i], roughness: 0.72 })
    );
    booth.position.set(cx, 1.85, -12.2);
    g.add(booth);
    const windowSlit = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.15),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.25 })
    );
    windowSlit.position.set(cx, 2.0, -10.58);
    g.add(windowSlit);
    const sign = new THREE.Mesh(
      new THREE.PlaneGeometry(4.8, 0.85),
      new THREE.MeshStandardMaterial({
        map: textures.shopSigns[(i * 3) % textures.shopSigns.length],
        roughness: 0.5,
      })
    );
    sign.position.set(cx, 3.05, -10.56);
    g.add(sign);
  }

  // Passenger benches along platform
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 });
  for (const bx of [-13, -4.5, 4.5, 13]) {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.48, 0.65), benchMat);
    bench.position.set(bx, 0.62, -9.2);
    g.add(bench);
  }

  // Painted yellow Bus Bays (4 dedicated bays so buses never block the main road)
  const bayXs = [-14.5, -5.0, 4.5, 14.0];
  bayXs.forEach((bx) => {
    const leftL = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 12.5), lineMat);
    leftL.rotation.x = -Math.PI / 2;
    leftL.position.set(bx - 2.3, 0.17, 1.2);
    const rightL = leftL.clone();
    rightL.position.x = bx + 2.3;
    const stopL = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.3), lineMat);
    stopL.rotation.x = -Math.PI / 2;
    stopL.position.set(bx, 0.17, -4.9);
    g.add(leftL, rightL, stopL);
  });

  // Park 3 detailed Bangladeshi buses inside the bays (leaving 1 bay open for realism)
  const busSeeds = [1, 2, 4];
  [0, 1, 3].forEach((bayIdx, i) => {
    const bus = createTrafficVehicleModel('bus', textures, busSeeds[i]);
    bus.position.set(bayXs[bayIdx], 0.16, 1.0);
    bus.rotation.y = Math.PI; // Facing outward toward exit lane (+Z)
    g.add(bus);
  });

  // Waiting local CNG & rickshaws off to the side taxi pocket
  const cng1 = createTrafficVehicleModel('cng', textures, 2);
  cng1.position.set(-19.5, 0.16, 8.2);
  cng1.rotation.y = 0.25;
  const rk1 = createTrafficVehicleModel('rickshaw', textures, 5);
  rk1.position.set(19.6, 0.16, 8.0);
  rk1.rotation.y = -0.3;
  const moto1 = createTrafficVehicleModel('motorcycle', textures, 1);
  moto1.position.set(16.2, 0.16, 10.6);
  moto1.rotation.y = -0.8;
  g.add(cng1, rk1, moto1);

  // Flanking tea stall & fruit/snack kiosk at the edges of the bus stand
  const teaStall = createMarketStall(textures, rng);
  teaStall.position.set(-20.0, 0.16, -2.5);
  teaStall.rotation.y = Math.PI / 2;
  teaStall.scale.setScalar(0.92);
  g.add(teaStall);

  const snackStall = createMarketStall(textures, rng);
  snackStall.position.set(20.0, 0.16, -2.5);
  snackStall.rotation.y = -Math.PI / 2;
  snackStall.scale.setScalar(0.92);
  g.add(snackStall);

  // Grounded waiting passengers, bus helpers & vendors
  const peds: PedestrianRig[] = [];
  const passengerPositions: Array<[number, number, number, number]> = [
    [-14.2, -7.8, 0.1, 1.8],
    [-12.4, -7.2, -0.3, 1.4],
    [-6.0, -7.6, 0.2, 2.2],
    [-3.2, -7.4, -0.2, 1.5],
    [3.5, -7.8, 0.0, 2.0],
    [5.8, -7.1, 0.4, 1.4],
    [12.8, -7.5, -0.1, 1.9],
    [-16.8, 2.8, 1.2, 1.2],
    [-1.2, 2.5, -1.1, 1.5],
    [11.2, 3.2, 0.7, 1.3],
  ];
  for (const [px, pz, ry, range] of passengerPositions) {
    const ped = createPedestrian(rng);
    ped.baseX = px;
    ped.baseZ = pz;
    ped.dirX = Math.cos(ry);
    ped.dirZ = Math.sin(ry);
    ped.range = range;
    ped.speed = 0.75 + rng() * 0.4;
    ped.group.position.set(px, 0.39, pz);
    ped.group.rotation.y = ry;
    g.add(ped.group);
    peds.push(ped);
  }
  g.userData.pedestrians = peds;

  return g;
}
