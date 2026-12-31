import * as THREE from 'three';
import { LOGISTICS_FACILITIES } from '../data/facilities';
import {
  distanceToNearestRoad,
  isOnAnyBridge,
  MAP_EDGES,
  MAP_NODES,
  MAP_WORLD_BOUNDS,
  NODE_MAP,
  RIVER_PATH,
} from '../data/manikganjMap';
import { GraphicsQuality } from '../types/game';
import {
  buildCropFieldPlot,
  createSharedCropAssets,
  pickCropKindForChunk,
  SharedCropAssets,
} from './cropFields';
import {
  createBambooCluster,
  createBananaCluster,
  createBusStand,
  createCoconutPalm,
  createMangoTree,
  createMarketStall,
  createPedestrian,
  createPond,
  createResidentialBuilding,
  createTrafficVehicleModel,
  createUrbanBuilding,
  createVillageHouse,
  PedestrianRig,
} from './models';
import { ProceduralTexturePack } from './textures';
import {
  pickTreeSpriteForZone,
  SpriteInstanceTransform,
  TreeSpriteKey,
  TreeSpriteLibrary,
} from './treeSprites';

export interface ChunkCollider {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
}

interface WorldChunk {
  key: string;
  cx: number;
  cz: number;
  group: THREE.Group;
  colliders: ChunkCollider[];
  pedestrians: PedestrianRig[];
}

export const CHUNK_SIZE = 220;

/** Deterministic seeded PRNG so every chunk looks consistent across visits */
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

function hashChunk(cx: number, cz: number): number {
  return ((cx * 73856093) ^ (cz * 19349663) ^ 0x9e3779b9) >>> 0;
}

function distanceToRiver(x: number, z: number): number {
  let minD = Infinity;
  for (let i = 0; i < RIVER_PATH.length - 1; i++) {
    const a = RIVER_PATH[i];
    const b = RIVER_PATH[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / lenSq));
    const d = Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)) - (a.width * (1 - t) + b.width * t) * 0.5;
    if (d < minD) minD = d;
  }
  return minD;
}

/**
 * Dynamic Chunk-Based World Scenery Manager for ManikganjSimulator.
 * Keeps the road network & A* navigation globally resident while lazily building
 * and disposing rich urban/market/residential/rural Bangladeshi scenery around the truck.
 */
export class ChunkManager {
  private scene: THREE.Scene;
  private textures: ProceduralTexturePack;
  private fuelStations: Array<{ x: number; z: number }>;
  private landmarkExclusions: Array<{ x: number; z: number; radius: number }>;
  private allowShadows: boolean;
  private chunks = new Map<string, WorldChunk>();
  private lastCenterKey = '';
  private activeRadius = 2;
  private isLowGraphics = false;
  private sharedMaterials = new Set<THREE.Material>();
  private sharedGeometries = new Set<THREE.BufferGeometry>();
  private cropMatSet: Set<THREE.Material>;
  private cachedColliders: ChunkCollider[] = [];
  private collidersDirty = true;
  private milestoneBaseGeo: THREE.BoxGeometry;
  private milestoneTopGeo: THREE.BoxGeometry;
  private fenceGeo: THREE.BoxGeometry;
  private poleMastGeo: THREE.CylinderGeometry;
  private poleCrossGeo: THREE.BoxGeometry;
  private poleInsGeo: THREE.CylinderGeometry;
  private cropAssets: SharedCropAssets;
  private sidewalkMat: THREE.MeshStandardMaterial;
  private paddyMat: THREE.MeshStandardMaterial;
  private milestoneBaseMat: THREE.MeshStandardMaterial;
  private milestoneTopMat: THREE.MeshStandardMaterial;
  private poleMat: THREE.MeshStandardMaterial;
  private insulatorMat: THREE.MeshStandardMaterial;
  private wireMat: THREE.LineBasicMaterial;
  private fenceMat: THREE.MeshStandardMaterial;
  private treeSprites: TreeSpriteLibrary;

  constructor(
    scene: THREE.Scene,
    textures: ProceduralTexturePack,
    fuelStations: Array<{ x: number; z: number }>,
    graphics: GraphicsQuality,
    allowShadows: boolean,
    landmarkExclusions: Array<{ x: number; z: number; radius: number }> = [],
    maxAnisotropy = 4
  ) {
    this.scene = scene;
    this.textures = textures;
    this.fuelStations = fuelStations;
    this.landmarkExclusions = landmarkExclusions;
    this.allowShadows = allowShadows;
    this.treeSprites = new TreeSpriteLibrary(maxAnisotropy);
    this.cropAssets = createSharedCropAssets(this.textures);
    this.sidewalkMat = new THREE.MeshStandardMaterial({
      map: this.textures.sidewalkConcrete,
      roughness: 0.92,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.paddyMat = new THREE.MeshStandardMaterial({
      map: this.textures.ricePaddy,
      roughness: 0.95,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.milestoneBaseMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3cb,
      roughness: 0.9,
    });
    this.milestoneTopMat = new THREE.MeshStandardMaterial({
      color: 0xd9a82b,
      roughness: 0.78,
    });
    this.poleMat = new THREE.MeshStandardMaterial({
      color: 0x8b8e8f,
      roughness: 0.88,
    });
    this.insulatorMat = new THREE.MeshStandardMaterial({
      color: 0x7c2d12,
      roughness: 0.35,
      metalness: 0.15,
    });
    this.wireMat = new THREE.LineBasicMaterial({
      color: 0x1e293b,
      transparent: true,
      opacity: 0.82,
    });
    this.fenceMat = new THREE.MeshStandardMaterial({
      color: 0x8d7a58,
      roughness: 0.94,
    });
    this.sharedMaterials.add(this.sidewalkMat);
    this.sharedMaterials.add(this.paddyMat);
    this.sharedMaterials.add(this.milestoneBaseMat);
    this.sharedMaterials.add(this.milestoneTopMat);
    this.sharedMaterials.add(this.poleMat);
    this.sharedMaterials.add(this.insulatorMat);
    this.sharedMaterials.add(this.wireMat);
    this.sharedMaterials.add(this.fenceMat);
    this.cropMatSet = new Set<THREE.Material>([
      ...Object.values(this.cropAssets.groundMats),
      this.cropAssets.bundMat,
      this.cropAssets.riceMatSeedling,
      this.cropAssets.riceMatMature,
      this.cropAssets.riceMatGolden,
      this.cropAssets.juteStemMat,
      this.cropAssets.juteLeafMat,
      this.cropAssets.maizeStalkMat,
      this.cropAssets.maizeEarMat,
      this.cropAssets.mustardMat,
      this.cropAssets.vegMat,
      this.cropAssets.pulseMat,
    ]);
    this.milestoneBaseGeo = new THREE.BoxGeometry(0.42, 0.72, 0.22);
    this.milestoneTopGeo = new THREE.BoxGeometry(0.44, 0.26, 0.24);
    this.fenceGeo = new THREE.BoxGeometry(0.14, 1.25, 6.2);
    this.poleMastGeo = new THREE.CylinderGeometry(0.11, 0.15, 8.2, 6);
    this.poleCrossGeo = new THREE.BoxGeometry(2.3, 0.14, 0.14);
    this.poleInsGeo = new THREE.CylinderGeometry(0.06, 0.08, 0.22, 6);
    this.sharedGeometries.add(this.milestoneBaseGeo);
    this.sharedGeometries.add(this.milestoneTopGeo);
    this.sharedGeometries.add(this.fenceGeo);
    this.sharedGeometries.add(this.poleMastGeo);
    this.sharedGeometries.add(this.poleCrossGeo);
    this.sharedGeometries.add(this.poleInsGeo);
    this.setGraphicsQuality(graphics);
  }

  public setGraphicsQuality(graphics: GraphicsQuality) {
    // Balanced chunk radius prevents excessive 49-chunk rebuild stalls on mobile while keeping rich horizon density
    this.isLowGraphics = graphics === 'low';
    this.activeRadius = graphics === 'low' ? 1 : 2;
    this.lastCenterKey = '';
  }

  private isExcluded(x: number, z: number, minRoadPad = 4.0): boolean {
    if (distanceToRiver(x, z) < 16) return true;
    if (isOnAnyBridge(x, z)) return true;
    // Manikganj Sadar Hospital, Bus Stand, Roundabouts & secondary hub islands
    for (let i = 0; i < this.landmarkExclusions.length; i++) {
      const ex = this.landmarkExclusions[i];
      if (Math.hypot(x - ex.x, z - ex.z) < ex.radius) return true;
    }
    const sadar = NODE_MAP.manikganj_sadar;
    if (sadar && Math.hypot(x - (sadar.x + 32), z - (sadar.z - 40)) < 36) return true;
    // Keep all bounded gameplay logistics facilities & driveways completely clear!
    for (let i = 0; i < LOGISTICS_FACILITIES.length; i++) {
      const f = LOGISTICS_FACILITIES[i];
      if (Math.hypot(x - f.x, z - f.z) < Math.max(f.width, f.depth) * 0.65 + 4) return true;
    }
    for (const fs of this.fuelStations) {
      if (Math.hypot(x - fs.x, z - fs.z) < 24) return true;
    }
    // Keep circular junction pads clear across all 65 unions & upazilas
    for (const n of MAP_NODES) {
      if (n.type === 'bridge') continue;
      const padR =
        n.id === 'manikganj_sadar'
          ? 24.0
          : n.type === 'upazila'
          ? 18.0
          : n.type === 'union'
          ? 11.5
          : 10.5;
      if (Math.hypot(x - n.x, z - n.z) < padR + minRoadPad * 0.4) return true;
    }
    const near = distanceToNearestRoad(x, z);
    if (near.distance < near.edge.width * 0.5 + minRoadPad) return true;
    return false;
  }

  /**
   * Classifies any world point into urban town core, market center, residential transition, or rural farmland
   * so interior town blocks fill with real houses & shops (NEVER empty grass or rice paddies in city centers!).
   */
  private classifyZone(x: number, z: number): 'urban' | 'market' | 'transition' | 'rural' {
    let minUrban = Infinity;
    let minMarket = Infinity;
    for (let i = 0; i < MAP_NODES.length; i++) {
      const n = MAP_NODES[i];
      if (n.type === 'bridge') continue;
      const d = Math.hypot(x - n.x, z - n.z);
      if (n.envType === 'urban' && d < minUrban) minUrban = d;
      else if (n.envType === 'market' && d < minMarket) minMarket = d;
    }
    if (minUrban < 125) return 'urban';
    if (minMarket < 82) return 'market';
    if (minUrban < 195 || minMarket < 130) return 'transition';
    return 'rural';
  }

  private buildChunk(cx: number, cz: number): WorldChunk {
    const key = `${cx},${cz}`;
    const group = new THREE.Group();
    const colliders: ChunkCollider[] = [];
    const pedestrians: PedestrianRig[] = [];
    const spriteBuckets = new Map<TreeSpriteKey, SpriteInstanceTransform[]>();
    const rng = mulberry32(hashChunk(cx, cz));

    const queueSprite = (
      key: TreeSpriteKey,
      x: number,
      z: number,
      rotY: number,
      scale: number
    ) => {
      const tintChoices = [0xffffff, 0xf6fff2, 0xecfce6, 0xfffdf2];
      const tintHex = tintChoices[Math.floor(rng() * tintChoices.length)];
      let list = spriteBuckets.get(key);
      if (!list) {
        list = [];
        spriteBuckets.set(key, list);
      }
      list.push({ x, z, rotY, scale, tintHex });
    };

    const minX = cx * CHUNK_SIZE;
    const maxX = minX + CHUNK_SIZE;
    const minZ = cz * CHUNK_SIZE;
    const maxZ = minZ + CHUNK_SIZE;

    const sidewalkMat = this.sidewalkMat;

    // 1. Place roadside environment matching every edge intersecting this chunk (AABB-culled + t-range clipped!)
    const pad = 42;
    for (const edge of MAP_EDGES) {
      if (edge.isBridge) continue;
      const a = NODE_MAP[edge.from];
      const b = NODE_MAP[edge.to];
      if (!a || !b) continue;
      const eMinX = Math.min(a.x, b.x) - pad;
      const eMaxX = Math.max(a.x, b.x) + pad;
      const eMinZ = Math.min(a.z, b.z) - pad;
      const eMaxZ = Math.max(a.z, b.z) + pad;
      if (eMaxX < minX || eMinX > maxX || eMaxZ < minZ || eMinZ > maxZ) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const dirX = dx / len;
      const dirZ = dz / len;

      const env = edge.envType;
      const step =
        env === 'urban'
          ? 28
          : env === 'market'
          ? 22
          : env === 'residential'
          ? 34
          : env === 'highway'
          ? 52
          : 44;
      const count = Math.max(1, Math.floor(len / step));

      // Compute tight index bounds [iStart..iEnd] where segment actually overlaps chunk AABB
      let tLo = 0;
      let tHi = 1;
      if (Math.abs(dx) > 0.001) {
        const tx1 = (minX - 16 - a.x) / dx;
        const tx2 = (maxX + 16 - a.x) / dx;
        tLo = Math.max(tLo, Math.min(tx1, tx2));
        tHi = Math.min(tHi, Math.max(tx1, tx2));
      } else if (a.x < minX - 16 || a.x > maxX + 16) {
        continue;
      }
      if (Math.abs(dz) > 0.001) {
        const tz1 = (minZ - 16 - a.z) / dz;
        const tz2 = (maxZ + 16 - a.z) / dz;
        tLo = Math.max(tLo, Math.min(tz1, tz2));
        tHi = Math.min(tHi, Math.max(tz1, tz2));
      } else if (a.z < minZ - 16 || a.z > maxZ + 16) {
        continue;
      }
      if (tLo > tHi) continue;

      const iStart = Math.max(1, Math.floor(tLo * count));
      const iEnd = Math.min(count - 1, Math.ceil(tHi * count));
      let prevPoleX = 0;
      let prevPoleZ = 0;
      let hasPrevPole = false;

      for (let i = iStart; i <= iEnd; i++) {
        const t = i / count;
        const baseX = a.x + dx * t;
        const baseZ = a.z + dz * t;
        if (baseX < minX - 10 || baseX > maxX + 10 || baseZ < minZ - 10 || baseZ > maxZ + 10) continue;

        for (const side of [-1, 1]) {
          // Skip random empty setbacks for organic Bangladeshi street variety
          if (env === 'rural' && rng() < 0.35) continue;
          if (env === 'highway' && rng() < 0.45) continue;

          if (env === 'urban') {
            // Footpath slab along urban edge
            const swOff = edge.width * 0.5 + 2.2;
            const swX = baseX + nx * side * swOff;
            const swZ = baseZ + nz * side * swOff;
            if (!this.isExcluded(swX, swZ, 0.5)) {
              const sw = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.18, step + 1.5), sidewalkMat);
              sw.position.set(swX, 0.09, swZ);
              sw.rotation.y = Math.atan2(dx, dz);
              sw.receiveShadow = true;
              group.add(sw);
            }

            // 2- to 6-storey concrete building with shops, balconies & Bengali signs
            const bOff = edge.width * 0.5 + 11.5 + rng() * 3.5;
            const bx = baseX + nx * side * bOff;
            const bz = baseZ + nz * side * bOff;
            if (!this.isExcluded(bx, bz, 6.2)) {
              const floors = 2 + Math.floor(rng() * 5); // 2-6 storeys!
              const w = 10 + rng() * 7;
              const d = 9 + rng() * 4;
              const bldg = createUrbanBuilding(this.textures, floors, w, d, rng, this.allowShadows);
              bldg.position.set(bx, 0, bz);
              bldg.rotation.y = Math.atan2(-nx * side, -nz * side);
              group.add(bldg);
              colliders.push({ x: bx, z: bz, halfW: w * 0.48, halfD: d * 0.48 });

              // Occasional walking pedestrian on urban footpath
              if (rng() < 0.48 && pedestrians.length < 12) {
                const ped = createPedestrian(rng);
                ped.baseX = baseX + nx * side * (edge.width * 0.5 + 2.2);
                ped.baseZ = baseZ + nz * side * (edge.width * 0.5 + 2.2);
                ped.dirX = dirX;
                ped.dirZ = dirZ;
                ped.range = 10 + rng() * 8;
                ped.group.position.set(ped.baseX, 0.18, ped.baseZ);
                group.add(ped.group);
                pedestrians.push(ped);
              }
            }

            // Row 2: Dense rear residential & commercial neighborhood behind front street!
            if (rng() < 0.88) {
              const r2Off = edge.width * 0.5 + 29 + rng() * 4.5;
              const r2x = baseX + nx * side * r2Off;
              const r2z = baseZ + nz * side * r2Off;
              if (!this.isExcluded(r2x, r2z, 6.0)) {
                const useTall = rng() < 0.45;
                const rearBldg = useTall
                  ? createUrbanBuilding(this.textures, 2 + Math.floor(rng() * 3), 10 + rng() * 6, 8 + rng() * 4, rng, false)
                  : createResidentialBuilding(this.textures, rng);
                rearBldg.position.set(r2x, 0, r2z);
                rearBldg.rotation.y = Math.atan2(-nx * side, -nz * side) + (rng() - 0.5) * 0.12;
                group.add(rearBldg);
                colliders.push({ x: r2x, z: r2z, halfW: 5.5, halfD: 4.5 });
              }
            }
            // Row 3: Deep town residential blocks (skipped only on Low graphics for Android FPS)
            if (!this.isLowGraphics && rng() < 0.72) {
              const r3Off = edge.width * 0.5 + 47 + rng() * 6;
              const r3x = baseX + nx * side * r3Off;
              const r3z = baseZ + nz * side * r3Off;
              if (!this.isExcluded(r3x, r3z, 6.0)) {
                const home3 = createResidentialBuilding(this.textures, rng);
                home3.position.set(r3x, 0, r3z);
                home3.rotation.y = Math.atan2(-nx * side, -nz * side) + (rng() - 0.5) * 0.25;
                group.add(home3);
              }
            }

            // Occasional covered Bus Stand
            if (i % 4 === 1 && side === 1 && rng() < 0.45) {
              const bsOff = edge.width * 0.5 + 5.6;
              const bsX = baseX + nx * side * bsOff;
              const bsZ = baseZ + nz * side * bsOff;
              if (!this.isExcluded(bsX, bsZ, 2.2)) {
                const stand = createBusStand();
                stand.position.set(bsX, 0, bsZ);
                stand.rotation.y = Math.atan2(-nx * side, -nz * side);
                group.add(stand);
              }
            }
          } else if (env === 'market') {
            // Dense Bangladeshi bazaar / market shops, tea stalls, umbrellas & parked CNG/rickshaws
            const mOff = edge.width * 0.5 + 8.5 + rng() * 2.5;
            const mx = baseX + nx * side * mOff;
            const mz = baseZ + nz * side * mOff;
            if (!this.isExcluded(mx, mz, 4.2)) {
              const isTall = rng() < 0.25;
              const stall = isTall
                ? createUrbanBuilding(this.textures, 2, 9, 8, rng, false)
                : createMarketStall(this.textures, rng);
              stall.position.set(mx, 0, mz);
              stall.rotation.y = Math.atan2(-nx * side, -nz * side);
              group.add(stall);
              colliders.push({ x: mx, z: mz, halfW: 3.4, halfD: 2.8 });

              if (rng() < 0.35 && pedestrians.length < 10) {
                const ped = createPedestrian(rng);
                ped.baseX = baseX + nx * side * (edge.width * 0.5 + 2.5);
                ped.baseZ = baseZ + nz * side * (edge.width * 0.5 + 2.5);
                ped.dirX = dirX;
                ped.dirZ = dirZ;
                ped.range = 7 + rng() * 6;
                ped.group.position.set(ped.baseX, 0.08, ped.baseZ);
                group.add(ped.group);
                pedestrians.push(ped);
              }
              // Parked roadside rickshaw or CNG near market stalls
              if (rng() < 0.16) {
                const pkX = baseX + nx * side * (edge.width * 0.5 + 3.2);
                const pkZ = baseZ + nz * side * (edge.width * 0.5 + 3.2);
                if (!this.isExcluded(pkX, pkZ, 1.4)) {
                  const parked = createTrafficVehicleModel(
                    rng() > 0.5 ? 'rickshaw' : 'cng',
                    this.textures,
                    i + Math.abs(cx * 3 + cz)
                  );
                  parked.position.set(pkX, 0, pkZ);
                  parked.rotation.y = Math.atan2(dx, dz) + (rng() - 0.5) * 0.4;
                  group.add(parked);
                }
              }
            }

            // Row 2 behind market street: dense homes, godowns & local buildings instead of empty grass!
            if (rng() < 0.82) {
              const mrOff = edge.width * 0.5 + 24 + rng() * 5;
              const mrx = baseX + nx * side * mrOff;
              const mrz = baseZ + nz * side * mrOff;
              if (!this.isExcluded(mrx, mrz, 5.5)) {
                const backObj =
                  rng() < 0.38
                    ? createUrbanBuilding(this.textures, 2 + Math.floor(rng() * 2), 9 + rng() * 4, 8, rng, false)
                    : createResidentialBuilding(this.textures, rng);
                backObj.position.set(mrx, 0, mrz);
                backObj.rotation.y = Math.atan2(-nx * side, -nz * side);
                group.add(backObj);
                colliders.push({ x: mrx, z: mrz, halfW: 4.8, halfD: 4.0 });
              }
            }
          } else if (env === 'residential') {
            // Quieter 1-3 storey homes with compound walls & mango/coconut shade trees
            const rOff = edge.width * 0.5 + 12.5 + rng() * 4.5;
            const rx = baseX + nx * side * rOff;
            const rz = baseZ + nz * side * rOff;
            if (!this.isExcluded(rx, rz, 5.5)) {
              const home = createResidentialBuilding(this.textures, rng);
              home.position.set(rx, 0, rz);
              home.rotation.y = Math.atan2(-nx * side, -nz * side);
              group.add(home);
              colliders.push({ x: rx, z: rz, halfW: 4.5, halfD: 3.8 });
            }
            const trX = baseX + nx * side * (edge.width * 0.5 + 5.5 + rng() * 2);
            const trZ = baseZ + nz * side * (edge.width * 0.5 + 5.5 + rng() * 2);
            if (!this.isExcluded(trX, trZ, 2.5)) {
              if (rng() < 0.62) {
                const spKey = pickTreeSpriteForZone('residential', rng);
                const roadAngle = Math.atan2(dx, dz);
                const isHedge = spKey === 'hedge_spring' || spKey === 'hedge_summer';
                queueSprite(
                  spKey,
                  trX,
                  trZ,
                  isHedge ? roadAngle : rng() * Math.PI,
                  isHedge ? 0.9 + rng() * 0.28 : 0.85 + rng() * 0.35
                );
              } else {
                const tree =
                  rng() > 0.5
                    ? createMangoTree(rng, this.textures)
                    : createCoconutPalm(rng, this.textures);
                tree.position.set(trX, 0, trZ);
                group.add(tree);
              }
            }
          } else if (env === 'rural') {
            // Layered Bangladeshi countryside: varied simulated crop fields/ponds -> trees -> village homes
            const fieldOff = edge.width * 0.5 + 24;
            const fx = baseX + nx * side * fieldOff;
            const fz = baseZ + nz * side * fieldOff;
            if (!this.isExcluded(fx, fz, 5)) {
              if (rng() < 0.16) {
                const pond = createPond(18 + rng() * 10, 14 + rng() * 8, this.textures.water);
                pond.position.set(fx, 0, fz);
                pond.rotation.y = Math.atan2(dx, dz);
                group.add(pond);
              } else {
                const cropKind = pickCropKindForChunk(cx + Math.round(fx * 0.01), cz + Math.round(fz * 0.01), rng);
                const plot = buildCropFieldPlot(
                  cropKind,
                  32 + rng() * 12,
                  26 + rng() * 10,
                  this.cropAssets,
                  rng,
                  this.isLowGraphics
                );
                plot.position.set(fx, 0, fz);
                plot.rotation.y = Math.atan2(dx, dz) + (rng() - 0.5) * 0.1;
                group.add(plot);
              }
            }
            // Tropical vegetation bordering the road & behind fields (procedural + uploaded WebP trees/bushes)
            const vOff = edge.width * 0.5 + 6.5 + rng() * 5.0;
            const vx = baseX + nx * side * vOff;
            const vz = baseZ + nz * side * vOff;
            if (!this.isExcluded(vx, vz, 2.4)) {
              const pick = rng();
              if (pick < 0.55) {
                const spKey = pickTreeSpriteForZone('rural', rng);
                queueSprite(spKey, vx, vz, rng() * Math.PI, 0.88 + rng() * 0.42);
              } else if (pick < 0.7) {
                const veg = createBananaCluster(rng, this.textures);
                veg.position.set(vx, 0, vz);
                group.add(veg);
              } else if (pick < 0.82) {
                const veg = createBambooCluster(rng, this.textures);
                veg.position.set(vx, 0, vz);
                group.add(veg);
              } else if (pick < 0.92) {
                const veg = createCoconutPalm(rng, this.textures);
                veg.position.set(vx, 0, vz);
                group.add(veg);
              } else {
                const veg = createMangoTree(rng, this.textures);
                veg.position.set(vx, 0, vz);
                group.add(veg);
              }
            }
            // Low roadside bush/hedge border set safely off the shoulder
            if (rng() < (this.isLowGraphics ? 0.16 : 0.3)) {
              const bOff = edge.width * 0.5 + 5.1 + rng() * 1.4;
              const bx = baseX + nx * side * bOff;
              const bz = baseZ + nz * side * bOff;
              if (!this.isExcluded(bx, bz, 2.1)) {
                const bushKey: TreeSpriteKey =
                  rng() < 0.42 ? 'bush_spring' : rng() < 0.65 ? 'bush_autumn' : rng() < 0.84 ? 'hedge_spring' : 'hedge_summer';
                const isHedge = bushKey === 'hedge_spring' || bushKey === 'hedge_summer';
                queueSprite(
                  bushKey,
                  bx,
                  bz,
                  isHedge ? Math.atan2(dx, dz) : rng() * Math.PI,
                  0.82 + rng() * 0.3
                );
              }
            }
            // Occasional village house or roadside tea stall set back behind fields/trees
            if (rng() < 0.42) {
              const hx = baseX + nx * side * (edge.width * 0.5 + 32 + rng() * 12);
              const hz = baseZ + nz * side * (edge.width * 0.5 + 32 + rng() * 12);
              if (!this.isExcluded(hx, hz, 6)) {
                const h = createVillageHouse(this.textures, rng() < 0.35 ? 'brick' : 'tin');
                h.position.set(hx, 0, hz);
                h.rotation.y = Math.atan2(-nx * side, -nz * side);
                group.add(h);
                colliders.push({ x: hx, z: hz, halfW: 4.5, halfD: 3.5 });
              }
            } else if (rng() < 0.22) {
              const tx = baseX + nx * side * (edge.width * 0.5 + 8.5);
              const tz = baseZ + nz * side * (edge.width * 0.5 + 8.5);
              if (!this.isExcluded(tx, tz, 4.0)) {
                const stall = createMarketStall(this.textures, rng);
                stall.position.set(tx, 0, tz);
                stall.rotation.y = Math.atan2(-nx * side, -nz * side);
                group.add(stall);
                colliders.push({ x: tx, z: tz, halfW: 3.0, halfD: 2.5 });
              }
            }

            // Authentic rural Bangladesh roadside yellow-topped km milestone & bamboo fence
            if (i % 3 === 1 && side === 1 && rng() < 0.72) {
              const msX = baseX + nx * side * (edge.width * 0.5 + 2.6);
              const msZ = baseZ + nz * side * (edge.width * 0.5 + 2.6);
              if (!this.isExcluded(msX, msZ, 1.0)) {
                const ms = new THREE.Group();
                const body = new THREE.Mesh(this.milestoneBaseGeo, this.milestoneBaseMat);
                body.userData.sharedAsset = true;
                body.position.y = 0.36;
                const cap = new THREE.Mesh(this.milestoneTopGeo, this.milestoneTopMat);
                cap.userData.sharedAsset = true;
                cap.position.y = 0.82;
                ms.add(body, cap);
                ms.position.set(msX, 0, msZ);
                ms.rotation.y = Math.atan2(dx, dz);
                group.add(ms);
              }
            }
            if (rng() < 0.28) {
              const fX = baseX + nx * side * (edge.width * 0.5 + 7.2);
              const fZ = baseZ + nz * side * (edge.width * 0.5 + 7.2);
              if (!this.isExcluded(fX, fZ, 1.8)) {
                const fence = new THREE.Mesh(this.fenceGeo, this.fenceMat);
                fence.userData.sharedAsset = true;
                fence.position.set(fX, 0.62, fZ);
                fence.rotation.y = Math.atan2(dx, dz);
                group.add(fence);
              }
            }
          } else if (env === 'highway') {
            // Wide highway shoulder with sparse tea stalls, simulated crop plots & textured tropical trees
            const fx = baseX + nx * side * (edge.width * 0.5 + 28);
            const fz = baseZ + nz * side * (edge.width * 0.5 + 28);
            if (!this.isExcluded(fx, fz, 6)) {
              const cropKind = pickCropKindForChunk(cx + Math.round(fx * 0.01), cz + Math.round(fz * 0.01), rng);
              const plot = buildCropFieldPlot(cropKind, 36, 30, this.cropAssets, rng, this.isLowGraphics);
              plot.position.set(fx, 0, fz);
              plot.rotation.y = Math.atan2(dx, dz);
              group.add(plot);
            }
            const sx = baseX + nx * side * (edge.width * 0.5 + 11.5);
            const sz = baseZ + nz * side * (edge.width * 0.5 + 11.5);
            if (!this.isExcluded(sx, sz, 4.0)) {
              if (rng() < 0.35) {
                const stall = createMarketStall(this.textures, rng);
                stall.position.set(sx, 0, sz);
                stall.rotation.y = Math.atan2(-nx * side, -nz * side);
                group.add(stall);
                colliders.push({ x: sx, z: sz, halfW: 3.2, halfD: 2.6 });
              } else {
                if (rng() < 0.65) {
                  const spKey = pickTreeSpriteForZone('highway', rng);
                  queueSprite(spKey, sx, sz, rng() * Math.PI, 0.92 + rng() * 0.36);
                } else {
                  const tree =
                    rng() > 0.4
                      ? createMangoTree(rng, this.textures)
                      : createCoconutPalm(rng, this.textures);
                  tree.position.set(sx, 0, sz);
                  group.add(tree);
                }
              }
            }
          }

          // Concrete roadside utility pole + ceramic insulators + overhead sagging catenary wires
          if (side === 1 && i % 2 === 0 && (env === 'market' || env === 'rural' || env === 'highway')) {
            const pOff = edge.width * 0.5 + 4.4;
            const px = baseX + nx * side * pOff;
            const pz = baseZ + nz * side * pOff;
            if (!this.isExcluded(px, pz, 1.5)) {
              const poleGrp = new THREE.Group();
              const mast = new THREE.Mesh(this.poleMastGeo, this.poleMat);
              mast.userData.sharedAsset = true;
              mast.position.y = 4.1;
              const crossArm = new THREE.Mesh(this.poleCrossGeo, this.poleMat);
              crossArm.userData.sharedAsset = true;
              crossArm.position.y = 7.65;
              poleGrp.add(mast, crossArm);
              for (const ix of [-0.95, 0, 0.95]) {
                const ins = new THREE.Mesh(this.poleInsGeo, this.insulatorMat);
                ins.userData.sharedAsset = true;
                ins.position.set(ix, 7.82, 0);
                poleGrp.add(ins);
              }
              poleGrp.position.set(px, 0, pz);
              poleGrp.rotation.y = Math.atan2(dx, dz);
              group.add(poleGrp);

              // Connect consecutive poles with 3 high-clearance sagging catenary wires (lowest point >= 6.7m)
              if (hasPrevPole) {
                const span = Math.hypot(px - prevPoleX, pz - prevPoleZ);
                if (span > 8 && span < 140) {
                  const sag = Math.min(1.05, span * 0.022);
                  const segs = 6;
                  for (const wx of [-0.95, 0, 0.95]) {
                    const ox = nx * wx;
                    const oz = nz * wx;
                    const pts: THREE.Vector3[] = [];
                    for (let s = 0; s <= segs; s++) {
                      const u = s / segs;
                      const lx = prevPoleX + (px - prevPoleX) * u + ox;
                      const lz = prevPoleZ + (pz - prevPoleZ) * u + oz;
                      const ly = 7.88 - 4 * u * (1 - u) * sag;
                      pts.push(new THREE.Vector3(lx, ly, lz));
                    }
                    const wireGeo = new THREE.BufferGeometry().setFromPoints(pts);
                    const wireLine = new THREE.Line(wireGeo, this.wireMat);
                    group.add(wireLine);
                  }
                }
              }
              prevPoleX = px;
              prevPoleZ = pz;
              hasPrevPole = true;
            }
          }
        }
      }
    }

    // 2. Interior chunk gap filler matched to zone:
    //    - Urban/Market town cores: dense residential blocks, small shops & shade trees (ZERO rice paddies inside towns!)
    //    - Transition belts: blended houses, orchards & small vegetable plots
    //    - Rural countryside: lush regional crops (rice, jute, mustard, maize, pulse, veg), ponds & groves
    const interiorSamples = this.isLowGraphics ? 8 : 14;
    for (let i = 0; i < interiorSamples; i++) {
      const rx = minX + rng() * CHUNK_SIZE;
      const rz = minZ + rng() * CHUNK_SIZE;
      if (this.isExcluded(rx, rz, 9.5)) continue;
      const zone = this.classifyZone(rx, rz);

      if (zone === 'urban' || zone === 'market') {
        if (rng() < 0.78) {
          const isApt = zone === 'urban' ? rng() < 0.42 : rng() < 0.22;
          const bldg = isApt
            ? createUrbanBuilding(this.textures, 2 + Math.floor(rng() * 3), 10 + rng() * 5, 8.5 + rng() * 3, rng, false)
            : createResidentialBuilding(this.textures, rng);
          bldg.position.set(rx, 0, rz);
          bldg.rotation.y = Math.floor(rng() * 4) * (Math.PI / 2) + (rng() - 0.5) * 0.14;
          group.add(bldg);
          colliders.push({ x: rx, z: rz, halfW: 5.0, halfD: 4.2 });
        } else {
          if (rng() < 0.62) {
            const spKey = pickTreeSpriteForZone(zone, rng);
            queueSprite(spKey, rx, rz, rng() * Math.PI, 0.9 + rng() * 0.38);
          } else {
            const tree = rng() > 0.45 ? createMangoTree(rng, this.textures) : createCoconutPalm(rng, this.textures);
            tree.position.set(rx, 0, rz);
            group.add(tree);
          }
        }
      } else if (zone === 'transition') {
        const pick = rng();
        if (pick < 0.46) {
          const home = createResidentialBuilding(this.textures, rng);
          home.position.set(rx, 0, rz);
          home.rotation.y = rng() * Math.PI * 2;
          group.add(home);
          colliders.push({ x: rx, z: rz, halfW: 4.5, halfD: 3.8 });
        } else if (pick < 0.7) {
          const plot = buildCropFieldPlot(
            rng() > 0.5 ? 'vegetable' : 'rice_mature',
            28 + rng() * 14,
            24 + rng() * 12,
            this.cropAssets,
            rng,
            this.isLowGraphics
          );
          plot.position.set(rx, 0, rz);
          plot.rotation.y = (rng() - 0.5) * 0.25;
          group.add(plot);
        } else {
          if (rng() < 0.64) {
            const spKey = pickTreeSpriteForZone('transition', rng);
            queueSprite(spKey, rx, rz, rng() * Math.PI, 0.88 + rng() * 0.4);
          } else {
            const tree = rng() > 0.5 ? createMangoTree(rng, this.textures) : createBananaCluster(rng, this.textures);
            tree.position.set(rx, 0, rz);
            group.add(tree);
          }
        }
      } else {
        if (i < 4) {
          const cropKind = pickCropKindForChunk(cx + i, cz, rng);
          const plot = buildCropFieldPlot(
            cropKind,
            42 + rng() * 24,
            36 + rng() * 20,
            this.cropAssets,
            rng,
            this.isLowGraphics
          );
          plot.position.set(rx, 0, rz);
          plot.rotation.y = (rng() - 0.5) * 0.25;
          group.add(plot);
        } else if (i === 4 && rng() < 0.45) {
          const pond = createPond(20 + rng() * 12, 16 + rng() * 10, this.textures.water);
          pond.position.set(rx, 0, rz);
          pond.rotation.y = rng() * Math.PI;
          group.add(pond);
        } else {
          const pick = rng();
          if (pick < 0.64) {
            const spKey = pickTreeSpriteForZone('rural', rng);
            queueSprite(spKey, rx, rz, rng() * Math.PI, 0.9 + rng() * 0.45);
          } else {
            const veg =
              pick < 0.78
                ? createMangoTree(rng, this.textures)
                : pick < 0.88
                ? createBambooCluster(rng, this.textures)
                : pick < 0.95
                ? createCoconutPalm(rng, this.textures)
                : createBananaCluster(rng, this.textures);
            veg.position.set(rx, 0, rz);
            group.add(veg);
          }
        }
      }
    }

    // Flush all queued uploaded WebP tree/bush/hedge placements as InstancedMesh batches
    this.treeSprites.buildChunkInstancedMeshes(spriteBuckets, group);

    this.scene.add(group);
    return { key, cx, cz, group, colliders, pedestrians };
  }

  private disposeChunk(chunk: WorldChunk) {
    this.scene.remove(chunk.group);
    chunk.group.traverse((obj) => {
      if (obj instanceof THREE.InstancedMesh) {
        if (!obj.userData?.sharedAsset && !this.sharedGeometries.has(obj.geometry) && !this.treeSprites.hasGeometry(obj.geometry)) {
          obj.geometry.dispose();
        }
        obj.dispose();
        return;
      }
      if (obj instanceof THREE.Mesh || obj instanceof THREE.Line) {
        if (
          !obj.userData?.sharedAsset &&
          !this.sharedGeometries.has(obj.geometry) &&
          !this.treeSprites.hasGeometry(obj.geometry)
        ) {
          obj.geometry.dispose();
        }
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => {
            if (
              !this.sharedMaterials.has(m) &&
              !this.cropMatSet.has(m) &&
              !this.treeSprites.hasMaterial(m) &&
              !m.userData?.sharedAsset
            ) {
              m.dispose();
            }
          });
        } else if (
          mat &&
          !this.sharedMaterials.has(mat) &&
          !this.cropMatSet.has(mat) &&
          !this.treeSprites.hasMaterial(mat) &&
          !mat.userData?.sharedAsset
        ) {
          mat.dispose();
        }
      }
    });
  }

  /**
   * Streams chunks in/out around the player position and prefetches one chunk ahead along heading.
   */
  public updateAround(px: number, pz: number, heading: number) {
    const cx = Math.floor(px / CHUNK_SIZE);
    const cz = Math.floor(pz / CHUNK_SIZE);
    const aheadX = Math.floor((px + Math.sin(heading) * CHUNK_SIZE * 0.75) / CHUNK_SIZE);
    const aheadZ = Math.floor((pz + Math.cos(heading) * CHUNK_SIZE * 0.75) / CHUNK_SIZE);
    const centerKey = `${cx},${cz}|${aheadX},${aheadZ}|${this.activeRadius}`;
    if (centerKey === this.lastCenterKey) return;
    this.lastCenterKey = centerKey;

    const needed = new Set<string>();
    const r = this.activeRadius;
    const minChunkX = Math.floor(MAP_WORLD_BOUNDS.minX / CHUNK_SIZE);
    const maxChunkX = Math.ceil(MAP_WORLD_BOUNDS.maxX / CHUNK_SIZE);
    const minChunkZ = Math.floor(MAP_WORLD_BOUNDS.minZ / CHUNK_SIZE);
    const maxChunkZ = Math.ceil(MAP_WORLD_BOUNDS.maxZ / CHUNK_SIZE);
    for (let dx = -r; dx <= r; dx++) {
      for (let dz = -r; dz <= r; dz++) {
        const tx = cx + dx;
        const tz = cz + dz;
        if (tx < minChunkX || tx > maxChunkX || tz < minChunkZ || tz > maxChunkZ) continue;
        needed.add(`${tx},${tz}`);
      }
    }
    if (aheadX >= minChunkX && aheadX <= maxChunkX && aheadZ >= minChunkZ && aheadZ <= maxChunkZ) {
      needed.add(`${aheadX},${aheadZ}`);
    }

    // Build max 1 chunk per tick after initial load so driving NEVER stutters!
    let built = 0;
    const neededEntries: Array<{ key: string; tcx: number; tcz: number; distSq: number }> = [];
    for (const k of needed) {
      if (this.chunks.has(k)) continue;
      const commaIdx = k.indexOf(',');
      const tcx = Number(k.slice(0, commaIdx));
      const tcz = Number(k.slice(commaIdx + 1));
      const dx = tcx - cx;
      const dz = tcz - cz;
      neededEntries.push({ key: k, tcx, tcz, distSq: dx * dx + dz * dz });
    }
    neededEntries.sort((a, b) => a.distSq - b.distSq);
    for (let i = 0; i < neededEntries.length; i++) {
      const entry = neededEntries[i];
      this.chunks.set(entry.key, this.buildChunk(entry.tcx, entry.tcz));
      this.collidersDirty = true;
      built++;
      if (this.chunks.size > 4 && built >= 1) {
        this.lastCenterKey = ''; // Continue streaming next tick
        break;
      }
    }

    // Unload distant chunks beyond activeRadius + 1
    for (const [k, chunk] of this.chunks.entries()) {
      const dist = Math.max(Math.abs(chunk.cx - cx), Math.abs(chunk.cz - cz));
      if (!needed.has(k) && dist > r + 1) {
        this.disposeChunk(chunk);
        this.chunks.delete(k);
        this.collidersDirty = true;
      }
    }
  }

  public updatePedestrians(elapsed: number, focusX?: number, focusZ?: number) {
    const hasFocus = focusX !== undefined && focusZ !== undefined;
    const maxDistSq = this.isLowGraphics ? 75 * 75 : 125 * 125;
    for (const chunk of this.chunks.values()) {
      const pedCount = chunk.pedestrians.length;
      if (pedCount === 0) continue;
      if (hasFocus) {
        const chCenterX = (chunk.cx + 0.5) * CHUNK_SIZE;
        const chCenterZ = (chunk.cz + 0.5) * CHUNK_SIZE;
        const cdx = chCenterX - focusX;
        const cdz = chCenterZ - focusZ;
        if (cdx * cdx + cdz * cdz > (CHUNK_SIZE * 0.85 + 125) ** 2) continue;
      }
      for (let i = 0; i < pedCount; i++) {
        const p = chunk.pedestrians[i];
        if (hasFocus) {
          const dx = p.baseX - focusX;
          const dz = p.baseZ - focusZ;
          if (dx * dx + dz * dz > maxDistSq) continue;
        }
        const phasePos = elapsed * p.speed * 0.22 + p.phase;
        const s = Math.sin(phasePos);
        const walkDir = Math.cos(phasePos) >= 0 ? 1 : -1;
        const offset = s * p.range;
        p.group.position.x = p.baseX + p.dirX * offset;
        p.group.position.z = p.baseZ + p.dirZ * offset;
        // Grounded step bob synchronized to stride frequency so feet feel planted
        const stridePhase = elapsed * p.speed * 4.4 + p.phase;
        p.group.position.y = Math.abs(Math.sin(stridePhase)) * 0.032;
        p.group.rotation.y = Math.atan2(p.dirX * walkDir, p.dirZ * walkDir);
        const swing = Math.sin(stridePhase) * 0.42;
        p.leftLeg.rotation.x = swing;
        p.rightLeg.rotation.x = -swing;
        p.leftArm.rotation.x = -swing * 0.65;
        p.rightArm.rotation.x = swing * 0.65;
      }
    }
  }

  public getActiveColliders(): ChunkCollider[] {
    if (this.collidersDirty) {
      this.cachedColliders.length = 0;
      for (const chunk of this.chunks.values()) {
        const list = chunk.colliders;
        for (let i = 0; i < list.length; i++) {
          this.cachedColliders.push(list[i]);
        }
      }
      this.collidersDirty = false;
    }
    return this.cachedColliders;
  }

  public getStats(): { loadedChunks: number; totalChunks: number } {
    const cols = Math.ceil(MAP_WORLD_BOUNDS.maxX / CHUNK_SIZE) - Math.floor(MAP_WORLD_BOUNDS.minX / CHUNK_SIZE) + 1;
    const rows = Math.ceil(MAP_WORLD_BOUNDS.maxZ / CHUNK_SIZE) - Math.floor(MAP_WORLD_BOUNDS.minZ / CHUNK_SIZE) + 1;
    return {
      loadedChunks: this.chunks.size,
      totalChunks: cols * rows,
    };
  }

  public dispose() {
    for (const chunk of this.chunks.values()) {
      this.disposeChunk(chunk);
    }
    this.chunks.clear();
    this.cachedColliders.length = 0;
    this.collidersDirty = true;
    this.cropAssets.dispose();
    this.treeSprites.dispose();
    this.sharedGeometries.forEach((g) => g.dispose());
    this.sharedGeometries.clear();
    this.sharedMaterials.forEach((m) => m.dispose());
    this.sharedMaterials.clear();
  }
}
