import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { RallyAudio } from './audio';
import { createGhostCar, createRallyCar, type GhostCarRig, type RallyCarRig } from './car';
import { CHECKPOINT_FRACTIONS, DRIFT_ZONES } from './catalog';
import { cgGameplayStart, cgGameplayStop, cgHappyTime } from './crazygames';
import {
  buildNordicEnvironment,
  createSunsetEnvironmentTexture,
  type EnvironmentBuild,
  type RoadReflectionState,
} from './environment';
import { createProceduralTextures, type ProceduralTextures } from './textures';
import {
  BARRIER_HALF_WIDTH,
  MountainTrack,
  ROAD_HALF_WIDTH,
  type TrackQueryResult,
} from './track';
import type {
  AssistMode,
  CameraMode,
  CarStyleConfig,
  CarTuningConfig,
  GamePhase,
  GhostFrame,
  HudSnapshot,
  MinimapPoint,
  RunResult,
  TouchInputState,
  TrackDirection,
  TransmissionMode,
  WeatherMode,
} from './types';

// Reusable scratch objects (zero GC allocations inside render loop)
const _up = new THREE.Vector3(0, 1, 0);
const _carPos = new THREE.Vector3();
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
const _camLook = new THREE.Vector3();
const _tmpV1 = new THREE.Vector3();
const _tmpV2 = new THREE.Vector3();
const _alignQuat = new THREE.Quaternion();
const _yawQuat = new THREE.Quaternion();
const _tiltQuat = new THREE.Quaternion();
const _tiltEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _wheelFL = new THREE.Vector3(-0.92, 0.04, -1.32);
const _wheelFR = new THREE.Vector3(0.92, 0.04, -1.32);
const _wheelRL = new THREE.Vector3(-0.92, 0.04, 1.28);
const _wheelRR = new THREE.Vector3(0.92, 0.04, 1.28);
const _wheelOffs = [_wheelFL, _wheelFR, _wheelRL, _wheelRR];
const _exhaustOff = new THREE.Vector3(-0.44, 0.3, 2.24);
const _skidDir = new THREE.Vector3();
const _skidQuat = new THREE.Quaternion();
const _skidAlign = new THREE.Quaternion();
const _skidYaw = new THREE.Quaternion();
const _zeroTouch: TouchInputState = {
  left: false,
  right: false,
  throttle: false,
  brake: false,
  handbrake: false,
};

const MAX_SKID_MARKS = 720;
const MAX_SMOKE = 260;
const GEAR_THRESHOLDS_KMH = [0, 62, 114, 168, 224, 290];
const GEAR_TORQUE_MULT = [0, 1.46, 1.24, 1.07, 0.94, 0.84];

interface SmokeParticle {
  sprite: THREE.Sprite;
  vel: THREE.Vector3;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  rot: number;
  rotSpeed: number;
  drag: number;
  isSpark: boolean;
  active: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onFinish: (result: RunResult) => void;
  onCameraChange?: (mode: CameraMode) => void;
  onWebGLContextLost?: () => void;
}

function detectSoftwareGl(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

export class TrollveiEngine {
  private readonly container: HTMLElement;
  private readonly callbacks: EngineCallbacks;
  private readonly isSoftwareGl: boolean;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer | null = null;
  private readonly bloomPass: UnrealBloomPass | null = null;
  private readonly composerTarget: THREE.WebGLRenderTarget | null = null;
  private readonly sunsetEnvTex: THREE.Texture;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly hemiLight: THREE.HemisphereLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly textures: ProceduralTextures;
  public readonly track: MountainTrack;
  private readonly car: RallyCarRig;
  private readonly ghostCar: GhostCarRig;
  private readonly env: EnvironmentBuild;
  public readonly audio: RallyAudio;
  private readonly reflectionState: RoadReflectionState = {
    carPos: new THREE.Vector3(),
    carFwd: new THREE.Vector3(0, 0, -1),
    brakeIntensity: 0.45,
  };

  // AWD 4-wheel treaded rubber skid marks pool (front + rear wheels!)
  private readonly skidMeshes: THREE.Mesh[] = [];
  private readonly skidGeo: THREE.PlaneGeometry;
  private readonly skidRearMat: THREE.MeshBasicMaterial;
  private readonly skidFrontMat: THREE.MeshBasicMaterial;
  private skidCursor = 0;
  private readonly prevWheelPos: [THREE.Vector3, THREE.Vector3, THREE.Vector3, THREE.Vector3] = [
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
    new THREE.Vector3(),
  ];
  private hadPrevSkid = false;

  // Smoke/spray/spark pool
  private readonly smokePool: SmokeParticle[] = [];
  private smokeCursor = 0;
  private smokeEmitTimer = 0;

  // Controls state
  private keys = new Set<string>();
  private touch: TouchInputState = { ..._zeroTouch };
  private tiltSteer: number | null = null;

  // Game & Physics state
  private phase: GamePhase = 'title';
  private cameraMode: CameraMode = 'chase';
  private transmissionMode: TransmissionMode = 'auto';
  private assistMode: AssistMode = 'full';
  private weatherMode: WeatherMode = 'sunset';
  private direction: TrackDirection = 'downhill';
  private carTuning: CarTuningConfig = {
    powerMult: 1.0,
    gripMult: 1.0,
    turnMult: 1.0,
    maxSpeedMs: 80,
    driftMult: 1.0,
  };
  private pausedForAd = false;
  private manualGear = 1;
  private carX = 0;
  private carY = 0;
  private carZ = 0;
  private visualY = 0;
  private visualNormal = new THREE.Vector3(0, 1, 0);
  private vx = 0;
  private vz = 0;
  private yaw = 0;
  private yawRate = 0;
  private steerAngle = 0;
  private currentSlipRad = 0;
  private wheelSpin = 0;
  private bodyRoll = 0;
  private bodyPitch = 0;
  private trackHintIdx = 6;
  private queryRes: TrackQueryResult = {
    position: new THREE.Vector3(),
    tangent: new THREE.Vector3(),
    right: new THREE.Vector3(),
    normal: new THREE.Vector3(),
    signedLateral: 0,
    curvature: 0,
    s: 0,
    t: 0,
    index: 0,
  };

  // Race scoring
  private elapsedMs = 0;
  private countdownTimer = 0;
  private lastCountdownBeep = 4;
  private driftScore = 0;
  private liveDriftPoints = 0;
  private liveDriftAngleDeg = 0;
  private combo = 1;
  private maxCombo = 1;
  private driftChainTimer = 0;
  private lastDriftSign = 0;
  private isDrifting = false;
  private isDitchHooking = false;
  private cleanRun = true;
  private topSpeedKmh = 0;
  private guardrailFlash = 0;
  private guardrailSoundCooldown = 0;
  private camShake = 0;
  private backfireTimer = 0;

  // Checkpoints, Drift Zones & Ghost replay state
  private currentSplitsMs: number[] = [];
  private bestSplitsMs: number[] = [];
  private nextCheckpointIdx = 0;
  private splitFlashText: string | null = null;
  private splitDeltaMs: number | null = null;
  private splitFlashTimer = 0;
  private isInDriftZone = false;
  private driftZoneName: string | null = null;
  private zoneBonusCount = 0;
  private lastZoneId: string | null = null;
  private ghostEnabled = true;
  private ghostPlayback: GhostFrame[] | null = null;
  private ghostRecording: GhostFrame[] = [];
  private ghostRecordTimer = 0;
  private lastGhostRecording: GhostFrame[] = [];

  // Smooth camera tracking
  private camPos = new THREE.Vector3();
  private camLookTarget = new THREE.Vector3();
  private titleOrbitAngle = 0.7;

  // Loop & lifecycle
  private frameId = 0;
  private lastTime = 0;
  private hudTimer = 0;
  private disposed = false;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);

    container.innerHTML = '';
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    container.appendChild(this.renderer.domElement);

    // WebGL context loss guard
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost, false);

    // Scene & warm golden-hour sunset horizon haze
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0xb87358);
    this.scene.fog = new THREE.FogExp2(0xb87358, 0.0029);

    // Procedural golden-hour sunset PMREM environment so wet tarmac, clearcoat & chrome reflect the sunset sky
    this.sunsetEnvTex = createSunsetEnvironmentTexture(this.renderer);
    this.scene.environment = this.sunsetEnvTex;

    // Camera
    const aspect = (container.clientWidth || window.innerWidth) / Math.max(1, container.clientHeight || window.innerHeight);
    this.camera = new THREE.PerspectiveCamera(62, aspect, 0.2, 2200);

    // HDR Post-Processing on hardware GPUs (Bloom + subtle cinematic sunset grading & vignette + ACES OutputPass)
    if (!this.isSoftwareGl) {
      const rw = container.clientWidth || window.innerWidth;
      const rh = Math.max(1, container.clientHeight || window.innerHeight);
      const pr = Math.min(window.devicePixelRatio, 2);
      const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(rw * pr)), Math.max(1, Math.floor(rh * pr)), {
        type: THREE.HalfFloatType,
        samples: 2,
      });
      this.composerTarget = rt;
      const composer = new EffectComposer(this.renderer, rt);
      composer.setPixelRatio(pr);
      composer.setSize(rw, rh);
      composer.addPass(new RenderPass(this.scene, this.camera));

      // Half-resolution HDR bloom for silky sunset sun glow, Matrix LED DRLs, taillights & sparks
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(rw * 0.5)), Math.max(1, Math.floor(rh * 0.5))),
        0.38, // strength
        0.55, // radius
        0.92, // threshold (linear HDR)
      );
      composer.addPass(bloomPass);
      this.bloomPass = bloomPass;

      // Subtle cinematic golden-hour color grade + gentle corner vignette (in linear HDR space before OutputPass)
      const cinematicGradeShader = {
        uniforms: {
          tDiffuse: { value: null },
          uVignette: { value: 0.24 },
        },
        vertexShader: `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: `
          uniform sampler2D tDiffuse;
          uniform float uVignette;
          varying vec2 vUv;
          void main() {
            vec4 tex = texture2D(tDiffuse, vUv);
            vec3 col = tex.rgb;
            float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
            // Gentle cool twilight shadow tint + warm golden highlight lift
            vec3 shadowTint = vec3(0.95, 0.96, 1.04);
            vec3 highlightTint = vec3(1.05, 1.0, 0.94);
            col *= mix(shadowTint, highlightTint, smoothstep(0.08, 0.85, luma));
            // Soft natural edge vignette
            vec2 d = vUv - 0.5;
            float vig = 1.0 - smoothstep(0.38, 0.92, length(d) * 1.25) * uVignette;
            col *= vig;
            gl_FragColor = vec4(col, tex.a);
          }
        `,
      };
      composer.addPass(new ShaderPass(cinematicGradeShader));
      composer.addPass(new OutputPass());
      this.composer = composer;
    }

    // Golden-hour sunset outdoor lighting rig (low warm sun + violet-blue dusk sky fill)
    const hemiLight = new THREE.HemisphereLight(0x8ba0d0, 0x523426, 0.9);
    this.scene.add(hemiLight);
    this.hemiLight = hemiLight;

    const keyLight = new THREE.DirectionalLight(0xffa652, 2.55);
    keyLight.position.set(-68, 22, -74);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 210;
    keyLight.shadow.camera.left = -42;
    keyLight.shadow.camera.right = 42;
    keyLight.shadow.camera.top = 42;
    keyLight.shadow.camera.bottom = -42;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.03;
    this.scene.add(keyLight);
    this.scene.add(keyLight.target);
    this.keyLight = keyLight;

    const rimLight = new THREE.DirectionalLight(0xe88966, 0.72);
    rimLight.position.set(60, 22, 55);
    this.scene.add(rimLight);
    this.rimLight = rimLight;

    // Build textures, track, environment, car
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.track = new MountainTrack();
    this.env = buildNordicEnvironment(this.track, this.textures, this.isSoftwareGl);
    this.scene.add(this.env.group);

    this.car = createRallyCar(this.textures);
    this.scene.add(this.car.root);

    this.ghostCar = createGhostCar(this.car);
    this.scene.add(this.ghostCar.root);

    // AWD 4-wheel treaded rubber skid marks pool (separate rear/front opacity for quattro bias)
    this.skidGeo = new THREE.PlaneGeometry(0.32, 1.0);
    this.skidGeo.rotateX(-Math.PI / 2);
    this.skidRearMat = new THREE.MeshBasicMaterial({
      map: this.textures.skidMarkMap,
      color: 0x0c0e12,
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.skidFrontMat = new THREE.MeshBasicMaterial({
      map: this.textures.skidMarkMap,
      color: 0x101318,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    for (let i = 0; i < MAX_SKID_MARKS; i++) {
      const m = new THREE.Mesh(this.skidGeo, this.skidRearMat);
      m.visible = false;
      this.scene.add(m);
      this.skidMeshes.push(m);
    }

    // Billowing volumetric tire smoke / spray / spark sprites pool
    for (let i = 0; i < MAX_SMOKE; i++) {
      const sMat = new THREE.SpriteMaterial({
        map: this.textures.smokeSpriteMap,
        color: 0xebe3d8,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const sprite = new THREE.Sprite(sMat);
      sprite.visible = false;
      this.scene.add(sprite);
      this.smokePool.push({
        sprite,
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        startScale: 0.5,
        endScale: 2.8,
        baseOpacity: 0.5,
        rot: 0,
        rotSpeed: 0,
        drag: 1.6,
        isSpark: false,
        active: false,
      });
    }

    this.audio = new RallyAudio();

    // Place car on start line
    this.resetCarToStart();

    // Pre-compile shaders on hardware GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Events
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.lastTime = performance.now();
    this.startLoop();
  }

  public getMinimapPoints(): MinimapPoint[] {
    return this.track.minimapPoints;
  }

  public getTotalLengthMeters(): number {
    return Math.round(this.track.totalLength);
  }

  public setTouchInput(partial: Partial<TouchInputState>): void {
    this.touch = { ...this.touch, ...partial };
  }

  public setTiltSteer(val: number | null): void {
    this.tiltSteer = val === null ? null : THREE.MathUtils.clamp(val, -1, 1);
  }

  public cycleCamera(): CameraMode {
    const order: CameraMode[] = ['chase', 'low', 'hood'];
    const idx = order.indexOf(this.cameraMode);
    this.cameraMode = order[(idx + 1) % order.length];
    this.callbacks.onCameraChange?.(this.cameraMode);
    return this.cameraMode;
  }

  public getCameraMode(): CameraMode {
    return this.cameraMode;
  }

  public toggleAudio(): boolean {
    this.audio.unlock();
    return this.audio.toggle();
  }

  public setTransmissionMode(mode: TransmissionMode): void {
    if (this.transmissionMode === mode) return;
    this.transmissionMode = mode;
    if (mode === 'manual') {
      const speedKmh = Math.hypot(this.vx, this.vz) * 3.6;
      this.manualGear = this.computeAutoGear(speedKmh);
    }
    this.emitHud();
  }

  public setAssistMode(mode: AssistMode): void {
    this.assistMode = mode;
    this.emitHud();
  }

  public setWeatherMode(mode: WeatherMode): void {
    this.weatherMode = mode;
    this.env.setWeather(mode);
    this.car.setNightHeadlights(mode);
    const fog = this.scene.fog as THREE.FogExp2 | null;
    if (mode === 'day') {
      (this.scene.background as THREE.Color).setHex(0xb8d4f0);
      if (fog) {
        fog.color.setHex(0xb8d4f0);
        fog.density = 0.0018;
      }
      this.hemiLight.color.setHex(0xbcd9ff);
      this.hemiLight.groundColor.setHex(0x4b5242);
      this.hemiLight.intensity = 1.25;
      this.keyLight.color.setHex(0xfff4e0);
      this.keyLight.intensity = 2.75;
      this.rimLight.color.setHex(0xcbe0ff);
      this.rimLight.intensity = 0.55;
      this.renderer.toneMappingExposure = 1.06;
    } else if (mode === 'night') {
      (this.scene.background as THREE.Color).setHex(0x0a1326);
      if (fog) {
        fog.color.setHex(0x0a1326);
        fog.density = 0.0038;
      }
      this.hemiLight.color.setHex(0x3a548a);
      this.hemiLight.groundColor.setHex(0x141822);
      this.hemiLight.intensity = 0.62;
      this.keyLight.color.setHex(0x9bbcff);
      this.keyLight.intensity = 1.15;
      this.rimLight.color.setHex(0x526fa8);
      this.rimLight.intensity = 0.48;
      this.renderer.toneMappingExposure = 1.18;
    } else {
      (this.scene.background as THREE.Color).setHex(0xb87358);
      if (fog) {
        fog.color.setHex(0xb87358);
        fog.density = 0.0029;
      }
      this.hemiLight.color.setHex(0x8ba0d0);
      this.hemiLight.groundColor.setHex(0x523426);
      this.hemiLight.intensity = 0.9;
      this.keyLight.color.setHex(0xffa652);
      this.keyLight.intensity = 2.55;
      this.rimLight.color.setHex(0xe88966);
      this.rimLight.intensity = 0.72;
      this.renderer.toneMappingExposure = 1.12;
    }
    this.emitHud();
  }

  public setDirection(dir: TrackDirection): void {
    if (this.direction === dir) return;
    this.direction = dir;
    if (this.phase === 'title') {
      this.resetCarToStart();
    }
    this.emitHud();
  }

  public setCarStyle(style: CarStyleConfig): void {
    this.car.applyStyle(style);
  }

  public setCarTuning(tuning: CarTuningConfig): void {
    this.carTuning = { ...tuning };
  }

  public setGhostEnabled(enabled: boolean): void {
    this.ghostEnabled = enabled;
    if (!enabled) this.ghostCar.root.visible = false;
    this.emitHud();
  }

  public setGhostData(frames: GhostFrame[] | null): void {
    this.ghostPlayback = frames && frames.length >= 4 ? frames : null;
    if (!this.ghostPlayback) this.ghostCar.root.visible = false;
  }

  public setBestSplits(splits: number[] | null): void {
    this.bestSplitsMs = splits ? [...splits] : [];
  }

  public getLastGhostRecording(): GhostFrame[] {
    return this.lastGhostRecording;
  }

  public setPausedForAd(paused: boolean): void {
    this.pausedForAd = paused;
    if (paused) {
      this.audio.update({
        rpmRatio: 0.1,
        throttle: 0,
        gear: 1,
        driftIntensity: 0,
        offTrackIntensity: 0,
        speedRatio: 0,
        active: false,
        dt: 0.016,
      });
    }
  }

  public shiftUp(): void {
    if (this.transmissionMode !== 'manual') return;
    if (this.manualGear < 5) {
      this.manualGear++;
      if (this.phase === 'racing') this.audio.playUpshiftBark();
      this.emitHud();
    }
  }

  public shiftDown(): void {
    if (this.transmissionMode !== 'manual') return;
    if (this.manualGear > 1) {
      this.manualGear--;
      if (this.phase === 'racing') this.audio.playOverrunCrackle();
      this.emitHud();
    }
  }

  private computeAutoGear(speedKmh: number): number {
    if (speedKmh < 1.5) return 1;
    for (let g = 1; g <= 5; g++) {
      if (speedKmh <= GEAR_THRESHOLDS_KMH[g] || g === 5) return g;
    }
    return 5;
  }

  public startRace(): void {
    this.audio.unlock();
    this.resetCarToStart();
    this.phase = 'countdown';
    this.countdownTimer = 2.6;
    this.lastCountdownBeep = 4;
    cgGameplayStart();
    this.emitHud();
  }

  public restartRace(): void {
    this.startRace();
  }

  public returnToTitle(): void {
    cgGameplayStop();
    this.resetCarToStart();
    this.phase = 'title';
    this.emitHud();
  }

  private resetCarToStart(): void {
    const isUphill = this.direction === 'uphill';
    const startIdx = isUphill ? this.track.sampleCount - 14 : 10;
    const startSample = this.track.samples[startIdx];
    this.carX = startSample.position.x;
    this.carY = startSample.position.y;
    this.carZ = startSample.position.z;
    this.yaw = isUphill
      ? Math.atan2(startSample.tangent.x, startSample.tangent.z)
      : Math.atan2(-startSample.tangent.x, -startSample.tangent.z);
    this.vx = 0;
    this.vz = 0;
    this.yawRate = 0;
    this.steerAngle = 0;
    this.currentSlipRad = 0;
    this.bodyRoll = 0;
    this.bodyPitch = 0;
    this.manualGear = 1;
    this.trackHintIdx = startIdx;

    this.elapsedMs = 0;
    this.driftScore = 0;
    this.liveDriftPoints = 0;
    this.liveDriftAngleDeg = 0;
    this.combo = 1;
    this.maxCombo = 1;
    this.driftChainTimer = 0;
    this.lastDriftSign = 0;
    this.isDrifting = false;
    this.isDitchHooking = false;
    this.isInDriftZone = false;
    this.driftZoneName = null;
    this.zoneBonusCount = 0;
    this.lastZoneId = null;
    this.currentSplitsMs = [];
    this.nextCheckpointIdx = 0;
    this.splitFlashText = null;
    this.splitDeltaMs = null;
    this.splitFlashTimer = 0;
    this.ghostRecording = [];
    this.ghostRecordTimer = 0;
    this.ghostCar.root.visible = false;
    this.cleanRun = true;
    this.topSpeedKmh = 0;
    this.guardrailFlash = 0;
    this.hadPrevSkid = false;
    this.camShake = 0;
    this.backfireTimer = 0;

    for (const m of this.skidMeshes) m.visible = false;
    for (const p of this.smokePool) {
      p.active = false;
      p.sprite.visible = false;
    }

    this.track.queryClosest(this.carX, this.carZ, this.trackHintIdx, this.queryRes);
    this.visualY = this.carY;
    this.visualNormal.copy(this.queryRes.normal);
    this.syncCarTransform(0.016);
    this.snapCameraBehindCar();
  }

  private snapCameraBehindCar(): void {
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.camPos.set(
      this.carX - _fwd.x * 7.6,
      this.carY + 3.05,
      this.carZ - _fwd.z * 7.6,
    );
    this.camLookTarget.set(
      this.carX + _fwd.x * 6.5,
      this.carY + 1.15,
      this.carZ + _fwd.z * 6.5,
    );
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLookTarget);
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost?.();
  };

  private handleResize = () => {
    if (this.disposed) return;
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    const pr = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.renderer.setPixelRatio(pr);
    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      // Allow typing inside nickname input when not racing
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
        e.preventDefault();
      }
    }
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    this.keys.add(code);

    if (code === 'KeyC' && !e.repeat) {
      this.cycleCamera();
    } else if (code === 'KeyR' && !e.repeat && (this.phase === 'racing' || this.phase === 'countdown' || this.phase === 'finished')) {
      this.restartRace();
    } else if (code === 'KeyM' && !e.repeat) {
      this.toggleAudio();
    } else if (!e.repeat && (code === 'KeyE' || code === 'ShiftLeft' || code === 'ShiftRight')) {
      this.shiftUp();
    } else if (!e.repeat && (code === 'KeyQ' || code === 'ControlLeft' || code === 'KeyF')) {
      this.shiftDown();
    }
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  private startLoop(): void {
    const afterDraw = (cb: () => void) => {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (this.disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(cb, 80);
        }
      };
      this.frameId = window.setTimeout(poll, 5);
    };

    const tick = () => {
      if (this.disposed) return;
      const now = performance.now();
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));

      this.update(dt);
      if (this.composer) {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }

      if (this.isSoftwareGl) {
        afterDraw(tick);
      } else {
        this.frameId = requestAnimationFrame(tick);
      }
    };

    if (this.isSoftwareGl) {
      this.frameId = window.setTimeout(tick, 16);
    } else {
      this.frameId = requestAnimationFrame(tick);
    }
  }

  private getInputs() {
    const throttle =
      this.keys.has('KeyW') || this.keys.has('ArrowUp') || this.touch.throttle ? 1 : 0;
    const brake =
      this.keys.has('KeyS') || this.keys.has('ArrowDown') || this.touch.brake ? 1 : 0;
    const left =
      this.keys.has('KeyA') || this.keys.has('ArrowLeft') || this.touch.left ? 1 : 0;
    const right =
      this.keys.has('KeyD') || this.keys.has('ArrowRight') || this.touch.right ? 1 : 0;
    const handbrake = this.keys.has('Space') || this.touch.handbrake ? 1 : 0;
    const digitalSteer = left - right; // +1 left, -1 right
    const steer =
      digitalSteer !== 0
        ? digitalSteer
        : this.tiltSteer !== null
          ? this.tiltSteer
          : 0;
    return {
      throttle,
      brake,
      steer,
      handbrake,
    };
  }

  private update(dt: number): void {
    if (this.pausedForAd) return;
    const inp = this.getInputs();

    if (this.phase === 'countdown') {
      this.countdownTimer -= dt;
      const whole = Math.ceil(this.countdownTimer);
      if (whole < this.lastCountdownBeep && whole >= 1 && whole <= 3) {
        this.lastCountdownBeep = whole;
        this.audio.playCountdownBeep(false);
      }
      if (this.countdownTimer <= 0) {
        this.phase = 'racing';
        this.countdownTimer = 0;
        this.audio.playCountdownBeep(true);
      }
      this.audio.update({
        rpmRatio: 0.25 + inp.throttle * 0.62,
        throttle: inp.throttle,
        gear: 1,
        driftIntensity: 0,
        offTrackIntensity: 0,
        speedRatio: 0,
        active: true,
        dt,
      });
    } else if (this.phase === 'racing') {
      this.elapsedMs += dt * 1000;
      // Smooth 2-substep integration every frame (eliminates fixed-accumulator 0-step/2-step stutter!)
      const subDt = dt * 0.5;
      this.stepPhysics(subDt, inp);
      if (this.phase === 'racing') {
        this.stepPhysics(subDt, inp);
      }
      // Record ghost pose sample every 0.12s
      this.ghostRecordTimer += dt;
      if (this.ghostRecordTimer >= 0.12 && this.ghostRecording.length < 1800) {
        this.ghostRecordTimer = 0;
        this.ghostRecording.push({
          t: this.elapsedMs,
          x: this.carX,
          y: this.visualY,
          z: this.carZ,
          yaw: this.yaw,
          roll: this.bodyRoll,
          pitch: this.bodyPitch,
          steer: this.steerAngle,
        });
      }
      this.updateGhostPlayback();
    } else if (this.phase === 'finished') {
      // Smoothly coast car to a halt after crossing the finish gantry
      this.vx *= Math.exp(-2.8 * dt);
      this.vz *= Math.exp(-2.8 * dt);
      this.carX += this.vx * dt;
      this.carZ += this.vz * dt;
      this.track.queryClosest(this.carX, this.carZ, this.trackHintIdx, this.queryRes);
      this.trackHintIdx = this.queryRes.index;
      this.carY = this.queryRes.position.y;
      this.audio.update({
        rpmRatio: 0.14,
        throttle: 0,
        gear: 1,
        driftIntensity: 0,
        offTrackIntensity: 0,
        speedRatio: 0,
        active: false,
        dt,
      });
    } else {
      // Title idle scene
      this.audio.update({
        rpmRatio: 0.12,
        throttle: 0,
        gear: 0,
        driftIntensity: 0,
        offTrackIntensity: 0,
        speedRatio: 0,
        active: false,
        dt,
      });
    }

    // Update FX timers
    if (this.guardrailFlash > 0) this.guardrailFlash = Math.max(0, this.guardrailFlash - dt * 3.2);
    if (this.guardrailSoundCooldown > 0) this.guardrailSoundCooldown = Math.max(0, this.guardrailSoundCooldown - dt);
    if (this.camShake > 0) this.camShake = Math.max(0, this.camShake - dt * 3.5);
    if (this.splitFlashTimer > 0) {
      this.splitFlashTimer = Math.max(0, this.splitFlashTimer - dt * 0.42);
    }
    if (this.backfireTimer > 0) {
      this.backfireTimer -= dt;
      const show = this.backfireTimer > 0;
      this.car.exhaustFlames.forEach((f) => {
        f.visible = show;
        if (show) f.scale.setScalar(0.8 + Math.random() * 0.55);
      });
    }

    this.syncCarTransform(dt);
    this.updateSmoke(dt);
    this.updateCamera(dt, inp);
    this.reflectionState.carPos.set(this.carX, this.visualY, this.carZ);
    this.reflectionState.carFwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    this.reflectionState.brakeIntensity = this.car.brakeLightMat.emissiveIntensity;
    this.env.updateRain(this.car.root.position, dt, this.reflectionState);

    // Move low golden-hour sunset shadow frustum with the car
    this.keyLight.position.set(this.carX - 68, this.carY + 24, this.carZ - 74);
    this.keyLight.target.position.set(this.carX, this.carY, this.carZ);

    // Throttle React HUD updates (~20 Hz) so WebGL stays silky-smooth
    this.hudTimer += dt;
    if (this.hudTimer >= 0.05) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private stepPhysics(
    dt: number,
    inp: { throttle: number; brake: number; steer: number; handbrake: number },
  ): void {
    // Current velocity magnitude & pre-step heading projection
    const preSpeedMs = Math.hypot(this.vx, this.vz);
    const preSpeedKmh = preSpeedMs * 3.6;
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    const preForward = this.vx * _fwd.x + this.vz * _fwd.z;
    const preLateral = this.vx * _right.x + this.vz * _right.z;
    const preSlip = preSpeedMs > 2.2 ? Math.atan2(preLateral, Math.max(2.0, Math.abs(preForward))) : 0;

    // Track query for slope, surface, ditch-hook & barrier
    this.track.queryClosest(this.carX, this.carZ, this.trackHintIdx, this.queryRes);
    this.trackHintIdx = this.queryRes.index;

    const absLat = Math.abs(this.queryRes.signedLateral);
    const onAsphalt = absLat <= ROAD_HALF_WIDTH;
    const inDitchZone = absLat > ROAD_HALF_WIDTH - 0.1 && absLat <= BARRIER_HALF_WIDTH - 0.2;

    // Signature Trollvei 84 "Ditch Hook" mechanic: clipping inside corner shoulder gives extra bite!
    const latSign = Math.sign(this.queryRes.signedLateral);
    const turnSign = Math.sign(this.queryRes.curvature); // + right, - left
    this.isDitchHooking =
      inDitchZone && preSpeedKmh > 34 && latSign === turnSign && Math.abs(this.queryRes.curvature) > 0.008;

    // Visual front wheel steering angle (counter-steers visibly with slide feel)
    const maxSteer = 0.72;
    const targetSteer = inp.steer * maxSteer;
    this.steerAngle = THREE.MathUtils.damp(this.steerAngle, targetSteer, 10, dt);

    // 1. Update heading (yaw) FIRST while world momentum (vx, vz) glides on its true inertia path!
    const preSlipFull = preSpeedMs > 1.5 ? Math.atan2(preLateral, preForward) : 0;
    const absSlip = Math.abs(preSlip);
    const slipSign = Math.sign(preSlip);
    const isCounterSteering = absSlip > 0.22 && inp.steer !== 0 && Math.sign(inp.steer) !== slipSign;

    // Fix steering inversion during 360° spins: only invert when genuinely reversing straight backward!
    const isTrueReverse = preForward < -1.2 && Math.abs(preLateral) < 2.2 && this.assistMode !== 'off';
    const reverseSign = isTrueReverse ? -1 : 1;

    // In 0% assist (full manual control) allow donut spinning even from low speed!
    const speedFactor =
      this.assistMode === 'off' && inp.throttle > 0 && Math.abs(inp.steer) > 0.1
        ? THREE.MathUtils.clamp(preSpeedMs / 3.0, 0.35, 1)
        : THREE.MathUtils.clamp(preSpeedMs / 6.5, 0, 1);

    let turnAuthority = 3.1;
    if (this.assistMode === 'half') {
      turnAuthority = inp.handbrake > 0 ? 5.15 : isCounterSteering ? 2.95 : inp.throttle > 0 && absSlip > 0.12 ? 3.5 : 3.65;
    } else if (this.assistMode === 'off') {
      turnAuthority = inp.handbrake > 0 ? 6.1 : isCounterSteering ? 4.25 : 4.4;
    } else {
      if (inp.handbrake > 0) turnAuthority = 4.45;
      else if (isCounterSteering) turnAuthority = 2.25;
      else if (inp.throttle > 0 && absSlip > 0.12) turnAuthority = 2.85;
    }
    if (this.isDitchHooking) turnAuthority *= 1.1;
    turnAuthority *= this.carTuning.turnMult;

    const targetYawRate = inp.steer * turnAuthority * speedFactor * reverseSign / (1 + Math.max(0, preSpeedKmh - 80) / 220);

    // Assist mode stabilization: Full = 70° guard | 50% = 117° loose guard | Off = ZERO guard (full 360° spins!)
    let stabilize = 0;
    if (this.assistMode === 'full') {
      const maxDriftRad = 1.22; // ~70°
      const excessSlip = absSlip > maxDriftRad ? preSlip - slipSign * maxDriftRad : 0;
      stabilize = -excessSlip * 3.8;
      if (inp.steer === 0 && inp.handbrake === 0 && absSlip > 0.05) {
        stabilize += -preSlip * 0.65;
      }
    } else if (this.assistMode === 'half') {
      const absFull = Math.abs(preSlipFull);
      const maxDriftRad = 2.05; // ~117° — huge reverse-entry angles allowed!
      if (absFull > maxDriftRad) {
        stabilize = -(preSlipFull - Math.sign(preSlipFull) * maxDriftRad) * 1.8;
      }
      if (inp.steer === 0 && inp.handbrake === 0 && absSlip > 0.08) {
        stabilize += -preSlip * 0.22;
      }
    }
    // In assistMode === 'off', stabilize stays strictly 0 for 100% raw manual control!

    const yawDamp =
      this.assistMode === 'off' ? 11.0 : this.assistMode === 'half' ? 9.4 : inp.handbrake > 0 ? 8.5 : 8.2;
    this.yawRate = THREE.MathUtils.damp(this.yawRate, targetYawRate + stabilize, yawDamp * 0.85, dt);
    this.yaw += this.yawRate * dt;

    // 2. Compute NEW car basis vectors and project EXISTING world momentum onto them
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));

    let forwardSpeed = this.vx * _fwd.x + this.vz * _fwd.z;
    let lateralSpeed = this.vx * _right.x + this.vz * _right.z;

    // 3. Strong Twin-Turbo V8 powerband with optional Manual Gear Torque & Rev Limiter!
    const maxSpeedMs = this.carTuning.maxSpeedMs;
    const activeGear =
      this.transmissionMode === 'manual' ? this.manualGear : this.computeAutoGear(preSpeedKmh);
    const gearMaxMs = GEAR_THRESHOLDS_KMH[activeGear] / 3.6;
    const torqueMult = (this.transmissionMode === 'manual' ? GEAR_TORQUE_MULT[activeGear] : 1.0) * this.carTuning.powerMult;

    if (inp.throttle > 0) {
      const speedNorm = THREE.MathUtils.clamp(forwardSpeed / maxSpeedMs, 0, 1);
      const powerCurve = THREE.MathUtils.clamp(1.12 - speedNorm * 0.44, 0.64, 1.12);
      const driftThrustScale = absSlip > 0.25 ? 0.92 : absSlip > 0.12 ? 0.97 : 1.0;
      // In manual mode enforce soft rev limiter at top of chosen gear (except slight overshoot)
      const hitLimiter = this.transmissionMode === 'manual' && forwardSpeed >= gearMaxMs;
      if (!hitLimiter) {
        const accel =
          (onAsphalt ? 15.5 : this.isDitchHooking ? 14.4 : 10.4) * powerCurve * driftThrustScale * torqueMult;
        forwardSpeed += accel * inp.throttle * dt;
      }
    }

    if (inp.brake > 0) {
      if (forwardSpeed > 1.8) {
        forwardSpeed -= 21.0 * inp.brake * dt;
      } else {
        forwardSpeed = Math.max(-18, forwardSpeed - 12.5 * inp.brake * dt);
      }
    }

    if (inp.handbrake > 0 && forwardSpeed > 2) {
      forwardSpeed -= (this.assistMode === 'off' ? 4.2 : 6.8) * dt;
    }

    // Gentle slope gravity assist (downhill runs feel authentically alive!)
    const roadSlopeDot =
      this.queryRes.tangent.y * (this.queryRes.tangent.x * _fwd.x + this.queryRes.tangent.z * _fwd.z);
    forwardSpeed += -roadSlopeDot * 7.8 * dt;

    // Realistic aero drag
    const drag = onAsphalt ? 0.0014 : 0.0065;
    const baseDrag = onAsphalt ? 0.04 : 0.12;
    forwardSpeed *= Math.exp(-(baseDrag + drag * Math.abs(forwardSpeed)) * dt);
    if (forwardSpeed > maxSpeedMs) forwardSpeed = THREE.MathUtils.damp(forwardSpeed, maxSpeedMs, 4, dt);
    if (inp.throttle === 0 && inp.brake === 0 && Math.abs(forwardSpeed) < 0.35) {
      forwardSpeed = 0;
    }

    // 4. Wet-tarmac lateral grip tuned by assist mode + selected car tuning
    const gripScale = (this.assistMode === 'off' ? 0.7 : this.assistMode === 'half' ? 0.85 : 1.0) * this.carTuning.gripMult;
    let lateralGrip = (onAsphalt ? 4.2 : this.isDitchHooking ? 4.6 : 2.4) * gripScale;
    if (inp.handbrake > 0) {
      lateralGrip = this.assistMode === 'off' ? 0.2 : 0.36;
    } else if (absSlip > 0.12) {
      lateralGrip = (inp.throttle > 0 ? 0.7 : 1.4) * gripScale;
    } else if (Math.abs(inp.steer) > 0.2 && preSpeedKmh > 28) {
      lateralGrip = (inp.throttle > 0 ? 1.6 : 2.4) * gripScale;
    }

    lateralSpeed *= Math.exp(-lateralGrip * dt);

    // Extra responsive whip kick when entering drift / initiating full spin
    if (inp.handbrake > 0 && Math.abs(inp.steer) > 0.1 && preSpeedKmh > 14) {
      lateralSpeed += inp.steer * (this.assistMode === 'off' ? 12 : 9) * dt;
    } else if (absSlip > 0.15 && inp.throttle > 0 && inp.steer !== 0 && !isCounterSteering && preSpeedKmh > 20) {
      lateralSpeed += inp.steer * (this.assistMode === 'off' ? 5.5 : this.assistMode === 'half' ? 4.5 : 3.6) * dt;
    }

    lateralSpeed = THREE.MathUtils.clamp(lateralSpeed, -42.0, 42.0);

    // 5. Recombine local velocity back into world velocity
    this.vx = _fwd.x * forwardSpeed + _right.x * lateralSpeed;
    this.vz = _fwd.z * forwardSpeed + _right.z * lateralSpeed;

    // Integrate position
    this.carX += this.vx * dt;
    this.carZ += this.vz * dt;

    // Re-query track for exact oriented 4-corner guardrail collision (ZERO clipping at any drift angle!)
    this.track.queryClosest(this.carX, this.carZ, this.trackHintIdx, this.queryRes);
    this.trackHintIdx = this.queryRes.index;

    const rRoadLen = Math.hypot(this.queryRes.right.x, this.queryRes.right.z) || 1;
    const rrX = this.queryRes.right.x / rRoadLen;
    const rrZ = this.queryRes.right.z / rRoadLen;

    // Analytical exact half-extent of the rotated car chassis (halfW=1.04m, halfL=2.24m) along road width
    const carRightDot = Math.abs(_right.x * rrX + _right.z * rrZ);
    const carFwdDot = Math.abs(_fwd.x * rrX + _fwd.z * rrZ);
    const projHalfExtent = carRightDot * 1.04 + carFwdDot * 2.24;
    const maxCenterLat = Math.max(0.4, BARRIER_HALF_WIDTH - 0.12 - projHalfExtent);

    if (Math.abs(this.queryRes.signedLateral) > maxCenterLat) {
      const side = Math.sign(this.queryRes.signedLateral);
      const excess = Math.abs(this.queryRes.signedLateral) - maxCenterLat;
      this.carX -= rrX * side * excess;
      this.carZ -= rrZ * side * excess;

      // Gently nudge nose/tail back parallel to rail if bumper kissed at sharp angle (dt-scaled for zero jitter)
      const fwdDotSigned = _fwd.x * rrX + _fwd.z * rrZ;
      let yawNudged = false;
      if (fwdDotSigned * side > 0.15) {
        // Front nose pointing into rail -> steer away smoothly
        this.yaw += side * 2.1 * dt;
        this.yawRate *= Math.exp(-9.0 * dt);
        yawNudged = true;
      } else if (fwdDotSigned * side < -0.15) {
        // Rear tail kissing rail -> soft wall-tap deflection
        this.yaw -= side * 1.4 * dt;
        this.yawRate *= Math.exp(-6.5 * dt);
        yawNudged = true;
      }
      if (yawNudged) {
        _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
        _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
        const adjHalfExtent =
          Math.abs(_right.x * rrX + _right.z * rrZ) * 1.04 + Math.abs(_fwd.x * rrX + _fwd.z * rrZ) * 2.24;
        const adjMaxCenter = Math.max(0.4, BARRIER_HALF_WIDTH - 0.12 - adjHalfExtent);
        const adjExcess = maxCenterLat - adjMaxCenter;
        if (adjExcess > 0) {
          this.carX -= rrX * side * adjExcess;
          this.carZ -= rrZ * side * adjExcess;
        }
      }

      // Project velocity onto barrier tangent and softly bounce inward
      const outVel = this.vx * rrX + this.vz * rrZ;
      if (outVel * side > 0) {
        const impact = Math.abs(outVel);
        this.vx -= rrX * outVel * 1.28;
        this.vz -= rrZ * outVel * 1.28;
        // Mild speed scrub so light wall-taps stay fun & keep momentum
        this.vx *= 0.9;
        this.vz *= 0.9;

        if (impact > 1.8) {
          this.guardrailFlash = Math.min(1, impact / 12);
          this.camShake = Math.min(0.6, impact / 15);
          this.cleanRun = false;
          if (this.guardrailSoundCooldown <= 0) {
            this.audio.playGuardrailHit(impact / 14);
            this.guardrailSoundCooldown = 0.24;
          }
          // Reset active drift point counting & multiplier on guardrail crash
          this.liveDriftPoints = 0;
          this.combo = 1;
          this.lastDriftSign = 0;
          this.driftChainTimer = 0;
          this.isDrifting = false;
          this.liveDriftAngleDeg = 0;
          this.hadPrevSkid = false;
          const railX = this.queryRes.position.x + rrX * side * (BARRIER_HALF_WIDTH - 0.16);
          const railZ = this.queryRes.position.z + rrZ * side * (BARRIER_HALF_WIDTH - 0.16);
          this.spawnSparks(railX, this.carY + 0.55, railZ, 7);
        }
      }
    }

    this.carY = this.queryRes.position.y;

    // Suspension roll/pitch dynamics for tactile rally weight transfer (+X squats nose UP under throttle)
    const targetRoll = THREE.MathUtils.clamp(-lateralSpeed * 0.004 - this.yawRate * 0.008, -0.045, 0.045);
    const targetPitch = THREE.MathUtils.clamp(inp.throttle * 0.01 - inp.brake * 0.016, -0.022, 0.022);
    this.bodyRoll = THREE.MathUtils.damp(this.bodyRoll, targetRoll, 9, dt);
    this.bodyPitch = THREE.MathUtils.damp(this.bodyPitch, targetPitch, 9, dt);
    this.wheelSpin += (forwardSpeed / 0.35) * dt;

    // Brake & tail light feedback
    this.car.brakeLightMat.emissiveIntensity = inp.brake > 0 || inp.handbrake > 0 ? 4.2 : 0.45;
    this.car.tailLightMat.emissiveIntensity = inp.brake > 0 ? 2.8 : 1.15;

    // Compute live drift angle & score
    const newSpeedMs = Math.hypot(this.vx, this.vz);
    const newSpeedKmh = newSpeedMs * 3.6;
    if (newSpeedKmh > this.topSpeedKmh) this.topSpeedKmh = newSpeedKmh;

    const slipRad = newSpeedMs > 2.4 ? Math.atan2(lateralSpeed, Math.max(2.0, Math.abs(forwardSpeed))) : 0;
    this.currentSlipRad = THREE.MathUtils.damp(this.currentSlipRad, slipRad, 10, dt);
    const slipFullDeg = newSpeedMs > 2.4 ? Math.abs(THREE.MathUtils.radToDeg(Math.atan2(lateralSpeed, forwardSpeed))) : 0;
    const slipDeg = Math.abs(THREE.MathUtils.radToDeg(slipRad));
    const driftingNow = newSpeedKmh > 22 && (slipDeg > 7.5 || (inp.handbrake > 0 && slipDeg > 4.5));
    const hardBraking = inp.brake > 0 && forwardSpeed > 11;
    const launchWheelspin = inp.throttle > 0 && activeGear <= 2 && preSpeedKmh < 38 && Math.abs(inp.steer) > 0.1;

    if (driftingNow) {
      this.isDrifting = true;
      this.liveDriftAngleDeg =
        this.assistMode === 'full'
          ? Math.min(85, Math.round(slipDeg))
          : Math.min(180, Math.round(slipFullDeg));
      this.driftChainTimer = 2.6;

      const curSign = Math.sign(slipRad);
      // Scandinavian flick / transition bonus increases multiplier (max ×5)
      if (this.lastDriftSign !== 0 && curSign !== 0 && curSign !== this.lastDriftSign && this.liveDriftPoints > 25) {
        this.combo = Math.min(5, this.combo + 1);
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      } else if (this.liveDriftPoints > 180 * this.combo && this.combo < 5) {
        this.combo = Math.min(5, this.combo + 1);
        if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      }
      if (curSign !== 0) this.lastDriftSign = curSign;

      const ditchBonus = this.isDitchHooking ? 1.25 : 1.0;
      const zoneBonus = this.isInDriftZone ? 1.5 : 1.0;
      const pts = slipDeg * (newSpeedKmh * 0.045) * ditchBonus * zoneBonus * this.carTuning.driftMult * dt * 1.1;
      this.liveDriftPoints += pts;
      if (this.isInDriftZone && this.driftZoneName && this.lastZoneId !== this.driftZoneName && this.liveDriftPoints > 35) {
        this.lastZoneId = this.driftZoneName;
        this.zoneBonusCount++;
      }

      // Drop AWD 4-wheel skid marks & rich billowing smoke plumes
      this.emitSkidMarks(true, true);
      this.smokeEmitTimer += dt;
      const emitInterval = this.isSoftwareGl ? 0.048 : 0.024;
      if (this.smokeEmitTimer >= emitInterval) {
        this.smokeEmitTimer = 0;
        const intensity = THREE.MathUtils.clamp(slipDeg / 38, 0.45, 1.25);
        this.emitDriftSmoke(inDitchZone, intensity, true);
      }
    } else {
      this.isDrifting = false;
      this.liveDriftAngleDeg = 0;

      if (hardBraking || inp.handbrake > 0) {
        this.emitSkidMarks(hardBraking, true);
        this.smokeEmitTimer += dt;
        if (this.smokeEmitTimer >= 0.045) {
          this.smokeEmitTimer = 0;
          this.emitDriftSmoke(inDitchZone, 0.55, hardBraking);
        }
      } else if (launchWheelspin) {
        this.emitSkidMarks(true, true);
        this.smokeEmitTimer += dt;
        if (this.smokeEmitTimer >= 0.04) {
          this.smokeEmitTimer = 0;
          this.emitDriftSmoke(inDitchZone, 0.6, true);
        }
      } else {
        this.hadPrevSkid = false;
      }

      if (this.driftChainTimer > 0) {
        this.driftChainTimer -= dt;
        if (this.driftChainTimer <= 0 && this.liveDriftPoints > 0) {
          this.driftScore += Math.round(this.liveDriftPoints * this.combo);
          this.liveDriftPoints = 0;
          this.combo = 1;
          this.lastDriftSign = 0;
        }
      }
    }

    // Virtual 5-speed transmission with wheelspin RPM hold while drifting on throttle
    const { gear, rpmRatio } = this.computeGearAndRpm(newSpeedKmh, inp.throttle, driftingNow ? slipDeg : 0);
    if (inp.throttle === 0 && rpmRatio > 0.65 && Math.random() < dt * 2.2) {
      this.backfireTimer = 0.09;
      this.audio.playExhaustPop();
    }

    this.audio.update({
      rpmRatio,
      throttle: inp.throttle,
      gear,
      driftIntensity: driftingNow ? THREE.MathUtils.clamp(slipDeg / 45, 0.25, 1) : 0,
      offTrackIntensity: !onAsphalt ? 1 : 0,
      speedRatio: THREE.MathUtils.clamp(newSpeedKmh / 275, 0, 1),
      active: true,
      dt,
    });

    // Active Hairpin Drift Zone check
    const rawT = this.queryRes.t;
    const activeZone = DRIFT_ZONES.find((z) => rawT >= z.startT && rawT <= z.endT) ?? null;
    this.isInDriftZone = Boolean(activeZone);
    this.driftZoneName = activeZone ? activeZone.name : null;

    // Normalized race progress (0..1) depending on downhill vs uphill
    const raceProgress = this.direction === 'uphill' ? 1 - rawT : rawT;

    // Split checkpoint crossing check
    if (this.nextCheckpointIdx < CHECKPOINT_FRACTIONS.length) {
      const targetFrac = CHECKPOINT_FRACTIONS[this.nextCheckpointIdx];
      if (raceProgress >= targetFrac) {
        const splitTime = Math.round(this.elapsedMs);
        this.currentSplitsMs.push(splitTime);
        const pbSplit = this.bestSplitsMs[this.nextCheckpointIdx];
        if (typeof pbSplit === 'number' && pbSplit > 0) {
          this.splitDeltaMs = splitTime - pbSplit;
          const sign = this.splitDeltaMs <= 0 ? '-' : '+';
          this.splitFlashText = `CP${this.nextCheckpointIdx + 1}  ${sign}${(Math.abs(this.splitDeltaMs) / 1000).toFixed(2)}s`;
        } else {
          this.splitDeltaMs = null;
          this.splitFlashText = `CHECKPOINT ${this.nextCheckpointIdx + 1}`;
        }
        this.splitFlashTimer = 1.0;
        this.audio.playCountdownBeep(false);
        this.nextCheckpointIdx++;
      }
    }

    // Check Finish Line!
    const crossedFinish =
      this.direction === 'uphill'
        ? this.queryRes.s <= 24
        : this.queryRes.s >= this.track.totalLength - 24;

    if (crossedFinish) {
      // Bank any remaining live drift points!
      if (this.liveDriftPoints > 0) {
        this.driftScore += Math.round(this.liveDriftPoints * this.combo);
        this.liveDriftPoints = 0;
      }
      if (this.cleanRun) {
        this.driftScore += 300; // Clean stage bonus
      }
      this.phase = 'finished';
      this.audio.playCountdownBeep(true);
      cgGameplayStop();

      // Append final ghost pose
      this.ghostRecording.push({
        t: this.elapsedMs,
        x: this.carX,
        y: this.visualY,
        z: this.carZ,
        yaw: this.yaw,
        roll: this.bodyRoll,
        pitch: this.bodyPitch,
        steer: this.steerAngle,
      });
      this.lastGhostRecording = this.ghostRecording;
      this.ghostCar.root.visible = false;

      const totalTimeSec = this.elapsedMs / 1000;
      const grade: RunResult['grade'] =
        this.driftScore >= 3800 || (totalTimeSec < 40 && this.driftScore >= 2000)
          ? 'S'
          : this.driftScore >= 2200 || totalTimeSec < 48
            ? 'A'
            : this.driftScore >= 1000 || totalTimeSec < 58
              ? 'B'
              : 'C';

      if (grade === 'S' || grade === 'A') {
        cgHappyTime();
      }

      this.callbacks.onFinish({
        timeMs: Math.max(15000, Math.round(this.elapsedMs)),
        driftScore: Math.round(this.driftScore),
        maxCombo: this.maxCombo,
        cleanRun: this.cleanRun,
        topSpeedKmh: Math.round(this.topSpeedKmh),
        grade,
        direction: this.direction,
        weatherMode: this.weatherMode,
        splitsMs: [...this.currentSplitsMs],
        zoneBonusCount: this.zoneBonusCount,
      });
      this.emitHud();
    }
  }

  private updateGhostPlayback(): void {
    const frames = this.ghostPlayback;
    if (!this.ghostEnabled || !frames || frames.length < 2 || this.phase !== 'racing') {
      this.ghostCar.root.visible = false;
      return;
    }
    const t = this.elapsedMs;
    if (t >= frames[frames.length - 1].t) {
      this.ghostCar.root.visible = false;
      return;
    }
    let idx = 0;
    while (idx < frames.length - 2 && frames[idx + 1].t < t) {
      idx++;
    }
    const a = frames[idx];
    const b = frames[idx + 1];
    const span = Math.max(1, b.t - a.t);
    const alpha = THREE.MathUtils.clamp((t - a.t) / span, 0, 1);

    const gx = THREE.MathUtils.lerp(a.x, b.x, alpha);
    const gy = THREE.MathUtils.lerp(a.y, b.y, alpha);
    const gz = THREE.MathUtils.lerp(a.z, b.z, alpha);

    let dYaw = b.yaw - a.yaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    const gYaw = a.yaw + dYaw * alpha;

    this.ghostCar.root.visible = true;
    this.ghostCar.root.position.set(gx, gy, gz);
    this.ghostCar.root.rotation.set(0, gYaw, 0);
    this.ghostCar.body.rotation.set(
      THREE.MathUtils.lerp(a.pitch, b.pitch, alpha),
      0,
      THREE.MathUtils.lerp(a.roll, b.roll, alpha),
    );
  }

  private computeGearAndRpm(
    speedKmh: number,
    throttle: number,
    driftSlipDeg = 0,
  ): { gear: number; rpmRatio: number } {
    if (speedKmh < 1.5) return { gear: this.transmissionMode === 'manual' ? this.manualGear : 1, rpmRatio: 0.16 + throttle * 0.45 };

    if (this.transmissionMode === 'manual') {
      const g = this.manualGear;
      const low = GEAR_THRESHOLDS_KMH[g - 1];
      const high = GEAR_THRESHOLDS_KMH[g];
      let ratio = THREE.MathUtils.clamp((speedKmh - low * 0.52) / Math.max(1, high - low * 0.52), 0.22, 0.99);
      if (throttle > 0 && driftSlipDeg > 7) {
        const driftFactor = THREE.MathUtils.clamp((driftSlipDeg - 6) / 42, 0, 1);
        ratio = Math.max(ratio, (0.76 + driftFactor * 0.22) * throttle);
      }
      return { gear: g, rpmRatio: Math.min(1, ratio) };
    }

    for (let g = 1; g <= 5; g++) {
      const low = GEAR_THRESHOLDS_KMH[g - 1];
      const high = GEAR_THRESHOLDS_KMH[g];
      if (speedKmh <= high || g === 5) {
        let ratio = THREE.MathUtils.clamp((speedKmh - low * 0.62) / Math.max(1, high - low * 0.62), 0.24, 0.98);
        // Simulate rear wheelspin keeping the turbo engine right on boost/powerband while drifting
        if (throttle > 0 && driftSlipDeg > 7) {
          const driftFactor = THREE.MathUtils.clamp((driftSlipDeg - 6) / 42, 0, 1);
          const minBoostRpm = 0.72 + driftFactor * 0.22;
          ratio = Math.max(ratio, minBoostRpm * throttle);
        }
        return { gear: g, rpmRatio: Math.min(1, ratio) };
      }
    }
    return { gear: 5, rpmRatio: 0.95 };
  }

  private emitSkidMarks(includeFront: boolean, includeRear: boolean): void {
    for (let i = 0; i < 4; i++) {
      const isFront = i < 2;
      _tmpV1.copy(_wheelOffs[i]).applyQuaternion(this.car.root.quaternion).add(this.car.root.position);
      if (this.hadPrevSkid && ((isFront && includeFront) || (!isFront && includeRear))) {
        this.placeSkidSegment(this.prevWheelPos[i], _tmpV1, isFront);
      }
      this.prevWheelPos[i].copy(_tmpV1);
    }
    this.hadPrevSkid = true;
  }

  private placeSkidSegment(a: THREE.Vector3, b: THREE.Vector3, isFront: boolean): void {
    const dist = a.distanceTo(b);
    if (dist < 0.16 || dist > 4.5) return;
    const mesh = this.skidMeshes[this.skidCursor];
    this.skidCursor = (this.skidCursor + 1) % MAX_SKID_MARKS;

    mesh.material = isFront ? this.skidFrontMat : this.skidRearMat;
    mesh.position.set(
      (a.x + b.x) * 0.5 + this.visualNormal.x * 0.032,
      (a.y + b.y) * 0.5 + this.visualNormal.y * 0.032,
      (a.z + b.z) * 0.5 + this.visualNormal.z * 0.032,
    );
    _skidDir.subVectors(b, a);
    const angle = Math.atan2(_skidDir.x, _skidDir.z);
    _skidAlign.setFromUnitVectors(_up, this.visualNormal);
    _skidYaw.setFromAxisAngle(_up, angle);
    _skidQuat.copy(_skidAlign).multiply(_skidYaw);
    mesh.quaternion.copy(_skidQuat);

    // Rear RS6 tires are slightly wider than front tires for authentic widebody rubber tracks
    const widthScale = isFront ? 0.88 : 1.04;
    mesh.scale.set(widthScale, 1, dist + 0.12);
    mesh.visible = true;
  }

  private emitDriftSmoke(isGravel: boolean, intensity: number, includeFront: boolean): void {
    // Emit from rear wheels always, plus lighter plumes from front wheels (quattro 4x4 AWD!)
    const startIdx = includeFront ? 0 : 2;
    for (let i = startIdx; i < 4; i++) {
      const isFront = i < 2;
      const p = this.smokePool[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
      const wp = _tmpV1.copy(_wheelOffs[i]).applyQuaternion(this.car.root.quaternion).add(this.car.root.position);
      const sideSign = i % 2 === 0 ? -1 : 1;

      p.sprite.position.set(
        wp.x + (Math.random() - 0.5) * 0.24,
        wp.y + (isFront ? 0.18 : 0.22),
        wp.z + (Math.random() - 0.5) * 0.24,
      );
      const mat = p.sprite.material as THREE.SpriteMaterial;
      if (isGravel) {
        mat.color.setHex(Math.random() > 0.4 ? 0x9b8262 : 0x7c674d);
      } else {
        // Warm golden-hour sunlit haze mixed with crisp cool tire smoke
        mat.color.setHex(Math.random() > 0.45 ? 0xf2e6d8 : 0xd5dce6);
      }
      p.rot = Math.random() * Math.PI * 2;
      p.rotSpeed = (Math.random() - 0.5) * 1.9;
      mat.rotation = p.rot;

      // Inherit subtle car wake + kick outward past flared RS6 arches + curl gently upward
      const kickOut = isFront ? 1.05 : 1.75;
      _tmpV2.set(Math.cos(this.yaw) * sideSign * kickOut, 0.95 + Math.random() * 1.15, -Math.sin(this.yaw) * sideSign * kickOut);
      p.vel.set(
        this.vx * 0.16 + _tmpV2.x + (Math.random() - 0.5) * 1.35,
        _tmpV2.y,
        this.vz * 0.16 + _tmpV2.z + (Math.random() - 0.5) * 1.35,
      );
      p.drag = isGravel ? 2.1 : 1.45;
      p.age = 0;
      p.life = isFront ? 0.72 + Math.random() * 0.38 : 1.05 + Math.random() * 0.55;
      p.startScale = isFront ? 0.52 : 0.72;
      p.endScale = (isGravel ? 2.6 : isFront ? 2.9 : 4.2) * (0.82 + intensity * 0.32);
      p.baseOpacity = (isGravel ? 0.52 : isFront ? 0.32 : 0.46) * Math.min(1.15, 0.75 + intensity * 0.35);
      p.isSpark = false;
      p.active = true;
      p.sprite.visible = true;
      p.sprite.scale.setScalar(p.startScale);
      mat.opacity = 0;
    }
  }

  private spawnSparks(x: number, y: number, z: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const p = this.smokePool[this.smokeCursor];
      this.smokeCursor = (this.smokeCursor + 1) % MAX_SMOKE;
      p.sprite.position.set(x, y, z);
      const mat = p.sprite.material as THREE.SpriteMaterial;
      mat.color.setHex(0xffb703);
      mat.rotation = 0;
      p.vel.set((Math.random() - 0.5) * 8.5, 2.6 + Math.random() * 4.8, (Math.random() - 0.5) * 8.5);
      p.drag = 0.6;
      p.age = 0;
      p.life = 0.25 + Math.random() * 0.18;
      p.startScale = 0.42;
      p.endScale = 0.08;
      p.baseOpacity = 0.95;
      p.rot = 0;
      p.rotSpeed = 0;
      p.isSpark = true;
      p.active = true;
      p.sprite.visible = true;
    }
  }

  private updateSmoke(dt: number): void {
    for (let i = 0; i < MAX_SMOKE; i++) {
      const p = this.smokePool[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      const u = p.age / p.life;
      const mat = p.sprite.material as THREE.SpriteMaterial;
      p.sprite.position.addScaledVector(p.vel, dt);
      const damp = Math.exp(-p.drag * dt);
      p.vel.x *= damp;
      p.vel.z *= damp;

      if (p.isSpark) {
        p.vel.y -= dt * 9.2;
        const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, u);
        p.sprite.scale.setScalar(sc);
        mat.opacity = p.baseOpacity * (1 - u);
      } else {
        // Buoyant tire smoke lifts gently while expanding smoothly with slow curling spin
        p.vel.y = p.vel.y * Math.exp(-0.9 * dt) + dt * 0.35;
        p.rot += p.rotSpeed * dt;
        mat.rotation = p.rot;
        const expand = 1 - Math.pow(1 - u, 2.1); // rapid billowing near wheel, mellow drift aloft
        const sc = THREE.MathUtils.lerp(p.startScale, p.endScale, expand);
        p.sprite.scale.setScalar(sc);
        // Smooth fade-in at tire contact patch + long billowing fade-out
        const fadeIn = Math.min(1, u / 0.14);
        const fadeOut = Math.pow(1 - u, 1.55);
        mat.opacity = p.baseOpacity * fadeIn * fadeOut;
      }
    }
  }

  private syncCarTransform(dt: number): void {
    // Smooth elevation & surface normal interpolation removes micro-bumps across spline segments
    const blend = 1 - Math.exp(-18 * dt);
    this.visualY = THREE.MathUtils.lerp(this.visualY, this.carY, blend);
    this.visualNormal.lerp(this.queryRes.normal, blend).normalize();

    _carPos.set(this.carX, this.visualY, this.carZ);
    this.car.root.position.copy(_carPos);

    // Align chassis smoothly with interpolated road normal (pitching downhill & banking on curves!)
    _alignQuat.setFromUnitVectors(_up, this.visualNormal);
    _yawQuat.setFromAxisAngle(_up, this.yaw);
    this.car.root.quaternion.copy(_alignQuat).multiply(_yawQuat);

    // Body suspension roll & pitch (reused Euler, zero GC allocation!)
    _tiltEuler.set(this.bodyPitch, 0, this.bodyRoll, 'YXZ');
    _tiltQuat.setFromEuler(_tiltEuler);
    this.car.body.quaternion.copy(_tiltQuat);

    // Front wheel steering & all wheels rotation
    this.car.frontWheels[0].rotation.y = this.steerAngle;
    this.car.frontWheels[1].rotation.y = this.steerAngle;
    for (const w of this.car.wheelSpinMeshes) {
      w.rotation.x = -this.wheelSpin;
    }

    // Animate interior RS steering wheel, driver arms/hands, and helmet look angle
    this.car.updateDriver(this.steerAngle, this.currentSlipRad, this.bodyRoll);

    // Keep contact shadow flush against ground beneath body
    this.car.contactShadow.position.set(0, 0.055, 0);
  }

  private updateCamera(dt: number, _inp: { steer: number }): void {
    if (this.phase === 'title') {
      // Moody scenic orbiting camera showcasing the idling 1984 rally car on wet Trollvei 84 tarmac
      this.titleOrbitAngle += dt * 0.14;
      const radius = 8.8;
      const ox = Math.sin(this.titleOrbitAngle) * radius;
      const oz = Math.cos(this.titleOrbitAngle) * radius;
      this.camera.position.set(this.carX + ox, this.visualY + 2.75, this.carZ + oz);
      this.camera.lookAt(this.carX, this.visualY + 1.05, this.carZ - 2.0);
      if (Math.abs(this.camera.fov - 54) > 0.15) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 54, 4, dt);
        this.camera.updateProjectionMatrix();
      }
      return;
    }

    if (this.phase === 'finished') {
      this.titleOrbitAngle += dt * 0.34;
      const ox = Math.sin(this.titleOrbitAngle) * 8.4;
      const oz = Math.cos(this.titleOrbitAngle) * 8.4;
      _camDesired.set(this.carX + ox, this.visualY + 2.9, this.carZ + oz);
      this.camPos.lerp(_camDesired, 1 - Math.exp(-3.5 * dt));
      this.camLookTarget.lerp(_tmpV1.set(this.carX, this.visualY + 1.0, this.carZ), 1 - Math.exp(-5 * dt));
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLookTarget);
      return;
    }

    // Blend velocity direction & heading direction so drift camera glides smoothly behind the slide!
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const speedMs = Math.hypot(this.vx, this.vz);
    if (speedMs > 4) {
      _tmpV1.set(this.vx / speedMs, 0, this.vz / speedMs);
      _fwd.lerp(_tmpV1, this.cameraMode === 'hood' ? 0.08 : 0.56).normalize();
    }

    if (this.cameraMode === 'hood') {
      _tmpV2.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
      _camDesired.set(
        this.carX + _tmpV2.x * 0.4,
        this.visualY + 1.56,
        this.carZ + _tmpV2.z * 0.4,
      );
      _camLook.set(
        this.carX + _tmpV2.x * 24,
        this.visualY + 1.05,
        this.carZ + _tmpV2.z * 24,
      );
      this.camPos.copy(_camDesired);
      this.camLookTarget.copy(_camLook);
    } else {
      const dist = this.cameraMode === 'low' ? 6.0 : 7.6;
      const height = this.cameraMode === 'low' ? 2.05 : 2.95;
      _camDesired.set(
        this.carX - _fwd.x * dist,
        this.visualY + height,
        this.carZ - _fwd.z * dist,
      );
      _camLook.set(
        this.carX + _fwd.x * 8.2,
        this.visualY + 1.08,
        this.carZ + _fwd.z * 8.2,
      );
      const lambda = this.cameraMode === 'low' ? 11.0 : 8.2;
      // Move the camera with the car first, so smoothing never leaves it behind at speed
      if (this.phase === 'racing') {
        this.camPos.x += this.vx * dt;
        this.camPos.z += this.vz * dt;
        this.camLookTarget.x += this.vx * dt;
        this.camLookTarget.z += this.vz * dt;
      }
      this.camPos.x = THREE.MathUtils.damp(this.camPos.x, _camDesired.x, lambda, dt);
      this.camPos.y = THREE.MathUtils.damp(this.camPos.y, _camDesired.y, lambda * 0.9, dt);
      this.camPos.z = THREE.MathUtils.damp(this.camPos.z, _camDesired.z, lambda, dt);

      this.camLookTarget.x = THREE.MathUtils.damp(this.camLookTarget.x, _camLook.x, 12, dt);
      this.camLookTarget.y = THREE.MathUtils.damp(this.camLookTarget.y, _camLook.y, 10, dt);
      this.camLookTarget.z = THREE.MathUtils.damp(this.camLookTarget.z, _camLook.z, 12, dt);
    }

    // Impact micro-shake
    const sx = this.camShake > 0 ? (Math.random() - 0.5) * this.camShake * 0.45 : 0;
    const sy = this.camShake > 0 ? (Math.random() - 0.5) * this.camShake * 0.35 : 0;
    this.camera.position.set(this.camPos.x + sx, this.camPos.y + sy, this.camPos.z);
    this.camera.lookAt(this.camLookTarget);

    // Dynamic FOV sensation of speed up to ~280 km/h (avoid redundant projection matrix updates)
    const targetFov = (this.cameraMode === 'hood' ? 68 : 60) + THREE.MathUtils.clamp((speedMs * 3.6) / 265, 0, 1) * 8;
    if (Math.abs(this.camera.fov - targetFov) > 0.25) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 5.0, dt);
      this.camera.updateProjectionMatrix();
    }
  }

  private emitHud(): void {
    const speedKmh = Math.round(Math.hypot(this.vx, this.vz) * 3.6);
    const inp = this.getInputs();
    const { gear, rpmRatio } = this.computeGearAndRpm(
      speedKmh,
      inp.throttle,
      this.isDrifting ? this.liveDriftAngleDeg : 0,
    );
    const mini = this.track.worldToMinimap(this.carX, this.carZ);
    const isUphill = this.direction === 'uphill';
    const turn = this.track.getUpcomingTurn(this.queryRes.index, isUphill);

    // Wrong-way check (flipped for uphill touge)
    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    const tangentDot = _fwd.x * this.queryRes.tangent.x + _fwd.z * this.queryRes.tangent.z;
    const wrongWay =
      this.phase === 'racing' &&
      speedKmh > 12 &&
      (isUphill ? tangentDot > 0.55 : tangentDot < -0.55);

    const progress = THREE.MathUtils.clamp(isUphill ? 1 - this.queryRes.t : this.queryRes.t, 0, 1);
    const distanceMeters = Math.round(
      isUphill ? this.track.totalLength - this.queryRes.s : this.queryRes.s,
    );

    this.callbacks.onHudUpdate({
      phase: this.phase,
      speedKmh,
      rpmRatio,
      gear,
      elapsedMs: this.elapsedMs,
      driftScore: Math.round(this.driftScore),
      liveDriftPoints: Math.round(this.liveDriftPoints),
      liveDriftAngleDeg: this.liveDriftAngleDeg,
      combo: this.combo,
      maxCombo: this.maxCombo,
      isDrifting: this.isDrifting,
      isDitchHooking: this.isDitchHooking,
      isInDriftZone: this.isInDriftZone,
      driftZoneName: this.driftZoneName,
      cleanRun: this.cleanRun,
      progress,
      distanceMeters: Math.max(0, distanceMeters),
      totalLengthMeters: Math.round(this.track.totalLength),
      countdownValue: Math.max(0, Math.ceil(this.countdownTimer)),
      offTrack: Math.abs(this.queryRes.signedLateral) > ROAD_HALF_WIDTH,
      guardrailFlash: this.guardrailFlash,
      wrongWay,
      carNormX: mini.x,
      carNormZ: mini.z,
      carHeadingRad: this.yaw,
      nextTurnDir: turn.dir,
      nextTurnSeverity: turn.severity,
      splitFlashText: this.splitFlashTimer > 0.02 ? this.splitFlashText : null,
      splitDeltaMs: this.splitDeltaMs,
      splitFlashTimer: this.splitFlashTimer,
      ghostActive: this.ghostEnabled && Boolean(this.ghostPlayback && this.ghostPlayback.length >= 4),
      weatherMode: this.weatherMode,
      direction: this.direction,
    });
  }

  public dispose(): void {
    this.disposed = true;
    cgGameplayStop();
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);

    this.audio.dispose();
    this.car.dispose();
    this.ghostCar.dispose();
    this.env.dispose();
    this.textures.dispose();
    this.sunsetEnvTex.dispose();
    this.bloomPass?.dispose();
    this.composer?.dispose();
    this.composerTarget?.dispose();
    this.skidGeo.dispose();
    this.skidRearMat.dispose();
    this.skidFrontMat.dispose();
    for (const p of this.smokePool) {
      p.sprite.material.dispose();
    }
    this.renderer.dispose();
    if (_exhaustOff) {
      // keep lint clean for optional offset usage
    }
  }
}
