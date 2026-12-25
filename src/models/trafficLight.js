import * as THREE from 'three';

const LAMP_COLORS = {
  red: { on: 0xff2b2b, off: 0x3b1111, emissive: 0xff1e1e },
  yellow: { on: 0xffcb1f, off: 0x3d310c, emissive: 0xffb703 },
  green: { on: 0x22e55b, off: 0x0e381b, emissive: 0x16db65 }
};

/**
 * Creates a single-lane cantilever mast-arm traffic signal pole for one approach.
 * Local frame:
 * - Pole base sits at (0, 0, 0) on the sidewalk (±5.2m from centerline)
 * - Mast arm extends along +X (3.6m) directly over the single incoming lane (±2.1m)
 * - Signal heads face -Z (toward incoming vehicles)
 * - Top-facing luminous beacon bar lets overhead AI camera views read R/Y/G clearly.
 */
function createSignalAssembly(direction) {
  const root = new THREE.Group();
  root.name = `TrafficSignal_${direction}`;

  const poleMat = new THREE.MeshStandardMaterial({
    color: 0x2a3441,
    roughness: 0.42,
    metalness: 0.72
  });
  const housingMat = new THREE.MeshStandardMaterial({
    color: 0x181f28,
    roughness: 0.55,
    metalness: 0.35
  });
  const yellowTrimMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.48,
    metalness: 0.25
  });

  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(0.3, 0.36, 0.42, 10),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
  );
  plinth.position.y = 0.21;
  root.add(plinth);

  const verticalPole = new THREE.Mesh(
    new THREE.CylinderGeometry(0.13, 0.19, 6.2, 12),
    poleMat
  );
  verticalPole.position.y = 3.1;
  verticalPole.castShadow = true;
  root.add(verticalPole);

  // Horizontal mast arm extending 3.6m along +X directly over the single incoming lane
  const armLength = 3.7;
  const mastArm = new THREE.Mesh(
    new THREE.CylinderGeometry(0.075, 0.12, armLength, 10),
    poleMat
  );
  mastArm.rotation.z = Math.PI / 2;
  mastArm.position.set(armLength / 2 - 0.1, 5.95, 0);
  mastArm.castShadow = true;
  root.add(mastArm);

  const lampMats = {
    red: new THREE.MeshStandardMaterial({
      color: LAMP_COLORS.red.off,
      emissive: LAMP_COLORS.red.emissive,
      emissiveIntensity: 0.0,
      roughness: 0.2
    }),
    yellow: new THREE.MeshStandardMaterial({
      color: LAMP_COLORS.yellow.off,
      emissive: LAMP_COLORS.yellow.emissive,
      emissiveIntensity: 0.0,
      roughness: 0.2
    }),
    green: new THREE.MeshStandardMaterial({
      color: LAMP_COLORS.green.off,
      emissive: LAMP_COLORS.green.emissive,
      emissiveIntensity: 0.0,
      roughness: 0.2
    })
  };

  const topBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xff2b2b,
    emissive: 0xff1e1e,
    emissiveIntensity: 1.6,
    roughness: 0.25
  });

  const buildSignalHead = (x, y, z, scale = 1.0) => {
    const head = new THREE.Group();

    const backplate = new THREE.Mesh(
      new THREE.BoxGeometry(0.64 * scale, 1.5 * scale, 0.06 * scale),
      yellowTrimMat
    );
    backplate.position.set(0, 0, 0.16 * scale);
    head.add(backplate);

    const body = new THREE.Mesh(
      new THREE.BoxGeometry(0.52 * scale, 1.38 * scale, 0.36 * scale),
      housingMat
    );
    body.castShadow = true;
    head.add(body);

    const aspects = [
      { key: 'red', yOff: 0.42 * scale },
      { key: 'yellow', yOff: 0 },
      { key: 'green', yOff: -0.42 * scale }
    ];

    aspects.forEach(({ key, yOff }) => {
      const lens = new THREE.Mesh(
        new THREE.CircleGeometry(0.16 * scale, 16),
        lampMats[key]
      );
      lens.rotation.y = Math.PI;
      lens.position.set(0, yOff, -0.185 * scale);
      head.add(lens);

      const visor = new THREE.Mesh(
        new THREE.CylinderGeometry(0.175 * scale, 0.175 * scale, 0.18 * scale, 12, 1, true, 0, Math.PI),
        housingMat
      );
      visor.rotation.x = Math.PI / 2;
      visor.rotation.z = Math.PI / 2;
      visor.position.set(0, yOff + 0.02 * scale, -0.25 * scale);
      head.add(visor);
    });

    const topBeacon = new THREE.Mesh(
      new THREE.BoxGeometry(0.52 * scale, 0.1 * scale, 0.34 * scale),
      topBeaconMat
    );
    topBeacon.position.set(0, 0.74 * scale, 0);
    head.add(topBeacon);

    head.position.set(x, y, z);
    root.add(head);
  };

  // Primary overhead signal head centered dead-center over single incoming lane (5.2 - 3.1 = 2.1m)
  buildSignalHead(3.1, 5.5, -0.12, 1.05);

  // Secondary pole-mounted head for street-level view
  buildSignalHead(0.32, 3.25, -0.22, 0.78);

  // Pedestrian signal indicator box
  const pedBox = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.46, 0.24), housingMat);
  pedBox.position.set(0, 2.5, 0.24);
  root.add(pedBox);

  const pedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xff3b30,
    emissiveIntensity: 1.0,
    roughness: 0.3
  });
  const pedLens = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.34), pedMat);
  pedLens.position.set(0, 2.5, 0.37);
  root.add(pedLens);

  function setState(state) {
    ['red', 'yellow', 'green'].forEach((key) => {
      const isActive = key === state;
      const cfg = LAMP_COLORS[key];
      lampMats[key].color.setHex(isActive ? cfg.on : cfg.off);
      lampMats[key].emissiveIntensity = isActive ? 2.4 : 0.0;
    });

    const activeCfg = LAMP_COLORS[state] || LAMP_COLORS.red;
    topBeaconMat.color.setHex(activeCfg.on);
    topBeaconMat.emissive.setHex(activeCfg.emissive);
    topBeaconMat.emissiveIntensity = 2.0;

    const walk = state === 'green';
    pedMat.color.setHex(walk ? 0x22e55b : 0xff3b30);
    pedMat.emissive.setHex(walk ? 0x16db65 : 0xff2b2b);
  }

  setState('red');

  return { group: root, setState };
}

/**
 * Places all 4 single-lane traffic light poles cleanly on the 4 corner sidewalks
 * right beside the ±8.4m stop lines, centered over each ±2.1m incoming lane.
 */
export function buildTrafficLights(scene) {
  const lights = {};
  const group = new THREE.Group();
  group.name = 'TrafficLights';

  const placements = {
    north: { x: -5.2, z: -8.1, rotY: 0 },
    south: { x: 5.2, z: 8.1, rotY: Math.PI },
    east: { x: 8.1, z: -5.2, rotY: -Math.PI / 2 },
    west: { x: -8.1, z: 5.2, rotY: Math.PI / 2 }
  };

  Object.entries(placements).forEach(([dir, pos]) => {
    const assembly = createSignalAssembly(dir);
    assembly.group.position.set(pos.x, 0.14, pos.z);
    assembly.group.rotation.y = pos.rotY;
    group.add(assembly.group);
    lights[dir] = assembly;
  });

  scene.add(group);
  return lights;
}
