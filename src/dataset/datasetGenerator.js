import * as THREE from 'three';
import { DIRECTIONS } from '../simulation/roadNetwork.js';
import {
  YOLO_CLASSES,
  computeFrameAnnotations,
  formatYoloTxt,
  buildDataYaml
} from './annotator.js';
import { ImageAugmenter } from './imageAugmenter.js';
import { ZipBuilder } from './zipBuilder.js';

export const CAPTURE_WIDTH = 1280;
export const CAPTURE_HEIGHT = 960;

const SKY_PRESETS = [
  { name: 'clear_day', sky: 0xbad4ed, sunColor: 0xfffbeb, sunInt: 1.85, hemiInt: 0.85, exposure: 1.06 },
  { name: 'bright_noon', sky: 0xcbe4fa, sunColor: 0xffffff, sunInt: 2.15, hemiInt: 0.95, exposure: 1.12 },
  { name: 'overcast', sky: 0xc5ced8, sunColor: 0xeef2f6, sunInt: 1.25, hemiInt: 1.08, exposure: 1.02 },
  { name: 'warm_afternoon', sky: 0xd9cdb8, sunColor: 0xffe4b5, sunInt: 1.95, hemiInt: 0.78, exposure: 1.04 },
  { name: 'cool_morning', sky: 0xb7cde6, sunColor: 0xe6f0ff, sunInt: 1.55, hemiInt: 0.82, exposure: 0.98 }
];

function canvasToJpegBytes(canvas, quality = 0.91) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      async (blob) => {
        if (!blob) {
          reject(new Error('Failed to encode capture canvas to JPEG.'));
          return;
        }
        try {
          const buf = await blob.arrayBuffer();
          resolve(new Uint8Array(buf));
        } catch (err) {
          reject(err);
        }
      },
      'image/jpeg',
      quality
    );
  });
}

function padIndex(n) {
  return String(n).padStart(5, '0');
}

/**
 * Automatic Synthetic YOLO Dataset Generator:
 * - Captures 1280x960 RGB JPEG frames + accurate YOLO TXT bounding boxes
 * - Splits into train (70%), val (20%), test (10%) using COMPLETELY SEPARATE
 *   simulation runs (full reset + fresh vehicles/pedestrians/lighting per split)
 *   to guarantee zero data leakage.
 * - Randomizes vehicle colors, densities, pedestrian positions, lighting/shadows,
 *   camera height/angle/FOV/roll, and realistic smartphone image variations
 *   (blur, glare, perspective distortion, reduced resolution).
 * - Exports Ultralytics-compatible ZIP with images/, labels/, and data.yaml.
 */
export class DatasetGenerator {
  constructor({
    scene,
    renderer,
    camera,
    orbitControls,
    lights,
    staticOccluders,
    signalController,
    vehicleManager,
    pedestrianManager,
    onProgress,
    onStateChange
  }) {
    this.scene = scene;
    this.renderer = renderer;
    this.displayCamera = camera;
    this.orbitControls = orbitControls;
    this.lights = lights; // { sunLight, hemiLight, fillLight }
    this.staticOccluders = staticOccluders || [];
    this.signalController = signalController;
    this.vehicleManager = vehicleManager;
    this.pedestrianManager = pedestrianManager;
    this.onProgress = onProgress;
    this.onStateChange = onStateChange;

    this.captureCanvas = document.createElement('canvas');
    this.captureCanvas.width = CAPTURE_WIDTH;
    this.captureCanvas.height = CAPTURE_HEIGHT;
    this.captureCtx = this.captureCanvas.getContext('2d');

    this.captureCamera = new THREE.PerspectiveCamera(44, CAPTURE_WIDTH / CAPTURE_HEIGHT, 0.5, 420);
    this.augmenter = new ImageAugmenter(CAPTURE_WIDTH, CAPTURE_HEIGHT);
    this.zip = new ZipBuilder();

    this.isGenerating = false;
    this.stopRequested = false;

    this.targetCount = 1000;
    this.generatedCount = 0;
    this.currentSplit = null;
    this.splitCounts = { train: 0, val: 0, test: 0 };
    this.splitTargets = { train: 700, val: 200, test: 100 };
    this.classCounts = new Array(YOLO_CLASSES.length).fill(0);
    this.augmentationCounts = {};
    this.lastCaptureMeta = null;

    this._savedState = null;
  }

  getSummary() {
    return {
      isGenerating: this.isGenerating,
      targetCount: this.targetCount,
      generatedCount: this.generatedCount,
      currentSplit: this.currentSplit,
      splitTargets: { ...this.splitTargets },
      splitCounts: { ...this.splitCounts },
      classCounts: [...this.classCounts],
      totalBoxes: this.classCounts.reduce((a, b) => a + b, 0),
      resolution: `${CAPTURE_WIDTH}x${CAPTURE_HEIGHT}`,
      augmentationCounts: { ...this.augmentationCounts },
      hasExportableData: this.generatedCount > 0,
      lastCaptureMeta: this.lastCaptureMeta
    };
  }

  computeSplitPlan(total) {
    const n = Math.max(3, Math.round(Number(total) || 1000));
    const train = Math.max(1, Math.round(n * 0.7));
    const val = Math.max(1, Math.round(n * 0.2));
    const test = Math.max(1, n - train - val);
    return { total: train + val + test, train, val, test };
  }

  saveUserSimulationState() {
    this._savedState = {
      vehicleDensity: { ...this.vehicleManager.density },
      pedDensity: { ...this.pedestrianManager.density },
      emergencyTestMode: this.vehicleManager.emergencyTestMode,
      skyHex: this.scene.background.getHex(),
      sunPos: this.lights.sunLight.position.clone(),
      sunColor: this.lights.sunLight.color.getHex(),
      sunIntensity: this.lights.sunLight.intensity,
      hemiIntensity: this.lights.hemiLight.intensity,
      exposure: this.renderer.toneMappingExposure,
      camPos: this.displayCamera.position.clone(),
      camFov: this.displayCamera.fov,
      camTarget: this.orbitControls.target.clone()
    };
  }

  restoreUserSimulationState() {
    this.vehicleManager.setDatasetSpawningMode(false);
    if (!this._savedState) return;
    const s = this._savedState;

    DIRECTIONS.forEach((d) => {
      this.vehicleManager.setDensity(d, s.vehicleDensity[d]);
      this.pedestrianManager.setDensity(d, s.pedDensity[d]);
    });
    this.vehicleManager.setEmergencyTestMode(s.emergencyTestMode);

    this.scene.background.setHex(s.skyHex);
    if (this.scene.fog) this.scene.fog.color.setHex(s.skyHex);
    this.lights.sunLight.position.copy(s.sunPos);
    this.lights.sunLight.color.setHex(s.sunColor);
    this.lights.sunLight.intensity = s.sunIntensity;
    this.lights.hemiLight.intensity = s.hemiIntensity;
    this.renderer.toneMappingExposure = s.exposure;

    this.displayCamera.position.copy(s.camPos);
    this.displayCamera.fov = s.camFov;
    this.displayCamera.updateProjectionMatrix();
    this.orbitControls.target.copy(s.camTarget);
    this.orbitControls.update();

    this._savedState = null;
  }

  randomizeDensities() {
    DIRECTIONS.forEach((dir) => {
      const vehD = 30 + Math.floor(Math.random() * 66); // 30%..95%
      const pedD = 30 + Math.floor(Math.random() * 61); // 30%..90%
      this.vehicleManager.setDensity(dir, vehD);
      this.pedestrianManager.setDensity(dir, pedD);
    });
  }

  randomizeLighting() {
    const preset = SKY_PRESETS[Math.floor(Math.random() * SKY_PRESETS.length)];
    this.scene.background.setHex(preset.sky);
    if (this.scene.fog) this.scene.fog.color.setHex(preset.sky);

    // Randomize sun azimuth (0..360 deg) and elevation (32..78 deg) for shadow diversity
    const azimuth = Math.random() * Math.PI * 2;
    const elevation = THREE.MathUtils.degToRad(32 + Math.random() * 46);
    const sunDist = 96;
    this.lights.sunLight.position.set(
      Math.cos(azimuth) * Math.cos(elevation) * sunDist,
      Math.sin(elevation) * sunDist,
      Math.sin(azimuth) * Math.cos(elevation) * sunDist
    );

    this.lights.sunLight.color.setHex(preset.sunColor);
    this.lights.sunLight.intensity = preset.sunInt * (0.88 + Math.random() * 0.24);
    this.lights.hemiLight.intensity = preset.hemiInt * (0.88 + Math.random() * 0.24);
    this.renderer.toneMappingExposure = preset.exposure * (0.94 + Math.random() * 0.12);
  }

  randomizeCaptureCamera() {
    // Realistic overhead & angled smartphone camera framing + perspective distortion
    const distance = 44 + Math.random() * 34; // 44m..78m height/distance
    const tiltDeg = 1.0 + Math.random() * 29.0; // 1 deg (true overhead) to 30 deg angled
    const yawDeg = -180 + Math.random() * 360;
    const fov = 38 + Math.random() * 14; // 38..52 deg perspective distortion variation
    const rollRad = THREE.MathUtils.degToRad((Math.random() - 0.5) * 8); // ±4 deg handheld roll
    const targetX = (Math.random() - 0.5) * 10;
    const targetZ = (Math.random() - 0.5) * 10;

    const sph = new THREE.Spherical(
      distance,
      THREE.MathUtils.degToRad(tiltDeg),
      THREE.MathUtils.degToRad(yawDeg)
    );
    const offset = new THREE.Vector3().setFromSpherical(sph);

    this.captureCamera.fov = fov;
    this.captureCamera.aspect = CAPTURE_WIDTH / CAPTURE_HEIGHT;
    this.captureCamera.up.set(0, 1, 0);
    this.captureCamera.position.set(targetX + offset.x, offset.y, targetZ + offset.z);
    this.captureCamera.lookAt(targetX, 0, targetZ);
    // Apply slight handheld camera roll in local camera Z axis AFTER lookAt
    this.captureCamera.rotateZ(rollRad);
    this.captureCamera.updateMatrixWorld(true);
    this.captureCamera.updateProjectionMatrix();

    return {
      distance: Number(distance.toFixed(1)),
      tiltDeg: Number(tiltDeg.toFixed(1)),
      yawDeg: Number(yawDeg.toFixed(1)),
      fov: Number(fov.toFixed(1))
    };
  }

  /**
   * Advances simulation cleanly in fixed 0.05s steps so collision physics &
   * traffic lights remain 100% accurate during fast synthetic capture.
   */
  stepSimulationSeconds(seconds) {
    const fixedDt = 0.05;
    const steps = Math.max(1, Math.round(seconds / fixedDt));
    for (let i = 0; i < steps; i++) {
      this.signalController.update(fixedDt, {
        pedestriansCrossingAxis: (axis) => this.pedestrianManager.hasPedestriansCrossingAxis(axis),
        vehiclesInBoxOnAxis: (axis) => this.vehicleManager.hasVehiclesInBoxOnAxis(axis)
      });
      const activePeds = this.pedestrianManager.getActivePedestrians();
      const activeVehicles = this.vehicleManager.getActiveVehicles();
      this.vehicleManager.update(fixedDt, activePeds);
      this.pedestrianManager.update(fixedDt, activeVehicles);
    }
  }

  /**
   * Renders one clean 1280x960 frame using captureCamera without disturbing layout,
   * applies realistic camera augmentations, and extracts exact YOLO bounding boxes.
   */
  async captureSingleFrame(splitName, splitIndex) {
    const camParams = this.randomizeCaptureCamera();

    // Extract accurate 3D -> 2D annotations using exact captureCamera BEFORE post-render effects
    const annotations = computeFrameAnnotations({
      camera: this.captureCamera,
      vehicles: this.vehicleManager.getActiveVehicles(),
      pedestrians: this.pedestrianManager.getActivePedestrians(),
      staticOccluders: this.staticOccluders,
      imgWidth: CAPTURE_WIDTH,
      imgHeight: CAPTURE_HEIGHT,
      checkOcclusion: true
    });

    if (annotations.length === 0) {
      return null;
    }

    // Save current display renderer state
    const prevSize = new THREE.Vector2();
    this.renderer.getSize(prevSize);
    const prevPixelRatio = this.renderer.getPixelRatio();

    // Render crisp antialiased 1280x960 frame offscreen (updateStyle = false -> zero CSS jitter)
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(CAPTURE_WIDTH, CAPTURE_HEIGHT, false);
    this.renderer.render(this.scene, this.captureCamera);

    // Copy synchronously from WebGL drawing buffer onto 1280x960 2D canvas
    this.captureCtx.clearRect(0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);
    this.captureCtx.drawImage(this.renderer.domElement, 0, 0, CAPTURE_WIDTH, CAPTURE_HEIGHT);

    // Restore live viewport renderer immediately
    this.renderer.setPixelRatio(prevPixelRatio);
    this.renderer.setSize(prevSize.x, prevSize.y, false);
    this.renderer.render(this.scene, this.displayCamera);

    // Apply smartphone-camera image variations (blur, glare, low-res, exposure)
    const appliedAugs = this.augmenter.applyRandomCameraEffects(this.captureCanvas, this.captureCtx);
    appliedAugs.forEach((tag) => {
      const key = tag.startsWith('lowres_') ? 'reduced_resolution' : tag;
      this.augmentationCounts[key] = (this.augmentationCounts[key] || 0) + 1;
    });

    const jpegBytes = await canvasToJpegBytes(this.captureCanvas, 0.91);
    const txtContent = formatYoloTxt(annotations);
    const stem = `${splitName}_${padIndex(splitIndex)}`;

    this.zip.addBytes(`trafficsim_yolo_dataset/images/${splitName}/${stem}.jpg`, jpegBytes);
    this.zip.addText(`trafficsim_yolo_dataset/labels/${splitName}/${stem}.txt`, txtContent);

    annotations.forEach((a) => {
      this.classCounts[a.classId] = (this.classCounts[a.classId] || 0) + 1;
    });

    this.lastCaptureMeta = {
      stem,
      split: splitName,
      width: CAPTURE_WIDTH,
      height: CAPTURE_HEIGHT,
      boxCount: annotations.length,
      augmentations: appliedAugs,
      camera: camParams,
      sampleYoloLines: txtContent.split('\n').slice(0, 5)
    };

    return { stem, annotations, jpegBytes, txtContent };
  }

  /**
   * Starts automatic dataset generation across 3 completely independent simulation runs
   * (train -> val -> test) to guarantee zero data leakage between splits.
   */
  async start(targetCount = 1000) {
    if (this.isGenerating) return;

    const plan = this.computeSplitPlan(targetCount);
    this.targetCount = plan.total;
    this.splitTargets = { train: plan.train, val: plan.val, test: plan.test };
    this.splitCounts = { train: 0, val: 0, test: 0 };
    this.generatedCount = 0;
    this.classCounts = new Array(YOLO_CLASSES.length).fill(0);
    this.augmentationCounts = {};
    this.lastCaptureMeta = null;
    this.zip.clear();

    this.isGenerating = true;
    this.stopRequested = false;
    this.saveUserSimulationState();

    // Enable balanced 7-class spawning ONLY during dataset generation
    this.vehicleManager.setEmergencyTestMode(false);
    this.vehicleManager.setDatasetSpawningMode(true);

    if (this.onStateChange) this.onStateChange(this.getSummary());

    const splits = [
      { name: 'train', count: plan.train },
      { name: 'val', count: plan.val },
      { name: 'test', count: plan.test }
    ];

    try {
      for (let sIdx = 0; sIdx < splits.length; sIdx++) {
        if (this.stopRequested) break;

        const split = splits[sIdx];
        this.currentSplit = split.name;

        // INDEPENDENT SIMULATION RUN FOR THIS SPLIT (prevents train/val/test data leakage)
        this.randomizeDensities();
        this.signalController.reset();
        this.vehicleManager.reset();
        this.pedestrianManager.reset();
        this.randomizeLighting();

        // Warm up fresh simulation run so traffic & pedestrians fill all approaches naturally
        this.stepSimulationSeconds(6.0 + Math.random() * 4.0);

        let capturedInSplit = 0;
        let attempts = 0;
        const maxAttempts = split.count * 3 + 20;

        while (capturedInSplit < split.count && attempts < maxAttempts && !this.stopRequested) {
          attempts++;

          // Step simulation forward 1.4s..3.0s between frames for uncorrelated scenes
          this.stepSimulationSeconds(1.4 + Math.random() * 1.6);

          // Periodically vary lighting and traffic density mid-run
          if (attempts % 3 === 0) this.randomizeLighting();
          if (attempts % 12 === 0) this.randomizeDensities();

          const res = await this.captureSingleFrame(split.name, capturedInSplit + 1);
          if (res) {
            capturedInSplit++;
            this.splitCounts[split.name] = capturedInSplit;
            this.generatedCount++;
            if (this.onProgress) this.onProgress(this.getSummary());
          }

          // Yield to browser event loop so UI updates smoothly and Stop button stays instant
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
    } finally {
      this.isGenerating = false;
      this.currentSplit = null;
      this.restoreUserSimulationState();
      // Reset simulation back to clean ordinary traffic after dataset generation ends
      this.signalController.reset();
      this.vehicleManager.reset();
      this.pedestrianManager.reset();
      if (this.onStateChange) this.onStateChange(this.getSummary());
      if (this.onProgress) this.onProgress(this.getSummary());
    }

    return this.getSummary();
  }

  stop() {
    if (this.isGenerating) {
      this.stopRequested = true;
    }
  }

  /**
   * Builds and returns the Ultralytics-compatible ZIP Blob (images/, labels/, data.yaml).
   */
  buildExportZipBlob() {
    if (this.generatedCount <= 0) return null;

    // Create a fresh ZipBuilder sharing existing image/label entries + adding data.yaml & summary
    const exportZip = new ZipBuilder();
    exportZip.entries = [...this.zip.entries];
    exportZip.addText('trafficsim_yolo_dataset/data.yaml', buildDataYaml());
    exportZip.addText(
      'trafficsim_yolo_dataset/dataset_summary.json',
      JSON.stringify(
        {
          generatedAt: new Date().toISOString(),
          resolution: { width: CAPTURE_WIDTH, height: CAPTURE_HEIGHT },
          separateRunsPerSplit: true,
          splits: this.splitCounts,
          totalImages: this.generatedCount,
          classes: YOLO_CLASSES.map((c, idx) => ({
            id: c.id,
            name: c.name,
            instances: this.classCounts[idx] || 0
          })),
          augmentations: this.augmentationCounts
        },
        null,
        2
      )
    );
    return exportZip.buildBlob();
  }

  /**
   * Triggers browser download of the Ultralytics-ready ZIP archive.
   */
  exportZip(filename = 'trafficsim_yolo_dataset.zip') {
    const blob = this.buildExportZipBlob();
    if (!blob) return { ok: false, message: 'No dataset images generated yet.' };

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 10000);

    return {
      ok: true,
      sizeBytes: blob.size,
      fileCount: this.zip.getFileCount() + 2,
      filename
    };
  }
}
