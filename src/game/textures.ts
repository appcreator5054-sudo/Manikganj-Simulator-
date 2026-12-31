import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

function finalizeColorTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  if (repeatX !== 1 || repeatY !== 1) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
  } else {
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

export interface ProceduralTexturePack {
  roadHighway: THREE.CanvasTexture;
  roadDistrict: THREE.CanvasTexture;
  roadVillage: THREE.CanvasTexture;
  roadBump: THREE.CanvasTexture;
  terrainGrass: THREE.CanvasTexture;
  ricePaddy: THREE.CanvasTexture;
  sidewalkConcrete: THREE.CanvasTexture;
  water: THREE.CanvasTexture;
  truckArtRear: THREE.CanvasTexture;
  truckArtCommercial: THREE.CanvasTexture;
  truckCrownArt: THREE.CanvasTexture;
  truckFrontWindshield: THREE.CanvasTexture;
  bdPlate: THREE.CanvasTexture;
  tarpaulinBump: THREE.CanvasTexture;
  tinRoof: THREE.CanvasTexture;
  brickWall: THREE.CanvasTexture;
  shutterDoor: THREE.CanvasTexture;
  hospitalBanner: THREE.CanvasTexture;
  overpassBanner: THREE.CanvasTexture;
  fuelBanner: THREE.CanvasTexture;
  busStandBanner: THREE.CanvasTexture;
  fuelTotemTex: THREE.CanvasTexture;
  clinicBanner: THREE.CanvasTexture;
  busLiveryGreen: THREE.CanvasTexture;
  busLiveryShyamoli: THREE.CanvasTexture;
  busLiveryHanif: THREE.CanvasTexture;
  barkTex: THREE.CanvasTexture;
  leafClusterTex: THREE.CanvasTexture;
  palmFrondTex: THREE.CanvasTexture;
  tireTread: THREE.CanvasTexture;
  tireBump: THREE.CanvasTexture;
  wheelRimSteel: THREE.CanvasTexture;
  wheelRimAlloy: THREE.CanvasTexture;
  tarpaulinColor: THREE.CanvasTexture;
  grilleMesh: THREE.CanvasTexture;
  metalPanelBump: THREE.CanvasTexture;
  riceGolden: THREE.CanvasTexture;
  riceSeedling: THREE.CanvasTexture;
  juteField: THREE.CanvasTexture;
  maizeField: THREE.CanvasTexture;
  mustardField: THREE.CanvasTexture;
  vegPlot: THREE.CanvasTexture;
  pulseField: THREE.CanvasTexture;
  dashboardGauge: THREE.CanvasTexture;
  woodTrim: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  shopSigns: THREE.CanvasTexture[];
  buildingFacades: THREE.CanvasTexture[];
  createRoadSignTexture: (lines: Array<{ bn: string; en: string; arrow?: '↑' | '←' | '→' }>) => THREE.CanvasTexture;
  createGantryTexture: (
    leftBn: string,
    leftEn: string,
    rightBn: string,
    rightEn: string
  ) => THREE.CanvasTexture;
  createTruckVisorTexture: (text: string, bgHex?: string, folkArt?: boolean) => THREE.CanvasTexture;
  createBdPlateTexture: (numText: string) => THREE.CanvasTexture;
  createContainerSideTexture: (brand: string, baseHex: string) => THREE.CanvasTexture;
  createFolkPanelTexture: (baseHex?: string) => THREE.CanvasTexture;
  createBrandBadgeTexture: (brand: string, colorHex?: string) => THREE.CanvasTexture;
  createHazardBumperTexture: () => THREE.CanvasTexture;
  createTankerPlacardTexture: (brand?: string) => THREE.CanvasTexture;
  createDumpSteelTexture: (baseHex?: string) => THREE.CanvasTexture;
  dispose: () => void;
}

export function buildProceduralTextures(maxAnisotropy: number): ProceduralTexturePack {
  const aniso = Math.min(maxAnisotropy, 16);
  const owned: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    owned.push(t);
    return t;
  };

  // 1. High-Detail Highway Asphalt with micro-aggregate, subtle tire tracks & crisp lane paint
  const [hwC, hwCtx] = createCanvas(512, 512);
  hwCtx.fillStyle = '#323842';
  hwCtx.fillRect(0, 0, 512, 512);
  // Subtle cross-road tonal variation
  const hwGrad = hwCtx.createLinearGradient(0, 0, 512, 0);
  hwGrad.addColorStop(0, '#2a3039');
  hwGrad.addColorStop(0.2, '#383f4a');
  hwGrad.addColorStop(0.5, '#343b46');
  hwGrad.addColorStop(0.8, '#383f4a');
  hwGrad.addColorStop(1, '#2a3039');
  hwCtx.fillStyle = hwGrad;
  hwCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const v = 38 + Math.floor(Math.random() * 44);
    hwCtx.fillStyle = `rgb(${v},${v + 2},${v + 6})`;
    hwCtx.fillRect(Math.random() * 512, Math.random() * 512, 1.5 + Math.random() * 1.5, 1.5 + Math.random() * 1.5);
  }
  // Subtle tar crack lines for realism
  hwCtx.strokeStyle = 'rgba(14, 17, 22, 0.35)';
  hwCtx.lineWidth = 1.2;
  hwCtx.beginPath();
  hwCtx.moveTo(148, 0);
  hwCtx.lineTo(154, 180);
  hwCtx.lineTo(149, 340);
  hwCtx.lineTo(152, 512);
  hwCtx.stroke();
  // Darkened worn wheel paths in both carriageways
  hwCtx.fillStyle = 'rgba(12,16,22,0.26)';
  hwCtx.fillRect(88, 0, 44, 512);
  hwCtx.fillRect(156, 0, 40, 512);
  hwCtx.fillRect(316, 0, 40, 512);
  hwCtx.fillRect(380, 0, 44, 512);
  // Gravel shoulder bands & crisp reflective edge lines
  hwCtx.fillStyle = '#736a58';
  hwCtx.fillRect(0, 0, 14, 512);
  hwCtx.fillRect(498, 0, 14, 512);
  hwCtx.fillStyle = '#f8fafc';
  hwCtx.fillRect(22, 0, 9, 512);
  hwCtx.fillRect(481, 0, 9, 512);
  // Outer carriage dashed lane dividers (white, 2 crisp lanes per direction)
  hwCtx.fillStyle = 'rgba(248, 250, 252, 0.9)';
  for (let y = 24; y < 512; y += 128) {
    hwCtx.fillRect(132, y, 7, 56);
    hwCtx.fillRect(373, y, 7, 56);
  }
  // Solid double-yellow median border lines flanking the raised concrete highway divider
  hwCtx.fillStyle = '#facc15';
  hwCtx.fillRect(236, 0, 6, 512);
  hwCtx.fillRect(270, 0, 6, 512);
  const roadHighway = track(finalizeColorTexture(hwC, aniso));
  roadHighway.wrapS = THREE.ClampToEdgeWrapping;
  roadHighway.wrapT = THREE.RepeatWrapping;

  // 1b. District / Main Two-Lane Road (painted yellow dashed overtaking line, NO raised concrete divider!)
  const [drC, drCtx] = createCanvas(512, 512);
  drCtx.fillStyle = '#3f454f';
  drCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 11000; i++) {
    const v = 50 + Math.floor(Math.random() * 38);
    drCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    drCtx.fillRect(Math.random() * 512, Math.random() * 512, 1.8, 1.8);
  }
  // Subtle worn wheel tracks
  drCtx.fillStyle = 'rgba(15, 20, 26, 0.22)';
  drCtx.fillRect(108, 0, 52, 512);
  drCtx.fillRect(352, 0, 52, 512);
  // Crisp gravel border & white solid shoulder edge lines
  drCtx.fillStyle = '#7e715b';
  drCtx.fillRect(0, 0, 22, 512);
  drCtx.fillRect(490, 0, 22, 512);
  drCtx.fillStyle = 'rgba(248, 250, 252, 0.88)';
  drCtx.fillRect(30, 0, 8, 512);
  drCtx.fillRect(474, 0, 8, 512);
  // Broken yellow center line indicating two-way road with safe overtaking allowed
  drCtx.fillStyle = '#eab308';
  for (let y = 20; y < 512; y += 128) {
    drCtx.fillRect(251, y, 10, 62);
  }
  const roadDistrict = track(finalizeColorTexture(drC, aniso));
  roadDistrict.wrapS = THREE.ClampToEdgeWrapping;
  roadDistrict.wrapT = THREE.RepeatWrapping;

  // 2. Weathered Rural / District Asphalt Road (matches reference photos with patches & dusty shoulders)
  const [vrC, vrCtx] = createCanvas(512, 512);
  vrCtx.fillStyle = '#535658';
  vrCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 9500; i++) {
    const v = 64 + Math.floor(Math.random() * 34);
    vrCtx.fillStyle = `rgb(${v},${v + 1},${v + 1})`;
    vrCtx.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
  }
  // Subtle repaired asphalt patches & hairline cracks
  vrCtx.fillStyle = 'rgba(42, 46, 50, 0.34)';
  vrCtx.fillRect(110, 62, 92, 68);
  vrCtx.fillRect(298, 286, 108, 76);
  vrCtx.strokeStyle = 'rgba(26, 28, 30, 0.4)';
  vrCtx.lineWidth = 1.4;
  vrCtx.beginPath();
  vrCtx.moveTo(196, 18);
  vrCtx.lineTo(208, 144);
  vrCtx.lineTo(188, 260);
  vrCtx.stroke();
  // Dusty earthen shoulder encroachment
  vrCtx.fillStyle = '#8b775b';
  vrCtx.fillRect(0, 0, 40, 512);
  vrCtx.fillRect(472, 0, 40, 512);
  vrCtx.fillStyle = 'rgba(229,226,216,0.68)';
  vrCtx.fillRect(46, 0, 7, 512);
  vrCtx.fillRect(459, 0, 7, 512);
  vrCtx.fillStyle = 'rgba(222,188,72,0.62)';
  for (let y = 26; y < 512; y += 150) {
    vrCtx.fillRect(252, y, 7, 52);
  }
  const roadVillage = track(finalizeColorTexture(vrC, aniso));
  roadVillage.wrapS = THREE.ClampToEdgeWrapping;
  roadVillage.wrapT = THREE.RepeatWrapping;

  // Road linear bump
  const [rbC, rbCtx] = createCanvas(256, 256);
  rbCtx.fillStyle = '#808080';
  rbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const v = 86 + Math.floor(Math.random() * 88);
    rbCtx.fillStyle = `rgb(${v},${v},${v})`;
    rbCtx.fillRect(Math.random() * 256, Math.random() * 256, 2, 2);
  }
  const roadBump = track(new THREE.CanvasTexture(rbC));
  roadBump.wrapS = THREE.RepeatWrapping;
  roadBump.wrapT = THREE.RepeatWrapping;
  roadBump.repeat.set(2, 4);

  // 3. Natural Muted Olive Terrain Grass (realistic daylight tone, subtle organic mottling)
  const [grC, grCtx] = createCanvas(512, 512);
  grCtx.fillStyle = '#4e6138';
  grCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 48; i++) {
    const gx = Math.random() * 512;
    const gy = Math.random() * 512;
    const gr = 32 + Math.random() * 72;
    const rad = grCtx.createRadialGradient(gx, gy, 4, gx, gy, gr);
    const warm = i % 3 === 0;
    rad.addColorStop(0, warm ? 'rgba(116, 108, 62, 0.16)' : 'rgba(62, 84, 42, 0.18)');
    rad.addColorStop(1, 'rgba(78, 97, 56, 0)');
    grCtx.fillStyle = rad;
    grCtx.fillRect(gx - gr, gy - gr, gr * 2, gr * 2);
  }
  for (let i = 0; i < 7200; i++) {
    const g = 82 + Math.floor(Math.random() * 38);
    grCtx.fillStyle = `rgb(${Math.floor(g * 0.78)},${g},${Math.floor(g * 0.54)})`;
    grCtx.fillRect(Math.random() * 512, Math.random() * 512, 3 + Math.random() * 5, 3 + Math.random() * 5);
  }
  const terrainGrass = track(finalizeColorTexture(grC, aniso, 58, 58));

  // 4. Natural Bangladeshi Rice Paddy Texture
  const [rpC, rpCtx] = createCanvas(256, 256);
  rpCtx.fillStyle = '#5c753d';
  rpCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    rpCtx.fillStyle = y % 16 === 0 ? '#658042' : '#4d6533';
    rpCtx.fillRect(0, y, 256, 4);
    rpCtx.fillStyle = 'rgba(130, 158, 92, 0.28)';
    rpCtx.fillRect(0, y + 4, 256, 2);
  }
  rpCtx.strokeStyle = '#6b5b43';
  rpCtx.lineWidth = 10;
  rpCtx.strokeRect(5, 5, 246, 246);
  const ricePaddy = track(finalizeColorTexture(rpC, aniso, 2, 2));

  // 5. Concrete Footpath / Sidewalk with curbs
  const [swC, swCtx] = createCanvas(256, 256);
  swCtx.fillStyle = '#9ca3af';
  swCtx.fillRect(0, 0, 256, 256);
  swCtx.strokeStyle = '#64748b';
  swCtx.lineWidth = 3;
  for (let y = 0; y < 256; y += 64) {
    swCtx.beginPath();
    swCtx.moveTo(0, y);
    swCtx.lineTo(256, y);
    swCtx.stroke();
  }
  for (let x = 0; x < 256; x += 64) {
    swCtx.beginPath();
    swCtx.moveTo(x, 0);
    swCtx.lineTo(x, 256);
    swCtx.stroke();
  }
  const sidewalkConcrete = track(finalizeColorTexture(swC, aniso, 1, 6));

  // 6. Kaliganga River Water with Sky Reflection & Soft Ripples
  const [wtC, wtCtx] = createCanvas(512, 512);
  const wg = wtCtx.createLinearGradient(0, 0, 512, 512);
  wg.addColorStop(0, '#1e6e96');
  wg.addColorStop(0.35, '#3b9cc9');
  wg.addColorStop(0.68, '#2b86b2');
  wg.addColorStop(1, '#1a5d80');
  wtCtx.fillStyle = wg;
  wtCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 650; i++) {
    wtCtx.fillStyle =
      i % 3 === 0
        ? 'rgba(224,242,254,0.22)'
        : i % 3 === 1
        ? 'rgba(255,255,255,0.14)'
        : 'rgba(12,56,82,0.24)';
    wtCtx.fillRect(
      Math.random() * 512,
      Math.random() * 512,
      16 + Math.random() * 54,
      1.5 + Math.random() * 2.5
    );
  }
  const water = track(finalizeColorTexture(wtC, aniso, 2, 8));

  // 7. Bangladeshi Folk Truck-Art Rear Panel
  const [taC, taCtx] = createCanvas(512, 320);
  taCtx.fillStyle = '#f59e0b';
  taCtx.fillRect(0, 0, 512, 320);
  taCtx.lineWidth = 18;
  taCtx.strokeStyle = '#047857';
  taCtx.strokeRect(9, 9, 494, 302);
  taCtx.lineWidth = 6;
  taCtx.strokeStyle = '#dc2626';
  taCtx.strokeRect(24, 24, 464, 272);
  for (const sx of [118, 256, 394]) {
    taCtx.fillStyle = '#0ea5e9';
    taCtx.fillRect(sx - 6, 26, 12, 268);
    taCtx.fillStyle = '#facc15';
    for (let y = 40; y < 280; y += 28) {
      taCtx.beginPath();
      taCtx.arc(sx, y, 4, 0, Math.PI * 2);
      taCtx.fill();
    }
  }
  const drawFlower = (cx: number, cy: number, r: number, color: string) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      taCtx.fillStyle = color;
      taCtx.beginPath();
      taCtx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, r * 0.45, 0, Math.PI * 2);
      taCtx.fill();
    }
    taCtx.fillStyle = '#facc15';
    taCtx.beginPath();
    taCtx.arc(cx, cy, r * 0.45, 0, Math.PI * 2);
    taCtx.fill();
  };
  drawFlower(72, 92, 20, '#e11d48');
  drawFlower(72, 205, 18, '#0284c7');
  drawFlower(440, 92, 20, '#e11d48');
  drawFlower(440, 205, 18, '#0284c7');
  drawFlower(186, 86, 22, '#f43f5e');
  drawFlower(326, 86, 22, '#10b981');
  // Primary truck rear signboard featuring exact Bengali branding: "আকাশ এন্টারপ্রাইজ"
  taCtx.fillStyle = '#0f3d2e';
  taCtx.fillRect(36, 98, 440, 108);
  taCtx.strokeStyle = '#fde047';
  taCtx.lineWidth = 5;
  taCtx.strokeRect(36, 98, 440, 108);
  taCtx.fillStyle = '#fef08a';
  taCtx.font = 'bold 46px "Noto Sans Bengali", "Hind Siliguri", sans-serif';
  taCtx.textAlign = 'center';
  taCtx.textBaseline = 'middle';
  taCtx.fillText('আকাশ এন্টারপ্রাইজ', 256, 144);
  taCtx.fillStyle = '#f8fafc';
  taCtx.font = 'bold 16px sans-serif';
  taCtx.fillText('MANIKGANJ TRANSPORT • BD', 256, 186);

  taCtx.fillStyle = '#b91c1c';
  taCtx.fillRect(42, 224, 428, 38);
  taCtx.fillStyle = '#ffffff';
  taCtx.font = 'bold 20px "Noto Sans Bengali", sans-serif';
  taCtx.fillText('মা ও বাবার দোয়া • নিরাপদ যাত্রা', 256, 243);
  taCtx.fillStyle = '#065f46';
  taCtx.fillRect(184, 272, 144, 34);
  taCtx.strokeStyle = '#e2e8f0';
  taCtx.lineWidth = 2;
  taCtx.strokeRect(186, 274, 140, 30);
  taCtx.fillStyle = '#ecfdf5';
  taCtx.font = 'bold 14px sans-serif';
  taCtx.fillText('ঢাকা মেট্রো-ট ১১-৫৮৪২', 256, 289);
  // Subtle metallic frame bolts & reflective corner safety tape
  for (const bx of [22, 490]) {
    for (const by of [28, 160, 292]) {
      taCtx.fillStyle = '#334155';
      taCtx.beginPath();
      taCtx.arc(bx, by, 4, 0, Math.PI * 2);
      taCtx.fill();
      taCtx.fillStyle = '#cbd5e1';
      taCtx.beginPath();
      taCtx.arc(bx - 1, by - 1, 1.8, 0, Math.PI * 2);
      taCtx.fill();
    }
  }
  const dustGradRear = taCtx.createLinearGradient(0, 240, 0, 320);
  dustGradRear.addColorStop(0, 'rgba(92,74,52,0)');
  dustGradRear.addColorStop(1, 'rgba(92,74,52,0.22)');
  taCtx.fillStyle = dustGradRear;
  taCtx.fillRect(0, 240, 512, 80);
  const truckArtRear = track(finalizeColorTexture(taC, aniso));

  // 7b. Secondary Commercial Truck Rear Panel (non-primary fleet trucks)
  const [tcC, tcCtx] = createCanvas(512, 320);
  tcCtx.fillStyle = '#1e293b';
  tcCtx.fillRect(0, 0, 512, 320);
  // Subtle horizontal panel seams
  tcCtx.strokeStyle = 'rgba(15,23,42,0.65)';
  tcCtx.lineWidth = 2;
  for (let py = 64; py < 260; py += 64) {
    tcCtx.beginPath();
    tcCtx.moveTo(16, py);
    tcCtx.lineTo(496, py);
    tcCtx.stroke();
  }
  tcCtx.strokeStyle = '#facc15';
  tcCtx.lineWidth = 8;
  tcCtx.strokeRect(16, 16, 480, 288);
  // Diagonal reflective red/white hazard stripes across lower bar
  tcCtx.fillStyle = '#e2e8f0';
  tcCtx.fillRect(20, 232, 472, 30);
  tcCtx.fillStyle = '#dc2626';
  for (let hx = 10; hx < 500; hx += 48) {
    tcCtx.beginPath();
    tcCtx.moveTo(hx, 262);
    tcCtx.lineTo(hx + 22, 262);
    tcCtx.lineTo(hx + 36, 232);
    tcCtx.lineTo(hx + 14, 232);
    tcCtx.closePath();
    tcCtx.fill();
  }
  tcCtx.fillStyle = '#f8fafc';
  tcCtx.font = 'bold 28px sans-serif';
  tcCtx.textAlign = 'center';
  tcCtx.textBaseline = 'middle';
  tcCtx.fillText('LONG VEHICLE', 256, 98);
  tcCtx.fillStyle = '#fde047';
  tcCtx.font = 'bold 22px "Noto Sans Bengali", sans-serif';
  tcCtx.fillText('নিরাপদ দূরত্ব বজায় রাখুন', 256, 152);
  tcCtx.fillStyle = '#cbd5e1';
  tcCtx.font = 'bold 16px sans-serif';
  tcCtx.fillText('BANGLADESH FREIGHT LINE', 256, 198);
  tcCtx.fillStyle = '#065f46';
  tcCtx.fillRect(184, 272, 144, 34);
  tcCtx.strokeStyle = '#e2e8f0';
  tcCtx.lineWidth = 2;
  tcCtx.strokeRect(186, 274, 140, 30);
  tcCtx.fillStyle = '#ecfdf5';
  tcCtx.font = 'bold 14px sans-serif';
  tcCtx.fillText('ঢাকা মেট্রো-ট ১৪-২২০৯', 256, 289);
  tcCtx.fillStyle = dustGradRear;
  tcCtx.fillRect(0, 240, 512, 80);
  const truckArtCommercial = track(finalizeColorTexture(tcC, aniso));

  // 7c. Bangladeshi Folk-Art Cab Crown Crest (colorful top fascia above windshield like reference images)
  const [crC, crCtx] = createCanvas(512, 128);
  crCtx.fillStyle = '#0f3d2e';
  crCtx.fillRect(0, 0, 512, 128);
  crCtx.strokeStyle = '#facc15';
  crCtx.lineWidth = 10;
  crCtx.strokeRect(5, 5, 502, 118);
  crCtx.strokeStyle = '#ef4444';
  crCtx.lineWidth = 4;
  crCtx.strokeRect(14, 14, 484, 100);
  // Folk rosettes on both edges
  for (const fx of [58, 454]) {
    crCtx.fillStyle = '#f43f5e';
    crCtx.beginPath();
    crCtx.arc(fx, 64, 26, 0, Math.PI * 2);
    crCtx.fill();
    crCtx.fillStyle = '#fde047';
    crCtx.beginPath();
    crCtx.arc(fx, 64, 14, 0, Math.PI * 2);
    crCtx.fill();
    crCtx.fillStyle = '#0284c7';
    crCtx.beginPath();
    crCtx.arc(fx, 64, 6, 0, Math.PI * 2);
    crCtx.fill();
  }
  crCtx.fillStyle = '#fde047';
  crCtx.font = 'bold 38px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  crCtx.textAlign = 'center';
  crCtx.textBaseline = 'middle';
  crCtx.fillText('মানিকগঞ্জ এক্সপ্রেস', 256, 52);
  crCtx.fillStyle = '#f8fafc';
  crCtx.font = 'bold 18px "Barlow Condensed", sans-serif';
  crCtx.fillText('BANGLADESH EXPRESS • ALL PERMIT', 256, 94);
  const truckCrownArt = track(finalizeColorTexture(crC, aniso));

  // 8. Realistic Laminated Front Windshield with Gasket, Sunband & Reflections
  const [wsC, wsCtx] = createCanvas(512, 256);
  const wsg = wsCtx.createLinearGradient(0, 0, 0, 256);
  wsg.addColorStop(0, '#091522');
  wsg.addColorStop(0.28, '#13283a');
  wsg.addColorStop(0.62, '#1e3a52');
  wsg.addColorStop(1, '#182635');
  wsCtx.fillStyle = wsg;
  wsCtx.fillRect(0, 0, 512, 256);
  // Subtle sky reflection bands & faint cabin dash silhouette
  wsCtx.fillStyle = 'rgba(186,230,253,0.16)';
  wsCtx.beginPath();
  wsCtx.moveTo(42, 0);
  wsCtx.lineTo(195, 0);
  wsCtx.lineTo(82, 256);
  wsCtx.lineTo(0, 256);
  wsCtx.fill();
  wsCtx.fillStyle = 'rgba(224,242,254,0.08)';
  wsCtx.beginPath();
  wsCtx.moveTo(270, 0);
  wsCtx.lineTo(340, 0);
  wsCtx.lineTo(250, 256);
  wsCtx.lineTo(190, 256);
  wsCtx.fill();
  // Subtle dual wiper arc sheen marks
  wsCtx.strokeStyle = 'rgba(226,232,240,0.08)';
  wsCtx.lineWidth = 4;
  wsCtx.beginPath();
  wsCtx.arc(145, 248, 138, Math.PI * 1.15, Math.PI * 1.72);
  wsCtx.stroke();
  wsCtx.beginPath();
  wsCtx.arc(345, 248, 138, Math.PI * 1.15, Math.PI * 1.72);
  wsCtx.stroke();
  // Top shaded sunband & banner
  wsCtx.fillStyle = 'rgba(10,18,30,0.92)';
  wsCtx.fillRect(0, 0, 512, 64);
  wsCtx.fillStyle = '#fde047';
  wsCtx.fillRect(0, 60, 512, 3.5);
  wsCtx.fillStyle = '#ffffff';
  wsCtx.font = 'bold 31px sans-serif';
  wsCtx.textAlign = 'center';
  wsCtx.textBaseline = 'middle';
  wsCtx.fillText('Manikganj Express', 256, 33);
  // Crisp black rubber weather-seal gasket border
  wsCtx.strokeStyle = '#090d14';
  wsCtx.lineWidth = 14;
  wsCtx.strokeRect(7, 7, 498, 242);
  wsCtx.strokeStyle = 'rgba(148,163,184,0.22)';
  wsCtx.lineWidth = 2;
  wsCtx.strokeRect(15, 15, 482, 226);
  const truckFrontWindshield = track(finalizeColorTexture(wsC, aniso));

  // 9. BD License Plate
  const [plC, plCtx] = createCanvas(256, 96);
  plCtx.fillStyle = '#047857';
  plCtx.fillRect(0, 0, 256, 96);
  plCtx.strokeStyle = '#ffffff';
  plCtx.lineWidth = 5;
  plCtx.strokeRect(5, 5, 246, 86);
  plCtx.fillStyle = '#ffffff';
  plCtx.font = 'bold 28px sans-serif';
  plCtx.textAlign = 'center';
  plCtx.textBaseline = 'middle';
  plCtx.fillText('ঢাকা মেট্রো-ট', 128, 34);
  plCtx.font = 'bold 30px sans-serif';
  plCtx.fillText('১১-৫৮৪২', 128, 68);
  const bdPlate = track(finalizeColorTexture(plC, aniso));

  // 10. Realistic Woven Canvas Tarpaulin Bump & Shading Maps (512x512)
  const [tbC, tbCtx] = createCanvas(512, 512);
  tbCtx.fillStyle = '#808080';
  tbCtx.fillRect(0, 0, 512, 512);
  // Fine canvas cross-hatch fabric weave
  for (let y = 0; y < 512; y += 4) {
    tbCtx.fillStyle = y % 8 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)';
    tbCtx.fillRect(0, y, 512, 2);
  }
  for (let x = 0; x < 512; x += 4) {
    tbCtx.fillStyle = x % 8 === 0 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.05)';
    tbCtx.fillRect(x, 0, 2, 512);
  }
  // Gentle bow-rib tension ridges across length
  for (let x = 0; x < 512; x += 102) {
    const g = tbCtx.createLinearGradient(x, 0, x + 102, 0);
    g.addColorStop(0, 'rgba(218,218,218,0.48)');
    g.addColorStop(0.14, 'rgba(92,92,92,0.34)');
    g.addColorStop(0.5, 'rgba(62,62,62,0.42)');
    g.addColorStop(0.86, 'rgba(92,92,92,0.34)');
    g.addColorStop(1, 'rgba(218,218,218,0.48)');
    tbCtx.fillStyle = g;
    tbCtx.fillRect(x, 0, 102, 512);
  }
  // Stitched canvas panel seams & double-thread stitch ticks
  for (const sy of [128, 256, 384]) {
    tbCtx.fillStyle = 'rgba(40,40,40,0.45)';
    tbCtx.fillRect(0, sy - 2, 512, 4);
    tbCtx.fillStyle = 'rgba(235,235,235,0.35)';
    for (let sx = 0; sx < 512; sx += 10) {
      tbCtx.fillRect(sx, sy - 5, 5, 2);
      tbCtx.fillRect(sx + 3, sy + 4, 5, 2);
    }
  }
  // Diagonal fabric tension creases radiating near tie-down edges
  for (let x = 0; x < 512; x += 102) {
    for (const dir of [-1, 1]) {
      tbCtx.strokeStyle = 'rgba(220,220,220,0.22)';
      tbCtx.lineWidth = 3;
      tbCtx.beginPath();
      tbCtx.moveTo(x + 51, 498);
      tbCtx.lineTo(x + 51 + dir * 28, 360);
      tbCtx.stroke();
      tbCtx.strokeStyle = 'rgba(45,45,45,0.28)';
      tbCtx.lineWidth = 2;
      tbCtx.beginPath();
      tbCtx.moveTo(x + 54, 498);
      tbCtx.lineTo(x + 54 + dir * 28, 360);
      tbCtx.stroke();
    }
  }
  const tarpaulinBump = track(new THREE.CanvasTexture(tbC));
  tarpaulinBump.wrapS = THREE.RepeatWrapping;
  tarpaulinBump.wrapT = THREE.RepeatWrapping;
  tarpaulinBump.repeat.set(1, 1);

  // Neutral fabric shading/weathering color map (multiplied cleanly by tarpColor hex)
  const [tcColC, tcColCtx] = createCanvas(512, 512);
  tcColCtx.fillStyle = '#e5e7eb';
  tcColCtx.fillRect(0, 0, 512, 512);
  // Subtle canvas weave speckle
  for (let i = 0; i < 6000; i++) {
    const shade = 205 + ((i * 37) % 40);
    tcColCtx.fillStyle = `rgba(${shade},${shade},${shade},0.22)`;
    tcColCtx.fillRect((i * 73) % 512, (i * 197) % 512, 2, 2);
  }
  // Gentle fold shading between ribs
  for (let x = 0; x < 512; x += 102) {
    const fg = tcColCtx.createLinearGradient(x, 0, x + 102, 0);
    fg.addColorStop(0, 'rgba(255,255,255,0.18)');
    fg.addColorStop(0.5, 'rgba(15,23,42,0.16)');
    fg.addColorStop(1, 'rgba(255,255,255,0.18)');
    tcColCtx.fillStyle = fg;
    tcColCtx.fillRect(x, 0, 102, 512);
  }
  // Subtle stitched seams & dust gradient near skirt edge
  for (const sy of [128, 256, 384]) {
    tcColCtx.fillStyle = 'rgba(15,23,42,0.16)';
    tcColCtx.fillRect(0, sy - 1, 512, 3);
  }
  const tarpDust = tcColCtx.createLinearGradient(0, 410, 0, 512);
  tarpDust.addColorStop(0, 'rgba(120,106,82,0)');
  tarpDust.addColorStop(1, 'rgba(120,106,82,0.28)');
  tcColCtx.fillStyle = tarpDust;
  tcColCtx.fillRect(0, 410, 512, 102);
  const tarpaulinColor = track(finalizeColorTexture(tcColC, aniso, 1, 1));

  // 11. Corrugated Tin Roof
  const [tinC, tinCtx] = createCanvas(256, 256);
  tinCtx.fillStyle = '#9ca3af';
  tinCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 12) {
    tinCtx.fillStyle = '#cbd5e1';
    tinCtx.fillRect(x, 0, 5, 256);
    tinCtx.fillStyle = '#64748b';
    tinCtx.fillRect(x + 5, 0, 4, 256);
  }
  for (let i = 0; i < 420; i++) {
    tinCtx.fillStyle = 'rgba(146,64,14,0.18)';
    tinCtx.fillRect(Math.random() * 256, Math.random() * 256, 6, 8);
  }
  const tinRoof = track(finalizeColorTexture(tinC, aniso, 2, 2));

  // 12. Weathered Brick Wall
  const [brC, brCtx] = createCanvas(256, 256);
  brCtx.fillStyle = '#9ca3af';
  brCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 16; row++) {
    const offset = row % 2 === 0 ? 0 : 16;
    for (let col = -1; col < 9; col++) {
      const shade = Math.floor(Math.random() * 28);
      brCtx.fillStyle = `rgb(${155 + shade},${78 + Math.floor(shade * 0.5)},${56 + Math.floor(shade * 0.4)})`;
      brCtx.fillRect(col * 32 + offset + 2, row * 16 + 2, 28, 12);
    }
  }
  const brickWall = track(finalizeColorTexture(brC, aniso, 2, 1));

  // 13. Metal Roll-up Shop Shutter
  const [shC, shCtx] = createCanvas(256, 256);
  shCtx.fillStyle = '#64748b';
  shCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 12) {
    shCtx.fillStyle = '#94a3b8';
    shCtx.fillRect(0, y, 256, 5);
    shCtx.fillStyle = '#475569';
    shCtx.fillRect(0, y + 5, 256, 3);
  }
  const shutterDoor = track(finalizeColorTexture(shC, aniso));

  // 14. Manikganj Sadar Hospital Banner
  const [hpC, hpCtx] = createCanvas(1024, 160);
  hpCtx.fillStyle = '#f8fafc';
  hpCtx.fillRect(0, 0, 1024, 160);
  hpCtx.fillStyle = '#1e40af';
  hpCtx.fillRect(0, 0, 1024, 14);
  hpCtx.fillRect(0, 146, 1024, 14);
  hpCtx.fillStyle = '#dc2626';
  hpCtx.fillRect(66, 36, 28, 88);
  hpCtx.fillRect(36, 66, 88, 28);
  hpCtx.fillStyle = '#1e3a8a';
  hpCtx.font = 'bold 58px sans-serif';
  hpCtx.textAlign = 'center';
  hpCtx.textBaseline = 'middle';
  hpCtx.fillText('মানিকগঞ্জ সদর হাসপাতাল', 540, 68);
  hpCtx.fillStyle = '#334155';
  hpCtx.font = 'bold 26px sans-serif';
  hpCtx.fillText('MANIKGANJ SADAR HOSPITAL', 540, 120);
  const hospitalBanner = track(finalizeColorTexture(hpC, aniso));

  // 14b. Pedestrian Overpass Footbridge Banner ("Manikganj District · Bangladesh" + Flag)
  const [opC, opCtx] = createCanvas(1024, 192);
  opCtx.fillStyle = '#f1f5f9';
  opCtx.fillRect(0, 0, 1024, 192);
  opCtx.strokeStyle = '#94a3b8';
  opCtx.lineWidth = 8;
  opCtx.strokeRect(4, 4, 1016, 184);
  opCtx.fillStyle = '#047857';
  opCtx.fillRect(0, 0, 1024, 14);
  opCtx.fillRect(0, 178, 1024, 14);
  // Crisp Bangladesh Flag Circle Emblem on right side
  opCtx.fillStyle = '#006a4e';
  opCtx.beginPath();
  opCtx.arc(870, 96, 54, 0, Math.PI * 2);
  opCtx.fill();
  opCtx.fillStyle = '#f42a41';
  opCtx.beginPath();
  opCtx.arc(866, 96, 34, 0, Math.PI * 2);
  opCtx.fill();
  opCtx.fillStyle = '#0f172a';
  opCtx.font = 'bold 72px "Barlow Condensed", "Plus Jakarta Sans", sans-serif';
  opCtx.textAlign = 'left';
  opCtx.textBaseline = 'middle';
  opCtx.fillText('Manikganj District', 64, 78);
  opCtx.fillStyle = '#334155';
  opCtx.font = 'bold 38px "Plus Jakarta Sans", sans-serif';
  opCtx.fillText('Bangladesh  •  মানিকগঞ্জ জেলা', 68, 142);
  const overpassBanner = track(finalizeColorTexture(opC, aniso));

  // 14c. Bangladeshi Inter-District Coach Liveries (Green Line, Shyamoli & Hanif from reference images)
  const [blC, blCtx] = createCanvas(512, 192);
  blCtx.fillStyle = '#f8fafc';
  blCtx.fillRect(0, 0, 512, 192);
  blCtx.fillStyle = '#15803d';
  blCtx.fillRect(0, 128, 512, 64);
  blCtx.fillStyle = '#dc2626';
  blCtx.beginPath();
  blCtx.moveTo(0, 124);
  blCtx.quadraticCurveTo(180, 92, 340, 132);
  blCtx.lineTo(512, 118);
  blCtx.lineTo(512, 148);
  blCtx.lineTo(0, 148);
  blCtx.closePath();
  blCtx.fill();
  blCtx.fillStyle = '#ffffff';
  blCtx.font = 'italic bold 40px "Barlow Condensed", sans-serif';
  blCtx.textAlign = 'center';
  blCtx.fillText('GREEN LINE EXPRESS', 256, 170);
  const busLiveryGreen = track(finalizeColorTexture(blC, aniso));

  const [shbC, shbCtx] = createCanvas(512, 192);
  shbCtx.fillStyle = '#facc15';
  shbCtx.fillRect(0, 0, 512, 192);
  shbCtx.fillStyle = '#dc2626';
  shbCtx.beginPath();
  shbCtx.moveTo(0, 150);
  shbCtx.bezierCurveTo(140, 76, 280, 180, 512, 102);
  shbCtx.lineTo(512, 192);
  shbCtx.lineTo(0, 192);
  shbCtx.closePath();
  shbCtx.fill();
  shbCtx.fillStyle = '#fb923c';
  shbCtx.beginPath();
  shbCtx.moveTo(0, 166);
  shbCtx.bezierCurveTo(180, 122, 320, 186, 512, 138);
  shbCtx.lineTo(512, 164);
  shbCtx.lineTo(0, 186);
  shbCtx.closePath();
  shbCtx.fill();
  shbCtx.fillStyle = '#0f172a';
  shbCtx.font = 'italic bold 48px "Barlow Condensed", sans-serif';
  shbCtx.textAlign = 'center';
  shbCtx.fillText('SHYAMOLI', 256, 84);
  const busLiveryShyamoli = track(finalizeColorTexture(shbC, aniso));

  const [hnbC, hnbCtx] = createCanvas(512, 192);
  hnbCtx.fillStyle = '#db2777';
  hnbCtx.fillRect(0, 0, 512, 192);
  hnbCtx.fillStyle = '#f8fafc';
  hnbCtx.beginPath();
  hnbCtx.moveTo(0, 158);
  hnbCtx.quadraticCurveTo(210, 96, 512, 140);
  hnbCtx.lineTo(512, 160);
  hnbCtx.quadraticCurveTo(210, 118, 0, 178);
  hnbCtx.closePath();
  hnbCtx.fill();
  hnbCtx.fillStyle = '#3b0764';
  hnbCtx.fillRect(0, 0, 512, 36);
  hnbCtx.fillStyle = '#ffffff';
  hnbCtx.font = 'italic bold 50px "Barlow Condensed", sans-serif';
  hnbCtx.textAlign = 'center';
  hnbCtx.fillText('HANIF', 256, 108);
  const busLiveryHanif = track(finalizeColorTexture(hnbC, aniso));

  // 14d. Natural Tree Bark, Alpha-Cutout Foliage Cluster, Palm Frond & Tire Tread
  const [bkC, bkCtx] = createCanvas(128, 256);
  bkCtx.fillStyle = '#4e3b2d';
  bkCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 180; i++) {
    const shade = 48 + Math.floor(Math.random() * 44);
    bkCtx.fillStyle = `rgb(${shade + 18},${shade + 4},${Math.max(12, shade - 10)})`;
    bkCtx.fillRect(Math.random() * 124, Math.random() * 256, 3 + Math.random() * 6, 14 + Math.random() * 28);
  }
  const barkTex = track(finalizeColorTexture(bkC, aniso, 1, 2));

  const [lcC, lcCtx] = createCanvas(256, 256);
  lcCtx.clearRect(0, 0, 256, 256);
  const leafPalette = ['#2f5d22', '#3b6e28', '#4a7f2d', '#244b19', '#5a8a34'];
  for (let i = 0; i < 110; i++) {
    const ang = Math.random() * Math.PI * 2;
    const rad = Math.sqrt(Math.random()) * 98;
    const lx = 128 + Math.cos(ang) * rad;
    const ly = 128 + Math.sin(ang) * rad * 0.9;
    lcCtx.save();
    lcCtx.translate(lx, ly);
    lcCtx.rotate(Math.random() * Math.PI * 2);
    lcCtx.fillStyle = leafPalette[i % leafPalette.length];
    lcCtx.beginPath();
    lcCtx.ellipse(0, 0, 18 + Math.random() * 12, 8 + Math.random() * 6, 0, 0, Math.PI * 2);
    lcCtx.fill();
    lcCtx.restore();
  }
  const leafClusterTex = track(finalizeColorTexture(lcC, aniso));

  const [pfC, pfCtx] = createCanvas(256, 128);
  pfCtx.clearRect(0, 0, 256, 128);
  pfCtx.strokeStyle = '#3f5a22';
  pfCtx.lineWidth = 4;
  pfCtx.beginPath();
  pfCtx.moveTo(0, 64);
  pfCtx.lineTo(252, 64);
  pfCtx.stroke();
  for (let x = 14; x < 246; x += 10) {
    const len = 52 * Math.sin(((x - 10) / 240) * Math.PI);
    pfCtx.fillStyle = x % 20 === 0 ? '#2f6b20' : '#3f7f29';
    pfCtx.beginPath();
    pfCtx.moveTo(x, 64);
    pfCtx.lineTo(x + 9, 64 - len);
    pfCtx.lineTo(x + 3, 64 - len * 0.85);
    pfCtx.closePath();
    pfCtx.fill();
    pfCtx.beginPath();
    pfCtx.moveTo(x, 64);
    pfCtx.lineTo(x + 9, 64 + len);
    pfCtx.lineTo(x + 3, 64 + len * 0.85);
    pfCtx.closePath();
    pfCtx.fill();
  }
  const palmFrondTex = track(finalizeColorTexture(pfC, aniso));

  // 14d. Realistic Commercial Tire Tread + Bump + Deep-Dish Wheel Rim Textures
  const [ttC, ttCtx] = createCanvas(256, 512);
  const [ttbC, ttbCtx] = createCanvas(256, 512);
  ttCtx.fillStyle = '#1b1f25';
  ttCtx.fillRect(0, 0, 256, 512);
  ttbCtx.fillStyle = '#9a9a9a';
  ttbCtx.fillRect(0, 0, 256, 512);

  // Subtle rubber sidewall/tread micro grain
  for (let i = 0; i < 3200; i++) {
    const gx = (i * 53) % 256;
    const gy = (i * 97) % 512;
    ttCtx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.06)';
    ttCtx.fillRect(gx, gy, 2, 2);
  }
  // 4 circumferential highway drainage grooves
  for (const gx of [52, 102, 154, 204]) {
    ttCtx.fillStyle = '#090b0f';
    ttCtx.fillRect(gx - 5, 0, 10, 512);
    ttbCtx.fillStyle = '#1e1e1e';
    ttbCtx.fillRect(gx - 5, 0, 10, 512);
  }
  // Diagonal lug blocks & shoulder sipes for crisp rolling rotation realism
  for (let y = 0; y < 512; y += 32) {
    // Left & right shoulder blocks
    for (const [bx, dir] of [[8, 1], [210, -1]] as const) {
      ttCtx.fillStyle = '#0c0e12';
      ttCtx.fillRect(bx, y + 4, 38, 9);
      ttbCtx.fillStyle = '#252525';
      ttbCtx.fillRect(bx, y + 4, 38, 9);
      ttCtx.fillStyle = '#242931';
      ttCtx.fillRect(bx, y + 14, 38, 14);
      ttbCtx.fillStyle = '#d4d4d4';
      ttbCtx.fillRect(bx, y + 14, 38, 14);
      // Center zigzag chevron notch
      ttCtx.fillStyle = '#0e1116';
      ttCtx.beginPath();
      ttCtx.moveTo(128, y + 4);
      ttCtx.lineTo(128 + dir * 20, y + 12);
      ttCtx.lineTo(128 + dir * 20, y + 19);
      ttCtx.lineTo(128, y + 11);
      ttCtx.closePath();
      ttCtx.fill();
      ttbCtx.fillStyle = '#242424';
      ttbCtx.beginPath();
      ttbCtx.moveTo(128, y + 4);
      ttbCtx.lineTo(128 + dir * 20, y + 12);
      ttbCtx.lineTo(128 + dir * 20, y + 19);
      ttbCtx.lineTo(128, y + 11);
      ttbCtx.closePath();
      ttbCtx.fill();
    }
    // Mid-rib sipes
    ttCtx.fillStyle = '#0f1217';
    ttCtx.fillRect(62, y + 16, 34, 6);
    ttCtx.fillRect(160, y + 0, 34, 6);
    ttbCtx.fillStyle = '#333333';
    ttbCtx.fillRect(62, y + 16, 34, 6);
    ttbCtx.fillRect(160, y + 0, 34, 6);
  }
  const tireTread = track(finalizeColorTexture(ttC, aniso, 1, 2));
  const tireBump = track(new THREE.CanvasTexture(ttbC));
  tireBump.wrapS = THREE.RepeatWrapping;
  tireBump.wrapT = THREE.RepeatWrapping;
  tireBump.repeat.set(1, 2);

  // Heavy-duty deep-dish steel wheel rim texture (vent slots, bolt circle, rim lip shading)
  const [wrC, wrCtx] = createCanvas(256, 256);
  const wcx = 128;
  const wcy = 128;
  wrCtx.fillStyle = '#334155';
  wrCtx.fillRect(0, 0, 256, 256);
  const dishGrad = wrCtx.createRadialGradient(wcx, wcy, 24, wcx, wcy, 126);
  dishGrad.addColorStop(0, '#94a3b8');
  dishGrad.addColorStop(0.32, '#475569');
  dishGrad.addColorStop(0.62, '#1f2937');
  dishGrad.addColorStop(0.84, '#64748b');
  dishGrad.addColorStop(0.95, '#cbd5e1');
  dishGrad.addColorStop(1, '#334155');
  wrCtx.fillStyle = dishGrad;
  wrCtx.beginPath();
  wrCtx.arc(wcx, wcy, 126, 0, Math.PI * 2);
  wrCtx.fill();
  // 8 dark cooling hand-holes
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const vx = wcx + Math.cos(a) * 86;
    const vy = wcy + Math.sin(a) * 86;
    wrCtx.save();
    wrCtx.translate(vx, vy);
    wrCtx.rotate(a);
    wrCtx.fillStyle = '#090d14';
    wrCtx.beginPath();
    wrCtx.ellipse(0, 0, 12, 18, 0, 0, Math.PI * 2);
    wrCtx.fill();
    wrCtx.strokeStyle = 'rgba(226,232,240,0.28)';
    wrCtx.lineWidth = 2;
    wrCtx.stroke();
    wrCtx.restore();
  }
  // 10 chrome lug nut heads on bolt ring
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const lx = wcx + Math.cos(a) * 52;
    const ly = wcy + Math.sin(a) * 52;
    wrCtx.fillStyle = '#0f172a';
    wrCtx.beginPath();
    wrCtx.arc(lx, ly, 7, 0, Math.PI * 2);
    wrCtx.fill();
    wrCtx.fillStyle = '#e2e8f0';
    wrCtx.beginPath();
    wrCtx.arc(lx, ly, 4.5, 0, Math.PI * 2);
    wrCtx.fill();
  }
  // Center hub grease cap
  wrCtx.fillStyle = '#1e293b';
  wrCtx.beginPath();
  wrCtx.arc(wcx, wcy, 28, 0, Math.PI * 2);
  wrCtx.fill();
  wrCtx.strokeStyle = '#94a3b8';
  wrCtx.lineWidth = 3;
  wrCtx.stroke();
  const wheelRimSteel = track(finalizeColorTexture(wrC, aniso));

  // Alloy wheel rim texture (for cars, SUVs, vans, buses)
  const [waC, waCtx] = createCanvas(256, 256);
  waCtx.fillStyle = '#0f172a';
  waCtx.fillRect(0, 0, 256, 256);
  const alloyBg = waCtx.createRadialGradient(128, 128, 18, 128, 128, 124);
  alloyBg.addColorStop(0, '#475569');
  alloyBg.addColorStop(0.55, '#111827');
  alloyBg.addColorStop(0.86, '#94a3b8');
  alloyBg.addColorStop(0.96, '#f1f5f9');
  alloyBg.addColorStop(1, '#475569');
  waCtx.fillStyle = alloyBg;
  waCtx.beginPath();
  waCtx.arc(128, 128, 124, 0, Math.PI * 2);
  waCtx.fill();
  // 5 machined twin-spokes
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    waCtx.save();
    waCtx.translate(128, 128);
    waCtx.rotate(a);
    waCtx.fillStyle = '#cbd5e1';
    waCtx.fillRect(-10, -108, 7, 86);
    waCtx.fillRect(3, -108, 7, 86);
    waCtx.restore();
  }
  waCtx.fillStyle = '#64748b';
  waCtx.beginPath();
  waCtx.arc(128, 128, 28, 0, Math.PI * 2);
  waCtx.fill();
  waCtx.fillStyle = '#e2e8f0';
  waCtx.beginPath();
  waCtx.arc(128, 128, 12, 0, Math.PI * 2);
  waCtx.fill();
  const wheelRimAlloy = track(finalizeColorTexture(waC, aniso));

  // Honeycomb radiator grille mesh texture
  const [gmC, gmCtx] = createCanvas(128, 128);
  gmCtx.fillStyle = '#070a0f';
  gmCtx.fillRect(0, 0, 128, 128);
  gmCtx.strokeStyle = '#334155';
  gmCtx.lineWidth = 2;
  for (let y = 0; y < 128; y += 10) {
    const off = (y / 10) % 2 === 0 ? 0 : 8;
    for (let x = -8; x < 136; x += 16) {
      gmCtx.beginPath();
      gmCtx.moveTo(x + off, y + 2);
      gmCtx.lineTo(x + off + 8, y + 2);
      gmCtx.lineTo(x + off + 12, y + 7);
      gmCtx.lineTo(x + off + 8, y + 12);
      gmCtx.lineTo(x + off, y + 12);
      gmCtx.lineTo(x + off - 4, y + 7);
      gmCtx.closePath();
      gmCtx.stroke();
    }
  }
  const grilleMesh = track(finalizeColorTexture(gmC, aniso, 2, 1));

  // Subtle sheet-metal cab panel seam & rivet bump texture
  const [mpC, mpCtx] = createCanvas(256, 256);
  mpCtx.fillStyle = '#808080';
  mpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1200; i++) {
    const v = 122 + (i % 13);
    mpCtx.fillStyle = `rgb(${v},${v},${v})`;
    mpCtx.fillRect((i * 41) % 256, (i * 83) % 256, 3, 2);
  }
  mpCtx.strokeStyle = '#5a5a5a';
  mpCtx.lineWidth = 2;
  mpCtx.strokeRect(12, 12, 232, 232);
  mpCtx.beginPath();
  mpCtx.moveTo(12, 172);
  mpCtx.lineTo(244, 172);
  mpCtx.stroke();
  const metalPanelBump = track(new THREE.CanvasTexture(mpC));
  metalPanelBump.wrapS = THREE.RepeatWrapping;
  metalPanelBump.wrapT = THREE.RepeatWrapping;

  // 14e. Distinct Bangladeshi Agricultural Crop Textures
  const makeCropGround = (base: string, rowA: string, rowB: string, bund: string, wet = false) => {
    const [cc, ctx] = createCanvas(256, 256);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 12) {
      ctx.fillStyle = y % 24 === 0 ? rowA : rowB;
      ctx.fillRect(0, y, 256, 6);
      if (wet) {
        ctx.fillStyle = 'rgba(148,197,214,0.22)';
        ctx.fillRect(0, y + 6, 256, 5);
      }
    }
    ctx.strokeStyle = bund;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, 246, 246);
    return track(finalizeColorTexture(cc, aniso, 2, 2));
  };
  const riceSeedling = makeCropGround('#4c6b36', '#72a34a', '#557b39', '#6e5c42', true);
  const riceGolden = makeCropGround('#8c7a38', '#c7a436', '#a88c2f', '#6b5b43', false);
  const juteField = makeCropGround('#2d4e34', '#39693d', '#24422a', '#5e4f3b', false);
  const maizeField = makeCropGround('#5b5438', '#4f7a2c', '#3d5e24', '#6b5a42', false);
  const mustardField = makeCropGround('#7e8626', '#eab308', '#ca8a04', '#6b5b43', false);
  const vegPlot = makeCropGround('#5a4b38', '#3f7c2b', '#4d6a2f', '#6c583e', false);

  // 15. Fuel Station Banner
  const [flC, flCtx] = createCanvas(512, 128);
  flCtx.fillStyle = '#dc2626';
  flCtx.fillRect(0, 0, 512, 128);
  flCtx.fillStyle = '#ffffff';
  flCtx.fillRect(0, 104, 512, 24);
  flCtx.fillStyle = '#fde047';
  flCtx.fillRect(0, 96, 512, 8);
  flCtx.fillStyle = '#ffffff';
  flCtx.font = 'bold 56px sans-serif';
  flCtx.textAlign = 'center';
  flCtx.textBaseline = 'middle';
  flCtx.fillText('FUEL STATION', 256, 54);
  const fuelBanner = track(finalizeColorTexture(flC, aniso));

  // 16. Driver Cabin Instrument Gauge Cluster
  const [dgC, dgCtx] = createCanvas(512, 160);
  dgCtx.fillStyle = '#0b1220';
  dgCtx.fillRect(0, 0, 512, 160);
  dgCtx.strokeStyle = '#334155';
  dgCtx.lineWidth = 4;
  dgCtx.strokeRect(4, 4, 504, 152);
  const drawDial = (cx: number, cy: number, r: number, label: string, color: string) => {
    dgCtx.fillStyle = '#111827';
    dgCtx.beginPath();
    dgCtx.arc(cx, cy, r, 0, Math.PI * 2);
    dgCtx.fill();
    dgCtx.strokeStyle = color;
    dgCtx.lineWidth = 3;
    dgCtx.stroke();
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI * 0.8 + (i / 8) * Math.PI * 1.4;
      dgCtx.strokeStyle = i >= 6 ? '#ef4444' : '#cbd5e1';
      dgCtx.lineWidth = 2;
      dgCtx.beginPath();
      dgCtx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      dgCtx.lineTo(cx + Math.cos(a) * (r - 4), cy + Math.sin(a) * (r - 4));
      dgCtx.stroke();
    }
    dgCtx.fillStyle = '#e2e8f0';
    dgCtx.font = 'bold 14px sans-serif';
    dgCtx.textAlign = 'center';
    dgCtx.fillText(label, cx, cy + 24);
  };
  drawDial(104, 82, 54, 'RPM', '#f59e0b');
  drawDial(256, 80, 62, 'KM/H', '#38bdf8');
  drawDial(408, 82, 54, 'FUEL', '#22c55e');
  const dashboardGauge = track(finalizeColorTexture(dgC, aniso));

  // 16b. Warm Walnut Woodgrain Cabin Dashboard & Door Trim (matches reference cabins)
  const [wdC, wdCtx] = createCanvas(256, 128);
  const wdGrad = wdCtx.createLinearGradient(0, 0, 0, 128);
  wdGrad.addColorStop(0, '#7c3f18');
  wdGrad.addColorStop(0.5, '#9a4f1f');
  wdGrad.addColorStop(1, '#5d2d0f');
  wdCtx.fillStyle = wdGrad;
  wdCtx.fillRect(0, 0, 256, 128);
  for (let y = 0; y < 128; y += 3) {
    const alpha = 0.08 + Math.random() * 0.14;
    wdCtx.strokeStyle = y % 6 === 0 ? `rgba(42,18,6,${alpha})` : `rgba(196,118,54,${alpha * 0.7})`;
    wdCtx.lineWidth = 1 + Math.random() * 1.4;
    wdCtx.beginPath();
    wdCtx.moveTo(0, y);
    for (let x = 32; x <= 256; x += 32) {
      wdCtx.lineTo(x, y + Math.sin(x * 0.04 + y * 0.18) * 2.2);
    }
    wdCtx.stroke();
  }
  const woodTrim = track(finalizeColorTexture(wdC, aniso, 2, 1));

  // 17. Bengali Shopfront & Market Signs
  // Note: Market names like Manikganj Pourashava Market, Tora Bazar, Baroil Bazar,
  // Balirtek Hat, Jhitka Market, Singair Bazar, and Saturia Bazar are real places;
  // individual retail shop names below are fictional BD-style local businesses.
  const signDefs = [
    { bg: '#0b4f9c', fg: '#ffffff', bn: 'মানিকগঞ্জ পৌরসভা মার্কেট', en: 'POURASHAVA MARKET' },
    { bg: '#047857', fg: '#fef08a', bn: 'তোরা বাজার ফার্মেসি', en: 'TORA BAZAR PHARMACY' },
    { bg: '#1d4ed8', fg: '#ffffff', bn: 'বিসমিল্লাহ মুদি দোকান', en: 'GROCERY STORE' },
    { bg: '#b91c1c', fg: '#fde047', bn: 'মা বাবার দোয়া হোটেল', en: 'HOTEL & TEA' },
    { bg: '#7e22ce', fg: '#ffffff', bn: 'মেসার্স রহমান ট্রেডার্স', en: 'RAHMAN TRADERS' },
    { bg: '#b45309', fg: '#fef9c3', bn: 'সততা হার্ডওয়্যার', en: 'HARDWARE & CEMENT' },
    { bg: '#0f766e', fg: '#ffffff', bn: 'করিম মোটর পার্টস', en: 'TRUCK & BUS PARTS' },
    { bg: '#be123c', fg: '#ffffff', bn: 'মানিকগঞ্জ মিষ্টান্ন ভাণ্ডার', en: 'SWEETS & BAKERY' },
    { bg: '#1e3a8a', fg: '#facc15', bn: 'বারাইল বাজার স্টোর', en: 'BAROIL BAZAR' },
    { bg: '#14532d', fg: '#fef08a', bn: 'বালিরটেক হাট ভ্যারাইটিজ', en: 'BALIRTEK HAT' },
    // Fictional local BD-style commercial categories for rich street variety
    { bg: '#9d174d', fg: '#ffffff', bn: 'মানিকগঞ্জ ক্লথ মার্কেট', en: 'CLOTH & GARMENTS' },
    { bg: '#0369a1', fg: '#fef08a', bn: 'ডিজিটাল মোবাইল ও ইলেকট্রনিক্স', en: 'MOBILE & ELECTRONICS' },
    { bg: '#15803d', fg: '#ffffff', bn: 'দৈনিক কাঁচাবাজার ও ফলমূল', en: 'DAILY FRESH BAZAR' },
    { bg: '#7c2d12', fg: '#fde68a', bn: 'বিরিয়ানি ও ফাস্ট ফুড হাউস', en: 'BIRYANI & RESTAURANT' },
    { bg: '#1e40af', fg: '#f8fafc', bn: 'সোনালী ব্যাংক ও এটিএম বুথ', en: 'CITY BANK & ATM' },
    { bg: '#c2410c', fg: '#ffffff', bn: 'দ্রুত কুরিয়ার সার্ভিস', en: 'COURIER SERVICE' },
    { bg: '#3f6212', fg: '#fef08a', bn: 'নিউ বাসস্ট্যান্ড মার্কেট', en: 'NEW BUS STAND MARKET' },
    { bg: '#334155', fg: '#fde047', bn: 'মানিকগঞ্জ সিটি শপিং কমপ্লেক্স', en: 'CITY SHOPPING COMPLEX' },
  ];

  // Bus Stand Terminal Header Signboard
  const [bsC, bsCtx] = createCanvas(1024, 192);
  bsCtx.fillStyle = '#0f3d7a';
  bsCtx.fillRect(0, 0, 1024, 192);
  bsCtx.fillStyle = '#facc15';
  bsCtx.fillRect(0, 0, 1024, 16);
  bsCtx.fillRect(0, 176, 1024, 16);
  bsCtx.fillStyle = '#16a34a';
  bsCtx.fillRect(24, 34, 96, 124);
  bsCtx.fillStyle = '#dc2626';
  bsCtx.beginPath();
  bsCtx.arc(72, 96, 28, 0, Math.PI * 2);
  bsCtx.fill();
  bsCtx.fillStyle = '#ffffff';
  bsCtx.font = 'bold 58px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  bsCtx.textAlign = 'center';
  bsCtx.textBaseline = 'middle';
  bsCtx.fillText('মানিকগঞ্জ বাসস্ট্যান্ড', 540, 76);
  bsCtx.fillStyle = '#fde68a';
  bsCtx.font = 'bold 34px sans-serif';
  bsCtx.fillText('MANIKGANJ BUS STAND • LOCAL & INTERCITY', 540, 138);
  const busStandBanner = track(finalizeColorTexture(bsC, aniso));

  // Tall Fuel Station Price/Product Totem Signboard
  const [ftC, ftCtx] = createCanvas(256, 512);
  ftCtx.fillStyle = '#111827';
  ftCtx.fillRect(0, 0, 256, 512);
  ftCtx.fillStyle = '#dc2626';
  ftCtx.fillRect(10, 10, 236, 98);
  ftCtx.fillStyle = '#ffffff';
  ftCtx.font = 'bold 30px sans-serif';
  ftCtx.textAlign = 'center';
  ftCtx.fillText('FUEL STATION', 128, 54);
  ftCtx.fillStyle = '#fde047';
  ftCtx.font = 'bold 20px "Hind Siliguri", sans-serif';
  ftCtx.fillText('২৪ ঘণ্টা খোলা', 128, 86);
  const fuels = [
    { label: 'DIESEL', bn: 'ডিজেল', color: '#22c55e', price: '105/L' },
    { label: 'PETROL', bn: 'পেট্রল', color: '#f59e0b', price: '125/L' },
    { label: 'OCTANE', bn: 'অকটেন', color: '#ef4444', price: '130/L' },
  ];
  fuels.forEach((f, idx) => {
    const y = 132 + idx * 120;
    ftCtx.fillStyle = '#1f2937';
    ftCtx.fillRect(16, y, 224, 104);
    ftCtx.fillStyle = f.color;
    ftCtx.fillRect(16, y, 16, 104);
    ftCtx.fillStyle = '#f8fafc';
    ftCtx.font = 'bold 26px sans-serif';
    ftCtx.textAlign = 'left';
    ftCtx.fillText(f.label, 46, y + 40);
    ftCtx.fillStyle = '#cbd5e1';
    ftCtx.font = 'bold 22px "Hind Siliguri", sans-serif';
    ftCtx.fillText(f.bn, 46, y + 74);
    ftCtx.fillStyle = '#facc15';
    ftCtx.font = 'bold 24px monospace';
    ftCtx.textAlign = 'right';
    ftCtx.fillText(f.price, 228, y + 60);
  });
  const fuelTotemTex = track(finalizeColorTexture(ftC, aniso));

  // Pharmacy & Diagnostic Clinic Annex Sign
  const [clC, clCtx] = createCanvas(512, 128);
  clCtx.fillStyle = '#065f46';
  clCtx.fillRect(0, 0, 512, 128);
  clCtx.strokeStyle = '#ecfdf5';
  clCtx.lineWidth = 6;
  clCtx.strokeRect(5, 5, 502, 118);
  clCtx.fillStyle = '#ef4444';
  clCtx.fillRect(28, 36, 18, 56);
  clCtx.fillRect(10, 55, 54, 18);
  clCtx.fillStyle = '#ffffff';
  clCtx.font = 'bold 34px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
  clCtx.textAlign = 'center';
  clCtx.textBaseline = 'middle';
  clCtx.fillText('ফার্মেসি ও ডায়াগনস্টিক সেন্টার', 284, 48);
  clCtx.fillStyle = '#a7f3d0';
  clCtx.font = 'bold 20px sans-serif';
  clCtx.fillText('24H PHARMACY & EMERGENCY CARE', 284, 92);
  const clinicBanner = track(finalizeColorTexture(clC, aniso));

  // Pulse / Lentil / Chickpea field ground texture (olive-green rows)
  const [plsC, plsCtx] = createCanvas(256, 256);
  plsCtx.fillStyle = '#5c6a3e';
  plsCtx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 256; row += 16) {
    plsCtx.fillStyle = row % 32 === 0 ? '#6d7f46' : '#4f5c35';
    plsCtx.fillRect(0, row, 256, 10);
    for (let x = 0; x < 256; x += 14) {
      plsCtx.fillStyle = (x + row) % 28 === 0 ? '#8a9a58' : '#738246';
      plsCtx.fillRect(x + (row % 5), row + 2, 7, 6);
    }
  }
  const pulseField = track(finalizeColorTexture(plsC, aniso, 2, 2));

  const shopSigns = signDefs.map((s) => {
    const [c, ctx] = createCanvas(512, 128);
    ctx.fillStyle = s.bg;
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.strokeRect(5, 5, 502, 118);
    ctx.fillStyle = s.fg;
    ctx.font = 'bold 38px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.bn, 256, 48);
    ctx.fillStyle = '#f1f5f9';
    ctx.font = 'bold 22px sans-serif';
    ctx.fillText(s.en, 256, 94);
    return track(finalizeColorTexture(c, aniso));
  });

  // 18. Multi-storey Bangladeshi Building Plaster Facades (with windows & subtle weathering)
  const facadePalettes = [
    { wall: '#e6dfd1', trim: '#b8aa93' },
    { wall: '#d8e3e8', trim: '#94aab8' },
    { wall: '#ebd7c5', trim: '#c29b7e' },
    { wall: '#dfe5d9', trim: '#9aa88f' },
  ];
  const buildingFacades = facadePalettes.map((pal) => {
    const [c, ctx] = createCanvas(256, 256);
    ctx.fillStyle = pal.wall;
    ctx.fillRect(0, 0, 256, 256);
    // Subtle plaster grime & rain streaks
    for (let i = 0; i < 650; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.04)';
      ctx.fillRect(Math.random() * 256, Math.random() * 256, 8, 12);
    }
    // Concrete floor slab bands
    ctx.fillStyle = pal.trim;
    for (let y = 0; y < 256; y += 64) {
      ctx.fillRect(0, y, 256, 6);
    }
    // Recessed window bays
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 4; col++) {
        const wx = 14 + col * 64;
        const wy = 16 + row * 64;
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(wx, wy, 36, 36);
        ctx.fillStyle = 'rgba(186,230,253,0.22)';
        ctx.fillRect(wx + 2, wy + 2, 14, 32);
        // Grille bars
        ctx.fillStyle = '#475569';
        ctx.fillRect(wx + 17, wy, 2, 36);
        ctx.fillRect(wx, wy + 17, 36, 2);
      }
    }
    return track(finalizeColorTexture(c, aniso, 1, 1));
  });

  // 19. Soft Radial Contact Shadow
  const [csC, csCtx] = createCanvas(128, 128);
  const csg = csCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
  csg.addColorStop(0, 'rgba(0,0,0,0.62)');
  csg.addColorStop(0.6, 'rgba(0,0,0,0.28)');
  csg.addColorStop(1, 'rgba(0,0,0,0)');
  csCtx.fillStyle = csg;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadow = track(new THREE.CanvasTexture(csC));

  const createRoadSignTexture = (
    lines: Array<{ bn: string; en: string; arrow?: '↑' | '←' | '→' }>
  ): THREE.CanvasTexture => {
    const h = 116 * lines.length + 28;
    const [c, ctx] = createCanvas(540, h);
    // Authentic Bangladesh Highway BLUE directional sign (#0b4f9c)
    ctx.fillStyle = '#0b4f9c';
    ctx.fillRect(0, 0, 540, h);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(8, 8, 524, h - 16);
    lines.forEach((line, idx) => {
      const y = 18 + idx * 116;
      if (idx > 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fillRect(24, y - 6, 492, 4);
      }
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 40px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
      ctx.fillText(line.bn, 34, y + 36);
      ctx.fillStyle = '#e0f2fe';
      ctx.font = 'bold 28px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(line.en, 34, y + 82);
      ctx.fillStyle = '#fde047';
      ctx.textAlign = 'right';
      ctx.font = 'bold 64px sans-serif';
      ctx.fillText(line.arrow ?? '↑', 504, y + 56);
    });
    return track(finalizeColorTexture(c, aniso));
  };

  const createGantryTexture = (
    leftBn: string,
    leftEn: string,
    rightBn: string,
    rightEn: string
  ): THREE.CanvasTexture => {
    const [c, ctx] = createCanvas(1024, 256);
    // Authentic Highway BLUE overhead gantry board (#0b4f9c)
    ctx.fillStyle = '#0b4f9c';
    ctx.fillRect(0, 0, 1024, 256);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 12;
    ctx.strokeRect(10, 10, 1004, 236);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(548, 20, 8, 216);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 70px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(leftBn, 54, 96);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(leftEn, 54, 178);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 116px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↑', 485, 134);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'left';
    ctx.font = 'bold 70px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
    ctx.fillText(rightBn, 594, 96);
    ctx.fillStyle = '#e0f2fe';
    ctx.font = 'bold 44px "Plus Jakarta Sans", sans-serif';
    ctx.fillText(rightEn, 594, 178);
    ctx.fillStyle = '#fde047';
    ctx.font = 'bold 116px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('↑', 944, 134);
    return track(finalizeColorTexture(c, aniso));
  };

  const texCache = new Map<string, THREE.CanvasTexture>();
  const getCached = (key: string, builder: () => THREE.CanvasTexture): THREE.CanvasTexture => {
    const existing = texCache.get(key);
    if (existing) return existing;
    const created = track(builder());
    texCache.set(key, created);
    return created;
  };

  const createTruckVisorTexture = (text: string, bgHex = '#0f172a', folkArt = false): THREE.CanvasTexture =>
    getCached(`visor:${text}:${bgHex}:${folkArt}`, () => {
      const [c, ctx] = createCanvas(512, 96);
      const grad = ctx.createLinearGradient(0, 0, 0, 96);
      grad.addColorStop(0, folkArt ? '#065f46' : bgHex);
      grad.addColorStop(1, folkArt ? '#0f3d2e' : '#0b1220');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 512, 96);
      ctx.strokeStyle = folkArt ? '#facc15' : 'rgba(255,255,255,0.45)';
      ctx.lineWidth = folkArt ? 6 : 3;
      ctx.strokeRect(3, 3, 506, 90);
      if (folkArt) {
        for (const fx of [42, 470]) {
          ctx.fillStyle = '#f43f5e';
          ctx.beginPath();
          ctx.arc(fx, 48, 17, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(fx, 48, 8, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = folkArt ? '#fef08a' : '#ffffff';
      ctx.font = 'bold 40px "Hind Siliguri", "Noto Sans Bengali", "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 256, 50);
      return finalizeColorTexture(c, aniso);
    });

  const createBdPlateTexture = (numText: string): THREE.CanvasTexture =>
    getCached(`plate:${numText}`, () => {
      const [c, ctx] = createCanvas(256, 96);
      ctx.fillStyle = '#047857';
      ctx.fillRect(0, 0, 256, 96);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.strokeRect(5, 5, 246, 86);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 28px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('ঢাকা মেট্রো-ট', 128, 32);
      ctx.font = 'bold 31px "Hind Siliguri", "Noto Sans Bengali", sans-serif';
      ctx.fillText(numText, 128, 68);
      return finalizeColorTexture(c, aniso);
    });

  const createContainerSideTexture = (brand: string, baseHex: string): THREE.CanvasTexture =>
    getCached(`cont:${brand}:${baseHex}`, () => {
      const [c, ctx] = createCanvas(1024, 384);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 1024, 384);
      // Corrugated vertical ribs
      for (let x = 0; x < 1024; x += 24) {
        ctx.fillStyle = 'rgba(255,255,255,0.11)';
        ctx.fillRect(x, 12, 8, 360);
        ctx.fillStyle = 'rgba(0,0,0,0.16)';
        ctx.fillRect(x + 12, 12, 8, 360);
      }
      // Top & bottom structural steel rails
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fillRect(0, 0, 1024, 18);
      ctx.fillRect(0, 366, 1024, 18);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(0, 18, 1024, 4);
      ctx.fillRect(0, 362, 1024, 4);

      const upper = brand.toUpperCase();
      if (upper.includes('MAERSK')) {
        // Maersk white badge + 7-point star emblem
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(140, 102, 168, 168);
        ctx.fillStyle = '#ffffff';
        ctx.save();
        ctx.translate(224, 186);
        for (let i = 0; i < 7; i++) {
          ctx.rotate((Math.PI * 2) / 7);
          ctx.beginPath();
          ctx.moveTo(0, -64);
          ctx.lineTo(14, -14);
          ctx.lineTo(0, 0);
          ctx.lineTo(-14, -14);
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 116px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText('MAERSK', 344, 194);
      } else if (upper.includes('SCANIA')) {
        ctx.strokeStyle = 'rgba(255,255,255,0.9)';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(230, 192, 62, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = '#facc15';
        ctx.font = 'bold 64px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('S', 230, 196);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 124px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText('SCANIA', 326, 198);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.font = 'bold 78px "Barlow Condensed", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(upper, 512, 192);
      }
      // Corner ISO container code markings
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'right';
      ctx.fillText('MSKU 482910-4  45G1', 992, 54);
      return finalizeColorTexture(c, aniso);
    });

  const createFolkPanelTexture = (baseHex = '#1d4ed8'): THREE.CanvasTexture =>
    getCached(`folk:${baseHex}`, () => {
      const [c, ctx] = createCanvas(1024, 512);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 1024, 512);

      // Horizontal wooden plank seam lines for authentic BD truck body feel
      for (let py = 0; py < 512; py += 36) {
        ctx.fillStyle = 'rgba(15,23,42,0.16)';
        ctx.fillRect(0, py, 1024, 3);
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        ctx.fillRect(0, py + 3, 1024, 2);
      }

      // Beveled golden-yellow structural steel side rails (top, center, lower)
      const drawRail = (ry: number, rh: number) => {
        const rg = ctx.createLinearGradient(0, ry, 0, ry + rh);
        rg.addColorStop(0, '#fef08a');
        rg.addColorStop(0.24, '#facc15');
        rg.addColorStop(0.76, '#eab308');
        rg.addColorStop(1, '#a16207');
        ctx.fillStyle = rg;
        ctx.fillRect(0, ry, 1024, rh);
        ctx.fillStyle = 'rgba(15,23,42,0.55)';
        ctx.fillRect(0, ry - 3, 1024, 3);
        ctx.fillRect(0, ry + rh, 1024, 4);
      };
      drawRail(30, 34);
      drawRail(238, 40);
      drawRail(442, 36);

      // Decorative red & emerald pinstripe borders along rails
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(0, 68, 1024, 8);
      ctx.fillRect(0, 226, 1024, 8);
      ctx.fillRect(0, 282, 1024, 8);
      ctx.fillRect(0, 430, 1024, 8);

      // Helper for rich layered Bangladeshi lotus/marigold flower medallions
      const drawLotusMedallion = (cx: number, cy: number, radius: number, petalCol: string, accentCol: string) => {
        // Dark halo backing
        ctx.fillStyle = 'rgba(15,23,42,0.34)';
        ctx.beginPath();
        ctx.arc(cx, cy, radius + 8, 0, Math.PI * 2);
        ctx.fill();
        // Green vine leaves left & right
        ctx.fillStyle = '#16a34a';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.ellipse(cx + side * (radius + 16), cy + 4, 18, 8, side * -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#4ade80';
          ctx.beginPath();
          ctx.ellipse(cx + side * (radius + 14), cy + 2, 10, 3.5, side * -0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#16a34a';
        }
        // Outer petals (10)
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          ctx.save();
          ctx.translate(cx + Math.cos(a) * (radius * 0.65), cy + Math.sin(a) * (radius * 0.65));
          ctx.rotate(a);
          ctx.fillStyle = i % 2 === 0 ? petalCol : accentCol;
          ctx.beginPath();
          ctx.ellipse(0, 0, radius * 0.48, radius * 0.24, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        // Inner golden ring + core
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#b91c1c';
        ctx.beginPath();
        ctx.arc(cx, cy, radius * 0.19, 0, Math.PI * 2);
        ctx.fill();
      };

      // Vertical bolted steel ribs & bay panels
      const bayWidth = 204;
      for (let idx = 0; idx < 5; idx++) {
        const bx = idx * bayWidth;
        const cx = bx + bayWidth / 2;

        // Upper bay painted medallion
        drawLotusMedallion(cx, 152, 34, '#f43f5e', '#fb923c');
        // Lower bay painted medallion
        drawLotusMedallion(cx, 358, 30, '#10b981', '#fde047');

        // Small corner diamond motifs inside each bay
        for (const [dx, dy] of [
          [bx + 36, 152],
          [bx + bayWidth - 36, 152],
          [bx + 36, 358],
          [bx + bayWidth - 36, 358],
        ]) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.moveTo(dx, dy - 10);
          ctx.lineTo(dx + 8, dy);
          ctx.lineTo(dx, dy + 10);
          ctx.lineTo(dx - 8, dy);
          ctx.closePath();
          ctx.fill();
        }

        // Riveted dark vertical rib post
        if (idx > 0) {
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(bx - 11, 0, 22, 512);
          ctx.fillStyle = '#334155';
          ctx.fillRect(bx - 7, 0, 14, 512);
          ctx.fillStyle = '#fde047';
          ctx.fillRect(bx - 2, 0, 4, 512);
          for (let ry = 46; ry < 490; ry += 64) {
            ctx.fillStyle = '#e2e8f0';
            ctx.beginPath();
            ctx.arc(bx, ry, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      // Subtle lower-edge road dust weathering gradient for grounded realism
      const dust = ctx.createLinearGradient(0, 390, 0, 512);
      dust.addColorStop(0, 'rgba(110,92,66,0)');
      dust.addColorStop(1, 'rgba(110,92,66,0.3)');
      ctx.fillStyle = dust;
      ctx.fillRect(0, 390, 1024, 122);

      return finalizeColorTexture(c, aniso);
    });

  const createBrandBadgeTexture = (brand: string, colorHex = '#0f172a'): THREE.CanvasTexture =>
    getCached(`badge:${brand}:${colorHex}`, () => {
      const [c, ctx] = createCanvas(256, 64);
      ctx.fillStyle = colorHex;
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 34px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brand.toUpperCase(), 128, 34);
      return finalizeColorTexture(c, aniso);
    });

  const createHazardBumperTexture = (): THREE.CanvasTexture =>
    getCached('hazard_bumper', () => {
      const [c, ctx] = createCanvas(256, 64);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 64);
      ctx.fillStyle = '#f59e0b';
      for (let x = -64; x < 320; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, 64);
        ctx.lineTo(x + 16, 64);
        ctx.lineTo(x + 48, 0);
        ctx.lineTo(x + 32, 0);
        ctx.closePath();
        ctx.fill();
      }
      return finalizeColorTexture(c, aniso);
    });

  const createTankerPlacardTexture = (brand = 'PADMA OIL'): THREE.CanvasTexture =>
    getCached(`tanker_placard:${brand}`, () => {
      const [c, ctx] = createCanvas(1024, 512);
      // Brushed silver-white tank coat
      const grad = ctx.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, '#f1f5f9');
      grad.addColorStop(0.28, '#e2e8f0');
      grad.addColorStop(0.55, '#cbd5e1');
      grad.addColorStop(0.84, '#94a3b8');
      grad.addColorStop(1, '#64748b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 1024, 512);

      // Brushed horizontal metal micro-lines
      ctx.fillStyle = 'rgba(255,255,255,0.08)';
      for (let y = 0; y < 512; y += 6) {
        ctx.fillRect(0, y, 1024, 2);
      }

      // Bold Bangladeshi fuel-company livery bands
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(0, 178, 1024, 102);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(0, 166, 1024, 12);
      ctx.fillRect(0, 280, 1024, 12);
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(0, 292, 1024, 34);

      // Brand wordmark
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 62px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(brand.toUpperCase(), 450, 232);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText('FLAMMABLE • দাহ্য জ্বালানি', 450, 310);

      // Red Flammable hazard diamond on right side
      ctx.save();
      ctx.translate(870, 232);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = '#dc2626';
      ctx.fillRect(-52, -52, 104, 104);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 5;
      ctx.strokeRect(-45, -45, 90, 90);
      ctx.restore();
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('FLAMMABLE', 870, 240);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('3', 870, 272);

      // Lower road grime subtle weathering
      const grime = ctx.createLinearGradient(0, 390, 0, 512);
      grime.addColorStop(0, 'rgba(65,55,45,0)');
      grime.addColorStop(1, 'rgba(65,55,45,0.38)');
      ctx.fillStyle = grime;
      ctx.fillRect(0, 390, 1024, 122);
      return finalizeColorTexture(c, aniso);
    });

  const createDumpSteelTexture = (baseHex = '#475569'): THREE.CanvasTexture =>
    getCached(`dump_steel:${baseHex}`, () => {
      const [c, ctx] = createCanvas(512, 512);
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, 512, 512);

      // Steel panel tonal variation & vertical weld seams
      for (let i = 0; i < 6; i++) {
        const x = i * 86;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.05)';
        ctx.fillRect(x, 0, 86, 512);
        ctx.fillStyle = 'rgba(15,23,42,0.45)';
        ctx.fillRect(x, 0, 4, 512);
      }
      // Subtle scratched dust streaks & bottom mud weathering
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = `rgba(180,165,140,${0.03 + Math.random() * 0.06})`;
        ctx.fillRect(Math.random() * 512, 240 + Math.random() * 272, 2 + Math.random() * 14, 16 + Math.random() * 54);
      }
      const mud = ctx.createLinearGradient(0, 340, 0, 512);
      mud.addColorStop(0, 'rgba(92,72,48,0)');
      mud.addColorStop(1, 'rgba(92,72,48,0.42)');
      ctx.fillStyle = mud;
      ctx.fillRect(0, 340, 512, 172);
      // Yellow safety stripe near upper rail
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(0, 34, 512, 18);
      ctx.fillStyle = 'rgba(15,23,42,0.7)';
      ctx.fillRect(0, 52, 512, 8);
      return finalizeColorTexture(c, aniso);
    });

  return {
    roadHighway,
    roadDistrict,
    roadVillage,
    roadBump,
    terrainGrass,
    ricePaddy,
    sidewalkConcrete,
    water,
    truckArtRear,
    truckArtCommercial,
    truckCrownArt,
    truckFrontWindshield,
    bdPlate,
    tarpaulinBump,
    tinRoof,
    brickWall,
    shutterDoor,
    hospitalBanner,
    overpassBanner,
    fuelBanner,
    busStandBanner,
    fuelTotemTex,
    clinicBanner,
    busLiveryGreen,
    busLiveryShyamoli,
    busLiveryHanif,
    barkTex,
    leafClusterTex,
    palmFrondTex,
    tireTread,
    tireBump,
    wheelRimSteel,
    wheelRimAlloy,
    tarpaulinColor,
    grilleMesh,
    metalPanelBump,
    riceGolden,
    riceSeedling,
    juteField,
    maizeField,
    mustardField,
    vegPlot,
    pulseField,
    dashboardGauge,
    woodTrim,
    contactShadow,
    shopSigns,
    buildingFacades,
    createRoadSignTexture,
    createGantryTexture,
    createTruckVisorTexture,
    createBdPlateTexture,
    createContainerSideTexture,
    createFolkPanelTexture,
    createBrandBadgeTexture,
    createHazardBumperTexture,
    createTankerPlacardTexture,
    createDumpSteelTexture,
    dispose: () => {
      owned.forEach((t) => t.dispose());
    },
  };
}
