import * as THREE from 'three';

export interface MechMaterials {
  amberHull: THREE.MeshStandardMaterial;
  blueArmor: THREE.MeshStandardMaterial;
  blueShoulder17: THREE.MeshStandardMaterial;
  creamFairing: THREE.MeshStandardMaterial;
  creamNoseTrim: THREE.MeshStandardMaterial;
  darkFrame: THREE.MeshStandardMaterial;
  darkVent: THREE.MeshStandardMaterial;
  chromePiston: THREE.MeshStandardMaterial;
  goldAccent: THREE.MeshStandardMaterial;
  canopyGlass: THREE.MeshPhysicalMaterial;
  cockpitInterior: THREE.MeshStandardMaterial;
  hudGlow: THREE.MeshStandardMaterial;
  thrusterCore: THREE.MeshStandardMaterial;
  contactShadow: THREE.MeshBasicMaterial;
  footShadow: THREE.MeshBasicMaterial;
  groundMat: THREE.MeshStandardMaterial;
  textures: THREE.Texture[];
  dispose: () => void;
}

function createPanelBumpTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Subtle brushed metal micro-grain
  for (let i = 0; i < 2400; i++) {
    const x = (i * 73) % size;
    const y = (i * 137) % size;
    const v = 122 + ((i * 19) % 16);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(x, y, 8, 1);
  }

  // Panel seam grooves
  ctx.strokeStyle = '#383838';
  ctx.lineWidth = 2;
  const grid = [0, 128, 256, 384];
  for (const pos of grid) {
    ctx.beginPath();
    ctx.moveTo(pos, 0);
    ctx.lineTo(pos, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, pos);
    ctx.lineTo(size, pos);
    ctx.stroke();
  }

  // Highlight lip beside seams
  ctx.strokeStyle = '#a8a8a8';
  ctx.lineWidth = 1;
  for (const pos of grid) {
    ctx.beginPath();
    ctx.moveTo(pos + 2, 0);
    ctx.lineTo(pos + 2, size);
    ctx.stroke();
  }

  // Flush rivets along panel edges
  ctx.fillStyle = '#555555';
  for (const gx of grid) {
    for (let ry = 16; ry < size; ry += 32) {
      ctx.beginPath();
      ctx.arc((gx + 10) % size, ry, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createPaintedMetalTexture(
  baseHex: string,
  accentHex: string,
  maxAnisotropy: number,
  options?: { stencilText?: string; noseMark?: boolean },
): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle tonal panel variation
  ctx.fillStyle = 'rgba(255,255,255,0.04)';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(0,0,0,0.04)';
  ctx.fillRect(256, 256, 256, 256);

  // Clean aerospace panel lines
  ctx.strokeStyle = 'rgba(24, 30, 38, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(8, 8, size - 16, size - 16);
  ctx.beginPath();
  ctx.moveTo(0, 256);
  ctx.lineTo(size, 256);
  ctx.moveTo(256, 0);
  ctx.lineTo(256, size);
  ctx.stroke();

  // Technical hazard ticks
  ctx.fillStyle = accentHex;
  ctx.fillRect(24, 24, 34, 6);
  ctx.fillRect(64, 24, 12, 6);

  if (options?.stencilText) {
    ctx.save();
    ctx.fillStyle = 'rgba(246, 248, 250, 0.92)';
    ctx.font = '700 84px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(options.stencilText, 210, 256);

    // Winged insignia badge next to 17
    ctx.strokeStyle = 'rgba(246, 248, 250, 0.88)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(340, 224);
    ctx.lineTo(376, 206);
    ctx.lineTo(368, 258);
    ctx.lineTo(340, 278);
    ctx.lineTo(312, 258);
    ctx.lineTo(304, 206);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  if (options?.noseMark) {
    // Small red tactical chevron/nose shark marking like reference cheek
    ctx.fillStyle = '#c83a2b';
    ctx.beginPath();
    ctx.moveTo(150, 290);
    ctx.lineTo(215, 272);
    ctx.lineTo(205, 305);
    ctx.lineTo(160, 308);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAnisotropy;
  return tex;
}

function createRadialShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.06,
    size / 2,
    size / 2,
    size * 0.5,
  );
  grad.addColorStop(0, 'rgba(15, 23, 34, 0.65)');
  grad.addColorStop(0.55, 'rgba(15, 23, 34, 0.25)');
  grad.addColorStop(1, 'rgba(15, 23, 34, 0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createProvingGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Clean light-slate concrete hangar tarmac
  ctx.fillStyle = '#cfd7df';
  ctx.fillRect(0, 0, size, size);

  // Subtle concrete slab tonal noise
  for (let i = 0; i < 4000; i++) {
    const x = (i * 193) % size;
    const y = (i * 317) % size;
    const alpha = (i % 5) * 0.008;
    ctx.fillStyle = i % 2 === 0 ? `rgba(255,255,255,${alpha})` : `rgba(30,41,59,${alpha})`;
    ctx.fillRect(x, y, 4, 4);
  }

  // Expansion joints (4x4 slabs per tile)
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.24)';
  ctx.lineWidth = 2;
  const step = size / 4;
  for (let i = 0; i <= 4; i++) {
    const p = i * step;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  // Crisp subtle aviation calibration ticks along center lane
  ctx.fillStyle = 'rgba(217, 130, 24, 0.45)';
  for (let y = 32; y < size; y += 128) {
    ctx.fillRect(size / 2 - 4, y, 8, 48);
  }

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.14)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(size * 0.25, 0);
  ctx.lineTo(size * 0.25, size);
  ctx.moveTo(size * 0.75, 0);
  ctx.lineTo(size * 0.75, size);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAnisotropy;
  return tex;
}

export function createMechMaterials(
  maxAnisotropy: number,
  isSoftwareGl: boolean,
): MechMaterials {
  const bumpTex = createPanelBumpTexture(maxAnisotropy);
  const amberTex = createPaintedMetalTexture('#eba434', '#2a313a', maxAnisotropy);
  const blueTex = createPaintedMetalTexture('#5a8db6', '#e6a032', maxAnisotropy);
  const blue17Tex = createPaintedMetalTexture('#5a8db6', '#e6a032', maxAnisotropy, {
    stencilText: '17',
  });
  const creamTex = createPaintedMetalTexture('#e2dfd4', '#303842', maxAnisotropy);
  const creamNoseTex = createPaintedMetalTexture('#e2dfd4', '#303842', maxAnisotropy, {
    noseMark: true,
  });
  const shadowTex = createRadialShadowTexture();
  const groundTex = createProvingGroundTexture(maxAnisotropy);

  const amberHull = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: amberTex,
    bumpMap: bumpTex,
    bumpScale: 0.012,
    roughness: 0.46,
    metalness: 0.18,
  });

  const blueArmor = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blueTex,
    bumpMap: bumpTex,
    bumpScale: 0.012,
    roughness: 0.50,
    metalness: 0.24,
  });

  const blueShoulder17 = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blue17Tex,
    bumpMap: bumpTex,
    bumpScale: 0.01,
    roughness: 0.48,
    metalness: 0.22,
  });

  const creamFairing = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: creamTex,
    bumpMap: bumpTex,
    bumpScale: 0.01,
    roughness: 0.58,
    metalness: 0.12,
  });

  const creamNoseTrim = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: creamNoseTex,
    bumpMap: bumpTex,
    bumpScale: 0.01,
    roughness: 0.56,
    metalness: 0.12,
  });

  const darkFrame = new THREE.MeshStandardMaterial({
    color: 0x2b313a,
    bumpMap: bumpTex,
    bumpScale: 0.008,
    roughness: 0.42,
    metalness: 0.76,
  });

  const darkVent = new THREE.MeshStandardMaterial({
    color: 0x161a20,
    roughness: 0.72,
    metalness: 0.35,
  });

  const chromePiston = new THREE.MeshStandardMaterial({
    color: 0xd9e0e8,
    roughness: 0.16,
    metalness: 0.94,
  });

  const goldAccent = new THREE.MeshStandardMaterial({
    color: 0xe3a136,
    roughness: 0.26,
    metalness: 0.82,
  });

  const canopyGlass = new THREE.MeshPhysicalMaterial({
    color: 0x3b5678,
    roughness: 0.08,
    metalness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    ior: 1.52,
    thickness: 0.6,
    transmission: isSoftwareGl ? 0 : 0.62,
    transparent: true,
    opacity: isSoftwareGl ? 0.58 : 0.88,
    depthWrite: false,
  });

  const cockpitInterior = new THREE.MeshStandardMaterial({
    color: 0x1c222b,
    roughness: 0.78,
    metalness: 0.25,
  });

  const hudGlow = new THREE.MeshStandardMaterial({
    color: 0x56c8f5,
    emissive: 0x38bdf8,
    emissiveIntensity: 1.35,
    roughness: 0.3,
    metalness: 0.1,
  });

  const thrusterCore = new THREE.MeshStandardMaterial({
    color: 0xffb347,
    emissive: 0xff8c1a,
    emissiveIntensity: 1.45,
    roughness: 0.25,
    metalness: 0.2,
  });

  const contactShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
  });

  const footShadow = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.5,
    depthWrite: false,
  });

  const groundMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: groundTex,
    roughness: 0.84,
    metalness: 0.05,
  });

  const textures = [
    bumpTex,
    amberTex,
    blueTex,
    blue17Tex,
    creamTex,
    creamNoseTex,
    shadowTex,
    groundTex,
  ];

  const allMaterials = [
    amberHull,
    blueArmor,
    blueShoulder17,
    creamFairing,
    creamNoseTrim,
    darkFrame,
    darkVent,
    chromePiston,
    goldAccent,
    canopyGlass,
    cockpitInterior,
    hudGlow,
    thrusterCore,
    contactShadow,
    footShadow,
    groundMat,
  ];

  return {
    amberHull,
    blueArmor,
    blueShoulder17,
    creamFairing,
    creamNoseTrim,
    darkFrame,
    darkVent,
    chromePiston,
    goldAccent,
    canopyGlass,
    cockpitInterior,
    hudGlow,
    thrusterCore,
    contactShadow,
    footShadow,
    groundMat,
    textures,
    dispose: () => {
      for (const m of allMaterials) m.dispose();
      for (const t of textures) t.dispose();
    },
  };
}
