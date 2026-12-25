import { DIRECTIONS } from './roadNetwork.js';

const AUTO_PHASES = [
  { name: 'NS_GREEN', label: 'N-S Green', duration: 11.0, states: { north: 'green', south: 'green', east: 'red', west: 'red' } },
  { name: 'NS_YELLOW', label: 'N-S Yellow', duration: 2.6, states: { north: 'yellow', south: 'yellow', east: 'red', west: 'red' } },
  { name: 'ALL_RED_1', label: 'All-Red Clear', duration: 1.6, states: { north: 'red', south: 'red', east: 'red', west: 'red' } },
  { name: 'EW_GREEN', label: 'E-W Green', duration: 11.0, states: { north: 'red', south: 'red', east: 'green', west: 'green' } },
  { name: 'EW_YELLOW', label: 'E-W Yellow', duration: 2.6, states: { north: 'red', south: 'red', east: 'yellow', west: 'yellow' } },
  { name: 'ALL_RED_2', label: 'All-Red Clear', duration: 1.6, states: { north: 'red', south: 'red', east: 'red', west: 'red' } }
];

const MANUAL_YELLOW_DURATION = 2.2;
const MANUAL_ALL_RED_DURATION = 1.5;
const EMERGENCY_MIN_GREEN_ELAPSED = 2.0;
const EMERGENCY_YELLOW_DURATION = 2.5;
const EMERGENCY_ALL_RED_DURATION = 1.6;
const EMERGENCY_EXIT_YELLOW_DURATION = 2.0;
const EMERGENCY_EXIT_ALL_RED_DURATION = 1.4;

const VALID_STATES = new Set(['red', 'yellow', 'green']);
const NS_DIRS = ['north', 'south'];
const EW_DIRS = ['east', 'west'];

export function axisOf(dir) {
  return dir === 'north' || dir === 'south' ? 'NS' : 'EW';
}

function opposingDirsOf(dir) {
  return axisOf(dir) === 'NS' ? EW_DIRS : NS_DIRS;
}

/**
 * Traffic Signal Controller managing N, S, E, W lights:
 * - Automatic phased cycle (Green -> Yellow -> All-Red Clearance)
 * - Strict conflict interlock (N/S and E/W NEVER simultaneously green/yellow)
 * - Safe Manual / WebSocket clearance transitions
 * - Authorized Emergency Priority Test sequence (completes current safe phase +
 *   active pedestrian crossings -> Yellow -> All-Red -> Green for ambulance ->
 *   safe clearance back to normal operation after exit).
 */
export class TrafficSignalController {
  constructor() {
    this.mode = 'auto'; // 'auto' | 'manual'
    this.phaseIndex = 0;
    this.phaseTimer = 0;
    this.phaseLabel = AUTO_PHASES[0].label;

    this.pendingTransition = null;
    this.emergencyPriority = null; // { direction, stage, timer, resumeMode }

    this.states = {
      north: 'green',
      south: 'green',
      east: 'red',
      west: 'red'
    };
    this.listeners = new Set();
  }

  onChange(callback) {
    this.listeners.add(callback);
    callback(this.getSnapshot());
    return () => this.listeners.delete(callback);
  }

  emit() {
    const snap = this.getSnapshot();
    this.listeners.forEach((fn) => fn(snap));
  }

  getSnapshot() {
    return {
      mode: this.mode,
      phaseLabel: this.phaseLabel,
      transitioning: Boolean(this.pendingTransition) || Boolean(this.emergencyPriority),
      emergencyStage: this.emergencyPriority ? this.emergencyPriority.stage : null,
      emergencyDirection: this.emergencyPriority ? this.emergencyPriority.direction : null,
      states: { ...this.states }
    };
  }

  getState(direction) {
    return this.states[direction] || 'red';
  }

  /**
   * Returns true if new pedestrians are permitted to step onto the crosswalk for `arm`.
   * Blocks new pedestrian entry onto the ambulance's axis as soon as emergency priority is requested
   * so already-crossing pedestrians can clear safely.
   */
  isCrosswalkWalkable(arm) {
    if (this.emergencyPriority && this.emergencyPriority.stage !== 'exit_all_red') {
      const emAxis = axisOf(this.emergencyPriority.direction);
      const armAxis = axisOf(arm);
      if (armAxis === emAxis) {
        return false;
      }
    }
    if (arm === 'north' || arm === 'south') {
      return this.states.north === 'red' && this.states.south === 'red';
    }
    return this.states.east === 'red' && this.states.west === 'red';
  }

  /**
   * Activates the simulated authorized emergency priority sequence for `direction`.
   */
  requestEmergencyPriority(direction) {
    const dir = String(direction || '').toLowerCase();
    if (!DIRECTIONS.includes(dir)) return false;

    // Already prioritizing this exact direction
    if (
      this.emergencyPriority &&
      this.emergencyPriority.direction === dir &&
      this.emergencyPriority.stage !== 'exit_yellow' &&
      this.emergencyPriority.stage !== 'exit_all_red'
    ) {
      return true;
    }

    const resumeMode = this.emergencyPriority ? this.emergencyPriority.resumeMode : this.mode;
    this.pendingTransition = null;

    // If ambulance direction is already green and no conflicting axis is active, hold green directly
    const oppDirs = opposingDirsOf(dir);
    const oppAllRed = oppDirs.every((d) => this.states[d] === 'red');
    if (this.states[dir] === 'green' && oppAllRed) {
      this.emergencyPriority = {
        direction: dir,
        stage: 'priority_green',
        timer: 0,
        resumeMode
      };
      this.phaseLabel = `Emergency Green (${dir.toUpperCase()})`;
      this.emit();
      return true;
    }

    // Otherwise start safe phase completion (wait for min green & active pedestrians)
    this.emergencyPriority = {
      direction: dir,
      stage: 'waiting_safe_phase',
      timer: 0,
      resumeMode
    };
    this.phaseLabel = `Emergency Wait (${dir.toUpperCase()})`;
    this.emit();
    return true;
  }

  /**
   * Called once the ambulance exits the intersection (or is removed / Emergency Test Mode turned off).
   * Safely transitions via Yellow -> All-Red clearance back to normal traffic operation.
   */
  releaseEmergencyPriority(immediate = false) {
    if (!this.emergencyPriority) return;

    const { direction, stage, resumeMode } = this.emergencyPriority;
    if (immediate) {
      this.emergencyPriority = null;
      this.finishResumeNormal(resumeMode, direction);
      return;
    }

    if (stage === 'exit_yellow' || stage === 'exit_all_red') return;

    if (this.states[direction] === 'green') {
      // Safely clear the emergency green via Yellow -> All-Red before resuming normal traffic
      DIRECTIONS.forEach((d) => {
        if (this.states[d] === 'green') this.states[d] = 'yellow';
      });
      this.emergencyPriority = {
        direction,
        stage: 'exit_yellow',
        timer: EMERGENCY_EXIT_YELLOW_DURATION,
        resumeMode
      };
      this.phaseLabel = 'Priority Exit (Yellow)';
      this.emit();
      return;
    }

    // If not yet in priority green, release back to normal safely
    this.emergencyPriority = null;
    this.finishResumeNormal(resumeMode, direction);
  }

  finishResumeNormal(resumeMode, lastEmergencyDir) {
    this.mode = resumeMode || 'auto';
    if (this.mode === 'auto') {
      // Resume on the opposite axis so waiting cross-traffic gets served next
      const nextPhaseIdx = axisOf(lastEmergencyDir) === 'NS' ? 3 : 0; // EW_GREEN or NS_GREEN
      this.phaseIndex = nextPhaseIdx;
      this.phaseTimer = 0;
      this.applyPhase(AUTO_PHASES[nextPhaseIdx]);
    } else {
      this.phaseLabel = this.computeManualLabel();
      this.emit();
    }
  }

  setMode(mode) {
    if (mode !== 'auto' && mode !== 'manual') return;
    if (this.emergencyPriority) {
      this.emergencyPriority.resumeMode = mode;
      return;
    }
    if (this.mode === mode && !this.pendingTransition) return;

    this.pendingTransition = null;
    this.mode = mode;

    if (mode === 'auto') {
      this.phaseIndex = 2; // ALL_RED_1 clearance before next green
      this.phaseTimer = 0.4;
      this.applyPhase(AUTO_PHASES[this.phaseIndex]);
    } else {
      this.phaseLabel = this.computeManualLabel();
      this.emit();
    }
  }

  setDirection(direction, state) {
    const dir = String(direction || '').toLowerCase();
    const st = String(state || '').toLowerCase();
    if (!DIRECTIONS.includes(dir) || !VALID_STATES.has(st)) return false;

    this.emergencyPriority = null;
    const target = { ...this.states, [dir]: st };
    if (st !== 'red') {
      opposingDirsOf(dir).forEach((opp) => {
        target[opp] = 'red';
      });
    }
    return this.applyTargetSafely(target);
  }

  setMultiple(stateMap) {
    if (!stateMap || typeof stateMap !== 'object') return false;
    this.emergencyPriority = null;

    const target = { ...this.states };
    let changed = false;
    DIRECTIONS.forEach((dir) => {
      if (stateMap[dir] !== undefined) {
        const st = String(stateMap[dir]).toLowerCase();
        if (VALID_STATES.has(st)) {
          target[dir] = st;
          changed = true;
        }
      }
    });
    if (!changed) return false;

    const nsActive = target.north !== 'red' || target.south !== 'red';
    const ewActive = target.east !== 'red' || target.west !== 'red';
    if (nsActive && ewActive) {
      const prevNsActive = this.states.north !== 'red' || this.states.south !== 'red';
      if (prevNsActive) {
        target.north = 'red';
        target.south = 'red';
      } else {
        target.east = 'red';
        target.west = 'red';
      }
    }

    return this.applyTargetSafely(target);
  }

  setPhasePreset(presetName) {
    const key = String(presetName || '').toUpperCase();
    this.emergencyPriority = null;
    if (key === 'NS_GREEN') {
      return this.applyTargetSafely({ north: 'green', south: 'green', east: 'red', west: 'red' });
    }
    if (key === 'EW_GREEN') {
      return this.applyTargetSafely({ north: 'red', south: 'red', east: 'green', west: 'green' });
    }
    if (key === 'ALL_RED') {
      return this.applyTargetSafely({ north: 'red', south: 'red', east: 'red', west: 'red' });
    }
    return false;
  }

  applyTargetSafely(target) {
    this.mode = 'manual';
    this.pendingTransition = null;

    const targetNsActive = target.north !== 'red' || target.south !== 'red';
    const targetEwActive = target.east !== 'red' || target.west !== 'red';
    const currNsActive = this.states.north !== 'red' || this.states.south !== 'red';
    const currEwActive = this.states.east !== 'red' || this.states.west !== 'red';

    const switchingConflictAxis =
      (targetNsActive && currEwActive) ||
      (targetEwActive && currNsActive);

    if (switchingConflictAxis) {
      const clearingDirs = currNsActive ? NS_DIRS : EW_DIRS;
      if (clearingDirs.some((d) => this.states[d] === 'green')) {
        clearingDirs.forEach((d) => {
          if (this.states[d] === 'green') this.states[d] = 'yellow';
        });
        this.pendingTransition = {
          stage: 'yellow',
          timer: MANUAL_YELLOW_DURATION,
          target
        };
        this.phaseLabel = 'Clearing (Yellow)';
        this.emit();
        return true;
      }

      DIRECTIONS.forEach((d) => {
        this.states[d] = 'red';
      });
      this.pendingTransition = {
        stage: 'all_red',
        timer: MANUAL_ALL_RED_DURATION,
        target
      };
      this.phaseLabel = 'All-Red Clear';
      this.emit();
      return true;
    }

    DIRECTIONS.forEach((d) => {
      this.states[d] = target[d];
    });
    this.phaseLabel = this.computeManualLabel();
    this.emit();
    return true;
  }

  computeManualLabel() {
    if (DIRECTIONS.every((d) => this.states[d] === 'red')) return 'All Red';
    if (this.states.north === 'green' && this.states.south === 'green') return 'Manual (N-S Green)';
    if (this.states.east === 'green' && this.states.west === 'green') return 'Manual (E-W Green)';
    return 'Manual';
  }

  applyPhase(phase) {
    DIRECTIONS.forEach((dir) => {
      this.states[dir] = phase.states[dir];
    });
    this.phaseLabel = phase.label;
    this.emit();
  }

  /**
   * Advances signals each tick.
   * `context` optionally provides live safety flags for emergency priority:
   * - `pedestriansCrossingAxis(axis)`: true if any pedestrian is currently walking on the road on `axis`
   * - `vehiclesInBoxOnAxis(axis)`: true if any vehicle is still inside the intersection box on `axis`
   */
  update(dt, context = {}) {
    // 1. Emergency Priority Sequence takes precedence when active
    if (this.emergencyPriority) {
      this.updateEmergencyPriority(dt, context);
      return;
    }

    // 2. Manual / WebSocket safe Yellow -> All-Red clearance
    if (this.pendingTransition) {
      this.pendingTransition.timer -= dt;
      if (this.pendingTransition.timer <= 0) {
        if (this.pendingTransition.stage === 'yellow') {
          DIRECTIONS.forEach((d) => {
            this.states[d] = 'red';
          });
          this.pendingTransition.stage = 'all_red';
          this.pendingTransition.timer = MANUAL_ALL_RED_DURATION;
          this.phaseLabel = 'All-Red Clear';
          this.emit();
        } else {
          const finalTarget = this.pendingTransition.target;
          this.pendingTransition = null;
          DIRECTIONS.forEach((d) => {
            this.states[d] = finalTarget[d];
          });
          this.phaseLabel = this.computeManualLabel();
          this.emit();
        }
      }
      return;
    }

    // 3. Standard Automatic Cycle
    if (this.mode !== 'auto') return;

    this.phaseTimer += dt;
    const current = AUTO_PHASES[this.phaseIndex];
    if (this.phaseTimer >= current.duration) {
      this.phaseTimer = 0;
      this.phaseIndex = (this.phaseIndex + 1) % AUTO_PHASES.length;
      this.applyPhase(AUTO_PHASES[this.phaseIndex]);
    }
  }

  updateEmergencyPriority(dt, context) {
    const ep = this.emergencyPriority;
    const emAxis = axisOf(ep.direction);
    const oppAxis = emAxis === 'NS' ? 'EW' : 'NS';
    const hasPedsOnEmAxis = context.pedestriansCrossingAxis
      ? context.pedestriansCrossingAxis(emAxis)
      : false;
    const hasOppVehiclesInBox = context.vehiclesInBoxOnAxis
      ? context.vehiclesInBoxOnAxis(oppAxis)
      : false;

    if (ep.stage === 'waiting_safe_phase') {
      // Wait for minimum current green phase stability + all active pedestrians on the ambulance axis to finish crossing
      this.phaseTimer += dt;
      ep.timer += dt;
      const minGreenSatisfied =
        this.mode !== 'auto' ||
        this.phaseTimer >= EMERGENCY_MIN_GREEN_ELAPSED ||
        AUTO_PHASES[this.phaseIndex].name.includes('YELLOW') ||
        AUTO_PHASES[this.phaseIndex].name.includes('ALL_RED');

      if (!minGreenSatisfied || hasPedsOnEmAxis) {
        const nextLabel = hasPedsOnEmAxis
          ? `Waiting Pedestrians (${ep.direction.toUpperCase()})`
          : `Completing Safe Phase (${ep.direction.toUpperCase()})`;
        if (this.phaseLabel !== nextLabel) {
          this.phaseLabel = nextLabel;
          this.emit();
        }
        return;
      }

      // Now transition any active green signal to YELLOW (or finish existing YELLOW) first
      const anyGreen = DIRECTIONS.some((d) => this.states[d] === 'green');
      const anyYellow = DIRECTIONS.some((d) => this.states[d] === 'yellow');
      if (anyGreen) {
        DIRECTIONS.forEach((d) => {
          if (this.states[d] === 'green') this.states[d] = 'yellow';
        });
        ep.stage = 'clearing_yellow';
        ep.timer = EMERGENCY_YELLOW_DURATION;
        this.phaseLabel = `Emergency Yellow (${ep.direction.toUpperCase()})`;
        this.emit();
      } else if (anyYellow) {
        ep.stage = 'clearing_yellow';
        ep.timer = 1.5;
        this.phaseLabel = `Emergency Yellow (${ep.direction.toUpperCase()})`;
        this.emit();
      } else {
        DIRECTIONS.forEach((d) => {
          this.states[d] = 'red';
        });
        ep.stage = 'clearing_all_red';
        ep.timer = EMERGENCY_ALL_RED_DURATION;
        this.phaseLabel = `Emergency All-Red (${ep.direction.toUpperCase()})`;
        this.emit();
      }
      return;
    }

    if (ep.stage === 'clearing_yellow') {
      ep.timer -= dt;
      if (ep.timer <= 0) {
        DIRECTIONS.forEach((d) => {
          this.states[d] = 'red';
        });
        ep.stage = 'clearing_all_red';
        ep.timer = EMERGENCY_ALL_RED_DURATION;
        this.phaseLabel = `Emergency All-Red (${ep.direction.toUpperCase()})`;
        this.emit();
      }
      return;
    }

    if (ep.stage === 'clearing_all_red') {
      ep.timer -= dt;
      // Hold All-Red until timer expires AND cross-axis vehicles & ambulance-axis pedestrians are completely clear
      if (ep.timer <= 0 && !hasOppVehiclesInBox && !hasPedsOnEmAxis) {
        DIRECTIONS.forEach((d) => {
          this.states[d] = d === ep.direction ? 'green' : 'red';
        });
        ep.stage = 'priority_green';
        ep.timer = 0;
        this.phaseLabel = `Emergency Green (${ep.direction.toUpperCase()})`;
        this.emit();
      }
      return;
    }

    if (ep.stage === 'priority_green') {
      // Hold green strictly for the ambulance direction until VehicleManager calls releaseEmergencyPriority()
      return;
    }

    if (ep.stage === 'exit_yellow') {
      ep.timer -= dt;
      if (ep.timer <= 0) {
        DIRECTIONS.forEach((d) => {
          this.states[d] = 'red';
        });
        ep.stage = 'exit_all_red';
        ep.timer = EMERGENCY_EXIT_ALL_RED_DURATION;
        this.phaseLabel = 'All-Red Clear';
        this.emit();
      }
      return;
    }

    if (ep.stage === 'exit_all_red') {
      ep.timer -= dt;
      if (ep.timer <= 0) {
        const { resumeMode, direction } = ep;
        this.emergencyPriority = null;
        this.finishResumeNormal(resumeMode, direction);
      }
    }
  }

  reset() {
    this.pendingTransition = null;
    this.emergencyPriority = null;
    this.mode = 'auto';
    this.phaseIndex = 0;
    this.phaseTimer = 0;
    this.applyPhase(AUTO_PHASES[0]);
  }
}
