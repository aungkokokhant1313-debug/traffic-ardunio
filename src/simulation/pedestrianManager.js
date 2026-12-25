import * as THREE from 'three';
import { createPedestrianMesh } from '../models/pedestrians.js';
import { DIRECTIONS, ROAD_HALF_WIDTH } from './roadNetwork.js';
import { axisOf } from './trafficSignals.js';

/**
 * Manages realistic human pedestrians walking on sidewalks and crossing
 * the four zebra crossings safely according to traffic signals and oncoming vehicles.
 */
export class PedestrianManager {
  constructor(scene, roadNetwork, signalController) {
    this.scene = scene;
    this.roadNetwork = roadNetwork;
    this.signalController = signalController;

    this.group = new THREE.Group();
    this.group.name = 'Pedestrians';
    this.scene.add(this.group);

    this.pedestrians = [];
    this.nextId = 1;

    this.density = {
      north: 40,
      south: 40,
      east: 40,
      west: 40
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

  getCount() {
    return this.pedestrians.length;
  }

  getActivePedestrians() {
    return this.pedestrians;
  }

  /**
   * Returns true if any pedestrian is currently walking on the asphalt crosswalk
   * across the specified road axis ('NS' checks North & South crosswalks; 'EW' checks East & West).
   */
  hasPedestriansCrossingAxis(axis) {
    for (let i = 0; i < this.pedestrians.length; i++) {
      const ped = this.pedestrians[i];
      if (ped.isOnRoad && axisOf(ped.arm) === axis) {
        return true;
      }
    }
    return false;
  }

  seedInitialPedestrians() {
    DIRECTIONS.forEach((arm) => {
      const d = this.density[arm];
      if (d <= 0) return;
      const count = Math.max(1, Math.min(3, Math.round(d / 30)));
      for (let i = 0; i < count; i++) {
        this.spawnOnArm(arm, ROAD_HALF_WIDTH + 3.0 + i * 5 + Math.random() * 3);
      }
    });
  }

  spawnOnArm(arm, initialAbs = null) {
    const cw = this.roadNetwork.crosswalks[arm];
    const sign = Math.random() < 0.5 ? -1 : 1;
    const startCoord = sign * (initialAbs !== null ? initialAbs : cw.spawnAbs);
    const travelDir = -sign;
    const laneJitter = (Math.random() - 0.5) * 1.6;

    const x = cw.axis === 'x' ? startCoord : cw.fixedCoord + laneJitter;
    const z = cw.axis === 'z' ? startCoord : cw.fixedCoord + laneJitter;

    for (const other of this.pedestrians) {
      if (Math.hypot(other.x - x, other.z - z) < 1.3) return false;
    }

    const built = createPedestrianMesh();
    const ped = {
      id: this.nextId++,
      arm,
      axis: cw.axis,
      fixedPos: cw.fixedCoord + laneJitter,
      coord: startCoord,
      travelDir,
      curbAbs: cw.curbAbs,
      endCoord: -sign * cw.spawnAbs,
      walkSpeed: 1.42 + Math.random() * 0.4,
      currentSpeed: 0,
      isOnRoad: false,
      x,
      z,
      mesh: built.mesh,
      updateWalk: built.updateWalk
    };

    this.applyPose(ped);
    this.group.add(ped.mesh);
    this.pedestrians.push(ped);
    return true;
  }

  applyPose(ped) {
    ped.x = ped.axis === 'x' ? ped.coord : ped.fixedPos;
    ped.z = ped.axis === 'z' ? ped.coord : ped.fixedPos;
    ped.isOnRoad = Math.abs(ped.coord) < ROAD_HALF_WIDTH + 0.15;

    const y = ped.isOnRoad ? 0.0 : 0.14;
    ped.mesh.position.set(ped.x, y, ped.z);

    const dirX = ped.axis === 'x' ? ped.travelDir : 0;
    const dirZ = ped.axis === 'z' ? ped.travelDir : 0;
    ped.mesh.rotation.y = Math.atan2(dirX, dirZ);
  }

  isCrosswalkClearOfVehicles(arm, vehicles) {
    const cw = this.roadNetwork.crosswalks[arm];
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (cw.axis === 'x') {
        if (Math.abs(v.z - cw.fixedCoord) < v.length * 0.5 + 3.0 && Math.abs(v.x) < ROAD_HALF_WIDTH + 1.0) {
          return false;
        }
      } else {
        if (Math.abs(v.x - cw.fixedCoord) < v.length * 0.5 + 3.0 && Math.abs(v.z) < ROAD_HALF_WIDTH + 1.0) {
          return false;
        }
      }
    }
    return true;
  }

  update(dt, vehicles = []) {
    this.updateSpawning(dt);

    const toRemove = [];

    for (let i = 0; i < this.pedestrians.length; i++) {
      const ped = this.pedestrians[i];
      let targetSpeed = ped.walkSpeed;

      const approachingCurb =
        Math.sign(ped.coord) === -ped.travelDir &&
        Math.abs(ped.coord) <= ped.curbAbs + 0.65 &&
        Math.abs(ped.coord) >= ROAD_HALF_WIDTH + 0.1;

      if (approachingCurb) {
        const signalSafe = this.signalController.isCrosswalkWalkable(ped.arm);
        const roadClear = this.isCrosswalkClearOfVehicles(ped.arm, vehicles);
        if (!signalSafe || !roadClear) {
          targetSpeed = 0;
        }
      }

      if (ped.isOnRoad) {
        targetSpeed = ped.walkSpeed * 1.2;
      }

      if (targetSpeed > 0) {
        for (let j = 0; j < this.pedestrians.length; j++) {
          if (i === j) continue;
          const other = this.pedestrians[j];
          if (other.arm !== ped.arm) continue;
          const ahead = (other.coord - ped.coord) * ped.travelDir;
          const lateral = Math.abs(other.fixedPos - ped.fixedPos);
          if (ahead > 0 && ahead < 1.15 && lateral < 0.72) {
            targetSpeed = Math.min(targetSpeed, other.currentSpeed * 0.9);
            if (ahead < 0.85) targetSpeed = 0;
          }
        }
      }

      const blend = Math.min(1, dt * 8);
      ped.currentSpeed += (targetSpeed - ped.currentSpeed) * blend;
      if (ped.currentSpeed < 0.03) ped.currentSpeed = 0;

      ped.coord += ped.travelDir * ped.currentSpeed * dt;
      this.applyPose(ped);
      ped.updateWalk(dt, ped.currentSpeed);

      const finished =
        (ped.travelDir > 0 && ped.coord >= ped.endCoord) ||
        (ped.travelDir < 0 && ped.coord <= ped.endCoord);

      if (finished) {
        toRemove.push(i);
      }
    }

    for (let k = toRemove.length - 1; k >= 0; k--) {
      const idx = toRemove[k];
      const ped = this.pedestrians[idx];
      this.group.remove(ped.mesh);
      this.pedestrians.splice(idx, 1);
    }
  }

  updateSpawning(dt) {
    DIRECTIONS.forEach((arm) => {
      const d = this.density[arm];
      if (d <= 0) return;

      const active = this.pedestrians.filter((p) => p.arm === arm).length;
      const maxForArm = Math.max(1, Math.round((d / 100) * 8));
      if (active >= maxForArm) return;

      this.spawnTimers[arm] -= dt;
      if (this.spawnTimers[arm] <= 0) {
        this.spawnOnArm(arm);
        const interval = 6.2 - (d / 100) * 4.8;
        this.spawnTimers[arm] = Math.max(1.0, interval * (0.7 + Math.random() * 0.6));
      }
    });
  }

  reset() {
    for (const p of this.pedestrians) {
      this.group.remove(p.mesh);
    }
    this.pedestrians = [];
    this.seedInitialPedestrians();
  }
}
