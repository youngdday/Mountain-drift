import * as THREE from 'three';

function createSeededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export interface ProceduralTextures {
  asphaltMap: THREE.CanvasTexture;
  asphaltRoughnessMap: THREE.CanvasTexture;
  asphaltBumpMap: THREE.CanvasTexture;
  terrainMap: THREE.CanvasTexture;
  terrainBumpMap: THREE.CanvasTexture;
  cliffMap: THREE.CanvasTexture;
  cliffBumpMap: THREE.CanvasTexture;
  startBannerMap: THREE.CanvasTexture;
  finishBannerMap: THREE.CanvasTexture;
  chevronMap: THREE.CanvasTexture;
  plateMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  smokeSpriteMap: THREE.CanvasTexture;
  skidMarkMap: THREE.CanvasTexture;
  headlightFlareMap: THREE.CanvasTexture;
  pineBarkMap: THREE.CanvasTexture;
  birchBarkMap: THREE.CanvasTexture;
  spruceBranchMap: THREE.CanvasTexture;
  birchLeafClusterMap: THREE.CanvasTexture;
  liveryStripeMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextures {
  const all: THREE.Texture[] = [];

  const finalizeColor = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    all.push(tex);
    return tex;
  };

  const finalizeLinear = (canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = Math.min(8, maxAnisotropy);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    all.push(tex);
    return tex;
  };

  // 1. Wet Nordic Slate Asphalt (albedo + roughness puddle map + bump grain)
  const rand = createSeededRandom(1984);
  const w = 512;
  const h = 512;

  const roadCanvas = document.createElement('canvas');
  roadCanvas.width = w;
  roadCanvas.height = h;
  const rctx = roadCanvas.getContext('2d')!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const gctx = roughCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = w;
  bumpCanvas.height = h;
  const bctx = bumpCanvas.getContext('2d')!;

  // Dark damp slate base
  rctx.fillStyle = '#252a31';
  rctx.fillRect(0, 0, w, h);

  // Damp asphalt baseline roughness (mid-high sheen for Trollvei 84 wet tarmac)
  gctx.fillStyle = '#737373';
  gctx.fillRect(0, 0, w, h);

  bctx.fillStyle = '#808080';
  bctx.fillRect(0, 0, w, h);

  // Darker worn tire wheel-tracks running along the lane
  const trackPositions = [w * 0.24, w * 0.4, w * 0.6, w * 0.76];
  for (const tx of trackPositions) {
    const grad = rctx.createLinearGradient(tx - 32, 0, tx + 32, 0);
    grad.addColorStop(0, 'rgba(15,18,22,0)');
    grad.addColorStop(0.5, 'rgba(14,17,22,0.34)');
    grad.addColorStop(1, 'rgba(15,18,22,0)');
    rctx.fillStyle = grad;
    rctx.fillRect(tx - 32, 0, 64, h);

    // Shinier wet wheel tracks in roughness map
    const rgrad = gctx.createLinearGradient(tx - 32, 0, tx + 32, 0);
    rgrad.addColorStop(0, 'rgba(20,20,20,0)');
    rgrad.addColorStop(0.5, 'rgba(20,20,20,0.68)');
    rgrad.addColorStop(1, 'rgba(20,20,20,0)');
    gctx.fillStyle = rgrad;
    gctx.fillRect(tx - 32, 0, 64, h);
  }

  // Subtle wet aggregate speckle + bump grain
  for (let i = 0; i < 11000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const sz = 1 + rand() * 2.1;
    const v = 30 + Math.floor(rand() * 34);
    rctx.fillStyle = `rgb(${v},${v + 3},${v + 8})`;
    rctx.fillRect(x, y, sz, sz);

    const bv = 100 + Math.floor(rand() * 55);
    bctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bctx.fillRect(x, y, sz, sz);
  }

  // Mirror-like puddles along shoulders & bends
  for (let i = 0; i < 18; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const rx = 18 + rand() * 54;
    const ry = 28 + rand() * 90;
    const pgrad = gctx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
    pgrad.addColorStop(0, 'rgba(10, 10, 10, 0.92)');
    pgrad.addColorStop(0.6, 'rgba(22, 22, 22, 0.65)');
    pgrad.addColorStop(1, 'rgba(90, 90, 90, 0)');
    gctx.fillStyle = pgrad;
    gctx.beginPath();
    gctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    gctx.fill();

    // Darken puddle patch slightly on albedo
    const agrad = rctx.createRadialGradient(px, py, 2, px, py, Math.max(rx, ry));
    agrad.addColorStop(0, 'rgba(12, 16, 22, 0.48)');
    agrad.addColorStop(1, 'rgba(12, 16, 22, 0)');
    rctx.fillStyle = agrad;
    rctx.beginPath();
    rctx.ellipse(px, py, rx, ry, 0, 0, Math.PI * 2);
    rctx.fill();
  }

  // Subtle asphalt crack lines
  rctx.strokeStyle = 'rgba(10, 12, 16, 0.55)';
  rctx.lineWidth = 1.4;
  for (let i = 0; i < 10; i++) {
    let cx = rand() * w;
    let cy = rand() * h;
    rctx.beginPath();
    rctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand() - 0.5) * 38;
      cy += 14 + rand() * 28;
      rctx.lineTo(cx, cy);
    }
    rctx.stroke();
  }

  // Slightly mossy / gravelly outer tarmac shoulders
  const leftEdgeGrad = rctx.createLinearGradient(0, 0, 34, 0);
  leftEdgeGrad.addColorStop(0, 'rgba(62, 54, 38, 0.92)');
  leftEdgeGrad.addColorStop(1, 'rgba(62, 54, 38, 0)');
  rctx.fillStyle = leftEdgeGrad;
  rctx.fillRect(0, 0, 34, h);

  const rightEdgeGrad = rctx.createLinearGradient(w, 0, w - 34, 0);
  rightEdgeGrad.addColorStop(0, 'rgba(62, 54, 38, 0.92)');
  rightEdgeGrad.addColorStop(1, 'rgba(62, 54, 38, 0)');
  rctx.fillStyle = rightEdgeGrad;
  rctx.fillRect(w - 34, 0, 34, h);

  // Fallen autumn birch leaves scattered sparsely on edges
  const leafColors = ['#c96f24', '#b8501c', '#d89b28', '#8f3f19'];
  for (let i = 0; i < 55; i++) {
    const side = rand() > 0.5 ? rand() * 72 : w - rand() * 72;
    const ly = rand() * h;
    rctx.fillStyle = leafColors[Math.floor(rand() * leafColors.length)];
    rctx.save();
    rctx.translate(side, ly);
    rctx.rotate(rand() * Math.PI * 2);
    rctx.beginPath();
    rctx.ellipse(0, 0, 3.2 + rand() * 2, 1.8 + rand() * 1.2, 0, 0, Math.PI * 2);
    rctx.fill();
    rctx.restore();
  }

  // Weathered white edge lines
  rctx.fillStyle = 'rgba(218, 224, 232, 0.8)';
  rctx.fillRect(30, 0, 9, h);
  rctx.fillRect(w - 39, 0, 9, h);

  // Dashed Nordic amber-yellow center line
  rctx.fillStyle = 'rgba(232, 178, 62, 0.86)';
  for (let y = 18; y < h; y += 128) {
    rctx.fillRect(w / 2 - 4, y, 8, 72);
  }

  const asphaltMap = finalizeColor(roadCanvas, 1, 1);
  const asphaltRoughnessMap = finalizeLinear(roughCanvas, 1, 1);
  const asphaltBumpMap = finalizeLinear(bumpCanvas, 1, 1);

  // 2. Mossy Autumn Nordic Terrain + Bump relief
  const terCanvas = document.createElement('canvas');
  terCanvas.width = 512;
  terCanvas.height = 512;
  const tctx = terCanvas.getContext('2d')!;
  tctx.fillStyle = '#383d2c';
  tctx.fillRect(0, 0, 512, 512);

  const terBumpCanvas = document.createElement('canvas');
  terBumpCanvas.width = 512;
  terBumpCanvas.height = 512;
  const tbctx = terBumpCanvas.getContext('2d')!;
  tbctx.fillStyle = '#808080';
  tbctx.fillRect(0, 0, 512, 512);

  const trand = createSeededRandom(42);
  const mossPalette = ['#2f3926', '#3d3c28', '#4f3f26', '#5e4526', '#2a3327', '#4a3520'];
  for (let i = 0; i < 650; i++) {
    const ex = trand() * 512;
    const ey = trand() * 512;
    const erx = 10 + trand() * 38;
    const ery = 8 + trand() * 32;
    const erot = trand() * Math.PI;
    tctx.fillStyle = mossPalette[Math.floor(trand() * mossPalette.length)];
    tctx.globalAlpha = 0.25 + trand() * 0.35;
    tctx.beginPath();
    tctx.ellipse(ex, ey, erx, ery, erot, 0, Math.PI * 2);
    tctx.fill();

    const bv = 90 + Math.floor(trand() * 80);
    tbctx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    tbctx.beginPath();
    tbctx.ellipse(ex, ey, erx * 0.9, ery * 0.9, erot, 0, Math.PI * 2);
    tbctx.fill();
  }
  tctx.globalAlpha = 1;
  for (let i = 0; i < 5500; i++) {
    const x = trand() * 512;
    const y = trand() * 512;
    tctx.fillStyle = trand() > 0.5 ? '#594225' : '#252e20';
    tctx.fillRect(x, y, 2, 2);
    const bv = trand() > 0.5 ? 165 : 88;
    tbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    tbctx.fillRect(x, y, 2, 2);
  }
  const terrainMap = finalizeColor(terCanvas, 28, 28);
  const terrainBumpMap = finalizeLinear(terBumpCanvas, 28, 28);

  // 3. Wet Norwegian Slate Cliff Texture + Craggy Bump Map
  const cliffCanvas = document.createElement('canvas');
  cliffCanvas.width = 256;
  cliffCanvas.height = 256;
  const cctx = cliffCanvas.getContext('2d')!;
  cctx.fillStyle = '#3a414a';
  cctx.fillRect(0, 0, 256, 256);

  const cliffBumpCanvas = document.createElement('canvas');
  cliffBumpCanvas.width = 256;
  cliffBumpCanvas.height = 256;
  const cbctx = cliffBumpCanvas.getContext('2d')!;
  cbctx.fillStyle = '#7f7f7f';
  cbctx.fillRect(0, 0, 256, 256);

  const crand = createSeededRandom(777);
  for (let y = 0; y < 256; y += 5) {
    const shade = 44 + Math.floor(crand() * 34);
    const hgt = 4 + crand() * 6;
    cctx.fillStyle = `rgb(${shade},${shade + 4},${shade + 10})`;
    cctx.fillRect(0, y, 256, hgt);
    const bv = 70 + Math.floor(crand() * 115);
    cbctx.fillStyle = `rgb(${bv},${bv},${bv})`;
    cbctx.fillRect(0, y, 256, hgt);
  }
  for (let i = 0; i < 160; i++) {
    const rx = crand() * 256;
    const ry = crand() * 256;
    const rw = 8 + crand() * 38;
    const rh = 3 + crand() * 14;
    const isMoss = crand() > 0.65;
    cctx.fillStyle = isMoss ? 'rgba(65, 78, 52, 0.38)' : 'rgba(20, 24, 30, 0.48)';
    cctx.fillRect(rx, ry, rw, rh);
    cbctx.fillStyle = isMoss ? 'rgba(195,195,195,0.45)' : 'rgba(30,30,30,0.55)';
    cbctx.fillRect(rx, ry, rw, rh);
  }
  const cliffMap = finalizeColor(cliffCanvas, 4, 2);
  const cliffBumpMap = finalizeLinear(cliffBumpCanvas, 4, 2);

  // 4. Start Banner
  const makeBanner = (title: string, subtitle: string, accent: string, checkered: boolean) => {
    const cv = document.createElement('canvas');
    cv.width = 1024;
    cv.height = 256;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#141a21';
    ctx.fillRect(0, 0, 1024, 256);

    if (checkered) {
      const sz = 32;
      for (let y = 0; y < 64; y += sz) {
        for (let x = 0; x < 1024; x += sz) {
          ctx.fillStyle = (x / sz + y / sz) % 2 === 0 ? '#f1f5f9' : '#0f161d';
          ctx.fillRect(x, y, sz, sz);
          ctx.fillRect(x, 192 + y, sz, sz);
        }
      }
    } else {
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 1024, 24);
      ctx.fillRect(0, 232, 1024, 24);
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 88px "Chakra Petch", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 512, 114);

    ctx.fillStyle = accent;
    ctx.font = 'bold 34px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, 512, 184);

    const tex = finalizeColor(cv, 1, 1);
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  const startBannerMap = makeBanner('MOUNTAIN DRIFT', 'START · 1.48 KM', '#f59e0b', false);
  const finishBannerMap = makeBanner('FINISH', 'MOUNTAIN DRIFT · STOP', '#f59e0b', true);

  // 5. Hairpin Chevron Warning Sign
  const chevCanvas = document.createElement('canvas');
  chevCanvas.width = 256;
  chevCanvas.height = 128;
  const vctx = chevCanvas.getContext('2d')!;
  vctx.fillStyle = '#18181b';
  vctx.fillRect(0, 0, 256, 128);
  vctx.fillStyle = '#f59e0b';
  vctx.beginPath();
  vctx.moveTo(42, 0);
  vctx.lineTo(118, 0);
  vctx.lineTo(202, 64);
  vctx.lineTo(118, 128);
  vctx.lineTo(42, 128);
  vctx.lineTo(126, 64);
  vctx.closePath();
  vctx.fill();
  vctx.strokeStyle = '#fbbf24';
  vctx.lineWidth = 8;
  vctx.strokeRect(4, 4, 248, 120);
  const chevronMap = finalizeColor(chevCanvas, 1, 1);
  chevronMap.wrapS = THREE.ClampToEdgeWrapping;
  chevronMap.wrapT = THREE.ClampToEdgeWrapping;

  // 6. License Plate "MDRIFT"
  const plateCanvas = document.createElement('canvas');
  plateCanvas.width = 256;
  plateCanvas.height = 64;
  const pctx = plateCanvas.getContext('2d')!;
  pctx.fillStyle = '#e5e7eb';
  pctx.fillRect(0, 0, 256, 64);
  pctx.fillStyle = '#181c24';
  pctx.fillRect(0, 0, 32, 64);
  pctx.fillStyle = '#f59e0b';
  pctx.font = 'bold 20px sans-serif';
  pctx.textAlign = 'center';
  pctx.fillText('M', 16, 44);
  pctx.fillStyle = '#111827';
  pctx.font = 'bold 38px "JetBrains Mono", monospace';
  pctx.fillText('MDRIFT', 142, 46);
  const plateMap = finalizeColor(plateCanvas, 1, 1);
  plateMap.wrapS = THREE.ClampToEdgeWrapping;
  plateMap.wrapT = THREE.ClampToEdgeWrapping;

  // 7. Soft radial contact shadow
  const shCanvas = document.createElement('canvas');
  shCanvas.width = 256;
  shCanvas.height = 256;
  const sctx = shCanvas.getContext('2d')!;
  const sg = sctx.createRadialGradient(128, 128, 22, 128, 128, 120);
  sg.addColorStop(0, 'rgba(0, 0, 0, 0.85)');
  sg.addColorStop(0.55, 'rgba(0, 0, 0, 0.45)');
  sg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 256, 256);
  const contactShadowMap = finalizeColor(shCanvas, 1, 1);
  contactShadowMap.wrapS = THREE.ClampToEdgeWrapping;
  contactShadowMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8. Volumetric multi-lobe billowing tire smoke / water spray puff (256x256, sunset-shaded!)
  const smCanvas = document.createElement('canvas');
  smCanvas.width = 256;
  smCanvas.height = 256;
  const mctx = smCanvas.getContext('2d')!;
  mctx.clearRect(0, 0, 256, 256);
  const smRand = createSeededRandom(6161);
  // Soft inner billowing lobes (warm sunlit upper edges, cool slate-grey shadowed core)
  for (let i = 0; i < 18; i++) {
    const ang = (i / 18) * Math.PI * 2 + (smRand() - 0.5) * 0.45;
    const dist = i < 4 ? smRand() * 24 : 18 + smRand() * 48;
    const px = 128 + Math.cos(ang) * dist;
    const py = 128 + Math.sin(ang) * dist;
    const rad = i < 4 ? 62 + smRand() * 26 : 36 + smRand() * 34;
    const topLight = Math.max(0, (128 - py) / 110);
    const r = Math.round(218 + topLight * 34);
    const g = Math.round(220 + topLight * 24);
    const b = Math.round(226 + topLight * 10);
    const aCore = i < 4 ? 0.36 : 0.24;
    const mg = mctx.createRadialGradient(px, py - rad * 0.12, rad * 0.08, px, py, rad);
    mg.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${aCore})`);
    mg.addColorStop(0.52, `rgba(${r - 16}, ${g - 12}, ${b - 4}, ${aCore * 0.48})`);
    mg.addColorStop(1, `rgba(${r - 28}, ${g - 22}, ${b - 10}, 0)`);
    mctx.fillStyle = mg;
    mctx.beginPath();
    mctx.arc(px, py, rad, 0, Math.PI * 2);
    mctx.fill();
  }
  const smokeSpriteMap = finalizeColor(smCanvas, 1, 1);
  smokeSpriteMap.wrapS = THREE.ClampToEdgeWrapping;
  smokeSpriteMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8a. Feathered rubber tire tread skidmark strip (longitudinal rain channels + worn outer edges)
  const skCanvas = document.createElement('canvas');
  skCanvas.width = 128;
  skCanvas.height = 128;
  const skctx = skCanvas.getContext('2d')!;
  skctx.clearRect(0, 0, 128, 128);
  // Soft rubber shoulder fade
  const skGrad = skctx.createLinearGradient(0, 0, 128, 0);
  skGrad.addColorStop(0, 'rgba(10, 12, 16, 0)');
  skGrad.addColorStop(0.14, 'rgba(10, 12, 16, 0.72)');
  skGrad.addColorStop(0.5, 'rgba(8, 10, 14, 0.92)');
  skGrad.addColorStop(0.86, 'rgba(10, 12, 16, 0.72)');
  skGrad.addColorStop(1, 'rgba(10, 12, 16, 0)');
  skctx.fillStyle = skGrad;
  skctx.fillRect(0, 0, 128, 128);
  // Subtle rubber tread channels (carved semi-transparent grooves for real tire texture)
  skctx.globalCompositeOperation = 'destination-out';
  for (const gx of [30, 56, 72, 98]) {
    skctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    skctx.fillRect(gx - 3, 0, 6, 128);
  }
  // Fine asphalt grain interruption so skidmarks read scorched onto rough tarmac
  const skRand = createSeededRandom(9901);
  for (let i = 0; i < 420; i++) {
    skctx.fillStyle = `rgba(0, 0, 0, ${0.12 + skRand() * 0.28})`;
    skctx.fillRect(skRand() * 128, skRand() * 128, 2 + skRand() * 4, 2 + skRand() * 8);
  }
  skctx.globalCompositeOperation = 'source-over';
  const skidMarkMap = finalizeColor(skCanvas, 1, 1);
  skidMarkMap.wrapS = THREE.ClampToEdgeWrapping;
  skidMarkMap.wrapT = THREE.RepeatWrapping;

  // 8b. Crisp anamorphic Matrix LED headlight lens flare sprite
  const flCanvas = document.createElement('canvas');
  flCanvas.width = 256;
  flCanvas.height = 256;
  const fctx = flCanvas.getContext('2d')!;
  fctx.clearRect(0, 0, 256, 256);

  // Outer cool-ice halo
  const fHalo = fctx.createRadialGradient(128, 128, 2, 128, 128, 118);
  fHalo.addColorStop(0, 'rgba(255, 255, 255, 1.0)');
  fHalo.addColorStop(0.14, 'rgba(218, 240, 255, 0.85)');
  fHalo.addColorStop(0.36, 'rgba(130, 198, 255, 0.28)');
  fHalo.addColorStop(1, 'rgba(80, 155, 255, 0)');
  fctx.fillStyle = fHalo;
  fctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal anamorphic lens streak
  fctx.save();
  fctx.translate(128, 128);
  const hStreak = fctx.createLinearGradient(-124, 0, 124, 0);
  hStreak.addColorStop(0, 'rgba(120, 200, 255, 0)');
  hStreak.addColorStop(0.35, 'rgba(195, 232, 255, 0.45)');
  hStreak.addColorStop(0.5, 'rgba(255, 255, 255, 0.92)');
  hStreak.addColorStop(0.65, 'rgba(195, 232, 255, 0.45)');
  hStreak.addColorStop(1, 'rgba(120, 200, 255, 0)');
  fctx.fillStyle = hStreak;
  fctx.fillRect(-124, -7, 248, 14);
  fctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  fctx.fillRect(-90, -2.2, 180, 4.4);
  fctx.restore();

  // Delicate diagonal star rays
  fctx.save();
  fctx.translate(128, 128);
  fctx.strokeStyle = 'rgba(220, 242, 255, 0.32)';
  fctx.lineWidth = 2.2;
  for (const ang of [Math.PI / 4, -Math.PI / 4, Math.PI / 2]) {
    fctx.save();
    fctx.rotate(ang);
    fctx.beginPath();
    fctx.moveTo(-48, 0);
    fctx.lineTo(48, 0);
    fctx.stroke();
    fctx.restore();
  }
  fctx.restore();

  const headlightFlareMap = finalizeColor(flCanvas, 1, 1);
  headlightFlareMap.wrapS = THREE.ClampToEdgeWrapping;
  headlightFlareMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8c. Realistic Norwegian Spruce Bark (deep furrowed brown with subtle moss in crevices)
  const pbCanvas = document.createElement('canvas');
  pbCanvas.width = 256;
  pbCanvas.height = 512;
  const pbctx = pbCanvas.getContext('2d')!;
  const bRand = createSeededRandom(5150);
  pbctx.fillStyle = '#3a291e';
  pbctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 220; i++) {
    const x = bRand() * 256;
    const wStrip = 4 + bRand() * 14;
    const hStrip = 24 + bRand() * 90;
    const y = bRand() * 512;
    const shade = 34 + Math.floor(bRand() * 34);
    pbctx.fillStyle = bRand() > 0.88 ? 'rgba(54, 68, 42, 0.45)' : `rgb(${shade + 16},${shade + 4},${shade - 6})`;
    pbctx.fillRect(x, y, wStrip, hStrip);
    pbctx.fillStyle = 'rgba(18, 12, 8, 0.55)';
    pbctx.fillRect(x - 1, y, 2, hStrip);
  }
  const pineBarkMap = finalizeColor(pbCanvas, 2, 3);

  // 8d. Iconic Scandinavian White Birch Bark (silvery white with horizontal dark lenticels & knots)
  const bbCanvas = document.createElement('canvas');
  bbCanvas.width = 256;
  bbCanvas.height = 512;
  const bbctx = bbCanvas.getContext('2d')!;
  const biRand = createSeededRandom(8484);
  bbctx.fillStyle = '#ddd7cb';
  bbctx.fillRect(0, 0, 256, 512);
  // Subtle papery tone bands
  for (let i = 0; i < 48; i++) {
    const y = biRand() * 512;
    const hBand = 8 + biRand() * 22;
    bbctx.fillStyle = biRand() > 0.5 ? 'rgba(202, 194, 178, 0.42)' : 'rgba(238, 234, 224, 0.4)';
    bbctx.fillRect(0, y, 256, hBand);
  }
  // Horizontal dark lenticel dashes
  for (let i = 0; i < 240; i++) {
    const x = biRand() * 256;
    const y = biRand() * 512;
    const lw = 10 + biRand() * 38;
    const lh = 1.5 + biRand() * 3.0;
    bbctx.fillStyle = biRand() > 0.25 ? 'rgba(34, 30, 26, 0.78)' : 'rgba(72, 62, 52, 0.6)';
    bbctx.fillRect(x, y, lw, lh);
  }
  // Occasional dark diamond bark scars / knots
  for (let i = 0; i < 18; i++) {
    const kx = biRand() * 256;
    const ky = biRand() * 512;
    const kw = 14 + biRand() * 28;
    const kh = 10 + biRand() * 18;
    bbctx.fillStyle = 'rgba(28, 24, 20, 0.85)';
    bbctx.beginPath();
    bbctx.moveTo(kx - kw * 0.5, ky);
    bbctx.lineTo(kx, ky - kh * 0.5);
    bbctx.lineTo(kx + kw * 0.5, ky);
    bbctx.lineTo(kx, ky + kh * 0.5);
    bbctx.closePath();
    bbctx.fill();
  }
  const birchBarkMap = finalizeColor(bbCanvas, 1, 2);

  // 8e. Alpha-cutout Lush Norwegian Spruce Branch Bough (dense velvety evergreen mass + crisp pine needle edges!)
  const spCanvas = document.createElement('canvas');
  spCanvas.width = 512;
  spCanvas.height = 512;
  const spctx = spCanvas.getContext('2d')!;
  spctx.clearRect(0, 0, 512, 512);
  const sRand = createSeededRandom(31415);

  const drawNeedlesAlong = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    count: number,
    needleLen: number,
    width: number,
    shadeBias: number,
  ) => {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const baseAng = Math.atan2(dy, dx);

    // Rich dark evergreen inner under-cushion so mipmaps and alphaTest never punch skeletal holes
    spctx.strokeStyle = 'rgba(20, 42, 24, 0.94)';
    spctx.lineWidth = needleLen * 0.92;
    spctx.lineCap = 'round';
    spctx.beginPath();
    spctx.moveTo(x0, y0);
    spctx.lineTo(x1, y1);
    spctx.stroke();

    // Subtle dark woody inner twig barely visible inside lush needles
    spctx.strokeStyle = 'rgba(48, 34, 22, 0.55)';
    spctx.lineWidth = Math.max(2, width * 0.65);
    spctx.beginPath();
    spctx.moveTo(x0, y0);
    spctx.lineTo(x1, y1);
    spctx.stroke();

    for (let i = 0; i < count; i++) {
      const t = i / Math.max(1, count - 1);
      const px = x0 + dx * t;
      const py = y0 + dy * t;
      for (const side of [-1, 1]) {
        const ang = baseAng + side * (0.42 + sRand() * 0.62);
        const len = needleLen * (0.72 + 0.5 * (1 - t * 0.25)) * (0.82 + sRand() * 0.36);
        const tipMix = t * 0.45 + shadeBias * 0.35 + sRand() * 0.25;
        const r = Math.round(22 + tipMix * 38);
        const g = Math.round(48 + tipMix * 56);
        const b = Math.round(26 + tipMix * 24);
        spctx.strokeStyle = `rgb(${r},${g},${b})`;
        spctx.lineWidth = 4.6 + sRand() * 3.4;
        spctx.beginPath();
        spctx.moveTo(px, py);
        spctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        spctx.stroke();
      }
    }
  };

  // Broad fluffy evergreen silhouette built from 19 lush overlapping lateral bough sprays
  for (let i = 0; i < 19; i++) {
    const u = i / 18;
    const sy = 480 - u * 412;
    const spread = (1 - u * 0.72) * 212;
    const reach = (1 - u * 0.62) * 112;
    for (const side of [-1, 1]) {
      const jitter = (sRand() - 0.5) * 22;
      const tx = 256 + side * (spread * (0.76 + sRand() * 0.28));
      const ty = sy - reach * (0.62 + sRand() * 0.42) + jitter;
      drawNeedlesAlong(256, sy, tx, ty, Math.round(24 - u * 6), 44 - u * 9, 6 - u * 2, u * 0.65);
      // Secondary dense sub-boughs for natural full alpine spruce volume
      if (u < 0.85) {
        const mx = 256 + (tx - 256) * 0.48;
        const my = sy + (ty - sy) * 0.48;
        drawNeedlesAlong(mx, my, mx + side * (42 + sRand() * 32), my - (38 + sRand() * 32), 14, 34, 4, u * 0.8 + 0.18);
        const mx2 = 256 + (tx - 256) * 0.74;
        const my2 = sy + (ty - sy) * 0.74;
        drawNeedlesAlong(mx2, my2, mx2 + side * (28 + sRand() * 20), my2 - (28 + sRand() * 24), 10, 26, 3, u * 0.85 + 0.25);
      }
    }
  }
  // Lush sunlit central leader spine layered on top
  drawNeedlesAlong(256, 496, 256, 22, 46, 46, 8, 0.72);

  const spruceBranchMap = finalizeColor(spCanvas, 1, 1);
  spruceBranchMap.wrapS = THREE.ClampToEdgeWrapping;
  spruceBranchMap.wrapT = THREE.ClampToEdgeWrapping;

  // 8f. Alpha-cutout Lush Golden Autumn Birch Foliage Cluster (~420 layered diamond leaves!)
  const blCanvas = document.createElement('canvas');
  blCanvas.width = 512;
  blCanvas.height = 512;
  const blctx = blCanvas.getContext('2d')!;
  blctx.clearRect(0, 0, 512, 512);
  const lRand = createSeededRandom(27182);

  const birchShadowColors = ['#7c4209', '#8a3412', '#6b470c', '#92400e', '#78350f'];
  const birchMidColors = ['#d97706', '#ca8a04', '#ea580c', '#c97b12', '#b45309'];
  const birchSunColors = ['#eab308', '#f59e0b', '#facc15', '#fbbf24'];

  const drawBirchLeaf = (lx: number, ly: number, size: number, rot: number, col: string, vein: boolean) => {
    blctx.save();
    blctx.translate(lx, ly);
    blctx.rotate(rot);
    blctx.fillStyle = col;
    blctx.beginPath();
    blctx.moveTo(0, -size * 0.72);
    blctx.quadraticCurveTo(size * 0.62, -size * 0.08, 0, size * 0.64);
    blctx.quadraticCurveTo(-size * 0.62, -size * 0.08, 0, -size * 0.72);
    blctx.closePath();
    blctx.fill();
    if (vein) {
      blctx.strokeStyle = 'rgba(255, 246, 200, 0.34)';
      blctx.lineWidth = 1.4;
      blctx.beginPath();
      blctx.moveTo(0, -size * 0.45);
      blctx.lineTo(0, size * 0.5);
      blctx.stroke();
    }
    blctx.restore();
  };

  // Subtle inner fine branching twigs peeking faintly behind leaves
  blctx.lineCap = 'round';
  const branchTips: [number, number][] = [];
  for (let i = 0; i < 11; i++) {
    const ang = -Math.PI * 0.5 + (i - 5) * 0.28 + (lRand() - 0.5) * 0.14;
    const len = 145 + lRand() * 115;
    const sx = 256 + (lRand() - 0.5) * 32;
    const sy = 310 + (lRand() - 0.5) * 60;
    const ex = sx + Math.cos(ang) * len;
    const ey = sy + Math.sin(ang) * len;
    blctx.strokeStyle = 'rgba(56, 38, 26, 0.75)';
    blctx.lineWidth = 3.8;
    blctx.beginPath();
    blctx.moveTo(sx, sy);
    blctx.quadraticCurveTo((sx + ex) * 0.5 + (lRand() - 0.5) * 28, (sy + ey) * 0.5, ex, ey);
    blctx.stroke();
    for (let k = 0.15; k <= 1.0; k += 0.2) {
      branchTips.push([sx + (ex - sx) * k, sy + (ey - sy) * k]);
    }
  }
  // Extra radial cluster anchors around center so foliage never looks hollow
  for (let i = 0; i < 24; i++) {
    const a = lRand() * Math.PI * 2;
    const r = Math.sqrt(lRand()) * 165;
    branchTips.push([256 + Math.cos(a) * r, 256 + Math.sin(a) * r]);
  }

  // Pass 1: Dense shaded interior leaves giving full lush canopy depth
  for (let i = 0; i < 180; i++) {
    const a = lRand() * Math.PI * 2;
    const r = Math.sqrt(lRand()) * 182;
    const lx = 256 + Math.cos(a) * r;
    const ly = 256 + Math.sin(a) * r;
    const size = 28 + lRand() * 24;
    drawBirchLeaf(lx, ly, size, lRand() * Math.PI * 2, birchShadowColors[Math.floor(lRand() * birchShadowColors.length)], false);
  }

  // Pass 2: Rich mid-tone autumn foliage filling out organic branch lobes
  for (let i = 0; i < 165; i++) {
    const anchor = branchTips[Math.floor(lRand() * branchTips.length)];
    const lx = anchor[0] + (lRand() - 0.5) * 68;
    const ly = anchor[1] + (lRand() - 0.5) * 64;
    if (Math.hypot(lx - 256, ly - 256) > 236) continue;
    const size = 22 + lRand() * 20;
    drawBirchLeaf(lx, ly, size, lRand() * Math.PI * 2, birchMidColors[Math.floor(lRand() * birchMidColors.length)], true);
  }

  // Pass 3: Sunlit outer golden tips catching the warm sunset light
  for (let i = 0; i < 95; i++) {
    const anchor = branchTips[Math.floor(lRand() * branchTips.length)];
    const lx = anchor[0] + (lRand() - 0.5) * 66;
    const ly = anchor[1] + (lRand() - 0.5) * 60;
    if (Math.hypot(lx - 256, ly - 256) > 240) continue;
    const size = 18 + lRand() * 18;
    drawBirchLeaf(lx, ly, size, lRand() * Math.PI * 2, birchSunColors[Math.floor(lRand() * birchSunColors.length)], true);
  }

  const birchLeafClusterMap = finalizeColor(blCanvas, 1, 1);
  birchLeafClusterMap.wrapS = THREE.ClampToEdgeWrapping;
  birchLeafClusterMap.wrapT = THREE.ClampToEdgeWrapping;

  // 9. Retro Nordic 1984 Side Livery Stripe
  const livCanvas = document.createElement('canvas');
  livCanvas.width = 512;
  livCanvas.height = 128;
  const lctx = livCanvas.getContext('2d')!;
  lctx.fillStyle = '#ecebe6';
  lctx.fillRect(0, 0, 512, 128);
  // Classic 3-band rally stripes
  lctx.fillStyle = '#1d3557';
  lctx.fillRect(0, 48, 512, 20);
  lctx.fillStyle = '#d97706';
  lctx.fillRect(0, 68, 512, 16);
  lctx.fillStyle = '#991b1b';
  lctx.fillRect(0, 84, 512, 8);
  // Door number box "84"
  lctx.fillStyle = '#f8fafc';
  lctx.fillRect(204, 18, 104, 92);
  lctx.strokeStyle = '#111827';
  lctx.lineWidth = 4;
  lctx.strokeRect(204, 18, 104, 92);
  lctx.fillStyle = '#111827';
  lctx.font = 'bold 58px "Chakra Petch", sans-serif';
  lctx.textAlign = 'center';
  lctx.textBaseline = 'middle';
  lctx.fillText('84', 256, 66);
  const liveryStripeMap = finalizeColor(livCanvas, 1, 1);
  liveryStripeMap.wrapS = THREE.ClampToEdgeWrapping;
  liveryStripeMap.wrapT = THREE.ClampToEdgeWrapping;

  return {
    asphaltMap,
    asphaltRoughnessMap,
    asphaltBumpMap,
    terrainMap,
    terrainBumpMap,
    cliffMap,
    cliffBumpMap,
    startBannerMap,
    finishBannerMap,
    chevronMap,
    plateMap,
    contactShadowMap,
    smokeSpriteMap,
    skidMarkMap,
    headlightFlareMap,
    pineBarkMap,
    birchBarkMap,
    spruceBranchMap,
    birchLeafClusterMap,
    liveryStripeMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
