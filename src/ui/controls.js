import * as THREE from 'three';
import { DIRECTIONS } from '../simulation/roadNetwork.js';

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

/**
 * Connects all sidebar controls, camera presets/sliders, manual traffic lights,
 * density sliders, WebSocket UI, keyboard shortcuts, and Fullscreen Camera Testing Mode.
 */
export function setupDashboardControls({
  camera,
  orbitControls,
  signalController,
  vehicleManager,
  pedestrianManager,
  wsClient,
  datasetGenerator,
  simState,
  onResize,
  onToggleLabelPreview
}) {
  // --- Playback Controls ---
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');
  const statusBadge = document.getElementById('sim-status-badge');
  const statVehicles = document.getElementById('stat-vehicles');
  const statPedestrians = document.getElementById('stat-pedestrians');
  const statTime = document.getElementById('stat-time');

  function syncPlaybackUI() {
    btnStart.disabled = simState.running;
    btnPause.disabled = !simState.running;
    statusBadge.textContent = simState.running ? 'Running' : 'Paused';
    statusBadge.className = `badge ${simState.running ? 'badge-running' : 'badge-paused'}`;
  }

  btnStart.addEventListener('click', () => {
    simState.start();
    syncPlaybackUI();
  });

  btnPause.addEventListener('click', () => {
    simState.pause();
    syncPlaybackUI();
  });

  btnReset.addEventListener('click', () => {
    simState.reset();
    syncPlaybackUI();
  });

  syncPlaybackUI();

  // --- Traffic Signal Controls ---
  const btnModeAuto = document.getElementById('btn-mode-auto');
  const btnModeManual = document.getElementById('btn-mode-manual');
  const lampButtons = Array.from(document.querySelectorAll('.lamp-btn'));

  btnModeAuto.addEventListener('click', () => signalController.setMode('auto'));
  btnModeManual.addEventListener('click', () => signalController.setMode('manual'));

  lampButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const dir = btn.dataset.dir;
      const state = btn.dataset.state;
      signalController.setDirection(dir, state);
    });
  });

  document.getElementById('btn-phase-ns').addEventListener('click', () => {
    signalController.setPhasePreset('NS_GREEN');
  });
  document.getElementById('btn-phase-ew').addEventListener('click', () => {
    signalController.setPhasePreset('EW_GREEN');
  });
  document.getElementById('btn-phase-allred').addEventListener('click', () => {
    signalController.setPhasePreset('ALL_RED');
  });

  const signalPhaseBadge = document.getElementById('signal-phase-badge');

  signalController.onChange(({ mode, states, phaseLabel, transitioning }) => {
    btnModeAuto.classList.toggle('active', mode === 'auto');
    btnModeManual.classList.toggle('active', mode === 'manual');
    lampButtons.forEach((btn) => {
      const dir = btn.dataset.dir;
      const state = btn.dataset.state;
      btn.classList.toggle('active', states[dir] === state);
    });
    if (signalPhaseBadge && phaseLabel) {
      signalPhaseBadge.textContent = phaseLabel;
      signalPhaseBadge.classList.toggle(
        'clearing',
        Boolean(transitioning) || phaseLabel.includes('Yellow') || phaseLabel.includes('All-Red')
      );
    }
  });

  // --- Ambulance Insertion & Emergency Test Mode Controls ---
  const btnEmNormal = document.getElementById('btn-em-normal');
  const btnEmTest = document.getElementById('btn-em-test');
  const dirPickButtons = Array.from(document.querySelectorAll('.dir-pick-btn'));
  const btnSpawnAmbulance = document.getElementById('btn-spawn-ambulance');
  const btnRemoveAmbulance = document.getElementById('btn-remove-ambulance');
  const ambStatusBadge = document.getElementById('ambulance-status-badge');
  const ambStatusText = document.getElementById('ambulance-status-text');

  let selectedAmbulanceDir = 'north';

  function syncAmbulanceUI() {
    const status = vehicleManager.getAmbulanceStatus();
    if (btnEmNormal) btnEmNormal.classList.toggle('active', status.mode === 'normal');
    if (btnEmTest) btnEmTest.classList.toggle('active', status.mode === 'emergency');
    if (ambStatusBadge) {
      ambStatusBadge.textContent = status.badge;
      ambStatusBadge.className = `badge ${status.badgeClass}`;
    }
    if (ambStatusText) {
      ambStatusText.textContent = status.detail;
    }
    if (btnRemoveAmbulance) {
      btnRemoveAmbulance.disabled = !status.active;
    }
    if (btnSpawnAmbulance) {
      btnSpawnAmbulance.disabled = status.active;
    }
  }

  dirPickButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedAmbulanceDir = btn.dataset.dir || 'north';
      dirPickButtons.forEach((b) => b.classList.toggle('active', b === btn));
    });
  });

  if (btnEmNormal) {
    btnEmNormal.addEventListener('click', () => {
      vehicleManager.setEmergencyTestMode(false);
      syncAmbulanceUI();
    });
  }
  if (btnEmTest) {
    btnEmTest.addEventListener('click', () => {
      vehicleManager.setEmergencyTestMode(true);
      syncAmbulanceUI();
    });
  }

  if (btnSpawnAmbulance) {
    btnSpawnAmbulance.addEventListener('click', () => {
      const res = vehicleManager.spawnAmbulance(selectedAmbulanceDir);
      syncAmbulanceUI();
      if (!res.ok && ambStatusText) {
        ambStatusText.textContent = res.message;
      }
    });
  }

  if (btnRemoveAmbulance) {
    btnRemoveAmbulance.addEventListener('click', () => {
      vehicleManager.removeAmbulance();
      syncAmbulanceUI();
    });
  }

  syncAmbulanceUI();

  // --- Camera Controls (Spherical Orbit + Presets) ---
  const sliderZoom = document.getElementById('slider-zoom');
  const sliderRot = document.getElementById('slider-rotation');
  const sliderAngle = document.getElementById('slider-angle');
  const valZoom = document.getElementById('val-zoom');
  const valRot = document.getElementById('val-rotation');
  const valAngle = document.getElementById('val-angle');
  const btnOverhead = document.getElementById('btn-cam-overhead');
  const btnIso = document.getElementById('btn-cam-iso');
  const btnStreet = document.getElementById('btn-cam-street');
  const btnCamReset = document.getElementById('btn-cam-reset');
  const hudCompass = document.getElementById('hud-compass');

  let updatingFromSliders = false;
  const spherical = new THREE.Spherical();
  const offset = new THREE.Vector3();

  function setCameraSpherical(distance, azimuthDeg, tiltDeg, target = new THREE.Vector3(0, 0, 0)) {
    updatingFromSliders = true;
    orbitControls.target.copy(target);

    const phi = THREE.MathUtils.clamp(tiltDeg, 0.8, 84) * DEG2RAD;
    const theta = azimuthDeg * DEG2RAD;
    spherical.set(distance, phi, theta);

    offset.setFromSpherical(spherical);
    camera.position.copy(orbitControls.target).add(offset);
    orbitControls.update();
    syncSlidersFromCamera();
    updatingFromSliders = false;
  }

  function syncSlidersFromCamera() {
    offset.copy(camera.position).sub(orbitControls.target);
    spherical.setFromVector3(offset);

    const dist = Math.round(THREE.MathUtils.clamp(spherical.radius, 25, 125));
    const yaw = Math.round(spherical.theta * RAD2DEG);
    const tilt = Math.round(THREE.MathUtils.clamp(spherical.phi * RAD2DEG, 1, 80));

    sliderZoom.value = String(dist);
    valZoom.textContent = `${dist}m`;

    sliderRot.value = String(yaw);
    valRot.textContent = `${yaw}°`;

    sliderAngle.value = String(tilt);
    valAngle.textContent = `${tilt}°`;

    if (hudCompass) {
      hudCompass.style.transform = `rotate(${yaw}deg)`;
    }
  }

  function highlightPreset(activeBtn) {
    [btnOverhead, btnIso, btnStreet].forEach((b) => {
      b.classList.toggle('btn-primary', b === activeBtn);
      b.classList.toggle('btn-secondary', b !== activeBtn);
    });
  }

  function applyOverheadPreset() {
    setCameraSpherical(62, 0, 1);
    highlightPreset(btnOverhead);
  }

  function applyIsoPreset() {
    setCameraSpherical(76, 38, 48);
    highlightPreset(btnIso);
  }

  function applyStreetPreset() {
    setCameraSpherical(42, -32, 68);
    highlightPreset(btnStreet);
  }

  btnOverhead.addEventListener('click', applyOverheadPreset);
  btnIso.addEventListener('click', applyIsoPreset);
  btnStreet.addEventListener('click', applyStreetPreset);
  btnCamReset.addEventListener('click', applyOverheadPreset);

  const onSliderChange = () => {
    const dist = Number(sliderZoom.value);
    const yaw = Number(sliderRot.value);
    const tilt = Number(sliderAngle.value);
    highlightPreset(null);
    setCameraSpherical(dist, yaw, tilt, orbitControls.target.clone());
  };

  sliderZoom.addEventListener('input', onSliderChange);
  sliderRot.addEventListener('input', onSliderChange);
  sliderAngle.addEventListener('input', onSliderChange);

  orbitControls.addEventListener('change', () => {
    if (!updatingFromSliders) {
      syncSlidersFromCamera();
    }
  });

  // Start in crisp Overhead AI View
  applyOverheadPreset();

  // --- Density Tabs & Sliders ---
  const tabVehicles = document.getElementById('tab-vehicles');
  const tabPedestrians = document.getElementById('tab-pedestrians');
  const panelVehicles = document.getElementById('density-vehicles-panel');
  const panelPedestrians = document.getElementById('density-pedestrians-panel');

  tabVehicles.addEventListener('click', () => {
    tabVehicles.classList.add('active');
    tabPedestrians.classList.remove('active');
    panelVehicles.classList.remove('hidden');
    panelPedestrians.classList.add('hidden');
  });

  tabPedestrians.addEventListener('click', () => {
    tabPedestrians.classList.add('active');
    tabVehicles.classList.remove('active');
    panelPedestrians.classList.remove('hidden');
    panelVehicles.classList.add('hidden');
  });

  const vehSliders = Array.from(document.querySelectorAll('.density-veh'));
  const pedSliders = Array.from(document.querySelectorAll('.density-ped'));

  vehSliders.forEach((input) => {
    const dir = input.dataset.dir;
    const label = document.getElementById(`val-veh-${dir}`);
    input.addEventListener('input', () => {
      const val = Number(input.value);
      label.textContent = `${val}%`;
      vehicleManager.setDensity(dir, val);
    });
  });

  pedSliders.forEach((input) => {
    const dir = input.dataset.dir;
    const label = document.getElementById(`val-ped-${dir}`);
    input.addEventListener('input', () => {
      const val = Number(input.value);
      label.textContent = `${val}%`;
      pedestrianManager.setDensity(dir, val);
    });
  });

  function setAllDensities(vehVal, pedVal) {
    DIRECTIONS.forEach((dir) => {
      const vInput = document.getElementById(`veh-${dir}`);
      const vLabel = document.getElementById(`val-veh-${dir}`);
      vInput.value = String(vehVal);
      vLabel.textContent = `${vehVal}%`;
      vehicleManager.setDensity(dir, vehVal);

      const pInput = document.getElementById(`ped-${dir}`);
      const pLabel = document.getElementById(`val-ped-${dir}`);
      pInput.value = String(pedVal);
      pLabel.textContent = `${pedVal}%`;
      pedestrianManager.setDensity(dir, pedVal);
    });
  }

  document.getElementById('btn-density-low').addEventListener('click', () => setAllDensities(25, 20));
  document.getElementById('btn-density-med').addEventListener('click', () => setAllDensities(55, 40));
  document.getElementById('btn-density-high').addEventListener('click', () => setAllDensities(90, 75));

  // --- Arduino WebSocket Panel ---
  const wsUrlInput = document.getElementById('ws-url');
  const btnWsConnect = document.getElementById('btn-ws-connect');
  const wsAutoReconnect = document.getElementById('ws-autoreconnect');
  const wsBadge = document.getElementById('ws-status-badge');
  const wsLog = document.getElementById('ws-log');

  wsClient.onStatusChange = (status) => {
    const map = {
      disconnected: { label: 'Disconnected', cls: 'badge-offline', btn: 'Connect', btnCls: 'btn-primary' },
      connecting: { label: 'Connecting', cls: 'badge-connecting', btn: 'Cancel', btnCls: 'btn-secondary' },
      connected: { label: 'Connected', cls: 'badge-connected', btn: 'Disconnect', btnCls: 'btn-danger' },
      error: { label: 'Error', cls: 'badge-error', btn: 'Reconnect', btnCls: 'btn-primary' }
    };
    const cfg = map[status] || map.disconnected;
    wsBadge.textContent = cfg.label;
    wsBadge.className = `badge ${cfg.cls}`;
    btnWsConnect.textContent = cfg.btn;
    btnWsConnect.className = `btn ${cfg.btnCls} btn-sm`;
  };

  wsClient.onLog = (msg) => {
    const time = new Date().toLocaleTimeString([], { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
    wsLog.textContent = `[${time}] ${msg}`;
  };

  btnWsConnect.addEventListener('click', () => {
    if (wsClient.status === 'connected' || wsClient.status === 'connecting') {
      wsClient.disconnect();
    } else {
      wsClient.connect(wsUrlInput.value);
    }
  });

  wsAutoReconnect.addEventListener('change', () => {
    wsClient.setAutoReconnect(wsAutoReconnect.checked);
  });

  // --- Synthetic YOLO Dataset Generator Controls ---
  const dsCountInput = document.getElementById('dataset-count');
  const btnGenStart = document.getElementById('btn-gen-start');
  const btnGenStop = document.getElementById('btn-gen-stop');
  const btnPreviewLabels = document.getElementById('btn-preview-labels');
  const btnExportDataset = document.getElementById('btn-export-dataset');
  const dsStatusBadge = document.getElementById('dataset-status-badge');
  const dsProgressFill = document.getElementById('dataset-progress-fill');
  const dsProgressText = document.getElementById('dataset-progress-text');
  const dsSplitText = document.getElementById('dataset-split-text');
  const dsLog = document.getElementById('dataset-log');

  let previewLabelsEnabled = false;

  function syncDatasetUI(summary) {
    if (!summary) return;
    const pct = summary.targetCount > 0
      ? Math.min(100, Math.round((summary.generatedCount / summary.targetCount) * 100))
      : 0;

    if (dsProgressFill) dsProgressFill.style.width = `${pct}%`;
    if (dsProgressText) dsProgressText.textContent = `${summary.generatedCount} / ${summary.targetCount} images`;
    if (dsSplitText) {
      const sc = summary.splitCounts;
      dsSplitText.textContent = summary.currentSplit
        ? `Run: ${summary.currentSplit.toUpperCase()} (${sc.train}/${sc.val}/${sc.test})`
        : `T:${sc.train} · V:${sc.val} · Te:${sc.test}`;
    }

    for (let i = 0; i < 7; i++) {
      const el = document.getElementById(`cnt-cls-${i}`);
      if (el) el.textContent = String(summary.classCounts[i] || 0);
    }

    if (btnGenStart) btnGenStart.disabled = summary.isGenerating;
    if (btnGenStop) btnGenStop.disabled = !summary.isGenerating;
    if (dsCountInput) dsCountInput.disabled = summary.isGenerating;
    if (btnExportDataset) btnExportDataset.disabled = summary.isGenerating || !summary.hasExportableData;

    if (dsStatusBadge) {
      if (summary.isGenerating) {
        dsStatusBadge.textContent = `Generating (${summary.currentSplit || '...'})`;
        dsStatusBadge.className = 'badge badge-connecting';
      } else if (summary.hasExportableData) {
        dsStatusBadge.textContent = 'Ready to Export';
        dsStatusBadge.className = 'badge badge-running';
      } else {
        dsStatusBadge.textContent = 'Ready';
        dsStatusBadge.className = 'badge badge-offline';
      }
    }
  }

  if (datasetGenerator) {
    datasetGenerator.onProgress = (summary) => syncDatasetUI(summary);
    datasetGenerator.onStateChange = (summary) => {
      syncDatasetUI(summary);
      if (!summary.isGenerating && summary.generatedCount > 0 && dsLog) {
        dsLog.textContent = `Captured ${summary.generatedCount} images (${summary.totalBoxes} boxes) across separate train/val/test runs. Ready to export ZIP.`;
      }
    };

    btnGenStart?.addEventListener('click', () => {
      const count = Math.max(10, Math.min(5000, Number(dsCountInput?.value) || 1000));
      if (dsCountInput) dsCountInput.value = String(count);
      if (dsLog) dsLog.textContent = `Generating ${count} synthetic 1280×960 frames across 3 separate simulation runs...`;
      datasetGenerator.start(count);
    });

    btnGenStop?.addEventListener('click', () => {
      datasetGenerator.stop();
      if (dsLog) dsLog.textContent = 'Stopping after current frame...';
    });

    btnExportDataset?.addEventListener('click', () => {
      const res = datasetGenerator.exportZip('trafficsim_yolo_dataset.zip');
      if (dsLog) {
        if (res.ok) {
          const mb = (res.sizeBytes / (1024 * 1024)).toFixed(2);
          dsLog.textContent = `Exported ${res.filename} (${res.fileCount} files, ${mb} MB) with data.yaml & YOLO labels.`;
        } else {
          dsLog.textContent = res.message;
        }
      }
    });

    syncDatasetUI(datasetGenerator.getSummary());
  }

  btnPreviewLabels?.addEventListener('click', () => {
    previewLabelsEnabled = !previewLabelsEnabled;
    btnPreviewLabels.classList.toggle('btn-accent', previewLabelsEnabled);
    btnPreviewLabels.classList.toggle('btn-secondary', !previewLabelsEnabled);
    btnPreviewLabels.textContent = previewLabelsEnabled ? 'Hide Labels' : 'Preview Labels';
    if (onToggleLabelPreview) onToggleLabelPreview(previewLabelsEnabled);
  });

  // --- Fullscreen Camera-Testing Mode (Hides ALL dashboard chrome) ---
  const btnCameraMode = document.getElementById('btn-camera-mode');
  const cameraToast = document.getElementById('camera-mode-toast');
  let toastTimeout = null;

  function setCameraTestingMode(enabled, syncBrowserFullscreen = true) {
    document.body.classList.toggle('camera-testing-mode', enabled);

    if (enabled) {
      cameraToast.classList.add('visible');
      clearTimeout(toastTimeout);
      toastTimeout = setTimeout(() => {
        cameraToast.classList.remove('visible');
      }, 2600);

      if (syncBrowserFullscreen && document.documentElement.requestFullscreen && !document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {
          // Graceful fallback: CSS full-viewport mode still hides all dashboard elements
        });
      }
    } else {
      cameraToast.classList.remove('visible');
      clearTimeout(toastTimeout);
      if (syncBrowserFullscreen && document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
    }

    // Wait one layout frame then resize WebGL renderer cleanly to full screen
    requestAnimationFrame(() => onResize());
  }

  btnCameraMode.addEventListener('click', () => {
    const isNowEnabled = !document.body.classList.contains('camera-testing-mode');
    setCameraTestingMode(isNowEnabled, true);
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement && document.body.classList.contains('camera-testing-mode')) {
      setCameraTestingMode(false, false);
    } else {
      requestAnimationFrame(() => onResize());
    }
  });

  // --- Global Keyboard Shortcuts ---
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (simState.running) simState.pause();
      else simState.start();
      syncPlaybackUI();
    } else if (e.key === 'r' || e.key === 'R') {
      simState.reset();
      syncPlaybackUI();
    } else if (e.key === 'f' || e.key === 'F') {
      e.preventDefault();
      const isNowEnabled = !document.body.classList.contains('camera-testing-mode');
      setCameraTestingMode(isNowEnabled, true);
    } else if (e.key === 'Escape' && document.body.classList.contains('camera-testing-mode')) {
      setCameraTestingMode(false, true);
    }
  });

  // Periodic lightweight UI stats refresher (pure simulation counts — no fake AI)
  function updateStats(elapsedSec) {
    statVehicles.textContent = String(vehicleManager.getCount());
    statPedestrians.textContent = String(pedestrianManager.getCount());
    const mins = Math.floor(elapsedSec / 60);
    const secs = Math.floor(elapsedSec % 60);
    statTime.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    syncAmbulanceUI();
  }

  return {
    syncPlaybackUI,
    syncAmbulanceUI,
    updateStats,
    setCameraTestingMode,
    applyOverheadPreset
  };
}
