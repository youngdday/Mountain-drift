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

  // 8. Soft tire smoke / water spray puff sprite
  const smCanvas = document.createElement('canvas');
  smCanvas.width = 128;
  smCanvas.height = 128;
  const mctx = smCanvas.getContext('2d')!;
  const mg = mctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  mg.addColorStop(0, 'rgba(232, 238, 244, 0.72)');
  mg.addColorStop(0.5, 'rgba(206, 218, 230, 0.34)');
  mg.addColorStop(1, 'rgba(180, 194, 210, 0)');
  mctx.fillStyle = mg;
  mctx.fillRect(0, 0, 128, 128);
  const smokeSpriteMap = finalizeColor(smCanvas, 1, 1);
  smokeSpriteMap.wrapS = THREE.ClampToEdgeWrapping;
  smokeSpriteMap.wrapT = THREE.ClampToEdgeWrapping;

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
    liveryStripeMap,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}
