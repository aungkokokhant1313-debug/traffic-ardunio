import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';

import { buildEnvironment } from './scene/environment.js';
import { buildCityBuildings } from './models/buildings.js';
import { buildTrafficLights } from './models/trafficLight.js';
import { buildRoadNetwork } from './simulation/roadNetwork.js';
import { TrafficSignalController } from './simulation/trafficSignals.js';
import { VehicleManager } from './simulation/vehicleManager.js';
import { PedestrianManager } from './simulation/pedestrianManager.js';
import { ArduinoWebSocketClient } from './network/websocketClient.js';
import { setupDashboardControls } from './ui/controls.js';
import { computeFrameAnnotations, drawAnnotationOverlay } from './dataset/annotator.js';
import { DatasetGenerator } from './dataset/datasetGenerator.js';

function init() {
  const mount = document.getElementById('canvas-mount');

  // --- Scene & Sky ---
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbad4ed);
  scene.fog = new THREE.Fog(0xbad4ed, 120, 245);

  // --- Camera ---
  const width = mount.clientWidth || window.innerWidth;
  const height = mount.clientHeight || window.innerHeight;
  const camera = new THREE.PerspectiveCamera(44, width / height, 0.5, 420);
  camera.position.set(0, 62, 1.1);

  // --- Renderer ---
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    powerPreference: 'high-performance'
  });
  renderer.setSize(width, height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.06;
  mount.appendChild(renderer.domElement);

  // --- Orbit Controls (Zoom, Rotation, Angle & Pan) ---
  const orbitControls = new OrbitControls(camera, renderer.domElement);
  orbitControls.enableDamping = true;
  orbitControls.dampingFactor = 0.08;
  orbitControls.minDistance = 24;
  orbitControls.maxDistance = 130;
  orbitControls.minPolarAngle = 0.012; // ~0.7 deg -> clean fixed overhead view
  orbitControls.maxPolarAngle = Math.PI * 0.47; // prevents going underground
  orbitControls.target.set(0, 0, 0);

  // --- Realistic Daylight Lighting ---
  const hemiLight = new THREE.HemisphereLight(0xe0f2fe, 0x475569, 0.85);
  hemiLight.position.set(0, 80, 0);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.85);
  sunLight.position.set(46, 82, 36);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 15;
  sunLight.shadow.camera.far = 210;
  const shadowSpan = 64;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.0005;
  scene.add(sunLight);

  const fillLight = new THREE.DirectionalLight(0xc7d2fe, 0.42);
  fillLight.position.set(-45, 40, -35);
  scene.add(fillLight);

  // --- World Geometry & Models ---
  buildEnvironment(scene);
  const cityBuildingsGroup = buildCityBuildings(scene);
  const trafficLightMeshes = buildTrafficLights(scene);
  const staticOccluders = [
    cityBuildingsGroup,
    ...Object.values(trafficLightMeshes).map((tl) => tl.group)
  ];

  // --- Simulation Systems ---
  const roadNetwork = buildRoadNetwork();
  const signalController = new TrafficSignalController();
  const vehicleManager = new VehicleManager(scene, roadNetwork, signalController);
  const pedestrianManager = new PedestrianManager(scene, roadNetwork, signalController);

  // Sync 3D traffic light lenses whenever signal state changes
  signalController.onChange(({ states }) => {
    Object.entries(states).forEach(([dir, state]) => {
      if (trafficLightMeshes[dir]) {
        trafficLightMeshes[dir].setState(state);
      }
    });
  });

  // Initial traffic & pedestrian population
  vehicleManager.seedInitialTraffic();
  pedestrianManager.seedInitialPedestrians();

  // --- Simulation State Controller ---
  let uiHandles = null;
  const simState = {
    running: true,
    elapsed: 0,
    start() {
      this.running = true;
      if (uiHandles) uiHandles.syncPlaybackUI();
    },
    pause() {
      this.running = false;
      if (uiHandles) uiHandles.syncPlaybackUI();
    },
    reset() {
      this.elapsed = 0;
      signalController.reset();
      vehicleManager.reset();
      pedestrianManager.reset();
      if (uiHandles) {
        uiHandles.syncPlaybackUI();
        uiHandles.updateStats(0);
      }
    }
  };

  // --- External Arduino WebSocket Bridge ---
  const wsClient = new ArduinoWebSocketClient({
    signalController,
    onPlaybackCommand: (cmd) => {
      if (cmd === 'start') simState.start();
      else if (cmd === 'pause') simState.pause();
      else if (cmd === 'reset') simState.reset();
    },
    onAmbulanceCommand: (req) => {
      if (req.action === 'spawn') vehicleManager.spawnAmbulance(req.direction);
      else if (req.action === 'remove') vehicleManager.removeAmbulance();
      else if (req.action === 'mode') vehicleManager.setEmergencyTestMode(req.mode === 'emergency');
      if (uiHandles) uiHandles.syncAmbulanceUI();
    }
  });

  // --- Synthetic YOLO Dataset Generator ---
  const labelPreviewCanvas = document.getElementById('label-preview-canvas');
  const labelPreviewCtx = labelPreviewCanvas ? labelPreviewCanvas.getContext('2d') : null;
  let showLabelPreview = false;

  const datasetGenerator = new DatasetGenerator({
    scene,
    renderer,
    camera,
    orbitControls,
    lights: { sunLight, hemiLight, fillLight },
    staticOccluders,
    signalController,
    vehicleManager,
    pedestrianManager
  });

  // --- Resize Handler ---
  const handleResize = () => {
    const w = mount.clientWidth || window.innerWidth;
    const h = mount.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    if (labelPreviewCanvas) {
      labelPreviewCanvas.width = w;
      labelPreviewCanvas.height = h;
    }
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  // --- Dashboard UI ---
  uiHandles = setupDashboardControls({
    camera,
    orbitControls,
    signalController,
    vehicleManager,
    pedestrianManager,
    wsClient,
    datasetGenerator,
    simState,
    onResize: handleResize,
    onToggleLabelPreview: (enabled) => {
      showLabelPreview = Boolean(enabled);
      if (labelPreviewCanvas) {
        labelPreviewCanvas.classList.toggle('hidden', !showLabelPreview);
        if (!showLabelPreview && labelPreviewCtx) {
          labelPreviewCtx.clearRect(0, 0, labelPreviewCanvas.width, labelPreviewCanvas.height);
        }
      }
    }
  });

  // Expose clean integration hook on window for testing or external automation
  window.trafficSim = {
    signals: signalController,
    ws: wsClient,
    vehicles: vehicleManager,
    pedestrians: pedestrianManager,
    dataset: datasetGenerator,
    getLiveAnnotations: (w = mount.clientWidth, h = mount.clientHeight) =>
      computeFrameAnnotations({
        camera,
        vehicles: vehicleManager.getActiveVehicles(),
        pedestrians: pedestrianManager.getActivePedestrians(),
        staticOccluders,
        imgWidth: w,
        imgHeight: h,
        checkOcclusion: true
      }),
    start: () => simState.start(),
    pause: () => simState.pause(),
    reset: () => simState.reset(),
    spawnAmbulance: (dir = 'north') => {
      const res = vehicleManager.spawnAmbulance(dir);
      if (uiHandles) uiHandles.syncAmbulanceUI();
      return res;
    },
    removeAmbulance: () => {
      const res = vehicleManager.removeAmbulance();
      if (uiHandles) uiHandles.syncAmbulanceUI();
      return res;
    },
    setEmergencyTestMode: (enabled) => {
      vehicleManager.setEmergencyTestMode(enabled);
      if (uiHandles) uiHandles.syncAmbulanceUI();
    },
    setCameraMode: (enabled) => uiHandles.setCameraTestingMode(enabled, true),
    overheadView: () => uiHandles.applyOverheadPreset()
  };

  // --- Main Render & Simulation Loop ---
  let lastTime = performance.now();
  let statsAccum = 0;

  function animate(now) {
    requestAnimationFrame(animate);

    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    // Clamp dt so tab switches never cause physics jumps or vehicle overlaps
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (simState.running && !datasetGenerator.isGenerating) {
      simState.elapsed += dt;
      signalController.update(dt, {
        pedestriansCrossingAxis: (axis) => pedestrianManager.hasPedestriansCrossingAxis(axis),
        vehiclesInBoxOnAxis: (axis) => vehicleManager.hasVehiclesInBoxOnAxis(axis)
      });
      const activePeds = pedestrianManager.getActivePedestrians();
      const activeVehicles = vehicleManager.getActiveVehicles();
      vehicleManager.update(dt, activePeds);
      pedestrianManager.update(dt, activeVehicles);
    }

    statsAccum += dt;
    if (statsAccum >= 0.2) {
      statsAccum = 0;
      uiHandles.updateStats(simState.elapsed);
    }

    orbitControls.update();
    renderer.render(scene, camera);

    if (showLabelPreview && labelPreviewCanvas && labelPreviewCtx && !document.body.classList.contains('camera-testing-mode')) {
      const liveBoxes = computeFrameAnnotations({
        camera,
        vehicles: vehicleManager.getActiveVehicles(),
        pedestrians: pedestrianManager.getActivePedestrians(),
        staticOccluders,
        imgWidth: labelPreviewCanvas.width,
        imgHeight: labelPreviewCanvas.height,
        checkOcclusion: true
      });
      drawAnnotationOverlay(labelPreviewCtx, liveBoxes, labelPreviewCanvas.width, labelPreviewCanvas.height);
    }
  }

  requestAnimationFrame(animate);
}

init();
