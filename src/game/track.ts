import * as THREE from 'three';
import type { MinimapPoint } from './types';

export interface TrackSample {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  bankAngle: number;
  curvature: number; // signed rad/m (+ right turn, - left turn)
  s: number; // cumulative arc length (meters)
  t: number; // 0..1 normalized arc progress
}

export interface TrackQueryResult {
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  normal: THREE.Vector3;
  signedLateral: number; // + right of centerline, - left of centerline
  curvature: number;
  s: number;
  t: number;
  index: number;
}

export const ROAD_HALF_WIDTH = 6.2; // 12.4m wide flowing mountain drift pass
export const DITCH_OUTER_EDGE = 7.65; // clean apex/ditch strip outside white line
export const BARRIER_HALF_WIDTH = 8.1; // wide elastic steel guardrail boundary

export class MountainTrack {
  public readonly curve: THREE.CatmullRomCurve3;
  public readonly samples: TrackSample[] = [];
  public readonly totalLength: number;
  public readonly sampleCount = 720;
  public readonly minimapPoints: MinimapPoint[] = [];
  public readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  public readonly bridgeRange: [number, number] = [0.56, 0.625];

  // Reusable scratch vectors for zero-GC queries
  private readonly _dx = new THREE.Vector3();

  constructor() {
    // Carefully sculpted ~1.48 km Trollvei 84 wet-tarmac mountain stage (no self-intersections)
    // Flows generally North-East → climbs/switches → dramatic hairpins → scenic fjord descent → Finish
    const controlPoints: THREE.Vector3[] = [
      // Start straight (slight downhill launch)
      new THREE.Vector3(0, 62.0, 0),
      new THREE.Vector3(0, 61.5, -55),
      new THREE.Vector3(4, 60.2, -110),
      // Sweeping right entry bend
      new THREE.Vector3(28, 58.6, -162),
      new THREE.Vector3(78, 56.8, -198),
      // Fast left S-curve through spruce gorge
      new THREE.Vector3(122, 54.8, -236),
      new THREE.Vector3(132, 52.6, -296),
      new THREE.Vector3(96, 50.8, -348),
      // Hairpin 1 (Right 180° — wide iconic drift corner!)
      new THREE.Vector3(44, 49.0, -372),
      new THREE.Vector3(14, 47.0, -408),
      new THREE.Vector3(38, 45.0, -456),
      new THREE.Vector3(98, 43.2, -472),
      // Fast ridge blast
      new THREE.Vector3(172, 41.8, -468),
      new THREE.Vector3(242, 40.5, -490),
      new THREE.Vector3(294, 38.6, -540),
      // Sweeping switchback left into Hairpin 2
      new THREE.Vector3(316, 36.4, -606),
      new THREE.Vector3(284, 34.4, -660),
      new THREE.Vector3(222, 32.5, -674),
      new THREE.Vector3(166, 30.8, -708),
      // Dramatic Stone Bridge crossing over valley dip
      new THREE.Vector3(148, 29.8, -772),
      new THREE.Vector3(154, 29.6, -840),
      // Fast S-bend climb & flow
      new THREE.Vector3(198, 30.8, -900),
      new THREE.Vector3(266, 32.2, -928),
      new THREE.Vector3(322, 31.0, -974),
      // Hairpin 3 (Right-to-Left signature Trollvei switchback)
      new THREE.Vector3(336, 28.4, -1038),
      new THREE.Vector3(294, 25.8, -1086),
      new THREE.Vector3(226, 23.4, -1096),
      // Final fast sweeping fjord run into Finish gantry
      new THREE.Vector3(172, 21.2, -1140),
      new THREE.Vector3(162, 19.6, -1202),
      new THREE.Vector3(196, 18.4, -1262),
      new THREE.Vector3(224, 17.8, -1322),
      new THREE.Vector3(228, 17.6, -1382),
    ];

    this.curve = new THREE.CatmullRomCurve3(controlPoints, false, 'centripetal', 0.5);
    this.totalLength = this.curve.getLength();

    const up = new THREE.Vector3(0, 1, 0);
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    // First pass: positions, tangents, cumulative arc length
    const rawPos: THREE.Vector3[] = [];
    const rawTan: THREE.Vector3[] = [];
    const rawS: number[] = [0];

    for (let i = 0; i <= this.sampleCount; i++) {
      const u = i / this.sampleCount;
      const p = this.curve.getPointAt(u);
      const tan = this.curve.getTangentAt(u).normalize();
      rawPos.push(p);
      rawTan.push(tan);
      if (i > 0) {
        rawS.push(rawS[i - 1] + p.distanceTo(rawPos[i - 1]));
      }
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }

    const totalS = rawS[rawS.length - 1];
    this.totalLength = totalS;

    // Second pass: curvature, subtle banking, right & normal frame
    for (let i = 0; i <= this.sampleCount; i++) {
      const p = rawPos[i];
      const tan = rawTan[i];
      const prevIdx = Math.max(0, i - 3);
      const nextIdx = Math.min(this.sampleCount, i + 3);
      const tanPrev = rawTan[prevIdx];
      const tanNext = rawTan[nextIdx];
      const ds = Math.max(0.5, rawS[nextIdx] - rawS[prevIdx]);

      // Signed horizontal curvature (+ right turn, - left turn)
      const anglePrev = Math.atan2(tanPrev.x, -tanPrev.z);
      const angleNext = Math.atan2(tanNext.x, -tanNext.z);
      let dAngle = angleNext - anglePrev;
      while (dAngle > Math.PI) dAngle -= Math.PI * 2;
      while (dAngle < -Math.PI) dAngle += Math.PI * 2;
      const curvature = dAngle / ds;

      // Subtle authentic road banking on high-speed bends (max ~3.8 deg)
      const bankAngle = THREE.MathUtils.clamp(curvature * 1.45, -0.068, 0.068);

      const right = new THREE.Vector3().crossVectors(tan, up).normalize();
      const normal = new THREE.Vector3().crossVectors(right, tan).normalize();

      if (Math.abs(bankAngle) > 0.0001) {
        const bankQuat = new THREE.Quaternion().setFromAxisAngle(tan, -bankAngle);
        right.applyQuaternion(bankQuat).normalize();
        normal.applyQuaternion(bankQuat).normalize();
      }

      this.samples.push({
        position: p,
        tangent: tan,
        right,
        normal,
        bankAngle,
        curvature,
        s: rawS[i],
        t: rawS[i] / totalS,
      });
    }

    const pad = 28;
    this.bounds = {
      minX: minX - pad,
      maxX: maxX + pad,
      minZ: minZ - pad,
      maxZ: maxZ + pad,
    };

    const spanX = this.bounds.maxX - this.bounds.minX;
    const spanZ = this.bounds.maxZ - this.bounds.minZ;
    const maxSpan = Math.max(spanX, spanZ);
    const offsetX = (maxSpan - spanX) * 0.5;
    const offsetZ = (maxSpan - spanZ) * 0.5;

    for (let i = 0; i <= this.sampleCount; i += 6) {
      const p = this.samples[i].position;
      this.minimapPoints.push({
        x: (p.x - this.bounds.minX + offsetX) / maxSpan,
        z: (p.z - this.bounds.minZ + offsetZ) / maxSpan,
      });
    }
  }

  public worldToMinimap(x: number, z: number): MinimapPoint {
    const spanX = this.bounds.maxX - this.bounds.minX;
    const spanZ = this.bounds.maxZ - this.bounds.minZ;
    const maxSpan = Math.max(spanX, spanZ);
    const offsetX = (maxSpan - spanX) * 0.5;
    const offsetZ = (maxSpan - spanZ) * 0.5;
    return {
      x: (x - this.bounds.minX + offsetX) / maxSpan,
      z: (z - this.bounds.minZ + offsetZ) / maxSpan,
    };
  }

  public isBridge(t: number): boolean {
    return t >= this.bridgeRange[0] && t <= this.bridgeRange[1];
  }

  public queryClosest(x: number, z: number, hintIndex = -1, out?: TrackQueryResult): TrackQueryResult {
    let bestIdx = 0;
    let bestDistSq = Infinity;

    const searchRange = (start: number, end: number) => {
      const lo = Math.max(0, start);
      const hi = Math.min(this.sampleCount, end);
      for (let i = lo; i <= hi; i++) {
        const p = this.samples[i].position;
        const dx = x - p.x;
        const dz = z - p.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          bestIdx = i;
        }
      }
    };

    if (hintIndex >= 0 && hintIndex <= this.sampleCount) {
      searchRange(hintIndex - 28, hintIndex + 28);
      if (bestDistSq > 480) {
        searchRange(0, this.sampleCount);
      }
    } else {
      searchRange(0, this.sampleCount);
    }

    const s0 = this.samples[bestIdx];
    this._dx.set(x - s0.position.x, 0, z - s0.position.z);
    // Project along local horizontal tangent for smooth interpolation
    const tanHLen = Math.hypot(s0.tangent.x, s0.tangent.z) || 1;
    const tx = s0.tangent.x / tanHLen;
    const tz = s0.tangent.z / tanHLen;
    const along = this._dx.x * tx + this._dx.z * tz;

    let neighborIdx = bestIdx + (along >= 0 ? 1 : -1);
    neighborIdx = Math.max(0, Math.min(this.sampleCount, neighborIdx));
    const s1 = this.samples[neighborIdx];
    const segLen = Math.max(0.01, Math.abs(s1.s - s0.s));
    const alpha = THREE.MathUtils.clamp(Math.abs(along) / segLen, 0, 1);

    const target: TrackQueryResult = out ?? {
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

    target.position.lerpVectors(s0.position, s1.position, alpha);
    target.tangent.lerpVectors(s0.tangent, s1.tangent, alpha).normalize();
    target.right.lerpVectors(s0.right, s1.right, alpha).normalize();
    target.normal.lerpVectors(s0.normal, s1.normal, alpha).normalize();
    target.curvature = THREE.MathUtils.lerp(s0.curvature, s1.curvature, alpha);
    target.s = THREE.MathUtils.lerp(s0.s, s1.s, alpha);
    target.t = target.s / this.totalLength;
    target.index = bestIdx;

    const rdx = x - target.position.x;
    const rdz = z - target.position.z;
    const rHLen = Math.hypot(target.right.x, target.right.z) || 1;
    target.signedLateral = (rdx * target.right.x + rdz * target.right.z) / rHLen;

    return target;
  }

  public getUpcomingTurn(index: number, reverse = false): { dir: 'left' | 'right' | 'straight'; severity: number } {
    let sum = 0;
    let maxAbs = 0;
    const start = reverse ? Math.max(0, index - 38) : Math.min(this.sampleCount, index + 6);
    const end = reverse ? Math.max(0, index - 6) : Math.min(this.sampleCount, index + 38);
    let count = 0;
    for (let i = start; i <= end; i++) {
      const c = reverse ? -this.samples[i].curvature : this.samples[i].curvature;
      sum += c;
      const ac = Math.abs(c);
      if (ac > maxAbs) maxAbs = ac;
      count++;
    }
    if (count === 0) return { dir: 'straight', severity: 0 };
    const avg = sum / count;
    const severity = THREE.MathUtils.clamp(maxAbs / 0.032, 0, 1);
    if (severity < 0.22 || Math.abs(avg) < 0.004) {
      return { dir: 'straight', severity: 0 };
    }
    return {
      dir: avg > 0 ? 'right' : 'left',
      severity,
    };
  }

  // Distance to closest centerline point across whole track (used at terrain generation time)
  public distanceToRoadXZ(x: number, z: number): { dist: number; roadY: number; signedLat: number; index: number } {
    let bestIdx = 0;
    let bestDistSq = Infinity;
    for (let i = 0; i <= this.sampleCount; i += 2) {
      const p = this.samples[i].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    // Refine +/- 2
    const lo = Math.max(0, bestIdx - 2);
    const hi = Math.min(this.sampleCount, bestIdx + 2);
    for (let i = lo; i <= hi; i++) {
      const p = this.samples[i].position;
      const dx = x - p.x;
      const dz = z - p.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestDistSq) {
        bestDistSq = d2;
        bestIdx = i;
      }
    }
    const s = this.samples[bestIdx];
    const rdx = x - s.position.x;
    const rdz = z - s.position.z;
    const signedLat = rdx * s.right.x + rdz * s.right.z;
    return {
      dist: Math.sqrt(bestDistSq),
      roadY: s.position.y,
      signedLat,
      index: bestIdx,
    };
  }

  // Builds wet tarmac road mesh + gravel/moss shoulder ditch ribbons
  public buildRoadGeometry(): { roadGeo: THREE.BufferGeometry; shoulderGeo: THREE.BufferGeometry } {
    const n = this.sampleCount;
    const roadVerts: number[] = [];
    const roadUvs: number[] = [];
    const roadIndices: number[] = [];

    const shVerts: number[] = [];
    const shUvs: number[] = [];
    const shIndices: number[] = [];

    const uvLenScale = 1 / 13.5;

    for (let i = 0; i <= n; i++) {
      const smp = this.samples[i];
      const p = smp.position;
      const r = smp.right;
      const uLen = smp.s * uvLenScale;

      // Subtle road crown (+0.07m at center) so rain drains toward shoulders
      const lEdgeX = p.x - r.x * ROAD_HALF_WIDTH;
      const lEdgeY = p.y - r.y * ROAD_HALF_WIDTH;
      const lEdgeZ = p.z - r.z * ROAD_HALF_WIDTH;

      const cX = p.x;
      const cY = p.y + 0.06;
      const cZ = p.z;

      const rEdgeX = p.x + r.x * ROAD_HALF_WIDTH;
      const rEdgeY = p.y + r.y * ROAD_HALF_WIDTH;
      const rEdgeZ = p.z + r.z * ROAD_HALF_WIDTH;

      roadVerts.push(lEdgeX, lEdgeY, lEdgeZ, cX, cY, cZ, rEdgeX, rEdgeY, rEdgeZ);
      roadUvs.push(0, uLen, 0.5, uLen, 1, uLen);

      if (i < n) {
        const b = i * 3;
        const nb = (i + 1) * 3;
        // Left lane half
        roadIndices.push(b, b + 1, nb, b + 1, nb + 1, nb);
        // Right lane half
        roadIndices.push(b + 1, b + 2, nb + 1, b + 2, nb + 2, nb + 1);
      }

      // Wide carved mountain embankment skirt extending safely under terrain edge
      const shW = BARRIER_HALF_WIDTH + 9.5;
      const ditchDrop = -0.22;
      const skirtDrop = -2.25;
      const lInnerX = p.x - r.x * (ROAD_HALF_WIDTH - 0.18);
      const lInnerY = p.y - r.y * (ROAD_HALF_WIDTH - 0.18) - 0.03;
      const lInnerZ = p.z - r.z * (ROAD_HALF_WIDTH - 0.18);

      const lDitchX = p.x - r.x * DITCH_OUTER_EDGE;
      const lDitchY = p.y - r.y * DITCH_OUTER_EDGE + ditchDrop;
      const lDitchZ = p.z - r.z * DITCH_OUTER_EDGE;

      const lOuterX = p.x - r.x * shW;
      const lOuterY = p.y - r.y * shW + skirtDrop;
      const lOuterZ = p.z - r.z * shW;

      const rInnerX = p.x + r.x * (ROAD_HALF_WIDTH - 0.18);
      const rInnerY = p.y + r.y * (ROAD_HALF_WIDTH - 0.18) - 0.03;
      const rInnerZ = p.z + r.z * (ROAD_HALF_WIDTH - 0.18);

      const rDitchX = p.x + r.x * DITCH_OUTER_EDGE;
      const rDitchY = p.y + r.y * DITCH_OUTER_EDGE + ditchDrop;
      const rDitchZ = p.z + r.z * DITCH_OUTER_EDGE;

      const rOuterX = p.x + r.x * shW;
      const rOuterY = p.y + r.y * shW + skirtDrop;
      const rOuterZ = p.z + r.z * shW;

      shVerts.push(
        lOuterX, lOuterY, lOuterZ,
        lDitchX, lDitchY, lDitchZ,
        lInnerX, lInnerY, lInnerZ,
        rInnerX, rInnerY, rInnerZ,
        rDitchX, rDitchY, rDitchZ,
        rOuterX, rOuterY, rOuterZ,
      );
      shUvs.push(
        0, uLen,
        0.5, uLen,
        1, uLen,
        0, uLen,
        0.5, uLen,
        1, uLen,
      );

      if (i < n) {
        const sBase = i * 6;
        const sNext = (i + 1) * 6;
        // Left shoulder quads
        shIndices.push(
          sBase, sBase + 1, sNext, sBase + 1, sNext + 1, sNext,
          sBase + 1, sBase + 2, sNext + 1, sBase + 2, sNext + 2, sNext + 1,
        );
        // Right shoulder quads
        shIndices.push(
          sBase + 3, sBase + 4, sNext + 3, sBase + 4, sNext + 4, sNext + 3,
          sBase + 4, sBase + 5, sNext + 4, sBase + 5, sNext + 5, sNext + 4,
        );
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadVerts, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUvs, 2));
    roadGeo.setIndex(roadIndices);
    roadGeo.computeVertexNormals();

    const shoulderGeo = new THREE.BufferGeometry();
    shoulderGeo.setAttribute('position', new THREE.Float32BufferAttribute(shVerts, 3));
    shoulderGeo.setAttribute('uv', new THREE.Float32BufferAttribute(shUvs, 2));
    shoulderGeo.setIndex(shIndices);
    shoulderGeo.computeVertexNormals();

    return { roadGeo, shoulderGeo };
  }
}
