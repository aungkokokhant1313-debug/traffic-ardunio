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
  buildCityBuildings(scene);
  const trafficLightMeshes = buildTrafficLights(scene);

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

  // --- Resize Handler ---
  const handleResize = () => {
    const w = mount.clientWidth || window.innerWidth;
    const h = mount.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  };
  window.addEventListener('resize', handleResize);

  // --- Dashboard UI ---
  uiHandles = setupDashboardControls({
    camera,
    orbitControls,
    signalController,
    vehicleManager,
    pedestrianManager,
    wsClient,
    simState,
    onResize: handleResize
  });

  // Expose clean integration hook on window for testing or external automation
  window.trafficSim = {
    signals: signalController,
    ws: wsClient,
    vehicles: vehicleManager,
    pedestrians: pedestrianManager,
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

    if (simState.running) {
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
  }

  requestAnimationFrame(animate);
}

init();
