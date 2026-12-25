import * as THREE from 'three';
import {
  createBuildingFacadeTexture,
  createSignTexture,
  createHelipadTexture
} from '../scene/textures.js';

/**
 * Builds the realistic surrounding city architecture:
 * - NW Quadrant: Modern City Hospital with Helipad, Red Cross emblems & Emergency Bay
 * - NE Quadrant: Police Station Headquarters with Signage, Badge & Communications Mast
 * - SW Quadrant: Modern Glass Office Tower & Corner Retail Building
 * - SE Quadrant: Contemporary Mixed-Use Complex & Landscaped Corner Plaza
 * - Perimeter Skyline: Mid-rise urban blocks framing the four approaches
 */
export function buildCityBuildings(scene) {
  const cityGroup = new THREE.Group();
  cityGroup.name = 'CityBuildings';

  cityGroup.add(createHospital());
  cityGroup.add(createPoliceStation());
  cityGroup.add(createModernCommercialComplex());
  cityGroup.add(createMixedUseAndPlaza());
  cityGroup.add(createPerimeterBlocks());

  scene.add(cityGroup);
  return cityGroup;
}

function createHospital() {
  const group = new THREE.Group();
  group.name = 'CityHospital';

  const hospitalFacade = createBuildingFacadeTexture({
    baseColor: '#edf2f7',
    glassColor: '#2c5282',
    glassHighlight: '#7fb3d5',
    cols: 7,
    rows: 6,
    mullionColor: '#94a3b8'
  });

  const whiteWallMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.65,
    metalness: 0.05
  });
  const facadeMat = new THREE.MeshStandardMaterial({
    map: hospitalFacade,
    roughness: 0.45,
    metalness: 0.18
  });
  const redAccentMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.4,
    metalness: 0.1
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x64748b,
    roughness: 0.82
  });
  const glassMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    roughness: 0.15,
    metalness: 0.65,
    transparent: true,
    opacity: 0.78
  });

  // Ground concrete lot pad
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(28, 0.16, 26),
    new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.85 })
  );
  pad.position.set(-26, 0.08, -25);
  pad.receiveShadow = true;
  group.add(pad);

  // Main hospital tower (6 stories = 17m)
  const mainTower = new THREE.Mesh(
    new THREE.BoxGeometry(20, 16.5, 14),
    [facadeMat, facadeMat, roofMat, whiteWallMat, facadeMat, facadeMat]
  );
  mainTower.position.set(-28, 8.4, -27);
  mainTower.castShadow = true;
  mainTower.receiveShadow = true;
  group.add(mainTower);

  // Red architectural parapet stripe near top
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(20.4, 0.65, 14.4), redAccentMat);
  parapet.position.set(-28, 16.3, -27);
  group.add(parapet);

  // Lower emergency & clinical wing extending toward the intersection
  const lowerWing = new THREE.Mesh(
    new THREE.BoxGeometry(12, 7.2, 10),
    [facadeMat, facadeMat, roofMat, whiteWallMat, facadeMat, facadeMat]
  );
  lowerWing.position.set(-21.5, 3.75, -18.5);
  lowerWing.castShadow = true;
  lowerWing.receiveShadow = true;
  group.add(lowerWing);

  // Ambulance Drop-off Canopy
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.45, 5.2), whiteWallMat);
  canopy.position.set(-16.5, 3.8, -16.5);
  canopy.castShadow = true;
  group.add(canopy);

  const canopyStripe = new THREE.Mesh(new THREE.BoxGeometry(6.9, 0.18, 5.3), redAccentMat);
  canopyStripe.position.set(-16.5, 4.02, -16.5);
  group.add(canopyStripe);

  // Canopy support columns
  [[-13.5, -14.3], [-13.5, -18.7], [-19.4, -14.3]].forEach(([px, pz]) => {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 3.7, 10), whiteWallMat);
    col.position.set(px, 1.9, pz);
    col.castShadow = true;
    group.add(col);
  });

  // Glass lobby entrance
  const lobby = new THREE.Mesh(new THREE.BoxGeometry(4.2, 3.4, 0.25), glassMat);
  lobby.position.set(-18.5, 1.85, -13.5);
  group.add(lobby);

  // Helipad on main hospital roof (clearly visible from overhead camera!)
  const helipadTex = createHelipadTexture();
  const helipad = new THREE.Mesh(
    new THREE.CylinderGeometry(4.2, 4.4, 0.35, 24),
    [
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7 }),
      new THREE.MeshStandardMaterial({ map: helipadTex, roughness: 0.75 }),
      roofMat
    ]
  );
  helipad.position.set(-28, 16.82, -27);
  helipad.receiveShadow = true;
  group.add(helipad);

  // Rooftop Red Cross Emblem on lower wing roof (also visible from overhead)
  const crossV = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 3.6), redAccentMat);
  crossV.position.set(-21.5, 7.42, -18.5);
  group.add(crossV);
  const crossH = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.12, 1.1), redAccentMat);
  crossH.position.set(-21.5, 7.42, -18.5);
  group.add(crossH);

  // Illuminated "HOSPITAL" Facade Signs facing South (+Z) and East (+X)
  const signTex = createSignTexture('HOSPITAL', {
    bg: '#ffffff',
    fg: '#b91c1c',
    borderColor: '#dc2626',
    icon: 'cross'
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0xffffff,
    emissiveMap: signTex,
    emissiveIntensity: 0.22,
    roughness: 0.35
  });

  const signSouth = new THREE.Mesh(new THREE.BoxGeometry(8.2, 2.0, 0.25), signMat);
  signSouth.position.set(-21.5, 6.1, -13.45);
  group.add(signSouth);

  const signEast = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.2, 8.5), signMat);
  signEast.position.set(-17.92, 14.2, -27);
  group.add(signEast);

  return group;
}

function createPoliceStation() {
  const group = new THREE.Group();
  group.name = 'PoliceStation';

  const policeFacade = createBuildingFacadeTexture({
    baseColor: '#cbd5e1',
    glassColor: '#1e3a5f',
    glassHighlight: '#4b7aa8',
    cols: 6,
    rows: 4,
    mullionColor: '#334155'
  });

  const stoneMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    roughness: 0.78
  });
  const blueAccentMat = new THREE.MeshStandardMaterial({
    color: 0x1d4ed8,
    roughness: 0.38,
    metalness: 0.25
  });
  const facadeMat = new THREE.MeshStandardMaterial({
    map: policeFacade,
    roughness: 0.5,
    metalness: 0.15
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x475569,
    roughness: 0.85
  });

  // Lot pad
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(26, 0.16, 24),
    new THREE.MeshStandardMaterial({ color: 0xbac4d0, roughness: 0.88 })
  );
  pad.position.set(25, 0.08, -24);
  pad.receiveShadow = true;
  group.add(pad);

  // Main Police HQ Building (3-4 stories = 11.5m)
  const mainBody = new THREE.Mesh(
    new THREE.BoxGeometry(19, 11.2, 14.5),
    [facadeMat, facadeMat, roofMat, stoneMat, facadeMat, facadeMat]
  );
  mainBody.position.set(26, 5.75, -25.5);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  // Police Blue Architectural Crown Band
  const blueBand = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.8, 14.9), blueAccentMat);
  blueBand.position.set(26, 10.9, -25.5);
  group.add(blueBand);

  // Front Entrance Portico facing South (+Z) toward East road
  const portico = new THREE.Mesh(new THREE.BoxGeometry(8.5, 4.6, 4.0), stoneMat);
  portico.position.set(22, 2.45, -16.8);
  portico.castShadow = true;
  portico.receiveShadow = true;
  group.add(portico);

  const porticoStripe = new THREE.Mesh(new THREE.BoxGeometry(8.7, 0.45, 4.2), blueAccentMat);
  porticoStripe.position.set(22, 4.75, -16.8);
  group.add(porticoStripe);

  // Rooftop HVAC & Communications Antenna Array
  const commsRoom = new THREE.Mesh(new THREE.BoxGeometry(5.2, 2.2, 4.6), stoneMat);
  commsRoom.position.set(28, 12.4, -26);
  commsRoom.castShadow = true;
  group.add(commsRoom);

  const mastMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.7, roughness: 0.35 });
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.14, 6.5, 8), mastMat);
  mast.position.set(29.2, 16.5, -26);
  mast.castShadow = true;
  group.add(mast);

  // Rooftop "POLICE" identifier plate (readable from overhead view)
  const roofSignTex = createSignTexture('POLICE', {
    bg: '#1e3a8a',
    fg: '#ffffff',
    borderColor: '#facc15',
    icon: 'badge'
  });
  const roofSignMat = new THREE.MeshStandardMaterial({ map: roofSignTex, roughness: 0.5 });
  const roofPlate = new THREE.Mesh(new THREE.PlaneGeometry(9.2, 2.6), roofSignMat);
  roofPlate.rotation.x = -Math.PI / 2;
  roofPlate.position.set(22.2, 11.4, -25.5);
  group.add(roofPlate);

  // Facade Signage facing intersection
  const signTex = createSignTexture('POLICE STATION', {
    bg: '#1e3a8a',
    fg: '#ffffff',
    borderColor: '#facc15',
    icon: 'badge',
    width: 640,
    height: 128
  });
  const signMat = new THREE.MeshStandardMaterial({
    map: signTex,
    emissive: 0x93c5fd,
    emissiveMap: signTex,
    emissiveIntensity: 0.18,
    roughness: 0.35
  });

  const signSouth = new THREE.Mesh(new THREE.BoxGeometry(8.2, 1.65, 0.24), signMat);
  signSouth.position.set(22, 5.7, -14.8);
  group.add(signSouth);

  const signWest = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.85, 9.2), signMat);
  signWest.position.set(16.42, 9.2, -25.5);
  group.add(signWest);

  return group;
}

function createModernCommercialComplex() {
  const group = new THREE.Group();
  group.name = 'CommercialComplex';

  const glassTowerTex = createBuildingFacadeTexture({
    baseColor: '#1e293b',
    glassColor: '#1d4f78',
    glassHighlight: '#7dd3fc',
    cols: 8,
    rows: 10,
    mullionColor: '#0f172a'
  });

  const retailTex = createBuildingFacadeTexture({
    baseColor: '#e2d9cd',
    glassColor: '#2c4159',
    glassHighlight: '#6b8eb0',
    cols: 5,
    rows: 4,
    mullionColor: '#57534e'
  });

  const towerMat = new THREE.MeshStandardMaterial({
    map: glassTowerTex,
    roughness: 0.25,
    metalness: 0.45
  });
  const retailMat = new THREE.MeshStandardMaterial({
    map: retailTex,
    roughness: 0.55,
    metalness: 0.12
  });
  const darkRoofMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.5 });

  // Paved plaza base
  const pad = new THREE.Mesh(
    new THREE.BoxGeometry(30, 0.16, 30),
    new THREE.MeshStandardMaterial({ color: 0xbfc7d2, roughness: 0.86 })
  );
  pad.position.set(-27, 0.08, 27);
  pad.receiveShadow = true;
  group.add(pad);

  // Tall modern stepped glass office tower (24m)
  const lowerTower = new THREE.Mesh(
    new THREE.BoxGeometry(16, 17, 16),
    [towerMat, towerMat, darkRoofMat, darkRoofMat, towerMat, towerMat]
  );
  lowerTower.position.set(-30, 8.6, 30);
  lowerTower.castShadow = true;
  lowerTower.receiveShadow = true;
  group.add(lowerTower);

  const upperTower = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 8.5, 11.5),
    [towerMat, towerMat, darkRoofMat, darkRoofMat, towerMat, towerMat]
  );
  upperTower.position.set(-31, 21.3, 31);
  upperTower.castShadow = true;
  group.add(upperTower);

  const crown = new THREE.Mesh(new THREE.BoxGeometry(11.9, 0.7, 11.9), trimMat);
  crown.position.set(-31, 25.6, 31);
  group.add(crown);

  // Corner Modern Mid-rise Retail / Café Building
  const cornerBldg = new THREE.Mesh(
    new THREE.BoxGeometry(11.5, 9.5, 11),
    [retailMat, retailMat, darkRoofMat, darkRoofMat, retailMat, retailMat]
  );
  cornerBldg.position.set(-18.5, 4.9, 18.5);
  cornerBldg.castShadow = true;
  cornerBldg.receiveShadow = true;
  group.add(cornerBldg);

  // Architectural awning along North & East sides
  const awningMat = new THREE.MeshStandardMaterial({ color: 0x0f766e, roughness: 0.5 });
  const awningN = new THREE.Mesh(new THREE.BoxGeometry(10.5, 0.25, 1.8), awningMat);
  awningN.position.set(-18.5, 3.2, 12.6);
  group.add(awningN);

  const awningE = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.25, 10.0), awningMat);
  awningE.position.set(-12.4, 3.2, 18.5);
  group.add(awningE);

  return group;
}

function createMixedUseAndPlaza() {
  const group = new THREE.Group();
  group.name = 'MixedUsePlaza';

  const modernResTex = createBuildingFacadeTexture({
    baseColor: '#e7e5e4',
    glassColor: '#334e68',
    glassHighlight: '#829ab1',
    cols: 6,
    rows: 8,
    mullionColor: '#78716c'
  });

  const warmWallMat = new THREE.MeshStandardMaterial({
    map: modernResTex,
    roughness: 0.55,
    metalness: 0.14
  });
  const woodAccentMat = new THREE.MeshStandardMaterial({ color: 0x9a6b47, roughness: 0.72 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });

  // Landscaped corner park plaza
  const parkPad = new THREE.Mesh(
    new THREE.BoxGeometry(13, 0.18, 13),
    new THREE.MeshStandardMaterial({ color: 0xd6d3d1, roughness: 0.88 })
  );
  parkPad.position.set(17.5, 0.09, 17.5);
  parkPad.receiveShadow = true;
  group.add(parkPad);

  // Central green planter lawn
  const lawn = new THREE.Mesh(
    new THREE.BoxGeometry(6.8, 0.35, 6.8),
    new THREE.MeshStandardMaterial({ color: 0x4b7f47, roughness: 0.92 })
  );
  lawn.position.set(17.2, 0.26, 17.2);
  lawn.receiveShadow = true;
  group.add(lawn);

  // Park benches
  const benchMat = new THREE.MeshStandardMaterial({ color: 0x7c5335, roughness: 0.75 });
  [[14.2, 17.2, Math.PI / 2], [17.2, 14.2, 0]].forEach(([bx, bz, rotY]) => {
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.48, 0.55), benchMat);
    bench.position.set(bx, 0.42, bz);
    bench.rotation.y = rotY;
    bench.castShadow = true;
    group.add(bench);
  });

  // Contemporary L-shaped Mixed-Use Tower behind the plaza
  const towerA = new THREE.Mesh(
    new THREE.BoxGeometry(14, 19.5, 13),
    [warmWallMat, warmWallMat, roofMat, roofMat, warmWallMat, warmWallMat]
  );
  towerA.position.set(31, 9.85, 29);
  towerA.castShadow = true;
  towerA.receiveShadow = true;
  group.add(towerA);

  const towerB = new THREE.Mesh(
    new THREE.BoxGeometry(11, 12.5, 11),
    [warmWallMat, warmWallMat, roofMat, roofMat, warmWallMat, warmWallMat]
  );
  towerB.position.set(22, 6.35, 31.5);
  towerB.castShadow = true;
  towerB.receiveShadow = true;
  group.add(towerB);

  // Warm timber facade accent fins
  const fin = new THREE.Mesh(new THREE.BoxGeometry(14.3, 0.65, 13.3), woodAccentMat);
  fin.position.set(31, 19.4, 29);
  group.add(fin);

  // Rooftop mechanical unit
  const hvac = new THREE.Mesh(new THREE.BoxGeometry(4.5, 1.8, 3.8), roofMat);
  hvac.position.set(31, 20.5, 29);
  group.add(hvac);

  return group;
}

function createPerimeterBlocks() {
  const group = new THREE.Group();
  group.name = 'PerimeterBuildings';

  const palettes = [
    { baseColor: '#dce3ec', glassColor: '#2c4a6b', glassHighlight: '#6b94bd' },
    { baseColor: '#e2dcd3', glassColor: '#36495c', glassHighlight: '#6f879e' },
    { baseColor: '#cfd8e3', glassColor: '#1f3b5c', glassHighlight: '#5882b0' }
  ];

  const roofMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.85 });

  // Outer blocks positioned cleanly away from roads so overhead camera stays crisp
  const specs = [
    { x: -24, z: -54, w: 16, h: 13, d: 15, p: 0 },
    { x: 24, z: -53, w: 17, h: 15, d: 14, p: 1 },
    { x: -53, z: -24, w: 15, h: 12, d: 16, p: 2 },
    { x: 53, z: -24, w: 15, h: 14, d: 16, p: 0 },
    { x: -53, z: 24, w: 16, h: 16, d: 15, p: 1 },
    { x: 53, z: 24, w: 15, h: 13, d: 16, p: 2 },
    { x: -25, z: 54, w: 16, h: 14, d: 14, p: 2 },
    { x: 25, z: 54, w: 16, h: 15, d: 15, p: 0 }
  ];

  specs.forEach((b) => {
    const tex = createBuildingFacadeTexture({
      ...palettes[b.p],
      cols: 5,
      rows: Math.max(3, Math.round(b.h / 2.8))
    });
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.52,
      metalness: 0.16
    });
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(b.w, b.h, b.d),
      [mat, mat, roofMat, roofMat, mat, mat]
    );
    mesh.position.set(b.x, b.h / 2, b.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
  });

  return group;
}
