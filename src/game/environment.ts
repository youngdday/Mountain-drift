import * as THREE from 'three';
import {
  BARRIER_HALF_WIDTH,
  DITCH_OUTER_EDGE,
  MountainTrack,
  ROAD_HALF_WIDTH,
} from './track';
import type { ProceduralTextures } from './textures';

function seededRand(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hash2D(x: number, z: number): number {
  const n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function smoothNoise(x: number, z: number): number {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uz = fz * fz * (3 - 2 * fz);
  const a = hash2D(ix, iz);
  const b = hash2D(ix + 1, iz);
  const c = hash2D(ix, iz + 1);
  const d = hash2D(ix + 1, iz + 1);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}

function fbm(x: number, z: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    v += amp * smoothNoise(x * freq, z * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

export interface RoadReflectionState {
  carPos: THREE.Vector3;
  carFwd: THREE.Vector3;
  brakeIntensity: number;
}

export interface EnvironmentBuild {
  group: THREE.Group;
  updateRain: (anchorPos: THREE.Vector3, dt: number, reflection?: RoadReflectionState) => void;
  dispose: () => void;
}

/**
 * Generates a procedural golden-hour sunset PMREM environment map so car clearcoat,
 * glass, chrome exhausts, W-beam guardrails, and wet asphalt reflect the actual sunset sky.
 */
export function createSunsetEnvironmentTexture(renderer: THREE.WebGLRenderer): THREE.Texture {
  const envScene = new THREE.Scene();

  const envSkyGeo = new THREE.SphereGeometry(50, 32, 16);
  const envSkyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: {
      topColor: { value: new THREE.Color(0x1f2a52) },
      midColor: { value: new THREE.Color(0x915364) },
      horizonColor: { value: new THREE.Color(0xff8e42) },
      groundColor: { value: new THREE.Color(0x28201e) },
      sunGlowColor: { value: new THREE.Color(0xffd27a) },
      sunDir: { value: new THREE.Vector3(-0.62, 0.14, -0.78).normalize() },
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 horizonColor;
      uniform vec3 groundColor;
      uniform vec3 sunGlowColor;
      uniform vec3 sunDir;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y, 0.0, 1.0);
        vec3 sky = mix(horizonColor, midColor, smoothstep(0.0, 0.28, h));
        sky = mix(sky, topColor, smoothstep(0.22, 0.85, h));
        float sunDot = max(dot(d, sunDir), 0.0);
        sky += sunGlowColor * (pow(sunDot, 5.0) * 0.9 + pow(sunDot, 48.0) * 2.2 + smoothstep(0.992, 0.999, sunDot) * 4.0);
        vec3 col = d.y >= 0.0 ? sky : mix(horizonColor * 0.42, groundColor, smoothstep(0.0, -0.25, d.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const envSky = new THREE.Mesh(envSkyGeo, envSkyMat);
  envScene.add(envSky);

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const rt = pmrem.fromScene(envScene, 0.02);
  envSkyGeo.dispose();
  envSkyMat.dispose();
  pmrem.dispose();
  return rt.texture;
}

export function buildNordicEnvironment(
  track: MountainTrack,
  textures: ProceduralTextures,
  isSoftwareGl: boolean,
): EnvironmentBuild {
  const group = new THREE.Group();
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // 1. Dramatic Golden-Hour Sunset Sky Dome with backlit drifting clouds & glowing low sun
  const skyGeo = keep(new THREE.SphereGeometry(1800, 36, 20));
  const skyMat = keep(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        topColor: { value: new THREE.Color(0x232d54) }, // deep twilight indigo zenith
        midColor: { value: new THREE.Color(0x8a5462) }, // dusty rose sunset mid-sky
        horizonColor: { value: new THREE.Color(0xf08c4a) }, // blazing amber-orange horizon
        sunGlowColor: { value: new THREE.Color(0xffd27a) }, // warm golden sun bloom
        sunDir: { value: new THREE.Vector3(-0.62, 0.12, -0.78).normalize() },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform vec3 sunGlowColor;
        uniform vec3 sunDir;
        varying vec3 vWorldDir;

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float vnoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float cloudFbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * vnoise(p);
            p *= 2.04;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 d = normalize(vWorldDir);
          float h = clamp(d.y, 0.0, 1.0);
          vec3 col = mix(horizonColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.2, 0.78, h));

          float sunDot = max(dot(d, sunDir), 0.0);

          // Glowing golden sunset haze + HDR low solar disc (triggers crisp bloom glow)
          float wideGlow = pow(sunDot, 4.5) * 0.58;
          float tightGlow = pow(sunDot, 36.0) * 0.85;
          float sunDisc = smoothstep(0.9962, 0.9992, sunDot) * 2.85;
          col += sunGlowColor * (wideGlow + tightGlow + sunDisc) * smoothstep(-0.08, 0.06, d.y);

          // Backlit drifting sunset clouds (warm golden undersides, dusty violet tops)
          if (d.y > 0.015) {
            vec2 uv = d.xz / (d.y + 0.16) * 1.05 + vec2(uTime * 0.005, uTime * 0.003);
            float c1 = cloudFbm(uv);
            float c2 = cloudFbm(uv * 2.15 - vec2(uTime * 0.004, 0.0));
            float cloud = smoothstep(0.4, 0.78, c1 * 0.68 + c2 * 0.32);
            vec3 cloudShadow = vec3(0.32, 0.25, 0.36);
            vec3 cloudLit = mix(vec3(0.95, 0.58, 0.36), vec3(1.0, 0.88, 0.62), pow(sunDot, 3.0));
            vec3 cloudCol = mix(cloudLit, cloudShadow, smoothstep(0.28, 0.8, c2));
            col = mix(col, cloudCol, cloud * 0.62 * smoothstep(0.015, 0.2, d.y));
          }

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }),
  );
  const skyDome = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyDome);

  // 2. Mirror-Wet Tarmac Road (PBR + custom onBeforeCompile puddle, sunset Fresnel & car light reflection shader)
  const { roadGeo, shoulderGeo } = track.buildRoadGeometry();
  keep(roadGeo);
  keep(shoulderGeo);

  const roadUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.12, -0.78).normalize() },
    uCarPos: { value: new THREE.Vector3() },
    uCarFwd: { value: new THREE.Vector3(0, 0, -1) },
    uBrakeIntensity: { value: 0.45 },
  };

  const roadMat = keep(
    new THREE.MeshPhysicalMaterial({
      map: textures.asphaltMap,
      roughnessMap: textures.asphaltRoughnessMap,
      bumpMap: textures.asphaltBumpMap,
      bumpScale: 0.05,
      roughness: 0.46,
      metalness: 0.18,
      clearcoat: 0.82,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.85,
    }),
  );

  roadMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = roadUniforms.uTime;
    shader.uniforms.uSunDir = roadUniforms.uSunDir;
    shader.uniforms.uCarPos = roadUniforms.uCarPos;
    shader.uniforms.uCarFwd = roadUniforms.uCarFwd;
    shader.uniforms.uBrakeIntensity = roadUniforms.uBrakeIntensity;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWetWorldPos;
        varying vec3 vWetWorldNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vec4 wetWp = modelMatrix * vec4(transformed, 1.0);
        vWetWorldPos = wetWp.xyz;
        vWetWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec3 uCarPos;
        uniform vec3 uCarFwd;
        uniform float uBrakeIntensity;
        varying vec3 vWetWorldPos;
        varying vec3 vWetWorldNormal;

        float wetHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float wetNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wetHash(i), wetHash(i + vec2(1.0, 0.0)), u.x),
            mix(wetHash(i + vec2(0.0, 1.0)), wetHash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }
        float wetPuddleFbm(vec2 p) {
          float v = 0.0;
          float a = 0.55;
          v += a * wetNoise(p); p *= 2.07; a *= 0.5;
          v += a * wetNoise(p); p *= 2.13; a *= 0.5;
          v += a * wetNoise(p);
          return v;
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Multi-scale organic puddle mask in world space (eliminates obvious repeating patches)
        float puddleMacro = wetPuddleFbm(vWetWorldPos.xz * 0.055);
        float puddleDetail = wetNoise(vWetWorldPos.xz * 0.32);
        float puddleMask = smoothstep(0.46, 0.72, puddleMacro * 0.78 + puddleDetail * 0.22);
        // Porosity darkening: standing water patches read deeper glossy slate than damp tarmac
        diffuseColor.rgb *= mix(1.0, 0.62, puddleMask);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Pull roughness down to near-mirror sheen inside puddles
        float wetPMask = smoothstep(0.46, 0.72, wetPuddleFbm(vWetWorldPos.xz * 0.055) * 0.78 + wetNoise(vWetWorldPos.xz * 0.32) * 0.22);
        roughnessFactor = mix(roughnessFactor, 0.06, wetPMask * 0.92);`,
      )
      .replace(
        '#include <fog_fragment>',
        `
        // Dynamic mirror-wet Fresnel sunset sky, sun streak & vehicle light reflections (linear HDR, pre-fog)
        {
          vec3 N = normalize(vWetWorldNormal);
          float micro = (wetNoise(vWetWorldPos.xz * 4.5 + uTime * 0.06) - 0.5) * 0.02;
          vec3 Nw = normalize(N + vec3(micro, 0.0, micro * 0.8));
          vec3 V = normalize(cameraPosition - vWetWorldPos);
          vec3 R = reflect(-V, Nw);

          float pMacro = wetPuddleFbm(vWetWorldPos.xz * 0.055);
          float pDetail = wetNoise(vWetWorldPos.xz * 0.32);
          float pMask = smoothstep(0.44, 0.72, pMacro * 0.78 + pDetail * 0.22);
          float ndotv = clamp(dot(Nw, V), 0.0, 1.0);
          float fresnel = pow(1.0 - ndotv, 3.6);

          // Sample matching golden-hour sunset sky reflection gradient (linear colors)
          float rh = clamp(R.y, 0.0, 1.0);
          vec3 skyRefl = mix(vec3(0.86, 0.24, 0.06), vec3(0.26, 0.09, 0.12), smoothstep(0.0, 0.25, rh));
          skyRefl = mix(skyRefl, vec3(0.022, 0.032, 0.095), smoothstep(0.2, 0.76, rh));

          // Crisp elongated sunset sun specular streak across wet puddles (HDR > 1.0 blooms softly!)
          float rSun = max(dot(R, uSunDir), 0.0);
          float sunWide = pow(rSun, 10.0) * 0.45;
          float sunStreak = pow(rSun, 90.0) * (1.35 + 1.55 * pMask);
          skyRefl += vec3(1.0, 0.58, 0.16) * (sunWide + sunStreak);

          // Blend glossy sky reflection heavily into puddles & gently across grazing damp tarmac
          float reflWeight = clamp(fresnel * (0.28 + 0.54 * pMask) + pMask * 0.16, 0.0, 0.72);
          float camDist = length(cameraPosition - vWetWorldPos);
          float distFade = exp(-camDist * 0.0038);
          gl_FragColor.rgb = mix(gl_FragColor.rgb, skyRefl, reflWeight * distFade);

          // Real-time vehicle crimson taillight / brake-light & cool-white headlight mirror bounce!
          vec3 toFrag = vWetWorldPos - uCarPos;
          vec2 carFwdXZ = normalize(vec2(uCarFwd.x, uCarFwd.z) + vec2(1e-5, 0.0));
          vec2 carRightXZ = vec2(-carFwdXZ.y, carFwdXZ.x);
          float along = dot(toFrag.xz, carFwdXZ);   // +front, -rear
          float across = dot(toFrag.xz, carRightXZ);

          // Crimson rear light bar reflection streaking along wet asphalt behind the wagon
          if (along < -0.5 && along > -18.0 && abs(across) < 5.5) {
            float rearDist = -(along + 2.1);
            float spread = 1.0 + rearDist * 0.18;
            float tailLat = exp(-(across * across) / (1.3 * spread));
            float tailLong = exp(-max(0.0, rearDist) * 0.24) * smoothstep(-0.6, -2.0, along);
            float wetBoost = 0.55 + 1.05 * pMask;
            float brakeBoost = 0.55 + uBrakeIntensity * 0.48;
            gl_FragColor.rgb += vec3(1.0, 0.04, 0.06) * tailLat * tailLong * wetBoost * brakeBoost * 0.65 * distFade;
          }

          // Cool-white Matrix LED headlight pool reflecting ahead on wet road
          if (along > 0.8 && along < 36.0 && abs(across) < 9.5) {
            float fwdDist = along - 2.2;
            float beamSpread = 1.6 + max(0.0, fwdDist) * 0.26;
            float headLat = exp(-(across * across) / (beamSpread * beamSpread * 0.48));
            float headLong = exp(-max(0.0, fwdDist) * 0.075) * smoothstep(0.8, 2.8, along);
            float wetSpec = 0.34 + 0.72 * pMask;
            gl_FragColor.rgb += vec3(0.68, 0.85, 1.0) * headLat * headLong * wetSpec * 0.38 * distFade;
          }
        }
        #include <fog_fragment>`,
      );
  };
  roadMat.customProgramCacheKey = () => 'mountain-drift-wet-road-v2';

  const roadMesh = new THREE.Mesh(roadGeo, roadMat);
  roadMesh.receiveShadow = !isSoftwareGl;
  group.add(roadMesh);

  const shoulderMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.terrainMap,
      bumpMap: textures.terrainBumpMap,
      bumpScale: 0.08,
      color: 0x6f6149,
      roughness: 0.92,
      metalness: 0.03,
    }),
  );
  const shoulderMesh = new THREE.Mesh(shoulderGeo, shoulderMat);
  shoulderMesh.receiveShadow = !isSoftwareGl;
  group.add(shoulderMesh);

  // 3. Sculpted Continuous Mountain Terrain (wide clear roadbed shelf — zero clipping onto tarmac!)
  const terCenterX = (track.bounds.minX + track.bounds.maxX) * 0.5;
  const terCenterZ = (track.bounds.minZ + track.bounds.maxZ) * 0.5;
  const terW = 1400;
  const terD = 2000;
  const segW = 148;
  const segD = 204;

  const getTerrainInfo = (wx: number, wz: number) => {
    const lx = wx - terCenterX;
    const lz = wz - terCenterZ;
    const { dist, roadY, signedLat, index } = track.distanceToRoadXZ(wx, wz);
    const smpT = index / track.sampleCount;
    const onBridge = track.isBridge(smpT);

    const n1 = fbm(wx * 0.0045, wz * 0.0045);
    const n2 = fbm(wx * 0.015 + 41.2, wz * 0.015 - 17.5);
    let y = roadY - 1.55;

    if (onBridge && dist < 42) {
      // Deep clean ravine under stone bridge
      const depth = Math.sin(THREE.MathUtils.clamp(1 - dist / 42, 0, 1) * Math.PI * 0.5);
      y = roadY - 2.6 - depth * 18.5 + (n2 - 0.5) * 1.8;
    } else if (dist < 18.5) {
      // Strictly carved flat below roadbed, ditch, and guardrails so NO triangle ever clips through!
      y = roadY - 1.55;
    } else {
      const bankRaw = THREE.MathUtils.clamp((dist - 18.5) / 36, 0, 1);
      const bank = bankRaw * bankRaw * (3 - 2 * bankRaw); // smoothstep ramp
      const farBank = THREE.MathUtils.clamp((dist - 38) / 220, 0, 1);
      // Mountain flank mostly rising on left/west, fjord valley opening right/east
      const mountainSide = signedLat < 0 ? 1.0 : -0.35;
      const hillRise =
        mountainSide > 0
          ? (bank * 14 + farBank * 148) * (0.48 + n1 * 0.85)
          : bank * 2.2 - farBank * 52 + (n1 - 0.42) * farBank * 115;

      // Extra dramatic Trollveggen peaks far in the distance
      const edgeDist = Math.max(Math.abs(lx) / (terW * 0.46), Math.abs(lz) / (terD * 0.46));
      const rimPeak = Math.pow(THREE.MathUtils.clamp(edgeDist - 0.55, 0, 1), 1.8) * (135 + n1 * 180);

      y = roadY - 1.55 + hillRise + (n2 - 0.42) * 12 * bank + rimPeak;
    }

    return { y, roadY, dist, signedLat, n2 };
  };

  const terGeo = keep(new THREE.PlaneGeometry(terW, terD, segW, segD));
  terGeo.rotateX(-Math.PI / 2);

  const posAttr = terGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(posAttr.count * 3);
  const cMoss = new THREE.Color(0x404a30);
  const cAutumn = new THREE.Color(0x6b4f2b);
  const cSlate = new THREE.Color(0x444c56);
  const cSnow = new THREE.Color(0x8a959e);
  const tmpColor = new THREE.Color();

  for (let i = 0; i < posAttr.count; i++) {
    const wx = posAttr.getX(i) + terCenterX;
    const wz = posAttr.getZ(i) + terCenterZ;
    const { y, roadY, n2 } = getTerrainInfo(wx, wz);

    posAttr.setXYZ(i, wx, y, wz);

    // Biome vertex coloring: autumn heather, dark moss, wet Norwegian slate cliffs, subtle frost high up
    if (y > roadY + 75) {
      tmpColor.lerpColors(cSlate, cSnow, THREE.MathUtils.clamp((y - (roadY + 75)) / 55, 0, 0.72));
    } else if (y > roadY + 26) {
      tmpColor.lerpColors(cAutumn, cSlate, THREE.MathUtils.clamp((y - (roadY + 26)) / 38, 0, 0.88));
    } else {
      tmpColor.lerpColors(cMoss, cAutumn, THREE.MathUtils.clamp(n2 * 1.25 - 0.15, 0, 1));
    }
    colors[i * 3] = tmpColor.r;
    colors[i * 3 + 1] = tmpColor.g;
    colors[i * 3 + 2] = tmpColor.b;
  }

  terGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terGeo.computeVertexNormals();

  const terMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.terrainMap,
      bumpMap: textures.terrainBumpMap,
      bumpScale: 0.16,
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const terrainMesh = new THREE.Mesh(terGeo, terMat);
  terrainMesh.receiveShadow = !isSoftwareGl;
  group.add(terrainMesh);

  // 4. Continuous Corrugated Steel W-Beam Guardrails (5-point sculpted profile glinting in wet light!)
  const railVertsLeft: number[] = [];
  const railIndicesLeft: number[] = [];
  const railVertsRight: number[] = [];
  const railIndicesRight: number[] = [];

  const postTransforms: THREE.Matrix4[] = [];
  const markerTransforms: THREE.Matrix4[] = [];
  const markerRedFlags: number[] = [];
  const dummy = new THREE.Object3D();

  const n = track.sampleCount;
  // W-beam profile: [heightY, inwardOffsetFromBarrier]
  const wProfile: [number, number][] = [
    [0.24, 0.04],
    [0.34, -0.05],
    [0.48, 0.055],
    [0.62, -0.05],
    [0.72, 0.04],
  ];
  const profLen = wProfile.length;

  for (let i = 0; i <= n; i++) {
    const s = track.samples[i];
    const p = s.position;
    const r = s.right;
    const offset = BARRIER_HALF_WIDTH + 0.12;

    // Left W-beam corrugated ribbon
    for (let k = 0; k < profLen; k++) {
      const [py, inward] = wProfile[k];
      const lat = offset - inward;
      railVertsLeft.push(p.x - r.x * lat, p.y - r.y * lat + py, p.z - r.z * lat);
    }
    if (i < n) {
      const b0 = i * profLen;
      const b1 = (i + 1) * profLen;
      for (let k = 0; k < profLen - 1; k++) {
        railIndicesLeft.push(b0 + k, b0 + k + 1, b1 + k, b0 + k + 1, b1 + k + 1, b1 + k);
      }
    }

    // Right W-beam corrugated ribbon
    for (let k = 0; k < profLen; k++) {
      const [py, inward] = wProfile[k];
      const lat = offset - inward;
      railVertsRight.push(p.x + r.x * lat, p.y + r.y * lat + py, p.z + r.z * lat);
    }
    if (i < n) {
      const b0 = i * profLen;
      const b1 = (i + 1) * profLen;
      for (let k = 0; k < profLen - 1; k++) {
        railIndicesRight.push(b0 + k, b1 + k, b0 + k + 1, b0 + k + 1, b1 + k, b1 + k + 1);
      }
    }

    const lx = p.x - r.x * (offset + 0.09);
    const ly = p.y - r.y * (offset + 0.09);
    const lz = p.z - r.z * (offset + 0.09);
    const rx = p.x + r.x * (offset + 0.09);
    const ry = p.y + r.y * (offset + 0.09);
    const rz = p.z + r.z * (offset + 0.09);

    // Guardrail steel posts every 3 segments
    if (i % 3 === 0) {
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);
      dummy.position.set(lx, ly + 0.28, lz);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      postTransforms.push(dummy.matrix.clone());

      dummy.position.set(rx, ry + 0.28, rz);
      dummy.updateMatrix();
      postTransforms.push(dummy.matrix.clone());
    }

    // Iconic Nordic wooden reflector snow-poles along ditch edges every 8 segments
    if (i % 8 === 0) {
      const poleOff = DITCH_OUTER_EDGE - 0.55;
      dummy.position.set(p.x - r.x * poleOff, p.y - r.y * poleOff + 0.45, p.z - r.z * poleOff);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      markerTransforms.push(dummy.matrix.clone());
      markerRedFlags.push(0);

      dummy.position.set(p.x + r.x * poleOff, p.y + r.y * poleOff + 0.45, p.z + r.z * poleOff);
      dummy.updateMatrix();
      markerTransforms.push(dummy.matrix.clone());
      markerRedFlags.push(1);
    }
  }

  const railMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xaab4bf,
      metalness: 0.78,
      roughness: 0.3,
      envMapIntensity: 1.4,
      side: THREE.DoubleSide,
    }),
  );

  const lRailGeo = keep(new THREE.BufferGeometry());
  lRailGeo.setAttribute('position', new THREE.Float32BufferAttribute(railVertsLeft, 3));
  lRailGeo.setIndex(railIndicesLeft);
  lRailGeo.computeVertexNormals();
  group.add(new THREE.Mesh(lRailGeo, railMat));

  const rRailGeo = keep(new THREE.BufferGeometry());
  rRailGeo.setAttribute('position', new THREE.Float32BufferAttribute(railVertsRight, 3));
  rRailGeo.setIndex(railIndicesRight);
  rRailGeo.computeVertexNormals();
  group.add(new THREE.Mesh(rRailGeo, railMat));

  // Instanced steel guardrail posts
  const postGeo = keep(new THREE.BoxGeometry(0.14, 0.92, 0.14));
  const postMat = keep(new THREE.MeshStandardMaterial({ color: 0x56606b, metalness: 0.6, roughness: 0.55 }));
  const postInst = new THREE.InstancedMesh(postGeo, postMat, postTransforms.length);
  postTransforms.forEach((m, idx) => postInst.setMatrixAt(idx, m));
  postInst.computeBoundingSphere();
  group.add(postInst);

  // Instanced Nordic orange reflector poles
  const poleGeo = keep(new THREE.CylinderGeometry(0.055, 0.065, 1.28, 6));
  const poleMat = keep(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.5, metalness: 0.05, emissive: 0x451a03, emissiveIntensity: 0.45 }));
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, markerTransforms.length);
  const cLeftPole = new THREE.Color(0xf59e0b);
  const cRightPole = new THREE.Color(0xdc2626);
  markerTransforms.forEach((m, idx) => {
    poleInst.setMatrixAt(idx, m);
    poleInst.setColorAt(idx, markerRedFlags[idx] === 1 ? cRightPole : cLeftPole);
  });
  poleInst.computeBoundingSphere();
  group.add(poleInst);

  // 5. Hairpin Chevron Warning Signs placed along sharp outer corners
  const chevSignGeo = keep(new THREE.PlaneGeometry(2.2, 1.1));
  const chevMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.chevronMap,
      roughness: 0.45,
      metalness: 0.12,
      emissive: 0x451a03,
      emissiveIntensity: 0.35,
      side: THREE.DoubleSide,
    }),
  );
  const chevPoleGeo = keep(new THREE.CylinderGeometry(0.06, 0.06, 2.1, 6));
  const chevPoleMat = keep(new THREE.MeshStandardMaterial({ color: 0x333b44, metalness: 0.65, roughness: 0.5 }));

  for (let i = 10; i < n - 10; i += 6) {
    const s = track.samples[i];
    if (Math.abs(s.curvature) > 0.017) {
      // Place sign on the OUTSIDE of the turn facing oncoming traffic
      const outerSide = s.curvature > 0 ? -1 : 1;
      const sx = s.position.x + s.right.x * outerSide * (BARRIER_HALF_WIDTH + 1.0);
      const sy = s.position.y + s.right.y * outerSide * (BARRIER_HALF_WIDTH + 1.0);
      const sz = s.position.z + s.right.z * outerSide * (BARRIER_HALF_WIDTH + 1.0);

      const signGroup = new THREE.Group();
      signGroup.position.set(sx, sy, sz);
      // Face backward toward approaching car
      signGroup.lookAt(sx - s.tangent.x * 12, sy, sz - s.tangent.z * 12);

      const pMesh = new THREE.Mesh(chevPoleGeo, chevPoleMat);
      pMesh.position.y = 1.05;
      signGroup.add(pMesh);

      const face = new THREE.Mesh(chevSignGeo, chevMat);
      face.position.y = 1.85;
      if (s.curvature < 0) face.scale.x = -1; // Point chevron left for left turn
      signGroup.add(face);
      group.add(signGroup);
    }
  }

  // 6. Stone Bridge Parapet Walls over the scenic ravine (with craggy wet bump relief)
  const stoneMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.cliffMap,
      bumpMap: textures.cliffBumpMap,
      bumpScale: 0.14,
      roughness: 0.86,
      metalness: 0.06,
    }),
  );
  const bStart = Math.floor(track.bridgeRange[0] * n);
  const bEnd = Math.floor(track.bridgeRange[1] * n);
  for (let i = bStart; i <= bEnd; i += 2) {
    const s = track.samples[i];
    const yaw = Math.atan2(s.tangent.x, s.tangent.z);
    for (const side of [-1, 1]) {
      const px = s.position.x + s.right.x * side * (ROAD_HALF_WIDTH + 1.5);
      const py = s.position.y;
      const pz = s.position.z + s.right.z * side * (ROAD_HALF_WIDTH + 1.5);

      const wall = new THREE.Mesh(keep(new THREE.BoxGeometry(0.9, 1.8, 5.2)), stoneMat);
      wall.position.set(px, py + 0.55, pz);
      wall.rotation.y = yaw;
      group.add(wall);

      // Stone bridge support pillars dropping into ravine every 8 steps
      if (i % 8 === 0) {
        const pillar = new THREE.Mesh(keep(new THREE.BoxGeometry(1.8, 22, 1.8)), stoneMat);
        pillar.position.set(px, py - 11.2, pz);
        pillar.rotation.y = yaw;
        group.add(pillar);
      }
    }
  }

  // 7. Start & Finish Timber Rally Gantries
  const buildGantry = (sampleIdx: number, bannerMap: THREE.Texture) => {
    const s = track.samples[sampleIdx];
    const gGroup = new THREE.Group();
    gGroup.position.copy(s.position);
    const yaw = Math.atan2(-s.tangent.x, -s.tangent.z);
    gGroup.rotation.y = yaw;

    const timberMat = keep(new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.88 }));
    const pillarGeo = keep(new THREE.BoxGeometry(0.65, 7.6, 0.65));
    const span = ROAD_HALF_WIDTH + 2.4;

    const lPillar = new THREE.Mesh(pillarGeo, timberMat);
    lPillar.position.set(-span, 3.6, 0);
    lPillar.castShadow = true;
    gGroup.add(lPillar);

    const rPillar = new THREE.Mesh(pillarGeo, timberMat);
    rPillar.position.set(span, 3.6, 0);
    rPillar.castShadow = true;
    gGroup.add(rPillar);

    const beam = new THREE.Mesh(keep(new THREE.BoxGeometry(span * 2 + 1.4, 0.65, 0.72)), timberMat);
    beam.position.set(0, 7.2, 0);
    gGroup.add(beam);

    const bannerMat = keep(
      new THREE.MeshStandardMaterial({
        map: bannerMap,
        roughness: 0.55,
        side: THREE.DoubleSide,
        emissive: 0x2a1f10,
        emissiveIntensity: 0.35,
      }),
    );
    const banner = new THREE.Mesh(keep(new THREE.PlaneGeometry(span * 1.9, 2.2)), bannerMat);
    banner.position.set(0, 5.95, 0);
    gGroup.add(banner);

    // Warm amber rally beacons on top corners
    const beaconMat = keep(new THREE.MeshStandardMaterial({ color: 0xffb703, emissive: 0xff9f1c, emissiveIntensity: 2.6 }));
    for (const bx of [-span + 1.1, span - 1.1]) {
      const beacon = new THREE.Mesh(keep(new THREE.SphereGeometry(0.24, 10, 10)), beaconMat);
      beacon.position.set(bx, 7.75, 0);
      gGroup.add(beacon);
    }

    // Painted Start/Finish line stripe on road surface
    const stripeMat = keep(
      new THREE.MeshBasicMaterial({
        color: 0xf1f5f9,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      }),
    );
    const line = new THREE.Mesh(keep(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 1.9, 0.75)), stripeMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.08, 0);
    gGroup.add(line);

    group.add(gGroup);
  };

  buildGantry(14, textures.startBannerMap);
  buildGantry(n - 10, textures.finishBannerMap);

  // 8. Detailed Traditional Scandinavian Red Timber Cabins overlooking Hairpin 1 & valley
  const buildCabin = (sampleIdx: number, side: number, dist: number) => {
    const s = track.samples[sampleIdx];
    const cabin = new THREE.Group();
    const cx = s.position.x + s.right.x * side * dist;
    const cz = s.position.z + s.right.z * side * dist;
    const { y: groundY } = getTerrainInfo(cx, cz);
    cabin.position.set(cx, groundY - 0.35, cz);
    cabin.rotation.y = Math.atan2(s.tangent.x, s.tangent.z) + 0.4;

    const wallMat = keep(new THREE.MeshStandardMaterial({ color: 0x7c221b, roughness: 0.84 }));
    const trimMat = keep(new THREE.MeshStandardMaterial({ color: 0xe6e2d8, roughness: 0.72 }));
    const roofMat = keep(new THREE.MeshStandardMaterial({ color: 0x22262c, roughness: 0.82 }));
    const winMat = keep(
      new THREE.MeshStandardMaterial({
        color: 0xffd27a,
        emissive: 0xffae42,
        emissiveIntensity: 2.0,
        roughness: 0.18,
      }),
    );

    // Stone foundation plinth so cabin sits naturally on slopes
    const plinth = new THREE.Mesh(keep(new THREE.BoxGeometry(9.0, 2.2, 6.7)), stoneMat);
    plinth.position.y = 0.0;
    cabin.add(plinth);

    // Timber walls
    const base = new THREE.Mesh(keep(new THREE.BoxGeometry(8.5, 4.0, 6.2)), wallMat);
    base.position.y = 3.0;
    cabin.add(base);

    // White painted corner boards
    const cornerGeo = keep(new THREE.BoxGeometry(0.28, 4.1, 0.28));
    for (const sx of [-4.22, 4.22]) {
      for (const sz of [-3.08, 3.08]) {
        const cb = new THREE.Mesh(cornerGeo, trimMat);
        cb.position.set(sx, 3.0, sz);
        cabin.add(cb);
      }
    }

    // Overhanging pitched gable roof (extruded triangle with eaves!)
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-3.8, 0);
    gableShape.lineTo(0, 2.65);
    gableShape.lineTo(3.8, 0);
    gableShape.lineTo(3.4, -0.18);
    gableShape.lineTo(0, 2.25);
    gableShape.lineTo(-3.4, -0.18);
    gableShape.closePath();
    const gableGeo = keep(
      new THREE.ExtrudeGeometry(gableShape, { depth: 9.4, bevelEnabled: false }),
    );
    gableGeo.translate(0, 0, -4.7);
    gableGeo.rotateY(Math.PI / 2);
    const roof = new THREE.Mesh(gableGeo, roofMat);
    roof.position.y = 4.95;
    cabin.add(roof);

    // Roof ridge beam + stone chimney
    const ridge = new THREE.Mesh(keep(new THREE.BoxGeometry(9.5, 0.22, 0.28)), trimMat);
    ridge.position.y = 7.6;
    cabin.add(ridge);

    const chimney = new THREE.Mesh(keep(new THREE.BoxGeometry(0.95, 2.4, 0.95)), stoneMat);
    chimney.position.set(2.2, 6.8, -1.1);
    cabin.add(chimney);

    // Warm framed multi-pane glowing windows on front & back
    const winFrameGeo = keep(new THREE.BoxGeometry(1.38, 1.28, 0.14));
    const winPaneGeo = keep(new THREE.PlaneGeometry(1.12, 1.02));
    for (const wx of [-2.1, 2.1]) {
      const f = new THREE.Mesh(winFrameGeo, trimMat);
      f.position.set(wx, 3.1, 3.12);
      cabin.add(f);
      const p = new THREE.Mesh(winPaneGeo, winMat);
      p.position.set(wx, 3.1, 3.2);
      cabin.add(p);
    }

    group.add(cabin);
  };
  buildCabin(165, 1, 32);
  buildCabin(475, -1, 36);

  // 9. Instanced Norwegian Spruce Pines + Golden Autumn Birch Trees
  const rand = seededRand(198409);
  const spruceTransforms: THREE.Matrix4[] = [];
  const spruceColors: THREE.Color[] = [];
  const birchTransforms: THREE.Matrix4[] = [];
  const birchColors: THREE.Color[] = [];
  const rockTransforms: THREE.Matrix4[] = [];

  const birchPalette = [
    new THREE.Color(0xd97706),
    new THREE.Color(0xb45309),
    new THREE.Color(0xc2410c),
    new THREE.Color(0xeab308),
    new THREE.Color(0x9a3412),
  ];

  const sprucePalette = [
    new THREE.Color(0x1f3626),
    new THREE.Color(0x233d29),
    new THREE.Color(0x1a2e22),
    new THREE.Color(0x2a452b),
  ];

  const totalSamples = track.sampleCount;
  for (let i = 0; i <= totalSamples; i += 2) {
    const s = track.samples[i];
    const onBridge = track.isBridge(s.t);
    if (onBridge) continue;

    for (const side of [-1, 1]) {
      // Cluster density: 2–3 trees on each flank at staggered distances
      const count = 2 + (rand() > 0.55 ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const lateral = 16.0 + rand() * 34;
        const along = (rand() - 0.5) * 9;
        const tx = s.position.x + s.right.x * side * lateral + s.tangent.x * along;
        const tz = s.position.z + s.right.z * side * lateral + s.tangent.z * along;

        // Ensure tree stays completely clear of the road & adjacent hairpin loops
        const { y: ty, dist: roadDist } = getTerrainInfo(tx, tz);
        if (roadDist < 15.5) continue;

        const scale = 0.8 + rand() * 0.72;
        dummy.position.set(tx, ty - 0.25, tz);
        dummy.rotation.set(0, rand() * Math.PI * 2, 0);
        dummy.scale.set(scale, scale * (0.92 + rand() * 0.25), scale);
        dummy.updateMatrix();

        // 42% golden-orange autumn birch, 58% dark Norwegian spruce (classic Trollvei 84 contrast!)
        if (rand() < 0.42) {
          birchTransforms.push(dummy.matrix.clone());
          birchColors.push(birchPalette[Math.floor(rand() * birchPalette.length)]);
        } else {
          spruceTransforms.push(dummy.matrix.clone());
          spruceColors.push(sprucePalette[Math.floor(rand() * sprucePalette.length)]);
        }
      }

      // Mossy boulders placed safely past the guardrails along mountainside flanks
      if (rand() < 0.42) {
        const lateral = 15.5 + rand() * 14.0;
        const rx = s.position.x + s.right.x * side * lateral;
        const rz = s.position.z + s.right.z * side * lateral;
        const { y: ry, dist: roadDist } = getTerrainInfo(rx, rz);
        if (roadDist >= 15.0) {
          dummy.position.set(rx, ry - 0.15, rz);
          dummy.rotation.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.5);
          dummy.scale.set(0.85 + rand() * 1.15, 0.65 + rand() * 0.9, 0.85 + rand() * 1.1);
          dummy.updateMatrix();
          rockTransforms.push(dummy.matrix.clone());
        }
      }
    }
  }

  // Helper to ruffle spruce pine cones organically so silhouettes look like real Scandinavian evergreens
  const makeSpruceTier = (radius: number, height: number, yOff: number, seed: number) => {
    const g = keep(new THREE.ConeGeometry(radius, height, 11, 2));
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const r = Math.hypot(vx, vz);
      if (r > 0.05) {
        const ang = Math.atan2(vz, vx);
        const ripple = 0.8 + 0.24 * Math.sin(ang * 5.0 + seed) + 0.1 * Math.cos(ang * 3.0 - seed);
        const droop = vy < 0 ? -0.35 * (0.5 + 0.5 * Math.sin(ang * 6.0 + seed * 1.7)) : 0;
        p.setXYZ(i, vx * ripple, vy + droop, vz * ripple);
      }
    }
    g.translate(0, yOff, 0);
    g.computeVertexNormals();
    return g;
  };

  // Spruce trunks + 5 irregular drooping foliage tiers
  const spTrunkGeo = keep(new THREE.CylinderGeometry(0.18, 0.34, 4.8, 7));
  spTrunkGeo.translate(0, 2.4, 0);
  const spTrunkMat = keep(new THREE.MeshStandardMaterial({ color: 0x3b2c20, roughness: 0.94 }));
  const spTrunks = new THREE.InstancedMesh(spTrunkGeo, spTrunkMat, spruceTransforms.length);

  const spFoliageMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.04 }));
  const spTiers = [
    makeSpruceTier(2.85, 4.1, 3.8, 0.7),
    makeSpruceTier(2.4, 3.8, 5.7, 2.1),
    makeSpruceTier(1.9, 3.5, 7.6, 3.8),
    makeSpruceTier(1.38, 3.1, 9.4, 5.3),
    makeSpruceTier(0.86, 2.6, 11.1, 6.9),
  ].map((geo) => new THREE.InstancedMesh(geo, spFoliageMat, spruceTransforms.length));

  spruceTransforms.forEach((m, i) => {
    spTrunks.setMatrixAt(i, m);
    const col = spruceColors[i];
    spTiers.forEach((tier) => {
      tier.setMatrixAt(i, m);
      tier.setColorAt(i, col);
    });
  });
  [spTrunks, ...spTiers].forEach((mesh) => {
    mesh.computeBoundingSphere();
    group.add(mesh);
  });

  // Autumn Birch pale bark trunks + organic multi-clump foliage crown (3 displaced overlapping clusters!)
  const makeLeafCluster = (rad: number, ox: number, oy: number, oz: number, seed: number) => {
    const g = keep(new THREE.IcosahedronGeometry(rad, 1));
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const vx = p.getX(i);
      const vy = p.getY(i);
      const vz = p.getZ(i);
      const disp = 0.84 + 0.22 * Math.sin(vx * 2.1 + seed) * Math.cos(vz * 2.3 - seed) + 0.1 * Math.sin(vy * 3.0);
      p.setXYZ(i, vx * disp + ox, vy * disp * 1.15 + oy, vz * disp + oz);
    }
    g.computeVertexNormals();
    return g;
  };

  const biTrunkGeo = keep(new THREE.CylinderGeometry(0.12, 0.22, 6.0, 7));
  biTrunkGeo.translate(0, 3.0, 0);
  const biTrunkMat = keep(new THREE.MeshStandardMaterial({ color: 0xd5cec2, roughness: 0.84 }));
  const biTrunks = new THREE.InstancedMesh(biTrunkGeo, biTrunkMat, birchTransforms.length);

  const biCrownMat = keep(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82 }));
  const biClusters = [
    makeLeafCluster(1.85, 0.0, 6.8, 0.0, 1.1),
    makeLeafCluster(1.55, 1.05, 5.8, 0.65, 2.7),
    makeLeafCluster(1.48, -0.95, 5.6, -0.58, 4.3),
  ].map((geo) => new THREE.InstancedMesh(geo, biCrownMat, birchTransforms.length));

  birchTransforms.forEach((m, i) => {
    biTrunks.setMatrixAt(i, m);
    const col = birchColors[i];
    biClusters.forEach((cl) => {
      cl.setMatrixAt(i, m);
      cl.setColorAt(i, col);
    });
  });
  [biTrunks, ...biClusters].forEach((mesh) => {
    mesh.computeBoundingSphere();
    group.add(mesh);
  });

  // Organic displaced mossy wet slate boulders (Icosahedron detail 2 + upward moss tint!)
  const rockGeo = keep(new THREE.IcosahedronGeometry(1.0, 2));
  const rPos = rockGeo.attributes.position as THREE.BufferAttribute;
  const rColors = new Float32Array(rPos.count * 3);
  const rSlate = new THREE.Color(0x525a64);
  const rMoss = new THREE.Color(0x495937);
  const rTmp = new THREE.Color();
  for (let i = 0; i < rPos.count; i++) {
    const vx = rPos.getX(i);
    const vy = rPos.getY(i);
    const vz = rPos.getZ(i);
    const bump =
      0.86 +
      0.16 * Math.sin(vx * 3.1 + vy * 2.4) +
      0.11 * Math.cos(vz * 3.7 - vx * 2.1) +
      0.06 * Math.sin((vx + vz) * 5.2);
    rPos.setXYZ(i, vx * bump, vy * bump * 0.85, vz * bump);
    const mossMix = THREE.MathUtils.clamp((vy - 0.15) * 1.35, 0, 0.85);
    rTmp.lerpColors(rSlate, rMoss, mossMix);
    rColors[i * 3] = rTmp.r;
    rColors[i * 3 + 1] = rTmp.g;
    rColors[i * 3 + 2] = rTmp.b;
  }
  rockGeo.setAttribute('color', new THREE.BufferAttribute(rColors, 3));
  rockGeo.computeVertexNormals();
  const rockMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.cliffMap,
      bumpMap: textures.cliffBumpMap,
      bumpScale: 0.16,
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.08,
    }),
  );
  const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockTransforms.length);
  rockTransforms.forEach((m, i) => rockInst.setMatrixAt(i, m));
  rockInst.computeBoundingSphere();
  group.add(rockInst);

  // 10. Clear Golden-Hour Sunset Sky + live wet-road reflection uniform updates
  const updateRain = (_anchorPos: THREE.Vector3, dt: number, reflection?: RoadReflectionState) => {
    skyMat.uniforms.uTime.value += dt;
    roadUniforms.uTime.value += dt;
    if (reflection) {
      roadUniforms.uCarPos.value.copy(reflection.carPos);
      roadUniforms.uCarFwd.value.copy(reflection.carFwd);
      roadUniforms.uBrakeIntensity.value = reflection.brakeIntensity;
    }
  };

  return {
    group,
    updateRain,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
