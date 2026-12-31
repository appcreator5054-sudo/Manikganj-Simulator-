import * as THREE from 'three';
import { ProceduralTexturePack } from './textures';

/**
 * Optimized Bangladeshi Agricultural Field & Crop Cluster Builder (Simulated Fields).
 *
 * NOTE ON DATA SOURCE:
 * The supplied OSM GeoJSON (`manikganj_118d712b.json`) contains ONLY road LineStrings —
 * zero land-use polygons. Every agricultural field generated here is explicitly a
 * simulated countryside asset placed strictly away from public roads, bridges, river,
 * buildings, and logistics facilities.
 *
 * Uses `THREE.InstancedMesh` row clusters per field for crisp Android performance!
 */

export type CropFieldKind =
  | 'rice_seedling'
  | 'rice_mature'
  | 'rice_golden'
  | 'jute'
  | 'maize'
  | 'mustard'
  | 'vegetable'
  | 'pulse';

const _matDummy = new THREE.Object3D();
const _tint = new THREE.Color();

export interface SharedCropAssets {
  groundMats: Record<CropFieldKind, THREE.MeshStandardMaterial>;
  bundMat: THREE.MeshStandardMaterial;
  riceBladeGeo: THREE.PlaneGeometry;
  riceMatSeedling: THREE.MeshStandardMaterial;
  riceMatMature: THREE.MeshStandardMaterial;
  riceMatGolden: THREE.MeshStandardMaterial;
  juteStemGeo: THREE.CylinderGeometry;
  juteStemMat: THREE.MeshStandardMaterial;
  juteLeafGeo: THREE.PlaneGeometry;
  juteLeafMat: THREE.MeshStandardMaterial;
  maizeStalkGeo: THREE.CylinderGeometry;
  maizeStalkMat: THREE.MeshStandardMaterial;
  maizeEarGeo: THREE.CapsuleGeometry;
  maizeEarMat: THREE.MeshStandardMaterial;
  mustardGeo: THREE.PlaneGeometry;
  mustardMat: THREE.MeshStandardMaterial;
  vegMoundGeo: THREE.BoxGeometry;
  vegMat: THREE.MeshStandardMaterial;
  pulseMat: THREE.MeshStandardMaterial;
  dispose: () => void;
}

export function createSharedCropAssets(textures: ProceduralTexturePack): SharedCropAssets {
  const groundMat = (map: THREE.CanvasTexture) =>
    new THREE.MeshStandardMaterial({
      map,
      roughness: 0.96,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

  const groundMats: Record<CropFieldKind, THREE.MeshStandardMaterial> = {
    rice_seedling: groundMat(textures.riceSeedling),
    rice_mature: groundMat(textures.ricePaddy),
    rice_golden: groundMat(textures.riceGolden),
    jute: groundMat(textures.juteField),
    maize: groundMat(textures.maizeField),
    mustard: groundMat(textures.mustardField),
    vegetable: groundMat(textures.vegPlot),
    pulse: groundMat(textures.pulseField),
  };

  const bundMat = new THREE.MeshStandardMaterial({ color: 0x6b5a42, roughness: 0.96 });

  const riceBladeGeo = new THREE.PlaneGeometry(1.15, 1.0);
  riceBladeGeo.translate(0, 0.5, 0);
  const riceMatSeedling = new THREE.MeshStandardMaterial({
    color: 0x7cb342,
    roughness: 0.88,
    side: THREE.DoubleSide,
  });
  const riceMatMature = new THREE.MeshStandardMaterial({
    color: 0x558b2f,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  const riceMatGolden = new THREE.MeshStandardMaterial({
    color: 0xd4aa32,
    roughness: 0.86,
    side: THREE.DoubleSide,
  });

  // Tall slender upright jute stems + broad leaf cards
  const juteStemGeo = new THREE.CylinderGeometry(0.032, 0.048, 2.35, 5);
  juteStemGeo.translate(0, 1.175, 0);
  const juteStemMat = new THREE.MeshStandardMaterial({ color: 0x3b6e35, roughness: 0.88 });
  const juteLeafGeo = new THREE.PlaneGeometry(0.75, 0.95);
  const juteLeafMat = new THREE.MeshStandardMaterial({
    color: 0x2f6a3e,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });

  // Tall maize stalks + yellow corn ears
  const maizeStalkGeo = new THREE.CylinderGeometry(0.045, 0.06, 2.15, 5);
  maizeStalkGeo.translate(0, 1.075, 0);
  const maizeStalkMat = new THREE.MeshStandardMaterial({ color: 0x4f7a2c, roughness: 0.86 });
  const maizeEarGeo = new THREE.CapsuleGeometry(0.08, 0.24, 4, 6);
  const maizeEarMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72 });

  // Mustard flowers
  const mustardGeo = new THREE.PlaneGeometry(1.4, 0.82);
  mustardGeo.translate(0, 0.41, 0);
  const mustardMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    roughness: 0.84,
    side: THREE.DoubleSide,
  });

  // Low vegetable rows & pulse/lentil bushes
  const vegMoundGeo = new THREE.BoxGeometry(1.1, 0.36, 0.9);
  vegMoundGeo.translate(0, 0.18, 0);
  const vegMat = new THREE.MeshStandardMaterial({ color: 0x3f7d2c, roughness: 0.92 });
  const pulseMat = new THREE.MeshStandardMaterial({ color: 0x6b7f36, roughness: 0.9 });

  const dispose = () => {
    Object.values(groundMats).forEach((m) => m.dispose());
    bundMat.dispose();
    riceBladeGeo.dispose();
    riceMatSeedling.dispose();
    riceMatMature.dispose();
    riceMatGolden.dispose();
    juteStemGeo.dispose();
    juteStemMat.dispose();
    juteLeafGeo.dispose();
    juteLeafMat.dispose();
    maizeStalkGeo.dispose();
    maizeStalkMat.dispose();
    maizeEarGeo.dispose();
    maizeEarMat.dispose();
    mustardGeo.dispose();
    mustardMat.dispose();
    vegMoundGeo.dispose();
    vegMat.dispose();
    pulseMat.dispose();
  };

  return {
    groundMats,
    bundMat,
    riceBladeGeo,
    riceMatSeedling,
    riceMatMature,
    riceMatGolden,
    juteStemGeo,
    juteStemMat,
    juteLeafGeo,
    juteLeafMat,
    maizeStalkGeo,
    maizeStalkMat,
    maizeEarGeo,
    maizeEarMat,
    mustardGeo,
    mustardMat,
    vegMoundGeo,
    vegMat,
    pulseMat,
    dispose,
  };
}

export function pickCropKindForChunk(cx: number, cz: number, rng: () => number): CropFieldKind {
  // Regional micro-zones so neighboring fields look coherent rather than pure random noise
  const zone = Math.abs(Math.sin(cx * 0.41 + cz * 0.27));
  const r = rng();
  if (zone < 0.22) {
    return r < 0.5 ? 'rice_mature' : r < 0.8 ? 'rice_seedling' : 'rice_golden';
  }
  if (zone < 0.42) {
    return r < 0.6 ? 'jute' : 'rice_mature';
  }
  if (zone < 0.62) {
    return r < 0.55 ? 'maize' : 'vegetable';
  }
  if (zone < 0.8) {
    return r < 0.45 ? 'mustard' : r < 0.78 ? 'rice_golden' : 'pulse';
  }
  return r < 0.4 ? 'rice_mature' : r < 0.72 ? 'vegetable' : 'pulse';
}

/**
 * Builds a single bounded agricultural plot with narrow earthen embankment bunds
 * and instanced rows of clearly recognizable crops (Rice / Jute / Maize / Mustard / Veg).
 * Note: callers MUST avoid disposing shared geometries/materials owned by `SharedCropAssets`.
 */
export function buildCropFieldPlot(
  kind: CropFieldKind,
  width: number,
  depth: number,
  assets: SharedCropAssets,
  rng: () => number,
  isLowGraphics: boolean
): THREE.Group {
  const g = new THREE.Group();
  g.userData.usesSharedCropAssets = true;

  // Ground soil/water plot
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(width, depth),
    assets.groundMats[kind]
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0.02;
  floor.receiveShadow = true;
  g.add(floor);

  // Narrow raised earthen embankments (ails / bunds) enclosing the plot
  const bH = 0.24;
  const bT = 0.7;
  const north = new THREE.Mesh(new THREE.BoxGeometry(width + bT, bH, bT), assets.bundMat);
  north.position.set(0, bH * 0.5, -depth * 0.5);
  const south = new THREE.Mesh(new THREE.BoxGeometry(width + bT, bH, bT), assets.bundMat);
  south.position.set(0, bH * 0.5, depth * 0.5);
  const west = new THREE.Mesh(new THREE.BoxGeometry(bT, bH, depth), assets.bundMat);
  west.position.set(-width * 0.5, bH * 0.5, 0);
  const east = new THREE.Mesh(new THREE.BoxGeometry(bT, bH, depth), assets.bundMat);
  east.position.set(width * 0.5, bH * 0.5, 0);
  g.add(north, south, west, east);

  if (isLowGraphics) return g;

  const usableW = Math.max(4, width - 3.6);
  const usableD = Math.max(4, depth - 3.6);

  if (kind === 'rice_seedling' || kind === 'rice_mature' || kind === 'rice_golden') {
    const stepX = 3.2;
    const stepZ = 3.4;
    const cols = Math.min(8, Math.max(2, Math.floor(usableW / stepX)));
    const rows = Math.min(7, Math.max(2, Math.floor(usableD / stepZ)));
    const count = cols * rows * 2;
    const mat =
      kind === 'rice_seedling'
        ? assets.riceMatSeedling
        : kind === 'rice_golden'
        ? assets.riceMatGolden
        : assets.riceMatMature;
    const hScale = kind === 'rice_seedling' ? 0.52 : kind === 'rice_golden' ? 0.96 : 0.85;
    const inst = new THREE.InstancedMesh(assets.riceBladeGeo, mat, count);
    inst.userData.sharedAsset = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -usableW * 0.5 + (c + 0.5) * (usableW / cols) + (rng() - 0.5) * 0.4;
        const pz = -usableD * 0.5 + (r + 0.5) * (usableD / rows) + (rng() - 0.5) * 0.4;
        const hs = hScale * (0.85 + rng() * 0.3);
        _tint.setHSL(0.22 + (rng() - 0.5) * 0.03, kind === 'rice_golden' ? 0.65 : 0.5, 0.48 + (rng() - 0.5) * 0.08);
        for (let cross = 0; cross < 2; cross++) {
          _matDummy.position.set(px, 0.02, pz);
          _matDummy.rotation.set(0, cross * (Math.PI * 0.5) + (rng() - 0.5) * 0.25, 0);
          _matDummy.scale.set(1.1 + rng() * 0.3, hs, 1);
          _matDummy.updateMatrix();
          inst.setMatrixAt(idx, _matDummy.matrix);
          inst.setColorAt(idx, _tint);
          idx++;
        }
      }
    }
    inst.computeBoundingSphere();
    g.add(inst);
  } else if (kind === 'jute') {
    // Tall slender upright stems with distinct broad upper leaf crowns
    const cols = Math.min(7, Math.max(2, Math.floor(usableW / 3.8)));
    const rows = Math.min(6, Math.max(2, Math.floor(usableD / 3.8)));
    const count = cols * rows;
    const stems = new THREE.InstancedMesh(assets.juteStemGeo, assets.juteStemMat, count);
    const leaves = new THREE.InstancedMesh(assets.juteLeafGeo, assets.juteLeafMat, count);
    stems.userData.sharedAsset = true;
    leaves.userData.sharedAsset = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -usableW * 0.5 + (c + 0.5) * (usableW / cols) + (rng() - 0.5) * 0.9;
        const pz = -usableD * 0.5 + (r + 0.5) * (usableD / rows) + (rng() - 0.5) * 0.9;
        const hs = 0.8 + rng() * 0.38;
        _matDummy.position.set(px, 0.02, pz);
        _matDummy.rotation.set((rng() - 0.5) * 0.08, rng() * Math.PI, (rng() - 0.5) * 0.08);
        _matDummy.scale.set(1.3, hs, 1.3);
        _matDummy.updateMatrix();
        stems.setMatrixAt(idx, _matDummy.matrix);

        _matDummy.position.set(px, 0.02 + hs * 1.95, pz);
        _matDummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI, (rng() - 0.5) * 0.25);
        _matDummy.scale.set(1.1 + rng() * 0.3, 1.0 + rng() * 0.2, 1);
        _matDummy.updateMatrix();
        leaves.setMatrixAt(idx, _matDummy.matrix);
        idx++;
      }
    }
    stems.computeBoundingSphere();
    leaves.computeBoundingSphere();
    g.add(stems, leaves);
  } else if (kind === 'maize') {
    // Organized rows of tall stalks with golden corn ears visible on mature plants
    const cols = Math.min(7, Math.max(2, Math.floor(usableW / 3.8)));
    const rows = Math.min(6, Math.max(2, Math.floor(usableD / 4.2)));
    const count = cols * rows;
    const stalks = new THREE.InstancedMesh(assets.maizeStalkGeo, assets.maizeStalkMat, count);
    const ears = new THREE.InstancedMesh(assets.maizeEarGeo, assets.maizeEarMat, count);
    stalks.userData.sharedAsset = true;
    ears.userData.sharedAsset = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -usableW * 0.5 + (c + 0.5) * (usableW / cols);
        const pz = -usableD * 0.5 + (r + 0.5) * (usableD / rows);
        const hs = 0.85 + rng() * 0.3;
        _matDummy.position.set(px, 0.02, pz);
        _matDummy.rotation.set(0, rng() * Math.PI, 0);
        _matDummy.scale.set(1.1, hs, 1.1);
        _matDummy.updateMatrix();
        stalks.setMatrixAt(idx, _matDummy.matrix);

        _matDummy.position.set(px + 0.14, 0.02 + hs * 1.15, pz);
        _matDummy.rotation.set(0.3, rng() * Math.PI, 0.25);
        _matDummy.scale.setScalar(1);
        _matDummy.updateMatrix();
        ears.setMatrixAt(idx, _matDummy.matrix);
        idx++;
      }
    }
    stalks.computeBoundingSphere();
    ears.computeBoundingSphere();
    g.add(stalks, ears);
  } else if (kind === 'mustard') {
    const cols = Math.min(7, Math.max(2, Math.floor(usableW / 3.6)));
    const rows = Math.min(6, Math.max(2, Math.floor(usableD / 3.6)));
    const count = cols * rows;
    const blooms = new THREE.InstancedMesh(assets.mustardGeo, assets.mustardMat, count);
    blooms.userData.sharedAsset = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -usableW * 0.5 + (c + 0.5) * (usableW / cols) + (rng() - 0.5) * 0.5;
        const pz = -usableD * 0.5 + (r + 0.5) * (usableD / rows) + (rng() - 0.5) * 0.5;
        _matDummy.position.set(px, 0.02, pz);
        _matDummy.rotation.set(0, rng() * Math.PI, 0);
        _matDummy.scale.set(1.0 + rng() * 0.4, 0.8 + rng() * 0.35, 1);
        _matDummy.updateMatrix();
        blooms.setMatrixAt(idx++, _matDummy.matrix);
      }
    }
    blooms.computeBoundingSphere();
    g.add(blooms);
  } else if (kind === 'pulse') {
    // Low bushy lentil/chickpea rows
    const cols = Math.min(7, Math.max(2, Math.floor(usableW / 3.9)));
    const rows = Math.min(6, Math.max(2, Math.floor(usableD / 3.9)));
    const count = cols * rows;
    const bushes = new THREE.InstancedMesh(assets.vegMoundGeo, assets.pulseMat, count);
    bushes.userData.sharedAsset = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -usableW * 0.5 + (c + 0.5) * (usableW / cols) + (rng() - 0.5) * 0.35;
        const pz = -usableD * 0.5 + (r + 0.5) * (usableD / rows) + (rng() - 0.5) * 0.35;
        _matDummy.position.set(px, 0.02, pz);
        _matDummy.rotation.set(0, rng() * Math.PI, 0);
        _matDummy.scale.set(1.35 + rng() * 0.35, 1.05 + rng() * 0.45, 1.25 + rng() * 0.3);
        _matDummy.updateMatrix();
        bushes.setMatrixAt(idx++, _matDummy.matrix);
      }
    }
    bushes.computeBoundingSphere();
    g.add(bushes);
  } else {
    // Raised vegetable mounds in neat rows
    const cols = Math.min(6, Math.max(2, Math.floor(usableW / 4.2)));
    const rows = Math.min(5, Math.max(2, Math.floor(usableD / 4.4)));
    const count = cols * rows;
    const mounds = new THREE.InstancedMesh(assets.vegMoundGeo, assets.vegMat, count);
    mounds.userData.sharedAsset = true;
    let idx = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const px = -usableW * 0.5 + (c + 0.5) * (usableW / cols);
        const pz = -usableD * 0.5 + (r + 0.5) * (usableD / rows);
        _matDummy.position.set(px, 0.02, pz);
        _matDummy.rotation.set(0, 0, 0);
        _matDummy.scale.set(1.6, 0.9 + rng() * 0.4, 1.3);
        _matDummy.updateMatrix();
        mounds.setMatrixAt(idx++, _matDummy.matrix);
      }
    }
    mounds.computeBoundingSphere();
    g.add(mounds);
  }

  return g;
}
