import * as THREE from 'three';
import {
  createAsphaltTexture,
  createSidewalkTexture,
  createGrassTexture
} from './textures.js';
import {
  LANE_CENTER,
  ROAD_HALF_WIDTH,
  ROAD_HALF_LENGTH,
  SIDEWALK_WIDTH,
  STOP_LINE_DIST,
  CROSSWALK_CENTER
} from '../simulation/roadNetwork.js';

/**
 * Builds the simplified four-way intersection (1 incoming lane + 1 outgoing lane per road):
 * - Procedural asphalt roads (N, S, E, W)
 * - Double-yellow centerlines, solid edge lines, single-lane stop bars, straight arrows
 * - Raised concrete sidewalks and curbs
 * - 4 high-contrast zebra crossings aligned with sidewalks
 * - Street lamps and trees framing the lanes cleanly for overhead AI camera view
 */
export function buildEnvironment(scene) {
  const envGroup = new THREE.Group();
  envGroup.name = 'UrbanEnvironment';

  const grassTex = createGrassTexture(22, 22);
  const asphaltNS = createAsphaltTexture(1.3, 18);
  const asphaltEW = createAsphaltTexture(18, 1.3);
  const asphaltCenter = createAsphaltTexture(1.3, 1.3);
  const sidewalkTex = createSidewalkTexture(10, 10);

  // Ground base
  const groundMat = new THREE.MeshStandardMaterial({
    map: grassTex,
    roughness: 0.94,
    metalness: 0.0
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(280, 280), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  envGroup.add(ground);

  const roadWidth = ROAD_HALF_WIDTH * 2; // 8.4m
  const roadFullLen = ROAD_HALF_LENGTH * 2; // 144m

  // North-South Asphalt Road
  const roadNSMat = new THREE.MeshStandardMaterial({
    map: asphaltNS,
    roughness: 0.88,
    metalness: 0.05
  });
  const roadNS = new THREE.Mesh(
    new THREE.PlaneGeometry(roadWidth, roadFullLen),
    roadNSMat
  );
  roadNS.rotation.x = -Math.PI / 2;
  roadNS.position.y = 0.0;
  roadNS.receiveShadow = true;
  envGroup.add(roadNS);

  // East-West Asphalt Road (split into East & West arms to prevent Z-fighting at center)
  const armLen = ROAD_HALF_LENGTH - ROAD_HALF_WIDTH;
  const roadEWMat = new THREE.MeshStandardMaterial({
    map: asphaltEW,
    roughness: 0.88,
    metalness: 0.05
  });
  const armOffset = ROAD_HALF_WIDTH + armLen / 2;

  const roadEast = new THREE.Mesh(new THREE.PlaneGeometry(armLen, roadWidth), roadEWMat);
  roadEast.rotation.x = -Math.PI / 2;
  roadEast.position.set(armOffset, 0.0, 0);
  roadEast.receiveShadow = true;
  envGroup.add(roadEast);

  const roadWest = new THREE.Mesh(new THREE.PlaneGeometry(armLen, roadWidth), roadEWMat);
  roadWest.rotation.x = -Math.PI / 2;
  roadWest.position.set(-armOffset, 0.0, 0);
  roadWest.receiveShadow = true;
  envGroup.add(roadWest);

  // Intersection center asphalt patch
  const centerMat = new THREE.MeshStandardMaterial({
    map: asphaltCenter,
    roughness: 0.86,
    metalness: 0.05
  });
  const centerPatch = new THREE.Mesh(
    new THREE.PlaneGeometry(roadWidth + 0.1, roadWidth + 0.1),
    centerMat
  );
  centerPatch.rotation.x = -Math.PI / 2;
  centerPatch.position.y = 0.005;
  centerPatch.receiveShadow = true;
  envGroup.add(centerPatch);

  // Raised Sidewalks in the 4 quadrants
  const sidewalkMat = new THREE.MeshStandardMaterial({
    map: sidewalkTex,
    roughness: 0.85,
    metalness: 0.02
  });
  const curbMat = new THREE.MeshStandardMaterial({
    color: 0x9aa3af,
    roughness: 0.8
  });

  const blockSize = ROAD_HALF_LENGTH - ROAD_HALF_WIDTH;
  const quadrantSigns = [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1]
  ];

  quadrantSigns.forEach(([sx, sz]) => {
    const walkH = 0.14;
    const stripAlongZ = new THREE.Mesh(
      new THREE.BoxGeometry(SIDEWALK_WIDTH, walkH, blockSize),
      sidewalkMat
    );
    stripAlongZ.position.set(
      sx * (ROAD_HALF_WIDTH + SIDEWALK_WIDTH / 2),
      walkH / 2,
      sz * (ROAD_HALF_WIDTH + blockSize / 2)
    );
    stripAlongZ.receiveShadow = true;
    envGroup.add(stripAlongZ);

    const stripAlongX = new THREE.Mesh(
      new THREE.BoxGeometry(blockSize - SIDEWALK_WIDTH, walkH, SIDEWALK_WIDTH),
      sidewalkMat
    );
    stripAlongX.position.set(
      sx * (ROAD_HALF_WIDTH + SIDEWALK_WIDTH + (blockSize - SIDEWALK_WIDTH) / 2),
      walkH / 2,
      sz * (ROAD_HALF_WIDTH + SIDEWALK_WIDTH / 2)
    );
    stripAlongX.receiveShadow = true;
    envGroup.add(stripAlongX);

    const curbZ = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, walkH + 0.02, blockSize),
      curbMat
    );
    curbZ.position.set(
      sx * (ROAD_HALF_WIDTH + 0.11),
      (walkH + 0.02) / 2,
      sz * (ROAD_HALF_WIDTH + blockSize / 2)
    );
    curbZ.receiveShadow = true;
    envGroup.add(curbZ);

    const curbX = new THREE.Mesh(
      new THREE.BoxGeometry(blockSize, walkH + 0.02, 0.22),
      curbMat
    );
    curbX.position.set(
      sx * (ROAD_HALF_WIDTH + blockSize / 2),
      (walkH + 0.02) / 2,
      sz * (ROAD_HALF_WIDTH + 0.11)
    );
    curbX.receiveShadow = true;
    envGroup.add(curbX);
  });

  addRoadMarkings(envGroup);
  addStreetFurniture(envGroup);

  scene.add(envGroup);
  return envGroup;
}

function addRoadMarkings(parent) {
  const whiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.72,
    metalness: 0.02
  });
  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xf5b921,
    roughness: 0.7,
    metalness: 0.02
  });

  const yMark = 0.014;
  const startDist = STOP_LINE_DIST + 0.4;
  const lineLen = ROAD_HALF_LENGTH - startDist;
  const lineCenter = startDist + lineLen / 2;

  const addStripe = (x, z, w, d, mat) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, yMark, z);
    mesh.receiveShadow = true;
    parent.add(mesh);
  };

  // Double yellow center dividers separating the 1 incoming lane and 1 outgoing lane
  [-1, 1].forEach((dir) => {
    addStripe(-0.12, dir * lineCenter, 0.13, lineLen, yellowMat);
    addStripe(0.12, dir * lineCenter, 0.13, lineLen, yellowMat);
    addStripe(dir * lineCenter, -0.12, lineLen, 0.13, yellowMat);
    addStripe(dir * lineCenter, 0.12, lineLen, 0.13, yellowMat);
  });

  // Solid white outer edge lines along asphalt boundaries
  const edgePos = ROAD_HALF_WIDTH - 0.18;
  [-1, 1].forEach((dir) => {
    [-edgePos, edgePos].forEach((edge) => {
      addStripe(edge, dir * lineCenter, 0.14, lineLen, whiteMat);
      addStripe(dir * lineCenter, edge, lineLen, 0.14, whiteMat);
    });
  });

  // Single-lane crisp white Stop Lines (incoming lane only on each arm)
  const stopBarWidth = ROAD_HALF_WIDTH - 0.5; // 3.7m across single incoming lane
  const stopBarThick = 0.52;
  addStripe(-LANE_CENTER, -STOP_LINE_DIST, stopBarWidth, stopBarThick, whiteMat); // North incoming
  addStripe(LANE_CENTER, STOP_LINE_DIST, stopBarWidth, stopBarThick, whiteMat);   // South incoming
  addStripe(STOP_LINE_DIST, -LANE_CENTER, stopBarThick, stopBarWidth, whiteMat);  // East incoming
  addStripe(-STOP_LINE_DIST, LANE_CENTER, stopBarThick, stopBarWidth, whiteMat);  // West incoming

  // Zebra Crossings on all 4 arms (centered at ±CROSSWALK_CENTER = ±6.1m)
  const stripeLength = 2.8;
  const stripeWidth = 0.54;
  const numStripes = 7;
  const span = ROAD_HALF_WIDTH * 2 - 1.2; // 7.2m
  const step = span / (numStripes - 1);

  for (let i = 0; i < numStripes; i++) {
    const pos = -span / 2 + i * step;
    addStripe(pos, -CROSSWALK_CENTER, stripeWidth, stripeLength, whiteMat);
    addStripe(pos, CROSSWALK_CENTER, stripeWidth, stripeLength, whiteMat);
    addStripe(CROSSWALK_CENTER, pos, stripeLength, stripeWidth, whiteMat);
    addStripe(-CROSSWALK_CENTER, pos, stripeLength, stripeWidth, whiteMat);
  }

  // Straight-through pavement arrows centered in each incoming lane (±2.1m)
  const arrowDist = 14.0;
  addLaneArrow(parent, -LANE_CENTER, -arrowDist, 0, whiteMat);          // North incoming (+Z)
  addLaneArrow(parent, LANE_CENTER, arrowDist, Math.PI, whiteMat);      // South incoming (-Z)
  addLaneArrow(parent, arrowDist, -LANE_CENTER, -Math.PI / 2, whiteMat);// East incoming (-X)
  addLaneArrow(parent, -arrowDist, LANE_CENTER, Math.PI / 2, whiteMat); // West incoming (+X)
}

function addLaneArrow(parent, x, z, rotationY, mat) {
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, 1.2);
  shape.lineTo(0.22, 1.2);
  shape.lineTo(0.22, -0.35);
  shape.lineTo(0.58, -0.35);
  shape.lineTo(0, -1.25);
  shape.lineTo(-0.58, -0.35);
  shape.lineTo(-0.22, -0.35);
  shape.closePath();

  const geom = new THREE.ShapeGeometry(shape);
  const mesh = new THREE.Mesh(geom, mat);
  mesh.rotation.order = 'YXZ';
  mesh.rotation.x = -Math.PI / 2;
  mesh.rotation.y = rotationY;
  mesh.position.set(x, 0.015, z);
  parent.add(mesh);
}

function addStreetFurniture(parent) {
  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.45,
    metalness: 0.7
  });
  const lampGlowMat = new THREE.MeshStandardMaterial({
    color: 0xfef9c3,
    emissive: 0xfef08a,
    emissiveIntensity: 0.55,
    roughness: 0.3
  });

  const createLamp = (x, z, rotY) => {
    const group = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 6.2, 8), poleMat);
    pole.position.y = 3.1;
    pole.castShadow = true;
    group.add(pole);

    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.6, 6), poleMat);
    arm.rotation.z = Math.PI / 2;
    arm.position.set(0.75, 6.0, 0);
    group.add(arm);

    const fixture = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.14, 0.3), poleMat);
    fixture.position.set(1.45, 5.98, 0);
    group.add(fixture);

    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.05, 0.22), lampGlowMat);
    bulb.position.set(1.45, 5.9, 0);
    group.add(bulb);

    group.position.set(x, 0.14, z);
    group.rotation.y = rotY;
    parent.add(group);
  };

  // Street lamps along the outer sidewalk edge (±5.2m)
  const lampOffset = ROAD_HALF_WIDTH + 1.0; // 5.2m
  [20, 40, 58].forEach((d) => {
    createLamp(-lampOffset, -d, 0);
    createLamp(lampOffset, -d, Math.PI);
    createLamp(-lampOffset, d, 0);
    createLamp(lampOffset, d, Math.PI);
    createLamp(d, -lampOffset, -Math.PI / 2);
    createLamp(d, lampOffset, Math.PI / 2);
    createLamp(-d, -lampOffset, -Math.PI / 2);
    createLamp(-d, lampOffset, Math.PI / 2);
  });

  // Trees positioned cleanly on the lawn strip (±9.8m) so incoming lanes stay unobstructed overhead
  const treeSpots = [
    [-9.8, -16], [-9.8, -36], [-9.8, -52],
    [9.8, -16], [9.8, -38], [9.8, -54],
    [-9.8, 16], [-9.8, 38], [-9.8, 54],
    [9.8, 16], [9.8, 36], [9.8, 52],
    [-16, -9.8], [-38, -9.8], [-55, -9.8],
    [16, -9.8], [38, -9.8], [55, -9.8],
    [-16, 9.8], [-38, 9.8], [-55, 9.8],
    [16, 9.8], [38, 9.8], [55, 9.8],
    [15.2, 15.2], [19.4, 14.5], [14.6, 20.0]
  ];

  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4033, roughness: 0.92 });
  const leafColors = [0x2e6f40, 0x3b7d48, 0x265c36, 0x458b4e];

  treeSpots.forEach(([x, z], idx) => {
    const tree = new THREE.Group();
    const scale = 0.85 + ((idx * 17) % 10) * 0.035;

    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16 * scale, 0.24 * scale, 2.2 * scale, 7),
      trunkMat
    );
    trunk.position.y = 1.1 * scale;
    trunk.castShadow = true;
    tree.add(trunk);

    const leafMat = new THREE.MeshStandardMaterial({
      color: leafColors[idx % leafColors.length],
      roughness: 0.85
    });

    const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5 * scale, 1), leafMat);
    crown1.position.set(0, 3.0 * scale, 0);
    crown1.castShadow = true;
    crown1.receiveShadow = true;
    tree.add(crown1);

    const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1 * scale, 1), leafMat);
    crown2.position.set(0.62 * scale, 2.55 * scale, 0.32 * scale);
    crown2.castShadow = true;
    tree.add(crown2);

    const crown3 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.0 * scale, 1), leafMat);
    crown3.position.set(-0.52 * scale, 2.65 * scale, -0.38 * scale);
    crown3.castShadow = true;
    tree.add(crown3);

    tree.position.set(x, 0.14, z);
    parent.add(tree);
  });
}
