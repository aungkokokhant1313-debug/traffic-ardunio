import * as THREE from 'three';
import { createEmergencyRoofTexture } from '../scene/textures.js';

// Cached shared materials & textures for fast spawning and crisp performance
const shared = {
  tireMat: new THREE.MeshStandardMaterial({ color: 0x1b1f26, roughness: 0.9, metalness: 0.05 }),
  rimMat: new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.3, metalness: 0.78 }),
  glassMat: new THREE.MeshStandardMaterial({
    color: 0x1e2d3d,
    roughness: 0.14,
    metalness: 0.72
  }),
  darkTrimMat: new THREE.MeshStandardMaterial({ color: 0x202630, roughness: 0.6, metalness: 0.2 }),
  chromeMat: new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.22, metalness: 0.85 }),
  headlightMat: new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 1.1,
    roughness: 0.15
  }),
  ambulanceRoofTex: null,
  policeRoofTex: null
};

function getEmergencyTextures() {
  if (!shared.ambulanceRoofTex) {
    shared.ambulanceRoofTex = createEmergencyRoofTexture('ambulance');
    shared.policeRoofTex = createEmergencyRoofTexture('police');
  }
  return shared;
}

const CAR_PALETTE = [
  0xdc2626, // crimson
  0x2563eb, // royal blue
  0xe2e8f0, // pearl silver
  0x0f766e, // teal
  0xd97706, // amber gold
  0x475569, // graphite metallic
  0x15803d, // forest green
  0x7c3aed, // deep indigo
  0xf8fafc, // polar white
  0x991b1b, // burgundy
  0x1e293b, // obsidian black
  0xca8a04, // taxi yellow
  0x0369a1, // ocean blue
  0x78716c, // champagne gray
  0xea580c, // copper orange
  0x3f6212  // olive metallic
];

const BUS_PALETTE = [0xf59e0b, 0x2563eb, 0xdc2626, 0x059669, 0x0284c7, 0x475569];

const TRUCK_CARGO_COLORS = [0xf1f5f9, 0xdbeafe, 0xfef3c7, 0xe2e8f0, 0xd1fae5];

function createWheel(radius = 0.34, width = 0.24) {
  const wheelGroup = new THREE.Group();
  const tire = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, width, 16),
    shared.tireMat
  );
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  wheelGroup.add(tire);

  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.58, radius * 0.58, width + 0.02, 10),
    shared.rimMat
  );
  rim.rotation.z = Math.PI / 2;
  wheelGroup.add(rim);

  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(radius * 0.18, radius * 0.18, width + 0.04, 8),
    shared.darkTrimMat
  );
  hub.rotation.z = Math.PI / 2;
  wheelGroup.add(hub);

  return wheelGroup;
}

function createBrakeMat() {
  return new THREE.MeshStandardMaterial({
    color: 0x991b1b,
    emissive: 0xff1e1e,
    emissiveIntensity: 0.35,
    roughness: 0.25
  });
}

function addLightBar(parent, y, z) {
  const barGroup = new THREE.Group();
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.08, 0.26), shared.darkTrimMat);
  barGroup.add(base);

  const redFlashMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff1111,
    emissiveIntensity: 2.2,
    roughness: 0.15
  });
  const blueFlashMat = new THREE.MeshStandardMaterial({
    color: 0x2563eb,
    emissive: 0x1d4ed8,
    emissiveIntensity: 0.2,
    roughness: 0.15
  });

  const leftLens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.22), redFlashMat);
  leftLens.position.set(-0.31, 0.09, 0);
  barGroup.add(leftLens);

  const centerLens = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.22), shared.chromeMat);
  centerLens.position.set(0, 0.09, 0);
  barGroup.add(centerLens);

  const rightLens = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.22), blueFlashMat);
  rightLens.position.set(0.31, 0.09, 0);
  barGroup.add(rightLens);

  barGroup.position.set(0, y, z);
  parent.add(barGroup);
  return { redFlashMat, blueFlashMat };
}

/**
 * All vehicle models are built facing +Z (front at +halfLen, rear at -halfLen)
 * with tires resting precisely on y = 0.
 */
export function createVehicleMesh(type) {
  switch (type) {
    case 'bus':
      return createBus();
    case 'truck':
      return createTruck();
    case 'motorcycle':
      return createMotorcycle();
    case 'ambulance':
      return createAmbulance();
    case 'police':
      return createPoliceCar();
    case 'suv':
      return createCar(true);
    case 'car':
    default:
      return createCar(false);
  }
}

function createCar(isSUV = false) {
  const group = new THREE.Group();
  const wheels = [];
  const brakeMat = createBrakeMat();

  const color = CAR_PALETTE[Math.floor(Math.random() * CAR_PALETTE.length)];
  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.28,
    metalness: 0.42
  });

  const len = isSUV ? 4.55 : 4.35;
  const width = isSUV ? 1.92 : 1.82;
  const wheelR = isSUV ? 0.37 : 0.33;

  // Lower sculpted chassis skirt
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.56, len - 0.18),
    bodyMat
  );
  lower.position.set(0, wheelR + 0.25, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  // Tapered nose / front hood
  const hood = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.08, 0.22, 1.35),
    bodyMat
  );
  hood.position.set(0, wheelR + 0.56, len * 0.27);
  hood.rotation.x = 0.08;
  hood.castShadow = true;
  group.add(hood);

  // Rear deck / trunk
  const trunk = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.08, 0.2, 0.95),
    bodyMat
  );
  trunk.position.set(0, wheelR + 0.56, -len * 0.33);
  trunk.castShadow = true;
  group.add(trunk);

  // Cabin greenhouse (distinct roof + sloped windshields)
  const cabinLen = isSUV ? 2.55 : 1.98;
  const cabinH = isSUV ? 0.68 : 0.56;
  const cabinZ = isSUV ? -0.35 : -0.18;

  const cabinGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.24, cabinH, cabinLen),
    shared.glassMat
  );
  cabinGlass.position.set(0, wheelR + 0.56 + cabinH * 0.48, cabinZ);
  cabinGlass.castShadow = true;
  group.add(cabinGlass);

  // Roof cap on top of cabin
  const roofCap = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.28, 0.12, cabinLen - 0.24),
    bodyMat
  );
  roofCap.position.set(0, wheelR + 0.56 + cabinH + 0.02, cabinZ);
  roofCap.castShadow = true;
  group.add(roofCap);

  // Sloped front windshield glass pane
  const frontGlass = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.28, 0.07, 0.72),
    shared.glassMat
  );
  frontGlass.position.set(0, wheelR + 0.56 + cabinH * 0.5, cabinZ + cabinLen / 2 + 0.22);
  frontGlass.rotation.x = 0.72;
  group.add(frontGlass);

  // Front & rear dark bumpers + grille
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.22, 0.2), shared.darkTrimMat);
  frontBumper.position.set(0, wheelR + 0.06, len / 2 - 0.04);
  group.add(frontBumper);

  const grille = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.24, 0.08), shared.darkTrimMat);
  grille.position.set(0, wheelR + 0.3, len / 2 - 0.05);
  group.add(grille);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.22, 0.2), shared.darkTrimMat);
  rearBumper.position.set(0, wheelR + 0.06, -len / 2 + 0.04);
  group.add(rearBumper);

  // Side mirrors
  [-1, 1].forEach((side) => {
    const mirror = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.11, 0.14), bodyMat);
    mirror.position.set(side * (width / 2 + 0.06), wheelR + 0.72, 0.55);
    group.add(mirror);
  });

  // Headlights (+Z) and Taillights (-Z)
  [-1, 1].forEach((side) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), shared.headlightMat);
    hl.position.set(side * (width * 0.35), wheelR + 0.36, len / 2 - 0.05);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.15, 0.08), brakeMat);
    tl.position.set(side * (width * 0.35), wheelR + 0.38, -len / 2 + 0.05);
    group.add(tl);
  });

  // 4 rotating wheels
  const wheelOffsets = [
    [-width / 2 + 0.06, wheelR, len * 0.3],
    [width / 2 - 0.06, wheelR, len * 0.3],
    [-width / 2 + 0.06, wheelR, -len * 0.31],
    [width / 2 - 0.06, wheelR, -len * 0.31]
  ];
  wheelOffsets.forEach(([wx, wy, wz]) => {
    const w = createWheel(wheelR, 0.23);
    w.position.set(wx, wy, wz);
    group.add(w);
    wheels.push(w);
  });

  return {
    mesh: group,
    length: len,
    width,
    wheelRadius: wheelR,
    wheels,
    brakeMat,
    flashers: null
  };
}

function createBus() {
  const group = new THREE.Group();
  const wheels = [];
  const brakeMat = createBrakeMat();

  const len = 9.4;
  const width = 2.48;
  const height = 2.95;
  const wheelR = 0.48;

  const busBodyMat = new THREE.MeshStandardMaterial({
    color: BUS_PALETTE[Math.floor(Math.random() * BUS_PALETTE.length)],
    roughness: 0.35,
    metalness: 0.22
  });
  const whiteRoofMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    roughness: 0.45
  });
  const stripeMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.38
  });

  // Lower body panel
  const lower = new THREE.Mesh(
    new THREE.BoxGeometry(width, 1.05, len),
    busBodyMat
  );
  lower.position.set(0, wheelR + 0.56, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  // Transit blue belt stripe
  const stripe = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.03, 0.24, len + 0.02),
    stripeMat
  );
  stripe.position.set(0, wheelR + 0.85, 0);
  group.add(stripe);

  // Panoramic window band
  const windowBand = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.05, 1.05, len - 0.25),
    shared.glassMat
  );
  windowBand.position.set(0, wheelR + 1.6, 0.05);
  windowBand.castShadow = true;
  group.add(windowBand);

  // Structural window pillars along both sides
  for (let z = -3.8; z <= 3.8; z += 1.52) {
    const pillar = new THREE.Mesh(new THREE.BoxGeometry(width + 0.01, 1.06, 0.14), busBodyMat);
    pillar.position.set(0, wheelR + 1.6, z);
    group.add(pillar);
  }

  // Upper header & white roof
  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.04, 0.38, len - 0.1),
    whiteRoofMat
  );
  roof.position.set(0, wheelR + 2.3, 0);
  roof.castShadow = true;
  group.add(roof);

  // Rooftop HVAC AC units (great visual cue from overhead!)
  [-1.8, 1.5].forEach((zOff) => {
    const ac = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.24, 1.8),
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.6 })
    );
    ac.position.set(0, wheelR + 2.58, zOff);
    group.add(ac);
  });

  // Front LED route destination display
  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(1.45, 0.22, 0.08),
    new THREE.MeshStandardMaterial({
      color: 0xfbbf24,
      emissive: 0xf59e0b,
      emissiveIntensity: 1.0
    })
  );
  ledStrip.position.set(0, wheelR + 2.26, len / 2 - 0.02);
  group.add(ledStrip);

  // Bumpers, headlights & brake taillights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.28, 0.22), shared.darkTrimMat);
  frontBumper.position.set(0, wheelR + 0.08, len / 2 + 0.02);
  group.add(frontBumper);

  const rearBumper = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 0.28, 0.22), shared.darkTrimMat);
  rearBumper.position.set(0, wheelR + 0.08, -len / 2 - 0.02);
  group.add(rearBumper);

  [-1, 1].forEach((side) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.2, 0.08), shared.headlightMat);
    hl.position.set(side * 0.88, wheelR + 0.42, len / 2 + 0.01);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.24, 0.08), brakeMat);
    tl.position.set(side * 0.9, wheelR + 0.56, -len / 2 - 0.01);
    group.add(tl);
  });

  // 6 wheels (front steer axle + dual rear axles)
  const axleZs = [2.95, -2.1, -3.25];
  axleZs.forEach((wz) => {
    [-1, 1].forEach((side) => {
      const w = createWheel(wheelR, 0.3);
      w.position.set(side * (width / 2 - 0.08), wheelR, wz);
      group.add(w);
      wheels.push(w);
    });
  });

  return {
    mesh: group,
    length: len,
    width,
    wheelRadius: wheelR,
    wheels,
    brakeMat,
    flashers: null
  };
}

function createTruck() {
  const group = new THREE.Group();
  const wheels = [];
  const brakeMat = createBrakeMat();

  const len = 8.4;
  const width = 2.42;
  const wheelR = 0.46;

  const cabColors = [0x1e40af, 0xb91c1c, 0x334155, 0x0f766e, 0xea580c];
  const cabMat = new THREE.MeshStandardMaterial({
    color: cabColors[Math.floor(Math.random() * cabColors.length)],
    roughness: 0.34,
    metalness: 0.38
  });
  const cargoMat = new THREE.MeshStandardMaterial({
    color: TRUCK_CARGO_COLORS[Math.floor(Math.random() * TRUCK_CARGO_COLORS.length)],
    roughness: 0.62,
    metalness: 0.14
  });

  // Heavy steel chassis frame rails
  const frame = new THREE.Mesh(new THREE.BoxGeometry(width - 0.35, 0.32, len - 0.3), shared.darkTrimMat);
  frame.position.set(0, wheelR + 0.18, 0);
  group.add(frame);

  // Cargo box trailer (rear 5.6m)
  const cargoLen = 5.65;
  const cargoBox = new THREE.Mesh(new THREE.BoxGeometry(width, 2.35, cargoLen), cargoMat);
  cargoBox.position.set(0, wheelR + 1.5, -len / 2 + cargoLen / 2 + 0.1);
  cargoBox.castShadow = true;
  cargoBox.receiveShadow = true;
  group.add(cargoBox);

  // Metallic corner ribs on cargo box for realism
  const ribMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.4, metalness: 0.6 });
  for (let rz = -len / 2 + 0.45; rz <= -len / 2 + cargoLen - 0.25; rz += 1.25) {
    const rib = new THREE.Mesh(new THREE.BoxGeometry(width + 0.04, 2.32, 0.08), ribMat);
    rib.position.set(0, wheelR + 1.5, rz);
    group.add(rib);
  }

  // Forward Cab (front 2.3m)
  const cab = new THREE.Mesh(new THREE.BoxGeometry(width - 0.16, 1.88, 1.95), cabMat);
  cab.position.set(0, wheelR + 1.24, len / 2 - 1.35);
  cab.castShadow = true;
  cab.receiveShadow = true;
  group.add(cab);

  // Stepped truck nose / engine hood
  const hood = new THREE.Mesh(new THREE.BoxGeometry(width - 0.34, 0.96, 0.85), cabMat);
  hood.position.set(0, wheelR + 0.78, len / 2 - 0.35);
  hood.castShadow = true;
  group.add(hood);

  // Chrome radiator grille
  const grille = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.66, 0.08), shared.chromeMat);
  grille.position.set(0, wheelR + 0.78, len / 2 + 0.08);
  group.add(grille);

  // Cab windshield & side glass
  const windshield = new THREE.Mesh(new THREE.BoxGeometry(width - 0.32, 0.72, 0.08), shared.glassMat);
  windshield.position.set(0, wheelR + 1.65, len / 2 - 0.36);
  group.add(windshield);

  const sideWin = new THREE.Mesh(new THREE.BoxGeometry(width - 0.12, 0.66, 1.15), shared.glassMat);
  sideWin.position.set(0, wheelR + 1.65, len / 2 - 1.18);
  group.add(sideWin);

  // Chrome vertical exhaust stack behind cab
  const exhaust = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8), shared.chromeMat);
  exhaust.position.set(width / 2 - 0.1, wheelR + 1.85, len / 2 - 2.38);
  group.add(exhaust);

  // Headlights & Taillights
  [-1, 1].forEach((side) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.18, 0.08), shared.headlightMat);
    hl.position.set(side * 0.78, wheelR + 0.56, len / 2 + 0.08);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.18, 0.08), brakeMat);
    tl.position.set(side * 0.85, wheelR + 0.36, -len / 2 + 0.05);
    group.add(tl);
  });

  // 6 wheels (front steer + 2 rear drive axles)
  [len / 2 - 0.85, -len / 2 + 1.25, -len / 2 + 2.35].forEach((wz) => {
    [-1, 1].forEach((side) => {
      const w = createWheel(wheelR, 0.3);
      w.position.set(side * (width / 2 - 0.1), wheelR, wz);
      group.add(w);
      wheels.push(w);
    });
  });

  return {
    mesh: group,
    length: len,
    width,
    wheelRadius: wheelR,
    wheels,
    brakeMat,
    flashers: null
  };
}

function createMotorcycle() {
  const group = new THREE.Group();
  const wheels = [];
  const brakeMat = createBrakeMat();

  const len = 2.15;
  const width = 0.84;
  const wheelR = 0.32;

  const bikeColors = [0xef4444, 0x2563eb, 0x10b981, 0xf59e0b, 0x1e293b];
  const fairingMat = new THREE.MeshStandardMaterial({
    color: bikeColors[Math.floor(Math.random() * bikeColors.length)],
    roughness: 0.25,
    metalness: 0.5
  });

  // Front & rear slim wheels
  const frontWheel = createWheel(wheelR, 0.14);
  frontWheel.position.set(0, wheelR, 0.68);
  group.add(frontWheel);
  wheels.push(frontWheel);

  const rearWheel = createWheel(wheelR, 0.16);
  rearWheel.position.set(0, wheelR, -0.68);
  group.add(rearWheel);
  wheels.push(rearWheel);

  // Chassis, engine block, sculpted fuel tank & seat
  const engine = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.42, 0.72), shared.darkTrimMat);
  engine.position.set(0, wheelR + 0.18, -0.02);
  engine.castShadow = true;
  group.add(engine);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.28, 0.62), fairingMat);
  tank.position.set(0, wheelR + 0.52, 0.22);
  tank.rotation.x = 0.15;
  tank.castShadow = true;
  group.add(tank);

  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.14, 0.64), shared.darkTrimMat);
  seat.position.set(0, wheelR + 0.48, -0.34);
  group.add(seat);

  // Front fork & handlebars
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.78, 8), shared.chromeMat);
  fork.position.set(0, wheelR + 0.34, 0.56);
  fork.rotation.x = -0.36;
  group.add(fork);

  const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.74, 8), shared.darkTrimMat);
  handlebar.rotation.z = Math.PI / 2;
  handlebar.position.set(0, wheelR + 0.72, 0.42);
  group.add(handlebar);

  // Exhaust pipe
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.85, 8), shared.chromeMat);
  pipe.rotation.x = Math.PI / 2;
  pipe.position.set(0.22, wheelR + 0.05, -0.45);
  group.add(pipe);

  // Headlight & brake taillight
  const hl = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 10), shared.headlightMat);
  hl.position.set(0, wheelR + 0.56, 0.68);
  group.add(hl);

  const tl = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.08), brakeMat);
  tl.position.set(0, wheelR + 0.48, -0.82);
  group.add(tl);

  // Realistic Helmeted Rider seated on the motorcycle
  const rider = new THREE.Group();
  const jacketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2, metalness: 0.25 });

  // Torso leaning slightly forward
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.56, 0.26), jacketMat);
  torso.position.set(0, 1.18, -0.18);
  torso.rotation.x = 0.28;
  torso.castShadow = true;
  rider.add(torso);

  // Helmet + dark visor
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 14), helmetMat);
  helmet.position.set(0, 1.58, -0.05);
  helmet.castShadow = true;
  rider.add(helmet);

  const visor = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.12), shared.glassMat);
  visor.position.set(0, 1.58, 0.09);
  rider.add(visor);

  // Bent arms reaching handlebars + legs straddling seat
  [-1, 1].forEach((side) => {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.54, 8), jacketMat);
    arm.position.set(side * 0.26, 1.18, 0.12);
    arm.rotation.x = 1.08;
    rider.add(arm);

    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.06, 0.58, 8), pantsMat);
    leg.position.set(side * 0.22, 0.72, -0.14);
    leg.rotation.x = -0.32;
    rider.add(leg);
  });

  group.add(rider);

  return {
    mesh: group,
    length: len,
    width,
    wheelRadius: wheelR,
    wheels,
    brakeMat,
    flashers: null
  };
}

function createAmbulance() {
  const group = new THREE.Group();
  const wheels = [];
  const brakeMat = createBrakeMat();
  const { ambulanceRoofTex } = getEmergencyTextures();

  const len = 5.65;
  const width = 2.18;
  const wheelR = 0.39;

  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.32, metalness: 0.15 });
  const redStripeMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, metalness: 0.1 });
  const roofMat = new THREE.MeshStandardMaterial({ map: ambulanceRoofTex, roughness: 0.4 });

  // Medical patient box module (rear 3.7m)
  const boxLen = 3.7;
  const medBox = new THREE.Mesh(
    new THREE.BoxGeometry(width, 1.88, boxLen),
    [whiteMat, whiteMat, roofMat, whiteMat, whiteMat, whiteMat]
  );
  medBox.position.set(0, wheelR + 1.16, -len / 2 + boxLen / 2 + 0.08);
  medBox.castShadow = true;
  medBox.receiveShadow = true;
  group.add(medBox);

  // High-visibility red medical stripe wrapping around body
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(width + 0.03, 0.26, boxLen + 0.02), redStripeMat);
  stripe.position.set(0, wheelR + 0.78, -len / 2 + boxLen / 2 + 0.08);
  group.add(stripe);

  // Side Red Cross emblems on both sides of the ambulance
  [-1, 1].forEach((side) => {
    const cx = side * (width / 2 + 0.025);
    const cz = -0.85;
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.72, 0.22), redStripeMat);
    crossV.position.set(cx, wheelR + 1.46, cz);
    group.add(crossV);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.72), redStripeMat);
    crossH.position.set(cx, wheelR + 1.46, cz);
    group.add(crossH);
  });

  // Van front cab & sloped hood
  const cab = new THREE.Mesh(new THREE.BoxGeometry(width - 0.16, 1.44, 1.25), whiteMat);
  cab.position.set(0, wheelR + 0.94, len / 2 - 1.25);
  cab.castShadow = true;
  group.add(cab);

  const hood = new THREE.Mesh(new THREE.BoxGeometry(width - 0.2, 0.74, 0.85), whiteMat);
  hood.position.set(0, wheelR + 0.6, len / 2 - 0.42);
  hood.rotation.x = 0.12;
  hood.castShadow = true;
  group.add(hood);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(width - 0.3, 0.68, 0.08), shared.glassMat);
  windshield.position.set(0, wheelR + 1.28, len / 2 - 0.64);
  windshield.rotation.x = -0.35;
  group.add(windshield);

  // Emergency flashing lightbars (front cab roof + rear box corner)
  const flashers = addLightBar(group, wheelR + 2.16, len / 2 - 1.5);

  // Bumpers, headlights & taillights
  const frontBumper = new THREE.Mesh(new THREE.BoxGeometry(width - 0.06, 0.24, 0.2), shared.darkTrimMat);
  frontBumper.position.set(0, wheelR + 0.12, len / 2 + 0.02);
  group.add(frontBumper);

  [-1, 1].forEach((side) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.18, 0.08), shared.headlightMat);
    hl.position.set(side * 0.74, wheelR + 0.48, len / 2 + 0.02);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.42, 0.08), brakeMat);
    tl.position.set(side * 0.88, wheelR + 0.68, -len / 2 + 0.04);
    group.add(tl);
  });

  // 4 rotating wheels
  [len / 2 - 0.95, -len / 2 + 1.25].forEach((wz) => {
    [-1, 1].forEach((side) => {
      const w = createWheel(wheelR, 0.26);
      w.position.set(side * (width / 2 - 0.08), wheelR, wz);
      group.add(w);
      wheels.push(w);
    });
  });

  return {
    mesh: group,
    length: len,
    width,
    wheelRadius: wheelR,
    wheels,
    brakeMat,
    flashers
  };
}

function createPoliceCar() {
  const group = new THREE.Group();
  const wheels = [];
  const brakeMat = createBrakeMat();
  const { policeRoofTex } = getEmergencyTextures();

  const len = 4.6;
  const width = 1.88;
  const wheelR = 0.34;

  const blackMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.24, metalness: 0.48 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.26, metalness: 0.25 });
  const roofMat = new THREE.MeshStandardMaterial({ map: policeRoofTex, roughness: 0.3 });

  // Black front & rear body sections
  const lower = new THREE.Mesh(new THREE.BoxGeometry(width, 0.56, len - 0.16), blackMat);
  lower.position.set(0, wheelR + 0.25, 0);
  lower.castShadow = true;
  lower.receiveShadow = true;
  group.add(lower);

  // Classic white interceptor doors midsection
  const doors = new THREE.Mesh(new THREE.BoxGeometry(width + 0.02, 0.54, 1.85), whiteMat);
  doors.position.set(0, wheelR + 0.26, -0.05);
  group.add(doors);

  // Hood & Trunk
  const hood = new THREE.Mesh(new THREE.BoxGeometry(width - 0.08, 0.2, 1.4), blackMat);
  hood.position.set(0, wheelR + 0.56, len * 0.27);
  hood.rotation.x = 0.07;
  group.add(hood);

  const trunk = new THREE.Mesh(new THREE.BoxGeometry(width - 0.08, 0.2, 1.0), blackMat);
  trunk.position.set(0, wheelR + 0.56, -len * 0.33);
  group.add(trunk);

  // Cabin glass + POLICE labeled roof cap
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(width - 0.24, 0.56, 2.05), shared.glassMat);
  cabin.position.set(0, wheelR + 0.82, -0.14);
  cabin.castShadow = true;
  group.add(cabin);

  const roof = new THREE.Mesh(
    new THREE.BoxGeometry(width - 0.28, 0.11, 1.82),
    [whiteMat, whiteMat, roofMat, whiteMat, whiteMat, whiteMat]
  );
  roof.position.set(0, wheelR + 1.12, -0.14);
  group.add(roof);

  // Front Push Bumper (interceptor bullbar)
  const pushBar = new THREE.Mesh(new THREE.BoxGeometry(1.02, 0.44, 0.14), shared.darkTrimMat);
  pushBar.position.set(0, wheelR + 0.22, len / 2 + 0.04);
  group.add(pushBar);

  // Alternating Red/Blue LED Lightbar on Roof
  const flashers = addLightBar(group, wheelR + 1.22, 0.05);

  // Headlights & Brake Taillights
  [-1, 1].forEach((side) => {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.15, 0.08), shared.headlightMat);
    hl.position.set(side * 0.64, wheelR + 0.36, len / 2 - 0.05);
    group.add(hl);

    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.16, 0.08), brakeMat);
    tl.position.set(side * 0.64, wheelR + 0.38, -len / 2 + 0.05);
    group.add(tl);
  });

  // 4 rotating wheels
  [len * 0.3, -len * 0.31].forEach((wz) => {
    [-1, 1].forEach((side) => {
      const w = createWheel(wheelR, 0.24);
      w.position.set(side * (width / 2 - 0.06), wheelR, wz);
      group.add(w);
      wheels.push(w);
    });
  });

  return {
    mesh: group,
    length: len,
    width,
    wheelRadius: wheelR,
    wheels,
    brakeMat,
    flashers
  };
}
