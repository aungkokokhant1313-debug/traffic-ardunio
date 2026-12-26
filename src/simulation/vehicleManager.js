import * as THREE from 'three';
import { createVehicleMesh } from '../models/vehicles.js';
import {
  DIRECTIONS,
  ROAD_HALF_WIDTH,
  getRouteForApproach
} from './roadNetwork.js';
import { axisOf } from './trafficSignals.js';

/**
 * Automatic ambulance spawning is DISABLED by default (weight: 0).
 * Ordinary civilian vehicles make up automatic traffic; ambulances are inserted
 * explicitly via the Emergency Vehicle Control Panel (or WebSocket/API).
 */
const VEHICLE_SPECS = [
  { type: 'car', weight: 0.49, maxSpeed: 10.8, accel: 4.0, decel: 7.5 },
  { type: 'suv', weight: 0.21, maxSpeed: 10.3, accel: 3.8, decel: 7.2 },
  { type: 'motorcycle', weight: 0.13, maxSpeed: 11.6, accel: 4.6, decel: 8.2 },
  { type: 'truck', weight: 0.09, maxSpeed: 8.5, accel: 2.8, decel: 6.0 },
  { type: 'bus', weight: 0.072, maxSpeed: 8.6, accel: 2.9, decel: 6.0 },
  { type: 'police', weight: 0.008, maxSpeed: 10.8, accel: 4.0, decel: 7.5 },
  { type: 'ambulance', weight: 0.0, maxSpeed: 11.0, accel: 4.2, decel: 7.6 }
];

// Balanced 7-class spawn weights used ONLY during synthetic Dataset Generator mode
// so YOLO learns car, truck, bus, motorcycle, ambulance, and police car evenly.
const DATASET_VEHICLE_SPECS = [
  { type: 'car', weight: 0.24, maxSpeed: 10.8, accel: 4.0, decel: 7.5 },
  { type: 'suv', weight: 0.12, maxSpeed: 10.3, accel: 3.8, decel: 7.2 },
  { type: 'truck', weight: 0.16, maxSpeed: 8.5, accel: 2.8, decel: 6.0 },
  { type: 'bus', weight: 0.14, maxSpeed: 8.6, accel: 2.9, decel: 6.0 },
  { type: 'motorcycle', weight: 0.14, maxSpeed: 11.6, accel: 4.6, decel: 8.2 },
  { type: 'ambulance', weight: 0.10, maxSpeed: 11.0, accel: 4.2, decel: 7.6 },
  { type: 'police', weight: 0.10, maxSpeed: 10.8, accel: 4.0, decel: 7.5 }
];

const SPEC_BY_TYPE = Object.fromEntries(VEHICLE_SPECS.map((s) => [s.type, s]));

// Actual vehicle lengths used for space-aware spawning & safe following calculations
const APPROX_LENGTH_BY_TYPE = {
  car: 4.35,
  suv: 4.55,
  motorcycle: 2.15,
  truck: 8.4,
  bus: 9.4,
  police: 4.6,
  ambulance: 5.65
};

const MIN_STANDSTILL_GAP = 2.5; // meters between bumpers at standstill
const TIME_HEADWAY = 0.95;      // seconds dynamic following gap

function pickOrdinarySpec(useDatasetBalance = false) {
  const source = useDatasetBalance ? DATASET_VEHICLE_SPECS : VEHICLE_SPECS;
  const pool = source.filter((s) => s.weight > 0);
  const total = pool.reduce((sum, s) => sum + s.weight, 0);
  let r = Math.random() * total;
  for (const spec of pool) {
    r -= spec.weight;
    if (r <= 0) return spec;
  }
  return pool[0];
}

/**
 * Exact 2D Separating Axis Theorem (SAT) overlap test for cross-axis safety inside the box.
 */
function obbsOverlap(a, b, padLen = 0.45, padWid = 0.25) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const maxR = (a.length + b.length) * 0.55 + (a.width + b.width) * 0.55 + padLen;
  if (dx * dx + dz * dz > maxR * maxR) return false;

  const aHL = a.length * 0.5 + padLen * 0.5;
  const aHW = a.width * 0.5 + padWid * 0.5;
  const bHL = b.length * 0.5 + padLen * 0.5;
  const bHW = b.width * 0.5 + padWid * 0.5;

  const aFx = a.dirX, aFz = a.dirZ, aRx = -a.dirZ, aRz = a.dirX;
  const bFx = b.dirX, bFz = b.dirZ, bRx = -b.dirZ, bRz = b.dirX;
  const axes = [[aFx, aFz], [aRx, aRz], [bFx, bFz], [bRx, bRz]];

  for (let i = 0; i < 4; i++) {
    const ax = axes[i][0], az = axes[i][1];
    const centerDist = Math.abs(dx * ax + dz * az);
    const projA = aHL * Math.abs(aFx * ax + aFz * az) + aHW * Math.abs(aRx * ax + aRz * az);
    const projB = bHL * Math.abs(bFx * ax + bFz * az) + bHW * Math.abs(bRx * ax + bRz * az);
    if (centerDist > projA + projB) return false;
  }
  return true;
}

/**
 * Single-lane straight-through VehicleManager engineered for zero congestion,
 * zero overlapping, and zero deadlocks, with dedicated Ambulance insertion &
 * Emergency Test Mode coordination.
 */
export class VehicleManager {
  constructor(scene, roadNetwork, signalController) {
    this.scene = scene;
    this.roadNetwork = roadNetwork;
    this.signalController = signalController;

    this.group = new THREE.Group();
    this.group.name = 'Vehicles';
    this.scene.add(this.group);

    this.vehicles = [];
    this.nextId = 1;
    this.flashTime = 0;

    // Active test ambulance state
    this.activeAmbulance = null;
    this.emergencyTestMode = false; // false = Normal Mode, true = Emergency Test Mode
    this.datasetSpawningMode = false; // true ONLY while Dataset Generator is running
    this.lastAmbulanceNotice = 'No active ambulance';

    this.density = {
      north: 50,
      south: 50,
      east: 50,
      west: 50
    };

    this.spawnTimers = {
      north: 0.6,
      south: 1.0,
      east: 0.8,
      west: 1.2
    };
  }

  setDensity(direction, value) {
    if (this.density[direction] !== undefined) {
      this.density[direction] = Math.max(0, Math.min(100, Number(value) || 0));
    }
  }

  setDatasetSpawningMode(enabled) {
    this.datasetSpawningMode = Boolean(enabled);
  }

  setEmergencyTestMode(enabled) {
    this.emergencyTestMode = Boolean(enabled);
    if (!this.emergencyTestMode) {
      // Returning to Normal Mode releases any active priority cleanly
      this.signalController.releaseEmergencyPriority(false);
    } else if (this.activeAmbulance && !this.hasAmbulanceExitedIntersection(this.activeAmbulance)) {
      this.signalController.requestEmergencyPriority(this.activeAmbulance.approach);
    }
  }

  getCount() {
    return this.vehicles.length;
  }

  getActiveVehicles() {
    return this.vehicles;
  }

  /**
   * Returns true if any vehicle on `axis` ('NS' or 'EW') is currently inside the intersection box.
   */
  hasVehiclesInBoxOnAxis(axis) {
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      if (axisOf(v.approach) !== axis) continue;
      const frontS = v.s + v.length * 0.5;
      const rearS = v.s - v.length * 0.5;
      if (frontS > v.route.boxEntryS - 0.5 && rearS < v.route.boxExitS + 0.5) {
        return true;
      }
    }
    return false;
  }

  hasAmbulanceExitedIntersection(amb) {
    if (!amb) return true;
    return amb.s - amb.length * 0.5 >= amb.route.clearS;
  }

  getAmbulanceStatus() {
    if (!this.activeAmbulance) {
      return {
        active: false,
        direction: null,
        mode: this.emergencyTestMode ? 'emergency' : 'normal',
        badge: 'Idle',
        badgeClass: 'badge-offline',
        detail: this.lastAmbulanceNotice
      };
    }

    const dirLabel = this.activeAmbulance.approach.toUpperCase();
    const exited = this.hasAmbulanceExitedIntersection(this.activeAmbulance);
    if (exited) {
      return {
        active: true,
        direction: this.activeAmbulance.approach,
        mode: this.emergencyTestMode ? 'emergency' : 'normal',
        badge: 'Cleared',
        badgeClass: 'badge-running',
        detail: `Ambulance (${dirLabel}) exited intersection — normal traffic resumed.`
      };
    }

    if (!this.emergencyTestMode) {
      return {
        active: true,
        direction: this.activeAmbulance.approach,
        mode: 'normal',
        badge: `${dirLabel} · Normal`,
        badgeClass: 'badge-connecting',
        detail: `Ambulance on ${dirLabel} lane following normal traffic signals.`
      };
    }

    const snap = this.signalController.getSnapshot();
    const stageTextMap = {
      waiting_safe_phase: `Priority requested (${dirLabel}) — completing safe phase & pedestrian crossing.`,
      clearing_yellow: `Priority clearing (${dirLabel}) — yellow phase active.`,
      clearing_all_red: `Priority clearing (${dirLabel}) — all-red clearance active.`,
      priority_green: `Priority active (${dirLabel}) — green granted to ambulance.`,
      exit_yellow: `Ambulance cleared — resuming normal traffic.`,
      exit_all_red: `Ambulance cleared — all-red before resuming normal traffic.`
    };
    const stageBadgeMap = {
      waiting_safe_phase: 'Waiting Safe',
      clearing_yellow: 'Yellow Clear',
      clearing_all_red: 'All-Red Clear',
      priority_green: `${dirLabel} Green`,
      exit_yellow: 'Resuming',
      exit_all_red: 'Resuming'
    };

    return {
      active: true,
      direction: this.activeAmbulance.approach,
      mode: 'emergency',
      badge: stageBadgeMap[snap.emergencyStage] || `${dirLabel} Priority`,
      badgeClass: snap.emergencyStage === 'priority_green' ? 'badge-running' : 'badge-paused',
      detail: stageTextMap[snap.emergencyStage] || `Emergency Test Mode active for ${dirLabel}.`
    };
  }

  /**
   * Manually spawns a single clearly recognizable white/red Ambulance into the selected
   * incoming lane (N, S, E, or W) following the exact same path as normal traffic.
   */
  spawnAmbulance(direction = 'north') {
    const dir = DIRECTIONS.includes(direction) ? direction : 'north';

    if (this.activeAmbulance) {
      return {
        ok: false,
        message: `An ambulance is already active on ${this.activeAmbulance.approach.toUpperCase()} road. Remove it first or wait for it to finish.`
      };
    }

    // Check available space at lane entry (try s = 0, or slightly ahead if entry is clear)
    const ambLen = APPROX_LENGTH_BY_TYPE.ambulance;
    if (!this.hasEntrySpace(dir, ambLen, 0, true)) {
      return {
        ok: false,
        message: `${dir.toUpperCase()} incoming lane entry is full right now — wait a moment for traffic to advance.`
      };
    }

    const spawned = this.spawnVehicleOnLane(dir, 'ambulance', 0, true);
    if (!spawned) {
      return {
        ok: false,
        message: `Could not insert ambulance on ${dir.toUpperCase()} lane right now.`
      };
    }

    this.activeAmbulance = spawned;
    this.lastAmbulanceNotice = `Ambulance inserted on ${dir.toUpperCase()} incoming lane.`;

    if (this.emergencyTestMode) {
      this.signalController.requestEmergencyPriority(dir);
    }

    return {
      ok: true,
      vehicle: spawned,
      message: this.lastAmbulanceNotice
    };
  }

  /**
   * Immediately removes the active test ambulance from the simulation and resumes normal signals.
   */
  removeAmbulance() {
    if (!this.activeAmbulance) {
      this.lastAmbulanceNotice = 'No active ambulance to remove.';
      return { ok: false, message: this.lastAmbulanceNotice };
    }

    const idx = this.vehicles.indexOf(this.activeAmbulance);
    const dir = this.activeAmbulance.approach.toUpperCase();
    if (idx !== -1) {
      this.group.remove(this.activeAmbulance.mesh);
      this.vehicles.splice(idx, 1);
    }
    this.activeAmbulance = null;
    this.lastAmbulanceNotice = `Ambulance (${dir}) removed.`;

    if (this.signalController.getSnapshot().emergencyStage) {
      this.signalController.releaseEmergencyPriority(false);
    }

    return { ok: true, message: this.lastAmbulanceNotice };
  }

  /**
   * Seeds balanced ordinary vehicles across all 4 incoming lanes on startup/reset.
   */
  seedInitialTraffic() {
    DIRECTIONS.forEach((dir) => {
      const d = this.density[dir];
      if (d <= 0) return;
      const count = Math.max(1, Math.min(3, Math.round(d / 32)));
      let cursorS = 10;
      for (let i = 0; i < count; i++) {
        const spec = pickOrdinarySpec(this.datasetSpawningMode);
        const len = APPROX_LENGTH_BY_TYPE[spec.type] || 4.5;
        if (cursorS + len * 0.5 >= 58) break; // keep well behind stop line (63.6m)
        const v = this.spawnVehicleOnLane(dir, spec.type, cursorS);
        if (v) {
          cursorS += v.length + 11 + Math.random() * 4;
        }
      }
    });
  }

  /**
   * Checks whether `approach` has enough physical road space at `startS` for a vehicle
   * of `vehicleLength` without overcrowding or overlapping the tail of the queue.
   */
  hasEntrySpace(approach, vehicleLength, startS = 0, ignoreSoftQueueCap = false) {
    const laneVehicles = this.vehicles.filter((v) => v.approach === approach);

    // Check physical clearance against every vehicle on this lane using actual lengths
    const extraBuffer = ignoreSoftQueueCap ? 0.8 : 3.0;
    for (let i = 0; i < laneVehicles.length; i++) {
      const other = laneVehicles[i];
      const minCenterDist = (vehicleLength + other.length) * 0.5 + MIN_STANDSTILL_GAP + extraBuffer;
      if (Math.abs(other.s - startS) < minCenterDist) {
        return false;
      }
    }

    if (ignoreSoftQueueCap) {
      return true;
    }

    // Limit automatic spawning to available incoming road space (0m to stopLineS = 63.6m)
    const incomingVehicles = laneVehicles.filter((v) => v.s < v.route.stopLineS);
    const occupiedMeters = incomingVehicles.reduce(
      (sum, v) => sum + v.length + MIN_STANDSTILL_GAP + 1.2,
      0
    );
    const availableRoadMeters = 52.0; // always keep buffer room at lane entry for manual ambulance insertion
    if (occupiedMeters + vehicleLength + MIN_STANDSTILL_GAP > availableRoadMeters) {
      return false;
    }

    return true;
  }

  spawnVehicleOnLane(approach, forcedType = null, startS = 0, ignoreSoftQueueCap = false) {
    const spec = forcedType && SPEC_BY_TYPE[forcedType]
      ? SPEC_BY_TYPE[forcedType]
      : pickOrdinarySpec(this.datasetSpawningMode);
    const approxLen = APPROX_LENGTH_BY_TYPE[spec.type] || 4.5;

    if (!this.hasEntrySpace(approach, approxLen, startS, ignoreSoftQueueCap)) {
      return null;
    }

    const route = getRouteForApproach(this.roadNetwork.routes, approach);
    const sample = route.sample(startS);
    const built = createVehicleMesh(spec.type);

    const vehicle = {
      id: this.nextId++,
      type: spec.type,
      isAmbulance: spec.type === 'ambulance',
      approach,
      route,
      s: startS,
      speed: spec.maxSpeed * 0.65,
      maxSpeed: spec.maxSpeed * (0.95 + Math.random() * 0.08),
      accel: spec.accel,
      decel: spec.decel,
      length: built.length,
      width: built.width,
      wheelRadius: built.wheelRadius,
      wheels: built.wheels,
      brakeMat: built.brakeMat,
      flashers: built.flashers,
      mesh: built.mesh,
      x: sample.x,
      z: sample.z,
      dirX: sample.dirX,
      dirZ: sample.dirZ,
      braking: false,
      priorityReleased: false
    };

    vehicle.mesh.position.set(sample.x, 0, sample.z);
    vehicle.mesh.rotation.y = Math.atan2(sample.dirX, sample.dirZ);
    this.group.add(vehicle.mesh);
    this.vehicles.push(vehicle);
    return vehicle;
  }

  update(dt, pedestrians = []) {
    this.flashTime += dt;
    this.updateSpawning(dt);
    this.updateEmergencyPriorityTracking();

    // Group vehicles by approach and sort descending by s (leader first -> follower next)
    // so each follower calculates exact distance to its updated leader cleanly.
    const byLane = { north: [], south: [], east: [], west: [] };
    for (let i = 0; i < this.vehicles.length; i++) {
      const v = this.vehicles[i];
      byLane[v.approach].push(v);
    }

    DIRECTIONS.forEach((dir) => {
      const lane = byLane[dir];
      lane.sort((a, b) => b.s - a.s);

      for (let idx = 0; idx < lane.length; idx++) {
        const v = lane[idx];
        const leader = idx > 0 ? lane[idx - 1] : null;
        this.stepVehicle(v, leader, dt, pedestrians);
      }
    });

    // Remove vehicles that reached the end of their route
    for (let i = this.vehicles.length - 1; i >= 0; i--) {
      const v = this.vehicles[i];
      if (v.s >= v.route.totalLength) {
        if (v === this.activeAmbulance) {
          this.activeAmbulance = null;
          this.lastAmbulanceNotice = `Ambulance (${v.approach.toUpperCase()}) completed route.`;
          this.signalController.releaseEmergencyPriority(false);
        }
        this.group.remove(v.mesh);
        this.vehicles.splice(i, 1);
      }
    }
  }

  updateEmergencyPriorityTracking() {
    const amb = this.activeAmbulance;
    if (!amb) return;

    if (this.emergencyTestMode) {
      if (!this.hasAmbulanceExitedIntersection(amb)) {
        // Ensure priority sequence is active while approaching/crossing
        if (!this.signalController.getSnapshot().emergencyStage) {
          this.signalController.requestEmergencyPriority(amb.approach);
        }
      } else if (!amb.priorityReleased) {
        // Ambulance rear bumper exited intersection -> resume normal traffic safely
        amb.priorityReleased = true;
        this.lastAmbulanceNotice = `Ambulance (${amb.approach.toUpperCase()}) exited intersection — normal traffic resumed.`;
        this.signalController.releaseEmergencyPriority(false);
      }
    }
  }

  stepVehicle(v, leader, dt, pedestrians) {
    const desiredSpeed = this.computeSafeTargetSpeed(v, leader, pedestrians);
    const prevSpeed = v.speed;

    if (desiredSpeed > v.speed) {
      v.speed = Math.min(desiredSpeed, v.speed + v.accel * dt);
    } else {
      const brakeRate = desiredSpeed === 0 ? v.decel * 2.2 : v.decel * 1.55;
      v.speed = Math.max(desiredSpeed, v.speed - brakeRate * dt);
    }

    if (v.speed < 0.04 && desiredSpeed < 0.06) {
      v.speed = 0;
    }

    let ds = v.speed * dt;
    let nextS = v.s + ds;

    // 1. Hard Same-Lane Non-Overlap Clamp using actual vehicle lengths
    if (leader) {
      const maxSBehindLeader =
        leader.s - (leader.length * 0.5 + v.length * 0.5 + MIN_STANDSTILL_GAP * 0.78);
      if (nextS > maxSBehindLeader) {
        nextS = Math.max(v.s, maxSBehindLeader);
        ds = nextS - v.s;
        v.speed = Math.min(v.speed, leader.speed);
        if (ds < 0.0005) v.speed = 0;
      }
    }

    // 2. Hard Red Stop-Line Clamp (never creep past stop bar during red!)
    const frontS = v.s + v.length * 0.5;
    const lightState = this.signalController.getState(v.approach);
    if (lightState === 'red' && frontS <= v.route.stopLineS + 0.05) {
      const maxSAtStop = v.route.stopLineS - v.length * 0.5 - 0.35;
      if (nextS > maxSAtStop) {
        nextS = Math.max(v.s, maxSAtStop);
        ds = nextS - v.s;
        v.speed = 0;
      }
    }

    // 3. Cross-axis Hard Non-Overlap Guard inside intersection box
    const nextPose = v.route.sample(nextS);
    if (ds > 0.0001 && this.wouldOverlapPerpendicularVehicle(v, nextPose)) {
      nextS = v.s;
      ds = 0;
      v.speed = 0;
    } else {
      v.s = nextS;
      v.x = nextPose.x;
      v.z = nextPose.z;
      v.dirX = nextPose.dirX;
      v.dirZ = nextPose.dirZ;
    }

    v.braking = v.speed < 0.35 || v.speed < prevSpeed - 0.03;

    v.mesh.position.set(v.x, 0, v.z);
    v.mesh.rotation.y = Math.atan2(v.dirX, v.dirZ);

    if (ds > 0.0001) {
      const dAngle = ds / v.wheelRadius;
      for (const w of v.wheels) {
        w.rotation.x += dAngle;
      }
    }

    v.brakeMat.emissiveIntensity = v.braking ? 2.4 : 0.32;

    if (v.flashers) {
      const pulse = Math.floor((this.flashTime * 7.0 + v.id) % 2) === 0;
      v.flashers.redFlashMat.emissiveIntensity = pulse ? 3.5 : 0.15;
      v.flashers.blueFlashMat.emissiveIntensity = pulse ? 0.15 : 3.5;
    }
  }

  wouldOverlapPerpendicularVehicle(v, pose) {
    // Only possible inside the central intersection box [-6, +6]
    if (Math.abs(pose.x) > ROAD_HALF_WIDTH + 3.0 || Math.abs(pose.z) > ROAD_HALF_WIDTH + 3.0) {
      return false;
    }
    const vAxis = axisOf(v.approach);
    const candidate = {
      x: pose.x,
      z: pose.z,
      dirX: pose.dirX,
      dirZ: pose.dirZ,
      length: v.length,
      width: v.width
    };
    for (let i = 0; i < this.vehicles.length; i++) {
      const other = this.vehicles[i];
      if (other === v || axisOf(other.approach) === vAxis) continue;
      if (obbsOverlap(candidate, other, 0.55, 0.3)) {
        return true;
      }
    }
    return false;
  }

  /**
   * Computes deadlock-free, collision-free target speed for vehicle v:
   * 1) Exact same-lane car-following based on actual vehicle lengths
   * 2) Strict stop-line obedience on RED / safe commit on YELLOW
   * 3) Vehicles already past stop line ALWAYS proceed to exit the intersection cleanly
   * 4) Prevent entering intersection on GREEN if box has cross-traffic or exit space is blocked
   * 5) Yield to pedestrians physically on the crosswalk directly ahead
   */
  computeSafeTargetSpeed(v, leader, pedestrians) {
    let targetSpeed = v.maxSpeed;

    const frontS = v.s + v.length * 0.5;
    const distToStop = v.route.stopLineS - frontS;
    const behindStopLine = frontS <= v.route.stopLineS + 0.05;

    // --- 1. SAME-LANE CAR-FOLLOWING (ACTUAL VEHICLE LENGTHS) ---
    if (leader) {
      const bumperGap = (leader.s - v.s) - (leader.length * 0.5 + v.length * 0.5);
      const safeDynamicGap = MIN_STANDSTILL_GAP + v.speed * TIME_HEADWAY;

      if (bumperGap <= MIN_STANDSTILL_GAP) {
        return 0;
      }
      if (bumperGap < safeDynamicGap + 9.0) {
        const avail = Math.max(0, bumperGap - (MIN_STANDSTILL_GAP - 0.1));
        const brakeLimit = Math.sqrt(2 * v.decel * 0.65 * avail);
        const ratio = Math.min(1, avail / Math.max(1.0, safeDynamicGap));
        const followLimit = leader.speed + (v.maxSpeed - leader.speed) * ratio * ratio;
        targetSpeed = Math.min(targetSpeed, Math.max(0, Math.min(brakeLimit, followLimit)));
      }
    }

    // --- 2. TRAFFIC SIGNAL & INTERSECTION ENTRY GATE (ONLY WHILE BEHIND STOP LINE) ---
    if (behindStopLine && distToStop < 28) {
      const stopTargetGap = distToStop - 0.4;
      const lightState = this.signalController.getState(v.approach);

      if (lightState === 'red') {
        if (stopTargetGap <= 0.15) return 0;
        targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, 2 * v.decel * 0.68 * stopTargetGap)));
      } else if (lightState === 'yellow') {
        const stoppingDist = (v.speed * v.speed) / (2 * v.decel * 0.8) + 0.8;
        if (stopTargetGap >= stoppingDist || v.speed < 2.8) {
          if (stopTargetGap <= 0.15) return 0;
          targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, 2 * v.decel * 0.78 * stopTargetGap)));
        }
      } else if (lightState === 'green' && distToStop < 11) {
        const oppAxis = axisOf(v.approach) === 'NS' ? 'EW' : 'NS';
        const crossTrafficInBox = this.hasVehiclesInBoxOnAxis(oppAxis);

        // Exit-blocked check ("Don't Block the Box"):
        // Ensure leader ahead leaves enough space past boxExitS for v's actual length
        let exitBlocked = false;
        if (leader) {
          const leaderRearS = leader.s - leader.length * 0.5;
          const requiredClearS = v.route.boxExitS + v.length + MIN_STANDSTILL_GAP;
          if (leaderRearS < requiredClearS && leader.speed < 2.5) {
            exitBlocked = true;
          }
        }

        if (crossTrafficInBox || exitBlocked) {
          if (stopTargetGap <= 0.2) return 0;
          targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, 2 * v.decel * 0.72 * stopTargetGap)));
        }
      }
    }

    // --- 3. PEDESTRIAN CROSSWALK YIELD ---
    if (pedestrians && pedestrians.length > 0 && Math.abs(v.x) < 13 && Math.abs(v.z) < 13) {
      for (let p = 0; p < pedestrians.length; p++) {
        const ped = pedestrians[p];
        if (!ped.isOnRoad) continue;

        const dx = ped.x - v.x;
        const dz = ped.z - v.z;
        const fwd = dx * v.dirX + dz * v.dirZ;
        const lat = Math.abs(-dx * v.dirZ + dz * v.dirX);

        if (fwd > v.length * 0.35 && fwd < v.length * 0.5 + 5.5 && lat < v.width * 0.6 + 1.0) {
          const gap = fwd - v.length * 0.5;
          if (gap <= 1.8) return 0;
          targetSpeed = Math.min(targetSpeed, Math.sqrt(Math.max(0, 2 * v.decel * 0.75 * (gap - 1.3))));
        }
      }
    }

    return Math.max(0, targetSpeed);
  }

  updateSpawning(dt) {
    DIRECTIONS.forEach((dir) => {
      const d = this.density[dir];
      if (d <= 0) return;

      this.spawnTimers[dir] -= dt;
      if (this.spawnTimers[dir] <= 0) {
        this.spawnVehicleOnLane(dir, null, 0);
        // Smooth spawn rate: ~6.0s at low density down to ~1.5s at high density
        // Space check in hasEntrySpace prevents road over-saturation automatically.
        const baseInterval = 6.2 - (d / 100) * 4.6;
        this.spawnTimers[dir] = Math.max(1.3, baseInterval * (0.8 + Math.random() * 0.4));
      }
    });
  }

  reset() {
    for (const v of this.vehicles) {
      this.group.remove(v.mesh);
    }
    this.vehicles = [];
    this.activeAmbulance = null;
    this.lastAmbulanceNotice = 'No active ambulance';
    this.flashTime = 0;
    this.seedInitialTraffic();
  }
}
