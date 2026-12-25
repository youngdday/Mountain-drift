import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  BARRIER_HALF_WIDTH,
  DITCH_OUTER_EDGE,
  MountainTrack,
  ROAD_HALF_WIDTH,
} from './track';
import type { ProceduralTextures } from './textures';
import { CHECKPOINT_FRACTIONS, DRIFT_ZONES } from './catalog';
import type { WeatherMode } from './types';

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
  setWeather: (mode: WeatherMode) => void;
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
      bumpMap: textures.asphaltBumpMap,
      bumpScale: 0.09,
      roughness: 0.93,
      metalness: 0.0,
      clearcoat: 0,
      clearcoatRoughness: 1,
      envMapIntensity: 0.35,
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

          // Twin sharp Matrix LED headlight beams reflecting ahead on wet road
          if (along > 0.6 && along < 48.0 && abs(across) < 11.0) {
            float fwdDist = max(0.0, along - 2.1);
            float beamWidth = 0.62 + fwdDist * 0.145;
            float leftDx = across + (0.72 + fwdDist * 0.025);
            float rightDx = across - (0.72 + fwdDist * 0.025);
            float twinCore = exp(-(leftDx * leftDx) / (beamWidth * beamWidth * 0.36))
                           + exp(-(rightDx * rightDx) / (beamWidth * beamWidth * 0.36));
            float wideWash = exp(-(across * across) / ((2.2 + fwdDist * 0.24) * (2.2 + fwdDist * 0.24) * 0.52));
            float headLong = exp(-fwdDist * 0.058) * smoothstep(0.6, 2.3, along);
            float wetSpec = 0.36 + 0.85 * pMask;
            vec3 headCol = vec3(0.76, 0.9, 1.0) * twinCore * 0.42 + vec3(0.62, 0.79, 1.0) * wideWash * 0.18;
            gl_FragColor.rgb += headCol * headLong * wetSpec * distFade;
          }
        }
        #include <fog_fragment>`,
      );
  };
  // Dry asphalt: the wet puddle and reflection shader above is switched off
  roadMat.onBeforeCompile = () => {};
  roadMat.customProgramCacheKey = () => 'mountain-drift-dry-road';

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

  // 7b. Glowing Checkpoint Gates (33% & 66%) for split-time racing feedback
  const cpBeamMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0xf59e0b,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.8,
      roughness: 0.35,
    }),
  );
  const cpPillarMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x1e293b,
      roughness: 0.55,
      metalness: 0.45,
    }),
  );
  const cpLineMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.65,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }),
  );
  for (const frac of CHECKPOINT_FRACTIONS) {
    const idx = Math.round(frac * n);
    const s = track.samples[Math.min(n, Math.max(0, idx))];
    const cpGroup = new THREE.Group();
    cpGroup.position.copy(s.position);
    cpGroup.rotation.y = Math.atan2(-s.tangent.x, -s.tangent.z);
    const span = ROAD_HALF_WIDTH + 2.0;

    const pGeo = keep(new THREE.BoxGeometry(0.38, 6.2, 0.38));
    const lp = new THREE.Mesh(pGeo, cpPillarMat);
    lp.position.set(-span, 3.1, 0);
    cpGroup.add(lp);
    const rp = new THREE.Mesh(pGeo, cpPillarMat);
    rp.position.set(span, 3.1, 0);
    cpGroup.add(rp);

    const bar = new THREE.Mesh(keep(new THREE.BoxGeometry(span * 2 + 0.4, 0.28, 0.4)), cpBeamMat);
    bar.position.set(0, 6.2, 0);
    cpGroup.add(bar);

    const line = new THREE.Mesh(keep(new THREE.PlaneGeometry(ROAD_HALF_WIDTH * 1.9, 0.42)), cpLineMat);
    line.rotation.x = -Math.PI / 2;
    line.position.set(0, 0.08, 0);
    cpGroup.add(line);

    group.add(cpGroup);
  }

  // 7c. Hairpin Drift Zone glowing pylons (×1.5 bonus visual cues!)
  const dzMat = keep(
    new THREE.MeshStandardMaterial({
      color: 0x10b981,
      emissive: 0x10b981,
      emissiveIntensity: 2.0,
      roughness: 0.3,
    }),
  );
  const dzPostGeo = keep(new THREE.CylinderGeometry(0.09, 0.12, 1.35, 8));
  for (const zone of DRIFT_ZONES) {
    const startIdx = Math.round(zone.startT * n);
    const endIdx = Math.round(zone.endT * n);
    for (let idx = startIdx; idx <= endIdx; idx += 14) {
      const s = track.samples[Math.min(n, Math.max(0, idx))];
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(dzPostGeo, dzMat);
        post.position.set(
          s.position.x + s.right.x * side * (ROAD_HALF_WIDTH + 1.1),
          s.position.y + 0.65,
          s.position.z + s.right.z * side * (ROAD_HALF_WIDTH + 1.1),
        );
        group.add(post);
      }
    }
  }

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

  // 9. Dense Lush Instanced Norwegian Spruce Pines + Golden Autumn Birch Forest
  const rand = seededRand(198409);
  const spruceTransforms: THREE.Matrix4[] = [];
  const spruceColors: THREE.Color[] = [];
  const birchTransforms: THREE.Matrix4[] = [];
  const birchColors: THREE.Color[] = [];
  const rockTransforms: THREE.Matrix4[] = [];

  // Record cabin coordinates so trees frame them cleanly without clipping inside roofs
  const cabinClearance: [number, number, number][] = [
    [165, 1, 32],
    [475, -1, 36],
  ].map(([idx, side, dist]) => {
    const cs = track.samples[idx];
    return [cs.position.x + cs.right.x * side * dist, cs.position.z + cs.right.z * side * dist, 11.5];
  });
  const isNearCabin = (x: number, z: number): boolean => {
    for (const [cx, cz, r] of cabinClearance) {
      const dx = x - cx;
      const dz = z - cz;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  };

  // Subtle multiplier tints (textures carry rich pine green & layered golden autumn birch foliage)
  const birchPalette = [
    new THREE.Color(0xfff4cf), // sunlit golden birch
    new THREE.Color(0xffd794), // warm amber gold
    new THREE.Color(0xffbc78), // autumn orange-gold
    new THREE.Color(0xffe5a8), // honey yellow
    new THREE.Color(0xf2a866), // russet autumn copper
  ];

  const sprucePalette = [
    new THREE.Color(0xecf6e2),
    new THREE.Color(0xd6e8cc),
    new THREE.Color(0xf7fcf0),
    new THREE.Color(0xc9dfc4),
    new THREE.Color(0xe0eed4),
  ];

  const pushTree = (tx: number, tz: number, ty: number, scaleMin: number, scaleSpan: number, birchChance: number) => {
    const scale = scaleMin + rand() * scaleSpan;
    dummy.position.set(tx, ty - 0.35, tz);
    dummy.rotation.set(0, rand() * Math.PI * 2, 0);
    dummy.scale.set(scale, scale * (0.9 + rand() * 0.28), scale);
    dummy.updateMatrix();
    if (rand() < birchChance) {
      birchTransforms.push(dummy.matrix.clone());
      birchColors.push(birchPalette[Math.floor(rand() * birchPalette.length)]);
    } else {
      spruceTransforms.push(dummy.matrix.clone());
      spruceColors.push(sprucePalette[Math.floor(rand() * sprucePalette.length)]);
    }
  };

  const totalSamples = track.sampleCount;
  // Layer 1: Dense roadside forest corridor framing the mountain pass
  const roadsideStep = isSoftwareGl ? 3 : 1;
  for (let i = 0; i <= totalSamples; i += roadsideStep) {
    const s = track.samples[i];
    const onBridge = track.isBridge(s.t);
    if (onBridge) continue;

    for (const side of [-1, 1]) {
      const count = isSoftwareGl ? 1 : 1 + (rand() > 0.35 ? 1 : 0);
      for (let k = 0; k < count; k++) {
        const lateral = 14.8 + rand() * 34;
        const along = (rand() - 0.5) * 9.5;
        const tx = s.position.x + s.right.x * side * lateral + s.tangent.x * along;
        const tz = s.position.z + s.right.z * side * lateral + s.tangent.z * along;

        const { y: ty, roadY, dist: roadDist } = getTerrainInfo(tx, tz);
        if (roadDist < 14.5 || ty > roadY + 60 || isNearCabin(tx, tz)) continue;

        pushTree(tx, tz, ty, 0.85, 0.82, 0.42);
      }

      // Mossy boulders placed safely past the guardrails along mountainside flanks
      if (rand() < 0.28) {
        const lateral = 15.5 + rand() * 14.0;
        const rx = s.position.x + s.right.x * side * lateral;
        const rz = s.position.z + s.right.z * side * lateral;
        const { y: ry, dist: roadDist } = getTerrainInfo(rx, rz);
        if (roadDist >= 15.0 && !isNearCabin(rx, rz)) {
          dummy.position.set(rx, ry - 0.15, rz);
          dummy.rotation.set(rand() * 0.6, rand() * Math.PI * 2, rand() * 0.5);
          dummy.scale.set(0.85 + rand() * 1.15, 0.65 + rand() * 0.9, 0.85 + rand() * 1.1);
          dummy.updateMatrix();
          rockTransforms.push(dummy.matrix.clone());
        }
      }
    }
  }

  // Layer 2: Deep mid-slope & mountainside forest carpet climbing up the ridges
  const slopeStep = isSoftwareGl ? 6 : 3;
  for (let i = 0; i <= totalSamples; i += slopeStep) {
    const s = track.samples[i];
    if (track.isBridge(s.t)) continue;

    for (const side of [-1, 1]) {
      const slopeCount = isSoftwareGl ? 1 : 2 + (rand() > 0.4 ? 1 : 0);
      for (let k = 0; k < slopeCount; k++) {
        const lateral = 38 + rand() * 98;
        const along = (rand() - 0.5) * 18;
        const tx = s.position.x + s.right.x * side * lateral + s.tangent.x * along;
        const tz = s.position.z + s.right.z * side * lateral + s.tangent.z * along;

        const { y: ty, roadY, dist: roadDist } = getTerrainInfo(tx, tz);
        if (roadDist < 22 || ty > roadY + 62 || ty < roadY - 46 || isNearCabin(tx, tz)) continue;

        pushTree(tx, tz, ty, 0.98, 0.98, 0.34);
      }
    }
  }

  // Layer 3: Natural clumped woodland groves across distant valley floors & flanks
  const groveAttempts = isSoftwareGl ? 380 : 1900;
  for (let i = 0; i < groveAttempts; i++) {
    const tx = terCenterX + (rand() - 0.5) * terW * 0.84;
    const tz = terCenterZ + (rand() - 0.5) * terD * 0.84;
    // Use fbm noise so trees form natural Nordic woodland clusters rather than a uniform grid
    if (fbm(tx * 0.008 + 11.4, tz * 0.008 - 6.7) < 0.43) continue;

    const { y: ty, roadY, dist: roadDist } = getTerrainInfo(tx, tz);
    if (roadDist < 38 || ty > roadY + 66 || ty < roadY - 58 || isNearCabin(tx, tz)) continue;

    pushTree(tx, tz, ty, 1.08, 1.05, 0.28);
  }

  // Shared wind-sway & golden sunset backlight translucency uniforms for realistic living trees
  const treeUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: new THREE.Vector3(-0.62, 0.12, -0.78).normalize() },
  };

  const applyFoliageShader = (mat: THREE.MeshStandardMaterial, swayAmp: number, cacheKey: string) => {
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = treeUniforms.uTime;
      shader.uniforms.uSunDir = treeUniforms.uSunDir;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uTime;
          varying vec3 vTreeWorldPos;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float hWeight = clamp((position.y - 1.4) / 10.0, 0.0, 1.0);
          hWeight *= hWeight;
          #ifdef USE_INSTANCING
            vec3 instBase = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          #else
            vec3 instBase = vec3(0.0);
          #endif
          float phase = instBase.x * 0.17 + instBase.z * 0.13 + position.y * 0.32;
          transformed.x += sin(uTime * 1.25 + phase) * ${swayAmp.toFixed(3)} * hWeight;
          transformed.z += cos(uTime * 0.95 + phase * 1.18) * ${(swayAmp * 0.65).toFixed(3)} * hWeight;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
          #ifdef USE_INSTANCING
            vTreeWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
          #else
            vTreeWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          #endif`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform vec3 uSunDir;
          varying vec3 vTreeWorldPos;`,
        )
        .replace(
          '#include <fog_fragment>',
          `{
            // Golden sunset subsurface rim translucency through leaves & pine needles
            vec3 vDir = normalize(vTreeWorldPos - cameraPosition);
            float sunBack = pow(max(dot(vDir, uSunDir), 0.0), 3.0);
            gl_FragColor.rgb += diffuseColor.rgb * vec3(1.0, 0.64, 0.24) * sunBack * 0.45;
          }
          #include <fog_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => cacheKey;
  };

  // Helper: create a gently drooping V-cupped evergreen branch bough card (4 tris for fast dense forest instancing)
  const makeArchedBoughCard = (width: number, length: number, droop: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(width, length, 2, 1);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const t = (py + length * 0.5) / length;
      const cup = Math.abs(px) * 0.24;
      const archY = -t * droop + cup;
      pos.setXYZ(i, px, archY, t * length);
    }
    g.computeVertexNormals();
    return g;
  };

  // Build lush Norwegian Spruce crown (10 overlapping spiral whorls of extra-wide full boughs + 3-plane leader tip!)
  const spBoughParts: THREE.BufferGeometry[] = [];
  const tRand = seededRand(9090);
  const whorlCount = 10;
  for (let w = 0; w < whorlCount; w++) {
    const frac = w / (whorlCount - 1); // 0 bottom -> 1 top
    const wy = 1.65 + frac * 10.6;
    const len = THREE.MathUtils.lerp(4.45, 1.25, Math.pow(frac, 0.85));
    const wid = THREE.MathUtils.lerp(3.85, 1.25, Math.pow(frac, 0.85));
    const droop = THREE.MathUtils.lerp(1.48, 0.16, frac);
    const branchesInWhorl = w < 3 ? 7 : w < 7 ? 6 : 5;
    const baseAngle = w * 0.82;
    for (let b = 0; b < branchesInWhorl; b++) {
      const ang = baseAngle + (b / branchesInWhorl) * Math.PI * 2 + (tRand() - 0.5) * 0.24;
      const card = makeArchedBoughCard(wid * (0.9 + tRand() * 0.22), len * (0.9 + tRand() * 0.2), droop);
      const tiltX = THREE.MathUtils.lerp(0.24, -0.52, frac) + (tRand() - 0.5) * 0.14;
      const rollZ = (tRand() - 0.5) * 0.22;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(0, wy + (tRand() - 0.5) * 0.26, 0),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, ang, rollZ, 'YXZ')),
        new THREE.Vector3(1, 1, 1),
      );
      card.applyMatrix4(m);
      spBoughParts.push(card);
    }
  }
  // Full 3-plane upright evergreen leader crown at very top
  for (let k = 0; k < 3; k++) {
    const tip = new THREE.PlaneGeometry(1.35, 2.75, 1, 1);
    tip.translate(0, 12.6, 0);
    tip.rotateY(k * (Math.PI / 3));
    spBoughParts.push(tip);
  }
  const spBoughsGeo = keep(mergeGeometries(spBoughParts, false)!);
  spBoughParts.forEach((g) => g.dispose());

  // Tapered spruce trunk with slight root flare tucked inside thick crown
  const spTrunkGeo = keep(new THREE.CylinderGeometry(0.06, 0.36, 12.0, 7, 1));
  spTrunkGeo.translate(0, 6.0, 0);
  const spTrunkMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.pineBarkMap,
      roughness: 0.94,
      metalness: 0.02,
    }),
  );
  const spTrunks = new THREE.InstancedMesh(spTrunkGeo, spTrunkMat, spruceTransforms.length);

  const spFoliageMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.spruceBranchMap,
      alphaTest: 0.22,
      side: THREE.DoubleSide,
      roughness: 0.86,
      metalness: 0.02,
    }),
  );
  applyFoliageShader(spFoliageMat, 0.22, 'mountain-drift-spruce-foliage-v2');

  const spFoliageInst = new THREE.InstancedMesh(spBoughsGeo, spFoliageMat, spruceTransforms.length);
  spruceTransforms.forEach((m, i) => {
    spTrunks.setMatrixAt(i, m);
    spFoliageInst.setMatrixAt(i, m);
    spFoliageInst.setColorAt(i, spruceColors[i]);
  });
  spTrunks.computeBoundingSphere();
  spFoliageInst.computeBoundingSphere();
  group.add(spTrunks);
  group.add(spFoliageInst);

  // Build forked Scandinavian White Birch trunk + graceful spreading branches (1 merged BufferGeometry!)
  const makeBranchSeg = (
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    rBottom: number,
    rTop: number,
    radial = 6,
  ): THREE.BufferGeometry => {
    const start = new THREE.Vector3(x0, y0, z0);
    const end = new THREE.Vector3(x1, y1, z1);
    const dir = new THREE.Vector3().subVectors(end, start);
    const len = dir.length();
    const g = new THREE.CylinderGeometry(rTop, rBottom, len, radial, 1);
    g.translate(0, len * 0.5, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    g.applyMatrix4(new THREE.Matrix4().compose(start, q, new THREE.Vector3(1, 1, 1)));
    return g;
  };

  const biWoodParts: THREE.BufferGeometry[] = [
    // Slightly curved main birch trunk
    makeBranchSeg(0, 0, 0, 0.08, 3.2, -0.05, 0.23, 0.145, 7),
    makeBranchSeg(0.08, 3.2, -0.05, -0.06, 6.2, 0.06, 0.145, 0.075, 6),
    // Graceful spreading primary branches
    makeBranchSeg(0.04, 3.6, 0.0, 1.45, 6.0, 0.72, 0.085, 0.032, 5),
    makeBranchSeg(-0.02, 4.0, 0.02, -1.35, 6.4, -0.68, 0.08, 0.03, 5),
    makeBranchSeg(0.02, 4.6, -0.02, -0.42, 7.5, 1.15, 0.07, 0.026, 5),
    makeBranchSeg(-0.04, 5.0, 0.04, 0.58, 8.1, -0.95, 0.062, 0.024, 5),
    // Secondary forks
    makeBranchSeg(0.88, 5.0, 0.42, 1.95, 6.8, 0.18, 0.042, 0.016, 5),
    makeBranchSeg(-0.82, 5.4, -0.4, -1.82, 7.3, 0.22, 0.04, 0.016, 5),
  ];
  const biTrunkGeo = keep(mergeGeometries(biWoodParts, false)!);
  biWoodParts.forEach((g) => g.dispose());

  const biTrunkMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.birchBarkMap,
      roughness: 0.85,
      metalness: 0.02,
    }),
  );
  const biTrunks = new THREE.InstancedMesh(biTrunkGeo, biTrunkMat, birchTransforms.length);

  // Full, lush overlapping golden birch foliage clusters (16 anchors x 3 curved cards = 48 rich sprays!)
  const biAnchors: [number, number, number, number][] = [
    [0.0, 7.6, 0.0, 3.45],
    [0.12, 9.0, 0.12, 2.85],
    [0.0, 6.1, 0.0, 3.15],
    [1.45, 6.2, 0.72, 3.05],
    [1.92, 6.95, 0.15, 2.75],
    [1.05, 5.3, 0.55, 2.65],
    [-1.38, 6.5, -0.65, 3.05],
    [-1.78, 7.2, 0.2, 2.7],
    [-1.02, 5.5, -0.45, 2.65],
    [-0.4, 7.7, 1.12, 3.0],
    [0.58, 8.2, -0.92, 2.95],
    [0.75, 6.7, -0.25, 2.95],
    [-0.65, 6.3, 0.32, 2.95],
    [0.45, 8.4, 0.85, 2.75],
    [-0.55, 8.3, -0.68, 2.7],
    [0.15, 7.1, -1.25, 2.65],
  ];
  const biLeafParts: THREE.BufferGeometry[] = [];
  const blRand = seededRand(4242);
  for (const [ax, ay, az, sz] of biAnchors) {
    for (let c = 0; c < 3; c++) {
      const card = new THREE.PlaneGeometry(sz * (0.92 + blRand() * 0.2), sz * (0.92 + blRand() * 0.2), 2, 1);
      const cp = card.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < cp.count; v++) {
        const vx = cp.getX(v);
        cp.setZ(v, -vx * vx * 0.12); // soft curved volume cup (4 tris per card)
      }
      card.computeVertexNormals();
      const rotY = (c / 3) * Math.PI + (blRand() - 0.5) * 0.4;
      const rotX = (blRand() - 0.5) * 0.78;
      const rotZ = (blRand() - 0.5) * 0.48;
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(ax + (blRand() - 0.5) * 0.42, ay + (blRand() - 0.5) * 0.36, az + (blRand() - 0.5) * 0.42),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(rotX, rotY, rotZ, 'YXZ')),
        new THREE.Vector3(1, 1, 1),
      );
      card.applyMatrix4(m);
      biLeafParts.push(card);
    }
  }
  const biCrownGeo = keep(mergeGeometries(biLeafParts, false)!);
  biLeafParts.forEach((g) => g.dispose());

  const biCrownMat = keep(
    new THREE.MeshStandardMaterial({
      map: textures.birchLeafClusterMap,
      alphaTest: 0.2,
      side: THREE.DoubleSide,
      roughness: 0.78,
      metalness: 0.02,
    }),
  );
  applyFoliageShader(biCrownMat, 0.32, 'mountain-drift-birch-foliage-v2');

  const biFoliageInst = new THREE.InstancedMesh(biCrownGeo, biCrownMat, birchTransforms.length);
  birchTransforms.forEach((m, i) => {
    biTrunks.setMatrixAt(i, m);
    biFoliageInst.setMatrixAt(i, m);
    biFoliageInst.setColorAt(i, birchColors[i]);
  });
  biTrunks.computeBoundingSphere();
  biFoliageInst.computeBoundingSphere();
  group.add(biTrunks);
  group.add(biFoliageInst);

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

  // 10. Clear Golden-Hour Sunset Sky + live wet-road reflection & tree wind uniform updates
  const updateRain = (_anchorPos: THREE.Vector3, dt: number, reflection?: RoadReflectionState) => {
    skyMat.uniforms.uTime.value += dt;
    roadUniforms.uTime.value += dt;
    treeUniforms.uTime.value += dt;
    if (reflection) {
      roadUniforms.uCarPos.value.copy(reflection.carPos);
      roadUniforms.uCarFwd.value.copy(reflection.carFwd);
      roadUniforms.uBrakeIntensity.value = reflection.brakeIntensity;
    }
  };

  const setWeather = (mode: WeatherMode) => {
    if (mode === 'day') {
      skyMat.uniforms.topColor.value.setHex(0x2d6cc4);
      skyMat.uniforms.midColor.value.setHex(0x6da4e0);
      skyMat.uniforms.horizonColor.value.setHex(0xd6e8f8);
      skyMat.uniforms.sunGlowColor.value.setHex(0xfff6dc);
      skyMat.uniforms.sunDir.value.set(-0.35, 0.58, -0.72).normalize();
      roadUniforms.uSunDir.value.copy(skyMat.uniforms.sunDir.value);
    } else if (mode === 'night') {
      skyMat.uniforms.topColor.value.setHex(0x040712);
      skyMat.uniforms.midColor.value.setHex(0x0b152c);
      skyMat.uniforms.horizonColor.value.setHex(0x162442);
      skyMat.uniforms.sunGlowColor.value.setHex(0x9cb8ff);
      skyMat.uniforms.sunDir.value.set(0.45, 0.42, -0.78).normalize();
      roadUniforms.uSunDir.value.copy(skyMat.uniforms.sunDir.value);
    } else {
      skyMat.uniforms.topColor.value.setHex(0x232d54);
      skyMat.uniforms.midColor.value.setHex(0x8a5462);
      skyMat.uniforms.horizonColor.value.setHex(0xf08c4a);
      skyMat.uniforms.sunGlowColor.value.setHex(0xffd27a);
      skyMat.uniforms.sunDir.value.set(-0.62, 0.12, -0.78).normalize();
      roadUniforms.uSunDir.value.copy(skyMat.uniforms.sunDir.value);
    }
  };

  return {
    group,
    updateRain,
    setWeather,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
