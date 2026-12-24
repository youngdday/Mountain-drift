import * as THREE from 'three';
import type { ProceduralTextures } from './textures';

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
      color: 0x0b131c,
      metalness: 0.22,
      roughness: 0.04,
      clearcoat: 1.0,
      clearcoatRoughness: 0.02,
      reflectivity: 1.0,
      transparent: true,
      opacity: 0.9,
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
      color: 0xf4f9ff,
      emissive: 0xdbeeff,
      emissiveIntensity: 3.1,
      roughness: 0.08,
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
  body.add(cabin);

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

  // Sharp C8 RS6 Matrix LED Headlights + glowing white DRL blade signature!
  const headHousingGeo = track(new THREE.BoxGeometry(0.46, 0.115, 0.08));
  const drlBarGeo = track(new THREE.BoxGeometry(0.44, 0.028, 0.03));
  for (const sx of [-1, 1]) {
    const h = new THREE.Mesh(headHousingGeo, blackOpticsMat);
    h.position.set(sx * 0.74, 0.72, -2.145);
    h.rotation.y = sx * -0.16;
    h.rotation.z = sx * -0.04;
    body.add(h);

    const drl = new THREE.Mesh(drlBarGeo, drlMat);
    drl.position.set(sx * 0.74, 0.695, -2.188);
    drl.rotation.y = sx * -0.16;
    drl.rotation.z = sx * -0.04;
    body.add(drl);

    const proj = new THREE.Mesh(track(new THREE.BoxGeometry(0.11, 0.055, 0.03)), drlMat);
    proj.position.set(sx * 0.68, 0.735, -2.186);
    proj.rotation.y = sx * -0.16;
    body.add(proj);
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

  // Real dynamic headlights (bright cool-white Matrix LEDs lighting the wet mountain tarmac)
  const createSpot = (xOffset: number) => {
    const spot = new THREE.SpotLight(0xeef6ff, 7.8, 66, Math.PI / 4.9, 0.5, 1.28);
    spot.position.set(xOffset, 0.7, -2.18);
    spot.target.position.set(xOffset * 1.4, -0.5, -26);
    body.add(spot);
    body.add(spot.target);
    return spot;
  };
  const headlightLeft = createSpot(-0.66);
  const headlightRight = createSpot(0.66);

  // Subtle volumetric Matrix LED rain cones
  const beamGeo = track(new THREE.ConeGeometry(2.8, 17, 14, 1, true));
  beamGeo.translate(0, -8.5, 0);
  beamGeo.rotateX(Math.PI / 2);
  const beamMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xdbeeff,
      transparent: true,
      opacity: 0.048,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const lBeam = new THREE.Mesh(beamGeo, beamMat);
  lBeam.position.set(-0.66, 0.68, -2.22);
  body.add(lBeam);
  const rBeam = new THREE.Mesh(beamGeo, beamMat);
  rBeam.position.set(0.66, 0.68, -2.22);
  body.add(rBeam);
  const headlightBeams = [lBeam, rBeam];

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
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
