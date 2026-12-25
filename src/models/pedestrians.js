import * as THREE from 'three';

const SKIN_TONES = [0xf5d0b5, 0xe8b48e, 0xc68652, 0x8d5524, 0x5c3818];
const HAIR_COLORS = [0x1c1917, 0x451a03, 0x78350f, 0xa16207, 0x64748b];
const SHIRT_COLORS = [
  0x2563eb, 0xdc2626, 0x059669, 0xd97706, 0x7c3aed,
  0xe11d48, 0x0891b2, 0xf8fafc, 0x334155, 0xea580c
];
const PANTS_COLORS = [0x1e293b, 0x334155, 0x1e3a5f, 0x44403c, 0x27272a];

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

/**
 * Builds an articulated, realistic 3D human pedestrian facing +Z.
 * Ground contact is at y = 0, average height ~1.72m.
 * Provides updateWalk(dt, speed) for smooth natural walking limb animation.
 */
export function createPedestrianMesh() {
  const root = new THREE.Group();
  const scale = 0.92 + Math.random() * 0.14;
  root.scale.setScalar(scale);

  const skinMat = new THREE.MeshStandardMaterial({ color: pick(SKIN_TONES), roughness: 0.72 });
  const hairMat = new THREE.MeshStandardMaterial({ color: pick(HAIR_COLORS), roughness: 0.85 });
  const shirtMat = new THREE.MeshStandardMaterial({ color: pick(SHIRT_COLORS), roughness: 0.78 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: pick(PANTS_COLORS), roughness: 0.84 });
  const shoeMat = new THREE.MeshStandardMaterial({ color: 0x18181b, roughness: 0.65 });

  // Body pivot for subtle vertical bobbing while walking
  const body = new THREE.Group();
  root.add(body);

  // Pelvis / hips
  const hips = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.16, 0.2), pantsMat);
  hips.position.set(0, 0.88, 0);
  hips.castShadow = true;
  body.add(hips);

  // Sculpted upper torso (tapered shoulders)
  const torso = new THREE.Mesh(
    new THREE.CylinderGeometry(0.18, 0.15, 0.5, 10),
    shirtMat
  );
  torso.scale.set(1.18, 1.0, 0.72);
  torso.position.set(0, 1.18, 0);
  torso.castShadow = true;
  body.add(torso);

  // Optional backpack (35% of pedestrians)
  if (Math.random() < 0.35) {
    const packMat = new THREE.MeshStandardMaterial({
      color: pick([0x1e293b, 0x991b1b, 0x1d4ed8, 0x4d7c0f]),
      roughness: 0.82
    });
    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.36, 0.14), packMat);
    backpack.position.set(0, 1.2, -0.17);
    backpack.castShadow = true;
    body.add(backpack);
  }

  // Neck & Head
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.09, 8), skinMat);
  neck.position.set(0, 1.46, 0);
  body.add(neck);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 14), skinMat);
  head.position.set(0, 1.59, 0.01);
  head.castShadow = true;
  body.add(head);

  // Hair cap on top/back of head
  const hair = new THREE.Mesh(
    new THREE.SphereGeometry(0.132, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    hairMat
  );
  hair.position.set(0, 1.61, -0.01);
  hair.rotation.x = -0.22;
  body.add(hair);

  // Left & Right Arms pivoted at shoulders
  const buildArm = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.24, 1.38, 0);

    const upperArm = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.046, 0.3, 8), shirtMat);
    upperArm.position.y = -0.14;
    upperArm.castShadow = true;
    pivot.add(upperArm);

    const foreArm = new THREE.Mesh(new THREE.CylinderGeometry(0.044, 0.038, 0.28, 8), skinMat);
    foreArm.position.y = -0.41;
    pivot.add(foreArm);

    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.042, 8, 8), skinMat);
    hand.position.y = -0.56;
    pivot.add(hand);

    body.add(pivot);
    return pivot;
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Left & Right Legs pivoted at hips
  const buildLeg = (side) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.1, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.06, 0.42, 8), pantsMat);
    thigh.position.y = -0.21;
    thigh.castShadow = true;
    pivot.add(thigh);

    const calf = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.045, 0.38, 8), pantsMat);
    calf.position.y = -0.59;
    calf.castShadow = true;
    pivot.add(calf);

    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.21), shoeMat);
    shoe.position.set(0, -0.8, 0.04);
    pivot.add(shoe);

    body.add(pivot);
    return pivot;
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  let phase = Math.random() * Math.PI * 2;

  function updateWalk(dt, speed) {
    if (speed > 0.08) {
      phase += dt * speed * 4.8;
      const swing = Math.sin(phase) * 0.56;
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;
      leftArm.rotation.x = -swing * 0.72;
      rightArm.rotation.x = swing * 0.72;
      body.position.y = Math.abs(Math.sin(phase)) * 0.045;
    } else {
      // Smoothly return limbs to neutral idle stance
      const relax = Math.min(1, dt * 10);
      leftLeg.rotation.x *= 1 - relax;
      rightLeg.rotation.x *= 1 - relax;
      leftArm.rotation.x *= 1 - relax;
      rightArm.rotation.x *= 1 - relax;
      body.position.y *= 1 - relax;
    }
  }

  return { mesh: root, updateWalk };
}
