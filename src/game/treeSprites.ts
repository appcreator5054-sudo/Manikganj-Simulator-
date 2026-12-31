import * as THREE from 'three';

export type TreeSpriteKey =
  | 'oak_summer'
  | 'oak_spring'
  | 'fruit_tree_summer'
  | 'maple_summer'
  | 'birch_summer'
  | 'birch_spring'
  | 'birch_autumn'
  | 'birch_winter'
  | 'pine_summer'
  | 'bush_spring'
  | 'bush_autumn'
  | 'hedge_spring'
  | 'hedge_summer';

interface TreeSpriteSpec {
  key: TreeSpriteKey;
  url: string;
  /** Natural image pixel ratio (width / height) measured from actual WebP files */
  aspect: number;
  /** Base world height in meters before per-instance scale variation */
  baseHeight: number;
  /** Crossed two-plane volume for trees/bushes, single oriented plane for hedges */
  crossed: boolean;
  /** Slight downward ground tuck so soil base never floats above terrain */
  sinkY: number;
}

/**
 * Exact manifest of all 13 alpha-transparent WebP vegetation sprites uploaded
 * under `public/assets/trees/`.
 */
export const TREE_SPRITE_SPECS: TreeSpriteSpec[] = [
  { key: 'fruit_tree_summer', url: './assets/trees/fruit-tree-summer.webp', aspect: 220 / 202, baseHeight: 7.4, crossed: true, sinkY: -0.22 },
  { key: 'oak_summer', url: './assets/trees/oak-summer.webp', aspect: 220 / 220, baseHeight: 8.6, crossed: true, sinkY: -0.24 },
  { key: 'oak_spring', url: './assets/trees/oak-spring.webp', aspect: 220 / 219, baseHeight: 8.0, crossed: true, sinkY: -0.24 },
  { key: 'maple_summer', url: './assets/trees/maple-summer.webp', aspect: 220 / 249, baseHeight: 8.2, crossed: true, sinkY: -0.22 },
  { key: 'birch_summer', url: './assets/trees/birch-summer.webp', aspect: 220 / 284, baseHeight: 8.4, crossed: true, sinkY: -0.2 },
  { key: 'birch_spring', url: './assets/trees/birch-spring.webp', aspect: 220 / 306, baseHeight: 8.2, crossed: true, sinkY: -0.2 },
  { key: 'birch_autumn', url: './assets/trees/birch-autumn.webp', aspect: 220 / 307, baseHeight: 7.8, crossed: true, sinkY: -0.2 },
  { key: 'birch_winter', url: './assets/trees/birch-winter.webp', aspect: 220 / 313, baseHeight: 7.4, crossed: true, sinkY: -0.2 },
  { key: 'pine_summer', url: './assets/trees/pine-summer.webp', aspect: 220 / 359, baseHeight: 9.8, crossed: true, sinkY: -0.24 },
  { key: 'bush_spring', url: './assets/trees/bush-spring.webp', aspect: 300 / 245, baseHeight: 2.35, crossed: true, sinkY: -0.1 },
  { key: 'bush_autumn', url: './assets/trees/bush-autumn.webp', aspect: 300 / 244, baseHeight: 2.15, crossed: true, sinkY: -0.1 },
  { key: 'hedge_spring', url: './assets/trees/hedge-spring.webp', aspect: 220 / 157, baseHeight: 2.2, crossed: false, sinkY: -0.12 },
  { key: 'hedge_summer', url: './assets/trees/hedge-summer.webp', aspect: 220 / 157, baseHeight: 2.35, crossed: false, sinkY: -0.12 },
];

const SPEC_BY_KEY = new Map<TreeSpriteKey, TreeSpriteSpec>(
  TREE_SPRITE_SPECS.map((s) => [s.key, s])
);

function buildBottomGroundedPlaneGeo(
  width: number,
  height: number,
  sinkY: number,
  crossed: boolean
): THREE.BufferGeometry {
  const hw = width * 0.5;
  const y0 = sinkY;
  const y1 = height + sinkY;

  if (!crossed) {
    const geo = new THREE.PlaneGeometry(width, height);
    geo.translate(0, height * 0.5 + sinkY, 0);
    geo.userData.sharedAsset = true;
    return geo;
  }

  // Merge two orthogonal bottom-grounded quads (0° and 90° around Y) into a single
  // BufferGeometry so each instanced tree renders in 1 draw call per species per chunk.
  const positions = new Float32Array([
    // Plane A (XY)
    -hw, y0, 0,
     hw, y0, 0,
     hw, y1, 0,
    -hw, y1, 0,
    // Plane B (ZY)
    0, y0, -hw,
    0, y0,  hw,
    0, y1,  hw,
    0, y1, -hw,
  ]);
  const normals = new Float32Array([
    0, 0, 1,  0, 0, 1,  0, 0, 1,  0, 0, 1,
    1, 0, 0,  1, 0, 0,  1, 0, 0,  1, 0, 0,
  ]);
  const uvs = new Float32Array([
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
  ]);
  const indices = new Uint16Array([
    0, 1, 2,  0, 2, 3,
    4, 5, 6,  4, 6, 7,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  geo.userData.sharedAsset = true;
  return geo;
}

export interface SpriteInstanceTransform {
  x: number;
  z: number;
  rotY: number;
  scale: number;
  tintHex: number;
}

/**
 * Shared loader & GPU-resource pool for the uploaded WebP tree/bush/hedge sprites.
 * Each asset is fetched once and reused across all streamed world chunks via
 * `THREE.InstancedMesh` to keep draw calls and memory footprint low on Android.
 */
export class TreeSpriteLibrary {
  private geometries = new Map<TreeSpriteKey, THREE.BufferGeometry>();
  private materials = new Map<TreeSpriteKey, THREE.MeshStandardMaterial>();
  private textures = new Map<TreeSpriteKey, THREE.Texture>();
  private matSet = new Set<THREE.Material>();
  private geoSet = new Set<THREE.BufferGeometry>();
  private disposed = false;

  constructor(maxAnisotropy = 4) {
    const loader = new THREE.TextureLoader();

    for (const spec of TREE_SPRITE_SPECS) {
      const geo = buildBottomGroundedPlaneGeo(
        spec.baseHeight * spec.aspect,
        spec.baseHeight,
        spec.sinkY,
        spec.crossed
      );
      this.geometries.set(spec.key, geo);
      this.geoSet.add(geo);

      const mat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        alphaTest: 0.42,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
        visible: false, // Revealed cleanly once WebP finishes decoding
      });
      mat.userData.sharedAsset = true;
      this.materials.set(spec.key, mat);
      this.matSet.add(mat);

      loader.load(
        spec.url,
        (tex) => {
          if (this.disposed) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.wrapS = THREE.ClampToEdgeWrapping;
          tex.wrapT = THREE.ClampToEdgeWrapping;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          tex.magFilter = THREE.LinearFilter;
          tex.anisotropy = Math.max(1, maxAnisotropy);
          tex.needsUpdate = true;
          this.textures.set(spec.key, tex);
          mat.map = tex;
          mat.visible = true;
          mat.needsUpdate = true;
        },
        undefined,
        (err) => {
          console.error(`[ManikganjSimulator] Failed to load tree sprite (${spec.url}):`, err);
        }
      );
    }
  }

  public hasMaterial(mat: THREE.Material): boolean {
    return this.matSet.has(mat);
  }

  public hasGeometry(geo: THREE.BufferGeometry): boolean {
    return this.geoSet.has(geo);
  }

  /**
   * Builds one `THREE.InstancedMesh` per vegetation key present in the chunk.
   * Zero extra network requests and minimal draw calls per chunk.
   */
  public buildChunkInstancedMeshes(
    buckets: Map<TreeSpriteKey, SpriteInstanceTransform[]>,
    targetGroup: THREE.Group
  ): void {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    buckets.forEach((items, key) => {
      if (items.length === 0) return;
      const geo = this.geometries.get(key);
      const mat = this.materials.get(key);
      if (!geo || !mat) return;

      const mesh = new THREE.InstancedMesh(geo, mat, items.length);
      mesh.userData.sharedAsset = true;
      mesh.userData.isTreeSpriteInstanced = true;
      mesh.castShadow = false;
      mesh.receiveShadow = false;

      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        dummy.position.set(it.x, 0, it.z);
        dummy.rotation.set(0, it.rotY, 0);
        dummy.scale.setScalar(it.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.setHex(it.tintHex);
        mesh.setColorAt(i, color);
      }

      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      targetGroup.add(mesh);
    });
  }

  public getSpec(key: TreeSpriteKey): TreeSpriteSpec | undefined {
    return SPEC_BY_KEY.get(key);
  }

  public dispose(): void {
    this.disposed = true;
    this.textures.forEach((t) => t.dispose());
    this.textures.clear();
    this.materials.forEach((m) => m.dispose());
    this.materials.clear();
    this.geometries.forEach((g) => g.dispose());
    this.geometries.clear();
    this.matSet.clear();
    this.geoSet.clear();
  }
}

/** Deterministic zone-appropriate selector tuned for Manikganj District greenery */
export function pickTreeSpriteForZone(
  zone: 'urban' | 'market' | 'residential' | 'rural' | 'highway' | 'transition',
  rng: () => number
): TreeSpriteKey {
  const r = rng();
  if (zone === 'urban' || zone === 'market') {
    if (r < 0.32) return 'oak_summer';
    if (r < 0.56) return 'fruit_tree_summer';
    if (r < 0.72) return 'pine_summer';
    if (r < 0.84) return 'oak_spring';
    if (r < 0.92) return 'hedge_summer';
    return 'bush_spring';
  }
  if (zone === 'highway') {
    if (r < 0.28) return 'oak_summer';
    if (r < 0.5) return 'pine_summer';
    if (r < 0.68) return 'maple_summer';
    if (r < 0.82) return 'fruit_tree_summer';
    if (r < 0.92) return 'birch_summer';
    return 'birch_autumn';
  }
  if (zone === 'residential') {
    if (r < 0.32) return 'fruit_tree_summer';
    if (r < 0.52) return 'oak_summer';
    if (r < 0.66) return 'oak_spring';
    if (r < 0.78) return 'bush_spring';
    if (r < 0.88) return 'hedge_spring';
    return 'hedge_summer';
  }
  // Rural / transition countryside
  if (r < 0.26) return 'fruit_tree_summer';
  if (r < 0.44) return 'oak_summer';
  if (r < 0.56) return 'birch_summer';
  if (r < 0.66) return 'birch_spring';
  if (r < 0.74) return 'maple_summer';
  if (r < 0.81) return 'oak_spring';
  if (r < 0.87) return 'bush_spring';
  if (r < 0.92) return 'bush_autumn';
  if (r < 0.96) return 'birch_autumn';
  return 'birch_winter';
}
