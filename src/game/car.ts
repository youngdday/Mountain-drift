import * as THREE from 'three';
import type { ProceduralTextures } from './textures';

import type { CarStyleConfig } from './types';

export interface RallyCarRig {
  root: THREE.Group;
  body: THREE.Group;
  frontWheels: [THREE.Group, THREE.Group];
  wheelSpinMeshes: THREE.Mesh[];
  brakeLightMat: THREE.MeshStandardMaterial;
  tailLightMat: THREE.MeshStandardMaterial;
  exhaustFlames: THREE.Mesh[];
  headlightLeft: THREE.SpotLight;
  headlightRight: THREE.SpotLight;
  headlightBeams: THREE.Mesh[];
  contactShadow: THREE.Mesh;
  updateDriver: (steerAngle: number, slipRad: number, bodyRoll: number) => void;
  applyStyle: (style: CarStyleConfig) => void;
  setNightHeadlights: (mode: 'sunset' | 'day' | 'night') => void;
  dispose: () => void;
}

export function createRallyCar(textures: ProceduralTextures): RallyCarRig {
  const disposables: { dispose: () => void }[] = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  // Audi RS6 Avant C8 PBR Materials — iconic Nardo Grey metallic + Black Optics gloss package!
  const nardoPaintMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x767d85, // signature RS6 Nardo Grey
      metalness: 0.54,
      roughness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 1.0,
      envMapIntensity: 1.45,
    }),
  );

  const blackOpticsMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0f1216, // gloss-black Black Optics trim, grille, splitter, mirrors, roof rails
      metalness: 0.25,
      roughness: 0.16,
      clearcoat: 0.95,
      clearcoatRoughness: 0.08,
    }),
  );

  const matteTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x15181e,
      metalness: 0.15,
      roughness: 0.78,
    }),
  );

  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x101216,
      metalness: 0.04,
      roughness: 0.9,
    }),
  );

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0e1a26,
      metalness: 0.16,
      roughness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );

  const chromeMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdbe2ea,
      metalness: 0.96,
      roughness: 0.14,
    }),
  );

  const rimFaceMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xc2c8d0, // diamond-cut machined silver faces
      metalness: 0.92,
      roughness: 0.2,
    }),
  );

  const rimInnerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x262a31, // anthracite barrel & inner pockets
      metalness: 0.78,
      roughness: 0.34,
    }),
  );

  const rotorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6b7280,
      metalness: 0.85,
      roughness: 0.38,
    }),
  );

  const caliperMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xd61f1f, // signature RS6 red 6-piston ceramic calipers
      metalness: 0.3,
      roughness: 0.3,
    }),
  );

  const drlMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4faff,
      emissive: 0xe6f3ff,
      emissiveIntensity: 3.85,
      roughness: 0.06,
      toneMapped: false,
    }),
  );

  const laserAccentMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0ea5e9,
      emissiveIntensity: 3.1,
      roughness: 0.1,
      toneMapped: false,
    }),
  );

  const tailLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xb91c1c,
      emissive: 0xff1828,
      emissiveIntensity: 1.75,
      roughness: 0.16,
      toneMapped: false,
    }),
  );

  const brakeLightMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xff2233,
      emissive: 0xff1422,
      emissiveIntensity: 1.05,
      roughness: 0.14,
      toneMapped: false,
    }),
  );

  const plateMat = track(
    new THREE.MeshStandardMaterial({
      map: textures.plateMap,
      roughness: 0.38,
      metalness: 0.14,
    }),
  );

  // Car faces -Z in local coordinates (Three.js forward)
  // Dimensions stay closely matched to guardrail collision footprint (~4.52m long × ~2.08m wide)

  // 1. Sculpted Audi RS6 Avant Lower Widebody Hull (long low muscular estate profile!)
  // Shape X maps to Z (+x -> +z rear after rotateY(-PI/2), -x -> -z front)
  const hullShape = new THREE.Shape();
  hullShape.moveTo(-2.14, 0.25); // sharp front chin splitter edge
  hullShape.lineTo(-2.19, 0.48); // vertical aggressive RS nose fascia
  hullShape.quadraticCurveTo(-2.17, 0.72, -1.96, 0.79); // low sculpted hood brow
  hullShape.lineTo(-0.78, 0.87); // long muscular hood rising cleanly to A-pillar base
  hullShape.lineTo(1.88, 0.91); // crisp straight Audi tornado beltline all the way to tailgate
  hullShape.quadraticCurveTo(2.14, 0.9, 2.2, 0.78); // crisp Avant rear corner
  hullShape.lineTo(2.22, 0.42); // aggressive upright tailgate & bumper
  hullShape.quadraticCurveTo(2.18, 0.26, 2.02, 0.25); // tucked RS rear diffuser
  hullShape.lineTo(-2.0, 0.24); // flat low aerodynamic floorpan
  hullShape.closePath();

  const lowerHullGeo = track(
    new THREE.ExtrudeGeometry(hullShape, {
      depth: 1.78,
      bevelEnabled: true,
      bevelThickness: 0.08,
      bevelSize: 0.048,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  lowerHullGeo.translate(0, 0, -0.89);
  lowerHullGeo.rotateY(-Math.PI / 2);
  lowerHullGeo.computeVertexNormals();

  const lowerHull = new THREE.Mesh(lowerHullGeo, nardoPaintMat);
  lowerHull.castShadow = true;
  lowerHull.receiveShadow = true;
  body.add(lowerHull);

  // Subtle Audi hood power domes / creases running toward Singleframe grille
  const domeGeo = track(new THREE.BoxGeometry(0.18, 0.032, 1.18));
  for (const sx of [-0.36, 0.36]) {
    const dome = new THREE.Mesh(domeGeo, nardoPaintMat);
    dome.position.set(sx, 0.88, -1.38);
    dome.rotation.x = 0.068;
    dome.rotation.y = sx * -0.05;
    body.add(dome);
  }

  // Dark inner wheel-well liners
  const wellGeo = track(new THREE.CylinderGeometry(0.415, 0.415, 0.36, 18, 1, false, 0, Math.PI));
  wellGeo.rotateZ(Math.PI / 2);
  const wellPositions: [number, number, number][] = [
    [-0.86, 0.36, -1.32],
    [0.86, 0.36, -1.32],
    [-0.86, 0.36, 1.28],
    [0.86, 0.36, 1.28],
  ];
  for (const [wx, wy, wz] of wellPositions) {
    const well = new THREE.Mesh(wellGeo, matteTrimMat);
    well.position.set(wx, wy, wz);
    body.add(well);
  }

  // 2. Signature Long Sweeping Avant Sport Wagon Greenhouse (the iconic RS6 roofline!)
  const avantGlassShape = new THREE.Shape();
  avantGlassShape.moveTo(-0.82, 0.0); // windshield base
  avantGlassShape.quadraticCurveTo(-0.56, 0.31, -0.26, 0.51); // sleek raked windshield
  avantGlassShape.quadraticCurveTo(0.55, 0.55, 1.48, 0.46); // LONG sweeping wagon roof
  avantGlassShape.lineTo(2.06, 0.03); // steep athletic Avant tailgate glass!
  avantGlassShape.lineTo(2.06, 0.0);
  avantGlassShape.closePath();

  const cabinGeo = track(
    new THREE.ExtrudeGeometry(avantGlassShape, {
      depth: 1.5,
      bevelEnabled: true,
      bevelThickness: 0.045,
      bevelSize: 0.028,
      bevelSegments: 3,
      curveSegments: 10,
    }),
  );
  cabinGeo.translate(0, 0, -0.75);
  cabinGeo.rotateY(-Math.PI / 2);
  cabinGeo.computeVertexNormals();

  const cabin = new THREE.Mesh(cabinGeo, glassMat);
  cabin.position.set(0, 0.87, 0.04);
  cabin.castShadow = true;
  cabin.renderOrder = 2;
  body.add(cabin);

  // 2b. Full RS6 Interior Cockpit + Animated Steering Wheel & Driver (clearly visible through tinted glass!)
  const interiorMat = track(new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.88, metalness: 0.06 }));
  const alcantaraMat = track(new THREE.MeshStandardMaterial({ color: 0x20252e, roughness: 0.94, metalness: 0.02 }));
  const suitMat = track(new THREE.MeshStandardMaterial({ color: 0x2b313c, roughness: 0.82, metalness: 0.05 }));
  const skinMat = track(new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.55, metalness: 0.2 })); // racing gloves
  const helmetMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe8edf2,
      roughness: 0.16,
      metalness: 0.28,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    }),
  );
  const visorMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0x0b1220,
      roughness: 0.05,
      metalness: 0.72,
      clearcoat: 1.0,
    }),
  );
  const dashGlowMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    }),
  );

  const interiorGroup = new THREE.Group();
  body.add(interiorGroup);

  // Solid cabin floor tub so nothing leaks through transparent windows
  const floorTub = new THREE.Mesh(track(new THREE.BoxGeometry(1.48, 0.1, 2.35)), interiorMat);
  floorTub.position.set(0, 0.72, 0.42);
  interiorGroup.add(floorTub);

  // Angled dashboard cowl + Virtual Cockpit digital cluster & central MMI screen
  const dashCowl = new THREE.Mesh(track(new THREE.BoxGeometry(1.44, 0.22, 0.44)), alcantaraMat);
  dashCowl.position.set(0, 0.9, -0.46);
  dashCowl.rotation.x = 0.12;
  interiorGroup.add(dashCowl);

  const clusterScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.32, 0.095)), dashGlowMat);
  clusterScreen.position.set(-0.37, 0.985, -0.25);
  clusterScreen.rotation.x = -0.22;
  clusterScreen.rotation.y = Math.PI;
  interiorGroup.add(clusterScreen);

  const mmiScreen = new THREE.Mesh(track(new THREE.PlaneGeometry(0.24, 0.12)), dashGlowMat);
  mmiScreen.position.set(0.0, 0.935, -0.24);
  mmiScreen.rotation.x = -0.18;
  mmiScreen.rotation.y = Math.PI;
  interiorGroup.add(mmiScreen);

  // Pair of sculpted RS Sport Bucket Seats with headrests & subtle red RS bolster strips
  const seatBackGeo = track(new THREE.BoxGeometry(0.46, 0.56, 0.12));
  const seatBolsterGeo = track(new THREE.BoxGeometry(0.08, 0.48, 0.18));
  const headrestGeo = track(new THREE.BoxGeometry(0.22, 0.18, 0.1));
  const rearBench = new THREE.Mesh(track(new THREE.BoxGeometry(1.32, 0.42, 0.14)), interiorMat);
  rearBench.position.set(0, 0.94, 0.92);
  rearBench.rotation.x = -0.22;
  interiorGroup.add(rearBench);

  for (const sx of [-0.37, 0.37]) {
    const seat = new THREE.Group();
    seat.position.set(sx, 0.89, 0.22);
    seat.rotation.x = -0.16;
    seat.add(new THREE.Mesh(seatBackGeo, interiorMat));
    for (const bx of [-0.21, 0.21]) {
      const bolster = new THREE.Mesh(seatBolsterGeo, alcantaraMat);
      bolster.position.set(bx, -0.02, -0.06);
      seat.add(bolster);
    }
    const hr = new THREE.Mesh(headrestGeo, caliperMat);
    hr.position.set(0, 0.31, 0.01);
    seat.add(hr);
    interiorGroup.add(seat);
  }

  // Animated Flat-Bottom RS Steering Wheel Assembly (left-hand drive: x = -0.37)
  const steeringPivot = new THREE.Group();
  steeringPivot.position.set(-0.37, 0.965, -0.20);
  steeringPivot.rotation.x = 0.28; // natural ergonomic tilt angled toward driver chest
  interiorGroup.add(steeringPivot);

  const steeringCol = new THREE.Mesh(track(new THREE.CylinderGeometry(0.036, 0.046, 0.22, 10)), interiorMat);
  steeringCol.rotation.x = Math.PI / 2;
  steeringCol.position.z = -0.11;
  steeringPivot.add(steeringCol);

  const steeringWheel = new THREE.Group();
  steeringPivot.add(steeringWheel);

  const wheelRimGeo = track(new THREE.TorusGeometry(0.155, 0.02, 10, 26));
  const wheelRim = new THREE.Mesh(wheelRimGeo, alcantaraMat);
  steeringWheel.add(wheelRim);

  // Signature red 12 o'clock centering stripe so wheel movement pops visibly!
  const wheelStripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.026, 0.044, 0.046)), caliperMat);
  wheelStripe.position.set(0, 0.155, 0);
  steeringWheel.add(wheelStripe);

  // Brushed aluminum 3-spoke RS hub
  const wheelHub = new THREE.Mesh(track(new THREE.CylinderGeometry(0.048, 0.05, 0.036, 14)), interiorMat);
  wheelHub.rotation.x = Math.PI / 2;
  steeringWheel.add(wheelHub);
  const spokeH = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.024, 0.018)), chromeMat);
  steeringWheel.add(spokeH);
  const spokeV = new THREE.Mesh(track(new THREE.BoxGeometry(0.028, 0.14, 0.018)), chromeMat);
  spokeV.position.set(0, -0.075, 0);
  steeringWheel.add(spokeV);

  // Hand grip anchors mounted directly onto steering wheel rim at 9 & 3 o'clock
  const handGripL = new THREE.Object3D();
  handGripL.position.set(-0.152, 0.015, 0.012);
  steeringWheel.add(handGripL);

  const handGripR = new THREE.Object3D();
  handGripR.position.set(0.152, 0.015, 0.012);
  steeringWheel.add(handGripR);

  // Detailed Driver Figure seated inside left seat (x = -0.37)
  const driverGroup = new THREE.Group();
  driverGroup.position.set(-0.37, 0.71, 0.12);
  interiorGroup.add(driverGroup);

  const driverTorso = new THREE.Group();
  driverTorso.rotation.x = -0.14;
  driverGroup.add(driverTorso);

  const torsoMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.32, 0.42, 0.19)), suitMat);
  torsoMesh.position.set(0, 0.21, 0);
  driverTorso.add(torsoMesh);

  // Red 4-point racing harness shoulder straps
  const strapGeo = track(new THREE.BoxGeometry(0.048, 0.4, 0.022));
  for (const sx of [-0.085, 0.085]) {
    const strap = new THREE.Mesh(strapGeo, caliperMat);
    strap.position.set(sx, 0.21, -0.1);
    driverTorso.add(strap);
  }

  // Helmeted head with tinted visor + racing accent stripe
  const driverHead = new THREE.Group();
  driverHead.position.set(0, 0.48, -0.02);
  driverTorso.add(driverHead);

  const helmet = new THREE.Mesh(track(new THREE.SphereGeometry(0.126, 18, 14)), helmetMat);
  helmet.scale.set(0.95, 1.02, 1.08);
  driverHead.add(helmet);

  const helmetStripe = new THREE.Mesh(track(new THREE.BoxGeometry(0.036, 0.03, 0.245)), caliperMat);
  helmetStripe.position.set(0, 0.12, 0);
  driverHead.add(helmetStripe);

  // Visor centered around phi=PI/2 rotated PI -> faces straight ahead (-Z) out the windshield
  const visor = new THREE.Mesh(
    track(new THREE.SphereGeometry(0.131, 16, 10, Math.PI * 0.5 - 1.02, 2.04, Math.PI * 0.29, Math.PI * 0.24)),
    visorMat,
  );
  visor.rotation.y = Math.PI;
  driverHead.add(visor);

  // Dynamic Driver Arms & Gloves tracking the steering wheel hands smoothly at all angles!
  const armGeo = track(new THREE.CylinderGeometry(0.034, 0.044, 1.0, 8));
  armGeo.translate(0, 0.5, 0); // origin at shoulder, extends along +Y
  const gloveGeo = track(new THREE.SphereGeometry(0.042, 10, 8));

  const leftArm = new THREE.Mesh(armGeo, suitMat);
  const rightArm = new THREE.Mesh(armGeo, suitMat);
  interiorGroup.add(leftArm);
  interiorGroup.add(rightArm);

  const leftGlove = new THREE.Mesh(gloveGeo, skinMat);
  const rightGlove = new THREE.Mesh(gloveGeo, skinMat);
  interiorGroup.add(leftGlove);
  interiorGroup.add(rightGlove);

  // Pre-allocated scratch vectors for zero-GC driver arm IK update every frame
  const _shL = new THREE.Vector3(-0.54, 1.05, 0.05);
  const _shR = new THREE.Vector3(-0.2, 1.05, 0.05);
  const _handPos = new THREE.Vector3();
  const _armDir = new THREE.Vector3();
  const _armUp = new THREE.Vector3(0, 1, 0);

  const aimArm = (arm: THREE.Mesh, glove: THREE.Mesh, shoulder: THREE.Vector3, target: THREE.Object3D) => {
    _handPos.copy(target.position).applyMatrix4(steeringWheel.matrix);
    _handPos.applyMatrix4(steeringPivot.matrix);
    glove.position.copy(_handPos);

    _armDir.subVectors(_handPos, shoulder);
    const len = _armDir.length();
    arm.position.copy(shoulder);
    arm.scale.set(1, Math.max(0.1, len), 1);
    arm.quaternion.setFromUnitVectors(_armUp, _armDir.normalize());
  };

  const updateDriver = (steerAngle: number, slipRad: number, bodyRoll: number) => {
    // Rotate steering wheel (+rotation.z turns counter-clockwise = LEFT from driver's view looking down -Z)
    steeringWheel.rotation.z = steerAngle * 2.55;
    // Update matrix locally before projecting hands into interiorGroup coordinates
    steeringWheel.updateMatrix();
    steeringPivot.updateMatrix();

    aimArm(leftArm, leftGlove, _shL, handGripL);
    aimArm(rightArm, rightGlove, _shR, handGripR);

    // Subtle expressive head turn into corners/drifts + natural lean with G-force
    driverHead.rotation.y = THREE.MathUtils.clamp(steerAngle * 0.42 + slipRad * 0.28, -0.52, 0.52);
    driverHead.rotation.z = THREE.MathUtils.clamp(-steerAngle * 0.14 - bodyRoll * 0.9, -0.22, 0.22);
    driverTorso.rotation.z = THREE.MathUtils.clamp(-steerAngle * 0.08 - bodyRoll * 0.65, -0.14, 0.14);
  };
  updateDriver(0, 0, 0);

  // Sculpted Long Painted Avant Roof Cap curving seamlessly to tailgate spoiler
  const roofShape = new THREE.Shape();
  roofShape.moveTo(-0.3, 0.0);
  roofShape.quadraticCurveTo(0.55, 0.055, 1.52, -0.045);
  roofShape.lineTo(1.49, -0.1);
  roofShape.quadraticCurveTo(0.55, -0.01, -0.28, -0.05);
  roofShape.closePath();

  const roofCapGeo = track(
    new THREE.ExtrudeGeometry(roofShape, {
      depth: 1.44,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.022,
      bevelSegments: 2,
      curveSegments: 10,
    }),
  );
  roofCapGeo.translate(0, 0, -0.72);
  roofCapGeo.rotateY(-Math.PI / 2);
  const roofCap = new THREE.Mesh(roofCapGeo, nardoPaintMat);
  roofCap.position.set(0, 1.41, 0.04);
  roofCap.castShadow = true;
  body.add(roofCap);

  // Gloss-black panoramic sunroof panel inset
  const sunroof = new THREE.Mesh(track(new THREE.BoxGeometry(1.06, 0.018, 0.92)), blackOpticsMat);
  sunroof.position.set(0, 1.442, 0.24);
  sunroof.rotation.x = 0.02;
  body.add(sunroof);

  // Iconic Black Optics Avant Roof Rails running along both edges
  const railGeo = track(new THREE.BoxGeometry(0.05, 0.055, 1.72));
  for (const sx of [-0.62, 0.62]) {
    const rail = new THREE.Mesh(railGeo, blackOpticsMat);
    rail.position.set(sx, 1.435, 0.64);
    rail.rotation.x = 0.045;
    body.add(rail);
  }

  // Painted shark-fin roof antenna
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.08, 0);
  finShape.lineTo(0.09, 0.095);
  finShape.lineTo(0.11, 0);
  finShape.closePath();
  const finGeo = track(new THREE.ExtrudeGeometry(finShape, { depth: 0.036, bevelEnabled: false }));
  finGeo.translate(0, 0, -0.018);
  finGeo.rotateY(-Math.PI / 2);
  const fin = new THREE.Mesh(finGeo, blackOpticsMat);
  fin.position.set(0, 1.385, 1.24);
  body.add(fin);

  // Gloss-black RS Avant Roof-Edge Tailgate Spoiler (signature sporty wagon silhouette!)
  const spGeo = track(new THREE.BoxGeometry(1.48, 0.068, 0.34));
  const spoiler = new THREE.Mesh(spGeo, blackOpticsMat);
  spoiler.position.set(0, 1.365, 1.66);
  spoiler.rotation.x = 0.14;
  spoiler.castShadow = true;
  body.add(spoiler);

  // Side pillars (A-pillar painted, B/C gloss-black, bold sloped D-pillar painted!)
  const aPillarGeo = track(new THREE.BoxGeometry(0.068, 0.6, 0.08));
  const bPillarGeo = track(new THREE.BoxGeometry(0.048, 0.5, 0.09));
  const cPillarGeo = track(new THREE.BoxGeometry(0.052, 0.48, 0.11));
  const dPillarGeo = track(new THREE.BoxGeometry(0.075, 0.66, 0.24));

  for (const sx of [-1, 1]) {
    const aP = new THREE.Mesh(aPillarGeo, nardoPaintMat);
    aP.position.set(sx * 0.755, 1.13, -0.49);
    aP.rotation.x = 0.72;
    aP.rotation.z = sx * -0.14;
    body.add(aP);

    const bP = new THREE.Mesh(bPillarGeo, blackOpticsMat);
    bP.position.set(sx * 0.778, 1.15, 0.16);
    bP.rotation.z = sx * -0.1;
    body.add(bP);

    const cP = new THREE.Mesh(cPillarGeo, blackOpticsMat);
    cP.position.set(sx * 0.772, 1.13, 0.94);
    cP.rotation.z = sx * -0.11;
    body.add(cP);

    const dP = new THREE.Mesh(dPillarGeo, nardoPaintMat);
    dP.position.set(sx * 0.745, 1.12, 1.72);
    dP.rotation.x = -0.86;
    dP.rotation.z = sx * -0.12;
    body.add(dP);
  }

  // Windshield wipers resting neatly at cowl
  const wiperGeo = track(new THREE.BoxGeometry(0.48, 0.018, 0.024));
  for (const wx of [-0.28, 0.24]) {
    const w = new THREE.Mesh(wiperGeo, blackOpticsMat);
    w.position.set(wx, 0.9, -0.74);
    w.rotation.y = 0.18;
    body.add(w);
  }

  // 3. Aggressive RS6 Flared Widebody Fenders (+40mm muscular stance per side!)
  const archShape = new THREE.Shape();
  archShape.absarc(0, 0, 0.545, 0, Math.PI, false);
  archShape.absarc(0, 0, 0.39, Math.PI, 0, true);
  archShape.closePath();

  const archGeo = track(
    new THREE.ExtrudeGeometry(archShape, {
      depth: 0.155,
      bevelEnabled: true,
      bevelThickness: 0.036,
      bevelSize: 0.026,
      bevelSegments: 2,
      curveSegments: 18,
    }),
  );
  archGeo.translate(0, 0, -0.0775);
  archGeo.rotateY(Math.PI / 2);
  archGeo.computeVertexNormals();

  const flareCoords: [number, number, number][] = [
    [-0.955, 0.37, -1.32],
    [0.955, 0.37, -1.32],
    [-0.955, 0.37, 1.28],
    [0.955, 0.37, 1.28],
  ];
  for (const [fx, fy, fz] of flareCoords) {
    const flare = new THREE.Mesh(archGeo, nardoPaintMat);
    flare.position.set(fx, fy, fz);
    flare.castShadow = true;
    flare.receiveShadow = true;
    body.add(flare);
  }

  // Sculpted gloss-black RS rocker side skirts
  const skirtGeo = track(new THREE.BoxGeometry(0.145, 0.11, 1.62));
  for (const sx of [-0.955, 0.955]) {
    const skirt = new THREE.Mesh(skirtGeo, blackOpticsMat);
    skirt.position.set(sx, 0.285, -0.02);
    body.add(skirt);
  }

  // Gloss-black side mirror caps on sleek stalks
  const stalkGeo = track(new THREE.BoxGeometry(0.11, 0.03, 0.045));
  const mirrorCapGeo = track(new THREE.BoxGeometry(0.19, 0.095, 0.14));
  for (const sx of [-1, 1]) {
    const stalk = new THREE.Mesh(stalkGeo, blackOpticsMat);
    stalk.position.set(sx * 0.94, 0.92, -0.56);
    stalk.rotation.z = sx * 0.22;
    body.add(stalk);
    const cap = new THREE.Mesh(mirrorCapGeo, blackOpticsMat);
    cap.position.set(sx * 1.03, 0.95, -0.58);
    body.add(cap);
  }

  // 4. Unmistakable Audi RS6 Front End: Huge Singleframe Grille, Side Intakes & Angular Laser LED Headlights
  const grilleShape = new THREE.Shape();
  grilleShape.moveTo(-0.56, 0.28);
  grilleShape.lineTo(0.56, 0.28);
  grilleShape.lineTo(0.68, 0.0);
  grilleShape.lineTo(0.52, -0.2);
  grilleShape.lineTo(-0.52, -0.2);
  grilleShape.lineTo(-0.68, 0.0);
  grilleShape.closePath();

  const grilleGeo = track(new THREE.ExtrudeGeometry(grilleShape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.01, bevelSegments: 1 }));
  const grille = new THREE.Mesh(grilleGeo, blackOpticsMat);
  grille.position.set(0, 0.49, -2.23);
  body.add(grille);

  // Red RS rhombus badge on front grille
  const rsFrontBadge = new THREE.Mesh(track(new THREE.BoxGeometry(0.055, 0.032, 0.02)), caliperMat);
  rsFrontBadge.position.set(0.36, 0.56, -2.245);
  rsFrontBadge.rotation.z = 0.18;
  body.add(rsFrontBadge);

  // Large angular RS trapezoidal side air intakes + gloss-black front splitter blade
  const intakeGeo = track(new THREE.BoxGeometry(0.36, 0.24, 0.08));
  for (const sx of [-1, 1]) {
    const intake = new THREE.Mesh(intakeGeo, blackOpticsMat);
    intake.position.set(sx * 0.82, 0.44, -2.18);
    intake.rotation.y = sx * -0.18;
    body.add(intake);
  }

  const splitterGeo = track(new THREE.BoxGeometry(2.04, 0.042, 0.26));
  const splitter = new THREE.Mesh(splitterGeo, blackOpticsMat);
  splitter.position.set(0, 0.245, -2.16);
  body.add(splitter);

  // HD Matrix LED Laser Headlights: smoked bezel, chrome trim, dual DRL blade, 3 projector cubes, ice-blue laser line & lens flares
  const headHousingGeo = track(new THREE.BoxGeometry(0.49, 0.128, 0.095));
  const chromeTrimGeo = track(new THREE.BoxGeometry(0.505, 0.012, 0.04));
  const drlBottomGeo = track(new THREE.BoxGeometry(0.45, 0.022, 0.028));
  const drlWingGeo = track(new THREE.BoxGeometry(0.16, 0.02, 0.028));
  const drlDividerGeo = track(new THREE.BoxGeometry(0.018, 0.056, 0.028));
  const projCubeGeo = track(new THREE.BoxGeometry(0.072, 0.048, 0.032));
  const laserLineGeo = track(new THREE.BoxGeometry(0.016, 0.052, 0.034));
  const lensGlassGeo = track(new THREE.BoxGeometry(0.48, 0.118, 0.012));

  const lensGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xe6f2ff,
      metalness: 0.08,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );

  const flareMat = track(
    new THREE.SpriteMaterial({
      map: textures.headlightFlareMap,
      color: 0xe8f4ff,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
    }),
  );

  for (const sx of [-1, 1]) {
    const lampGroup = new THREE.Group();
    lampGroup.position.set(sx * 0.74, 0.72, -2.145);
    lampGroup.rotation.y = sx * -0.17;
    lampGroup.rotation.z = sx * -0.045;

    // Deep smoked housing bezel
    const h = new THREE.Mesh(headHousingGeo, blackOpticsMat);
    lampGroup.add(h);

    // Thin chrome upper optical brow
    const topTrim = new THREE.Mesh(chromeTrimGeo, chromeMat);
    topTrim.position.set(0, 0.058, -0.038);
    lampGroup.add(topTrim);

    // Signature lower LED DRL blade + outer angled wing
    const drlLower = new THREE.Mesh(drlBottomGeo, drlMat);
    drlLower.position.set(0, -0.038, -0.044);
    lampGroup.add(drlLower);

    const drlWing = new THREE.Mesh(drlWingGeo, drlMat);
    drlWing.position.set(sx * 0.165, 0.012, -0.044);
    drlWing.rotation.z = sx * 0.42;
    lampGroup.add(drlWing);

    // Vertical segmented LED tick dividers (signature Matrix DRL dashes)
    for (const dx of [-0.14, -0.045, 0.05]) {
      const tick = new THREE.Mesh(drlDividerGeo, drlMat);
      tick.position.set(sx * dx, -0.012, -0.045);
      tick.rotation.z = sx * 0.22;
      lampGroup.add(tick);
    }

    // Three discrete Matrix LED projector cubes inside smoked housing
    for (const px of [-0.125, -0.015, 0.095]) {
      const cube = new THREE.Mesh(projCubeGeo, drlMat);
      cube.position.set(sx * px, 0.016, -0.04);
      lampGroup.add(cube);
    }

    // Signature ice-blue Laser Light accent strip between main projectors
    const laserBar = new THREE.Mesh(laserLineGeo, laserAccentMat);
    laserBar.position.set(sx * 0.04, 0.018, -0.043);
    laserBar.rotation.z = sx * 0.18;
    lampGroup.add(laserBar);

    // Clear polycarbonate outer headlight lens cover
    const glassCover = new THREE.Mesh(lensGlassGeo, lensGlassMat);
    glassCover.position.set(0, 0, -0.058);
    lampGroup.add(glassCover);

    // Anamorphic starburst lens flare sprite floating right at main projector
    const flare = new THREE.Sprite(flareMat);
    flare.position.set(sx * 0.02, 0.012, -0.14);
    flare.scale.set(0.95, 0.48, 1);
    lampGroup.add(flare);

    body.add(lampGroup);
  }

  // 5. Unmistakable Audi RS6 Rear End: Full-Width LED Light Bar, Diffuser & MASSIVE Oval RS Exhausts!
  const tailPanel = new THREE.Mesh(track(new THREE.BoxGeometry(1.9, 0.15, 0.06)), blackOpticsMat);
  tailPanel.position.set(0, 0.79, 2.2);
  body.add(tailPanel);

  // Full-width illuminated red RS LED tail strip + outer brake segments
  const centerLightBar = new THREE.Mesh(track(new THREE.BoxGeometry(1.84, 0.048, 0.04)), brakeLightMat);
  centerLightBar.position.set(0, 0.79, 2.23);
  body.add(centerLightBar);

  const outerTailGeo = track(new THREE.BoxGeometry(0.54, 0.088, 0.045));
  for (const sx of [-1, 1]) {
    const tL = new THREE.Mesh(outerTailGeo, tailLightMat);
    tL.position.set(sx * 0.64, 0.79, 2.234);
    body.add(tL);
  }

  // Tiny rear red RS badge
  const rsRearBadge = new THREE.Mesh(track(new THREE.BoxGeometry(0.065, 0.034, 0.02)), caliperMat);
  rsRearBadge.position.set(-0.56, 0.67, 2.24);
  rsRearBadge.rotation.z = 0.18;
  body.add(rsRearBadge);

  // Gloss-black RS Rear Diffuser + vertical aero fins
  const diffuser = new THREE.Mesh(track(new THREE.BoxGeometry(1.86, 0.22, 0.18)), blackOpticsMat);
  diffuser.position.set(0, 0.34, 2.155);
  body.add(diffuser);
  const finStrakeGeo = track(new THREE.BoxGeometry(0.028, 0.16, 0.22));
  for (const sx of [-0.32, -0.1, 0.1, 0.32]) {
    const st = new THREE.Mesh(finStrakeGeo, blackOpticsMat);
    st.position.set(sx, 0.32, 2.18);
    body.add(st);
  }

  // Rear & Front License Plates "MDRIFT"
  const plateGeo = track(new THREE.PlaneGeometry(0.54, 0.13));
  const rPlate = new THREE.Mesh(plateGeo, plateMat);
  rPlate.position.set(0, 0.56, 2.248);
  body.add(rPlate);
  const fPlate = new THREE.Mesh(plateGeo, plateMat);
  fPlate.position.set(0, 0.44, -2.268);
  fPlate.rotation.y = Math.PI;
  body.add(fPlate);

  // Iconic HUGE Twin Oval RS6 Exhaust Pipes + hidden backfire flames!
  const ovalExhaustGeo = track(new THREE.CylinderGeometry(0.088, 0.094, 0.22, 20));
  ovalExhaustGeo.rotateX(Math.PI / 2);
  ovalExhaustGeo.scale(1.42, 0.86, 1.0); // authentic wide RS oval shape!

  const ovalHoleGeo = track(new THREE.CylinderGeometry(0.072, 0.072, 0.04, 18));
  ovalHoleGeo.rotateX(Math.PI / 2);
  ovalHoleGeo.scale(1.38, 0.84, 1.0);

  const flameGeo = track(new THREE.ConeGeometry(0.11, 0.44, 10));
  flameGeo.rotateX(Math.PI / 2);
  const flameMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffa62b,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );

  const exhaustFlames: THREE.Mesh[] = [];
  for (const ex of [-0.62, 0.62]) {
    const pipe = new THREE.Mesh(ovalExhaustGeo, chromeMat);
    pipe.position.set(ex, 0.31, 2.2);
    body.add(pipe);
    const hole = new THREE.Mesh(ovalHoleGeo, rubberMat);
    hole.position.set(ex, 0.31, 2.3);
    body.add(hole);

    const flame = new THREE.Mesh(flameGeo, flameMat);
    flame.position.set(ex, 0.31, 2.48);
    flame.visible = false;
    body.add(flame);
    exhaustFlames.push(flame);
  }

  // Real dynamic HD Matrix LED SpotLights lighting wet mountain tarmac, guardrails & signs
  const createSpot = (xOffset: number) => {
    const spot = new THREE.SpotLight(0xedf5ff, 14.5, 92, Math.PI / 5.2, 0.62, 1.2);
    spot.position.set(xOffset, 0.72, -2.22);
    spot.target.position.set(xOffset * 1.15, -0.55, -34);
    body.add(spot);
    body.add(spot.target);
    return spot;
  };
  const headlightLeft = createSpot(-0.72);
  const headlightRight = createSpot(0.72);

  // Soft Fresnel Volumetric Matrix LED Light Beams (zero hard cone edges from any camera angle!)
  const createBeamShaderMat = (baseColor: THREE.Color, opacity: number) =>
    track(
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: baseColor },
          uOpacity: { value: opacity },
        },
        vertexShader: `
          varying vec2 vUv;
          varying vec3 vViewNormal;
          varying vec3 vViewDir;
          void main() {
            vUv = uv;
            vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
            vViewNormal = normalize(normalMatrix * normal);
            vViewDir = normalize(-mvPos.xyz);
            gl_Position = projectionMatrix * mvPos;
          }
        `,
        fragmentShader: `
          uniform vec3 uColor;
          uniform float uOpacity;
          varying vec2 vUv;
          varying vec3 vViewNormal;
          varying vec3 vViewDir;
          void main() {
            // vUv.y = 1.0 at lens opening -> 0.0 at far tip
            float distFade = pow(clamp(vUv.y, 0.0, 1.0), 1.9);
            float lensFade = smoothstep(0.0, 0.11, 1.0 - vUv.y);
            // Smooth view-angle Fresnel hides silhouette cone edges completely
            float ndv = abs(dot(normalize(vViewNormal), normalize(vViewDir)));
            float edgeSoft = pow(ndv, 2.35);
            float alpha = distFade * lensFade * edgeSoft * uOpacity;
            gl_FragColor = vec4(uColor * alpha, alpha);
          }
        `,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.FrontSide,
      }),
    );

  // Outer wide low-beam wash
  const outerBeamGeo = track(new THREE.CylinderGeometry(0.14, 3.3, 25, 24, 1, true));
  outerBeamGeo.translate(0, -12.5, 0);
  outerBeamGeo.rotateX(Math.PI / 2);
  const outerBeamMat = createBeamShaderMat(new THREE.Color(0xcde6ff), 0.115);

  // Inner focused cool-ice Laser high-beam core
  const innerBeamGeo = track(new THREE.CylinderGeometry(0.07, 1.25, 20, 18, 1, true));
  innerBeamGeo.translate(0, -10.0, 0);
  innerBeamGeo.rotateX(Math.PI / 2);
  const innerBeamMat = createBeamShaderMat(new THREE.Color(0xeef8ff), 0.14);

  const headlightBeams: THREE.Mesh[] = [];
  for (const bx of [-0.72, 0.72]) {
    const outer = new THREE.Mesh(outerBeamGeo, outerBeamMat);
    outer.position.set(bx, 0.7, -2.26);
    outer.rotation.x = -0.04;
    outer.rotation.y = bx > 0 ? -0.025 : 0.025;
    body.add(outer);

    const inner = new THREE.Mesh(innerBeamGeo, innerBeamMat);
    inner.position.set(bx, 0.7, -2.26);
    inner.rotation.x = -0.035;
    inner.rotation.y = bx > 0 ? -0.02 : 0.02;
    body.add(inner);

    headlightBeams.push(outer, inner);
  }

  // 6. 22" RS 5-V-Spoke Machined Wheels + Wide Low-Profile Tires + Drilled Rotors & Red 6-Piston Calipers!
  const tireProfile = [
    new THREE.Vector2(0.255, -0.15),
    new THREE.Vector2(0.322, -0.156),
    new THREE.Vector2(0.352, -0.136),
    new THREE.Vector2(0.362, -0.075),
    new THREE.Vector2(0.364, 0.0),
    new THREE.Vector2(0.362, 0.075),
    new THREE.Vector2(0.352, 0.136),
    new THREE.Vector2(0.322, 0.156),
    new THREE.Vector2(0.255, 0.15),
  ];
  const tireGeo = track(new THREE.LatheGeometry(tireProfile, 28));
  tireGeo.rotateZ(Math.PI / 2);
  tireGeo.computeVertexNormals();

  // Concave dark anthracite wheel barrel with diamond-cut rim flange
  const barrelProfile = [
    new THREE.Vector2(0.21, -0.135),
    new THREE.Vector2(0.26, -0.135),
    new THREE.Vector2(0.26, 0.15),
    new THREE.Vector2(0.242, 0.154),
    new THREE.Vector2(0.228, 0.105),
    new THREE.Vector2(0.16, 0.082),
    new THREE.Vector2(0.06, 0.095),
  ];
  const barrelGeo = track(new THREE.LatheGeometry(barrelProfile, 24));
  barrelGeo.rotateZ(Math.PI / 2);
  barrelGeo.computeVertexNormals();

  // 5 Twin V-spokes (10 sculpted diamond-cut arms)
  const spokeGeo = track(new THREE.BoxGeometry(0.032, 0.21, 0.028));
  const rotorGeo = track(new THREE.CylinderGeometry(0.195, 0.195, 0.026, 20));
  rotorGeo.rotateZ(Math.PI / 2);
  const caliperGeo = track(new THREE.BoxGeometry(0.06, 0.13, 0.085));
  const capGeo = track(new THREE.CylinderGeometry(0.048, 0.048, 0.08, 12));
  capGeo.rotateZ(Math.PI / 2);

  const wheelSpinMeshes: THREE.Mesh[] = [];
  const makeWheel = (wx: number, wz: number) => {
    const isRight = wx > 0;
    const pivot = new THREE.Group();
    pivot.position.set(wx, 0.36, wz);

    // Big red RS caliper mounted to upright
    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(isRight ? -0.02 : 0.02, 0.04, wz < 0 ? 0.125 : -0.125);
    pivot.add(caliper);

    const tire = new THREE.Mesh(tireGeo, rubberMat);
    tire.castShadow = true;

    const barrel = new THREE.Mesh(barrelGeo, rimInnerMat);
    if (isRight) barrel.rotation.y = Math.PI; // dish faces OUTWARD on both sides!
    tire.add(barrel);

    // 5 signature RS V-spoke pairs
    const spokeX = isRight ? 0.105 : -0.105;
    for (let i = 0; i < 5; i++) {
      const baseAngle = (i / 5) * Math.PI * 2;
      for (const delta of [-0.17, 0.17]) {
        const a = baseAngle + delta;
        const spoke = new THREE.Mesh(spokeGeo, rimFaceMat);
        spoke.position.set(spokeX, Math.cos(a) * 0.142, Math.sin(a) * 0.142);
        spoke.rotation.x = a - delta * 0.5;
        tire.add(spoke);
      }
    }

    const cap = new THREE.Mesh(capGeo, blackOpticsMat);
    cap.position.set(isRight ? 0.122 : -0.122, 0, 0);
    tire.add(cap);

    const rotor = new THREE.Mesh(rotorGeo, rotorMat);
    tire.add(rotor);

    pivot.add(tire);
    root.add(pivot);
    wheelSpinMeshes.push(tire);
    return pivot;
  };

  const fl = makeWheel(-0.92, -1.32);
  const fr = makeWheel(0.92, -1.32);
  makeWheel(-0.92, 1.28);
  makeWheel(0.92, 1.28);

  // 7. Grounded soft radial contact shadow plane directly beneath car
  const shadowGeo = track(new THREE.PlaneGeometry(3.35, 5.6));
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
  contactShadow.position.set(0, 0.055, 0);
  root.add(contactShadow);

  const applyStyle = (style: CarStyleConfig) => {
    nardoPaintMat.color.setHex(style.paintHex);
    nardoPaintMat.metalness = style.paintMetalness;
    nardoPaintMat.roughness = style.paintRoughness;
    rimFaceMat.color.setHex(style.rimHex);
    rimInnerMat.color.setHex(style.innerRimHex);
    caliperMat.color.setHex(style.caliperHex);
  };

  const setNightHeadlights = (mode: 'sunset' | 'day' | 'night') => {
    const isNight = mode === 'night';
    const isDay = mode === 'day';
    headlightLeft.intensity = isNight ? 18 : isDay ? 0 : 4.5;
    headlightRight.intensity = isNight ? 18 : isDay ? 0 : 4.5;
    headlightLeft.distance = isNight ? 110 : 42;
    headlightRight.distance = isNight ? 110 : 42;
    outerBeamMat.uniforms.uOpacity.value = isNight ? 0.24 : isDay ? 0.0 : 0.115;
    innerBeamMat.uniforms.uOpacity.value = isNight ? 0.28 : isDay ? 0.0 : 0.14;
    headlightBeams.forEach((b) => {
      b.visible = !isDay;
    });
  };

  return {
    root,
    body,
    frontWheels: [fl, fr],
    wheelSpinMeshes,
    brakeLightMat,
    tailLightMat,
    exhaustFlames,
    headlightLeft,
    headlightRight,
    headlightBeams,
    contactShadow,
    updateDriver,
    applyStyle,
    setNightHeadlights,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

export interface GhostCarRig {
  root: THREE.Group;
  body: THREE.Group;
  dispose: () => void;
}

export function createGhostCar(source: RallyCarRig): GhostCarRig {
  const disposables: { dispose: () => void }[] = [];
  const keep = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  // Silky translucent cyan-blue Fresnel hologram shader — follows every sculpted RS6 curve with zero blocky edges!
  const ghostBodyMat = keep(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x38bdf8) },
        uRimColor: { value: new THREE.Color(0xbae6fd) },
        uBaseAlpha: { value: 0.1 },
        uRimAlpha: { value: 0.56 },
      },
      vertexShader: `
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalView = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform vec3 uRimColor;
        uniform float uBaseAlpha;
        uniform float uRimAlpha;
        varying vec3 vNormalView;
        varying vec3 vViewDir;
        void main() {
          float ndv = abs(dot(normalize(vNormalView), normalize(vViewDir)));
          float fresnel = pow(1.0 - clamp(ndv, 0.0, 1.0), 2.15);
          vec3 col = mix(uColor, uRimColor, fresnel * 0.85);
          float alpha = mix(uBaseAlpha, uRimAlpha, fresnel);
          gl_FragColor = vec4(col, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );

  // Softer translucent shader for wheels so arches stay crisp & readable
  const ghostWheelMat = keep(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0x0ea5e9) },
        uRimColor: { value: new THREE.Color(0x7dd3fc) },
        uBaseAlpha: { value: 0.14 },
        uRimAlpha: { value: 0.42 },
      },
      vertexShader: ghostBodyMat.vertexShader,
      fragmentShader: ghostBodyMat.fragmentShader,
      transparent: true,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );

  // Crisp glowing lightbar accent for easy tracking ahead at sunset, day, and night
  const ghostTailMat = keep(
    new THREE.MeshBasicMaterial({
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
  );

  const skipSet = new Set<THREE.Object3D>([
    source.headlightLeft,
    source.headlightLeft.target,
    source.headlightRight,
    source.headlightRight.target,
    source.contactShadow,
    ...source.headlightBeams,
    ...source.exhaustFlames,
  ]);
  const wheelSet = new Set<THREE.Object3D>(source.wheelSpinMeshes);

  const cloneRecursive = (node: THREE.Object3D, inWheel: boolean): THREE.Object3D | null => {
    if (skipSet.has(node)) return null;
    if (node instanceof THREE.Light || node instanceof THREE.Sprite) return null;

    let copy: THREE.Object3D;
    if (node instanceof THREE.Mesh) {
      const origMat = node.material;
      const isTail =
        origMat === source.tailLightMat || origMat === source.brakeLightMat;
      const targetMat = isTail ? ghostTailMat : inWheel ? ghostWheelMat : ghostBodyMat;
      const meshCopy = new THREE.Mesh(node.geometry, targetMat);
      meshCopy.castShadow = false;
      meshCopy.receiveShadow = false;
      meshCopy.renderOrder = isTail ? 6 : 5;
      copy = meshCopy;
    } else if (node instanceof THREE.Group) {
      copy = new THREE.Group();
    } else {
      return null;
    }

    copy.position.copy(node.position);
    copy.quaternion.copy(node.quaternion);
    copy.scale.copy(node.scale);

    const nextInWheel = inWheel || wheelSet.has(node);
    for (const child of node.children) {
      const clonedChild = cloneRecursive(child, nextInWheel);
      if (clonedChild) {
        copy.add(clonedChild);
      }
    }
    return copy;
  };

  const root = new THREE.Group();
  let body = new THREE.Group();

  for (const child of source.root.children) {
    if (skipSet.has(child)) continue;
    const cloned = cloneRecursive(child, wheelSet.has(child));
    if (!cloned) continue;
    if (child === source.body && cloned instanceof THREE.Group) {
      body = cloned;
    }
    root.add(cloned);
  }

  root.visible = false;
  return {
    root,
    body,
    dispose: () => disposables.forEach((d) => d.dispose()),
  };
}
