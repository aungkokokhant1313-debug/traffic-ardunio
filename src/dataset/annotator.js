import * as THREE from 'three';

export const YOLO_CLASSES = [
  { id: 0, name: 'car', color: '#38bdf8' },
  { id: 1, name: 'truck', color: '#fb923c' },
  { id: 2, name: 'bus', color: '#facc15' },
  { id: 3, name: 'motorcycle', color: '#c084fc' },
  { id: 4, name: 'pedestrian', color: '#4ade80' },
  { id: 5, name: 'ambulance', color: '#f87171' },
  { id: 6, name: 'police car', color: '#60a5fa' }
];

const VEHICLE_TYPE_TO_CLASS = {
  car: 0,
  suv: 0,
  truck: 1,
  bus: 2,
  motorcycle: 3,
  ambulance: 5,
  police: 6
};

export function mapVehicleTypeToClassId(type) {
  return VEHICLE_TYPE_TO_CLASS[type] !== undefined ? VEHICLE_TYPE_TO_CLASS[type] : 0;
}

// Reusable scratch math objects to avoid per-frame GC churn
const _corner = new THREE.Vector3();
const _camSpace = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _raycaster = new THREE.Raycaster();
const _worldBox = new THREE.Box3();
const _samplePt = new THREE.Vector3();

/**
 * Checks whether `hitObject` is a descendant of `targetRoot`.
 */
function isDescendantOf(hitObject, targetRoot) {
  let curr = hitObject;
  while (curr) {
    if (curr === targetRoot) return true;
    curr = curr.parent;
  }
  return false;
}

/**
 * Projects every child Mesh's tight local bounding box into 2D screen space,
 * producing an accurate tight silhouette box rather than a loose world AABB.
 */
function projectObjectToScreenBox(rootMesh, camera, imgWidth, imgHeight, minPxAt1280 = 9) {
  rootMesh.updateWorldMatrix(true, true);

  let rawMinX = Infinity;
  let rawMinY = Infinity;
  let rawMaxX = -Infinity;
  let rawMaxY = -Infinity;
  let validPoints = 0;
  let totalPoints = 0;

  const invCamMatrix = camera.matrixWorldInverse;

  rootMesh.traverse((child) => {
    if (!child.isMesh || !child.visible || !child.geometry) return;
    const geom = child.geometry;
    if (!geom.boundingBox) geom.computeBoundingBox();
    const bb = geom.boundingBox;
    if (!bb) return;

    const min = bb.min;
    const max = bb.max;
    const xs = [min.x, max.x];
    const ys = [min.y, max.y];
    const zs = [min.z, max.z];

    for (let ix = 0; ix < 2; ix++) {
      for (let iy = 0; iy < 2; iy++) {
        for (let iz = 0; iz < 2; iz++) {
          totalPoints++;
          _corner.set(xs[ix], ys[iy], zs[iz]).applyMatrix4(child.matrixWorld);

          // Verify point is strictly in front of camera near plane
          _camSpace.copy(_corner).applyMatrix4(invCamMatrix);
          if (_camSpace.z >= -camera.near) continue;

          _corner.project(camera);
          const sx = (_corner.x * 0.5 + 0.5) * imgWidth;
          const sy = (-_corner.y * 0.5 + 0.5) * imgHeight;

          if (sx < rawMinX) rawMinX = sx;
          if (sx > rawMaxX) rawMaxX = sx;
          if (sy < rawMinY) rawMinY = sy;
          if (sy > rawMaxY) rawMaxY = sy;
          validPoints++;
        }
      }
    }
  });

  if (validPoints === 0 || validPoints < totalPoints * 0.4) return null;

  const rawW = rawMaxX - rawMinX;
  const rawH = rawMaxY - rawMinY;
  if (rawW <= 1 || rawH <= 1) return null;

  // Clip box to image frame [0, imgWidth] x [0, imgHeight]
  const xMin = Math.max(0, Math.min(imgWidth, rawMinX));
  const yMin = Math.max(0, Math.min(imgHeight, rawMinY));
  const xMax = Math.max(0, Math.min(imgWidth, rawMaxX));
  const yMax = Math.max(0, Math.min(imgHeight, rawMaxY));

  const clippedW = xMax - xMin;
  const clippedH = yMax - yMin;
  if (clippedW <= 0 || clippedH <= 0) return null;

  const rawArea = rawW * rawH;
  const clippedArea = clippedW * clippedH;
  const inFrameRatio = clippedArea / rawArea;

  // Exclude objects that are mostly outside the viewport
  if (inFrameRatio < 0.25) return null;

  // Minimum visible pixel size scaled cleanly to resolution (lower for standing overhead pedestrians)
  const scale = Math.min(imgWidth / 1280, imgHeight / 960);
  const minPx = Math.max(4, Math.round(minPxAt1280 * scale));
  if (clippedW < minPx || clippedH < minPx) return null;

  return { xMin, yMin, xMax, yMax, width: clippedW, height: clippedH, inFrameRatio };
}

/**
 * Raycast occlusion check against static buildings, traffic poles, trees, and other vehicles.
 * Samples 9 points across the object's upper & middle 3D volume; if zero rays can see the
 * object without hitting an occluder closer to the camera, the object is fully occluded.
 */
function isObjectOccluded(rootMesh, camera, occluderRoots) {
  if (!occluderRoots || occluderRoots.length === 0) return false;

  _worldBox.setFromObject(rootMesh);
  if (_worldBox.isEmpty()) return true;

  const cx = (_worldBox.min.x + _worldBox.max.x) * 0.5;
  const cz = (_worldBox.min.z + _worldBox.max.z) * 0.5;
  const hx = (_worldBox.max.x - _worldBox.min.x) * 0.34;
  const hz = (_worldBox.max.z - _worldBox.min.z) * 0.34;
  const yTop = _worldBox.max.y - 0.08;
  const yMid = (_worldBox.min.y + _worldBox.max.y) * 0.55;

  const samples = [
    [cx, yTop, cz],
    [cx - hx, yTop, cz - hz],
    [cx + hx, yTop, cz - hz],
    [cx - hx, yTop, cz + hz],
    [cx + hx, yTop, cz + hz],
    [cx, yMid, cz],
    [cx + hx, yMid, cz],
    [cx - hx, yMid, cz],
    [cx, yMid, cz + hz]
  ];

  let visibleHits = 0;

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    _samplePt.set(s[0], s[1], s[2]);
    _rayDir.subVectors(_samplePt, camera.position);
    const dist = _rayDir.length();
    if (dist < 0.2) {
      visibleHits++;
      continue;
    }
    _rayDir.divideScalar(dist);

    _raycaster.set(camera.position, _rayDir);
    _raycaster.near = camera.near;
    _raycaster.far = Math.max(camera.near + 0.1, dist - 0.3);

    let blocked = false;
    for (let o = 0; o < occluderRoots.length; o++) {
      const occ = occluderRoots[o];
      if (!occ || occ === rootMesh) continue;
      const hits = _raycaster.intersectObject(occ, true);
      if (hits.length > 0 && !isDescendantOf(hits[0].object, rootMesh)) {
        blocked = true;
        break;
      }
    }

    if (!blocked) {
      visibleHits++;
      if (visibleHits >= 2) return false; // Clearly visible
    }
  }

  return visibleHits === 0;
}

/**
 * Extracts accurate, occlusion-filtered YOLO annotations for all visible
 * vehicles and pedestrians in the scene using `camera` at `imgWidth x imgHeight`.
 */
export function computeFrameAnnotations({
  camera,
  vehicles,
  pedestrians,
  staticOccluders = [],
  imgWidth,
  imgHeight,
  checkOcclusion = true
}) {
  camera.updateMatrixWorld(true);
  camera.updateProjectionMatrix();

  const annotations = [];

  // Build dynamic occluder list once per frame (static buildings + all active vehicles)
  const vehicleMeshes = vehicles.map((v) => v.mesh);

  // 1. Annotate Vehicles (car, truck, bus, motorcycle, ambulance, police car)
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (!v.mesh || !v.mesh.visible) continue;

    const proj = projectObjectToScreenBox(v.mesh, camera, imgWidth, imgHeight, 9);
    if (!proj) continue;

    if (checkOcclusion) {
      const occluders = [...staticOccluders, ...vehicleMeshes];
      if (isObjectOccluded(v.mesh, camera, occluders)) continue;
    }

    const classId = mapVehicleTypeToClassId(v.type);
    const cls = YOLO_CLASSES[classId];
    annotations.push({
      classId,
      className: cls.name,
      color: cls.color,
      entityId: `veh_${v.id}`,
      xMin: proj.xMin,
      yMin: proj.yMin,
      xMax: proj.xMax,
      yMax: proj.yMax,
      cx: ((proj.xMin + proj.xMax) * 0.5) / imgWidth,
      cy: ((proj.yMin + proj.yMax) * 0.5) / imgHeight,
      w: proj.width / imgWidth,
      h: proj.height / imgHeight
    });
  }

  // 2. Annotate Pedestrians (class 4: pedestrian)
  for (let i = 0; i < pedestrians.length; i++) {
    const p = pedestrians[i];
    if (!p.mesh || !p.mesh.visible) continue;

    const proj = projectObjectToScreenBox(p.mesh, camera, imgWidth, imgHeight, 4.5);
    if (!proj) continue;

    if (checkOcclusion) {
      const occluders = [...staticOccluders, ...vehicleMeshes];
      if (isObjectOccluded(p.mesh, camera, occluders)) continue;
    }

    const cls = YOLO_CLASSES[4];
    annotations.push({
      classId: 4,
      className: cls.name,
      color: cls.color,
      entityId: `ped_${p.id}`,
      xMin: proj.xMin,
      yMin: proj.yMin,
      xMax: proj.xMax,
      yMax: proj.yMax,
      cx: ((proj.xMin + proj.xMax) * 0.5) / imgWidth,
      cy: ((proj.yMin + proj.yMax) * 0.5) / imgHeight,
      w: proj.width / imgWidth,
      h: proj.height / imgHeight
    });
  }

  return annotations;
}

/**
 * Formats annotations into standard Ultralytics YOLO TXT lines:
 * <class_id> <x_center> <y_center> <width> <height>
 */
export function formatYoloTxt(annotations) {
  return annotations
    .map((a) => {
      const cx = THREE.MathUtils.clamp(a.cx, 0, 1).toFixed(6);
      const cy = THREE.MathUtils.clamp(a.cy, 0, 1).toFixed(6);
      const w = THREE.MathUtils.clamp(a.w, 0.0001, 1).toFixed(6);
      const h = THREE.MathUtils.clamp(a.h, 0.0001, 1).toFixed(6);
      return `${a.classId} ${cx} ${cy} ${w} ${h}`;
    })
    .join('\n');
}

/**
 * Generates Ultralytics-compatible data.yaml configuration.
 */
export function buildDataYaml() {
  const lines = [
    '# TrafficSim 3D Synthetic YOLO Dataset',
    'path: .',
    'train: images/train',
    'val: images/val',
    'test: images/test',
    '',
    `nc: ${YOLO_CLASSES.length}`,
    'names:'
  ];
  YOLO_CLASSES.forEach((c) => {
    lines.push(`  ${c.id}: ${c.name}`);
  });
  return `${lines.join('\n')}\n`;
}

/**
 * Renders bounding boxes & class labels cleanly onto a 2D overlay canvas for visual verification.
 */
export function drawAnnotationOverlay(ctx, annotations, width, height) {
  ctx.clearRect(0, 0, width, height);
  if (!annotations || annotations.length === 0) return;

  ctx.save();
  ctx.lineWidth = 2;
  ctx.font = '600 11px "Inter", "Segoe UI", sans-serif';
  ctx.textBaseline = 'top';

  for (let i = 0; i < annotations.length; i++) {
    const a = annotations[i];
    const x = Math.round(a.xMin);
    const y = Math.round(a.yMin);
    const w = Math.round(a.xMax - a.xMin);
    const h = Math.round(a.yMax - a.yMin);

    ctx.strokeStyle = a.color;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);

    const label = `${a.classId}:${a.className}`;
    const textW = ctx.measureText(label).width;
    const tagH = 16;
    const tagY = y >= tagH ? y - tagH : y;

    ctx.fillStyle = a.color;
    ctx.fillRect(x, tagY, textW + 8, tagH);

    ctx.fillStyle = '#090d14';
    ctx.fillText(label, x + 4, tagY + 2);
  }
  ctx.restore();
}
