export const DIRECTIONS = ['north', 'south', 'east', 'west'];

// Simplified 2-lane urban road: 1 incoming lane (4.2m) + 1 outgoing lane (4.2m) = 8.4m total asphalt
export const LANE_WIDTH = 4.2;
export const LANE_CENTER = 2.1; // ±2.1m from road centerline
export const ROAD_HALF_WIDTH = 4.2;
export const ROAD_HALF_LENGTH = 72.0;
export const SIDEWALK_WIDTH = 3.8; // sidewalks run from ±4.2m to ±8.0m
export const CROSSWALK_CENTER = 6.1; // zebra crossing centered at ±6.1m (4.6m to 7.6m)
export const STOP_LINE_DIST = 8.4; // crisp white stop line at ±8.4m (0.8m before crosswalk)
export const INTERSECTION_EDGE = 7.8; // far edge of crosswalk

/**
 * Straight-through arc-length parameterized path along a single lane.
 * Exact 1D coordinate s ∈ [0, 144] eliminates lane-changing and guarantees
 * exact vehicle-length-based following distances.
 */
class StraightLanePath {
  constructor({ start, end, approach, exitArm }) {
    this.start = start;
    this.end = end;
    this.approach = approach;
    this.exitArm = exitArm;
    this.maneuver = 'straight';

    const dx = end.x - start.x;
    const dz = end.z - start.z;
    this.totalLength = Math.hypot(dx, dz);
    this.dirX = dx / (this.totalLength || 1);
    this.dirZ = dz / (this.totalLength || 1);

    // Exact milestones along s:
    this.stopLineS = ROAD_HALF_LENGTH - STOP_LINE_DIST;       // 63.6m (front bumper stop line)
    this.crosswalkEntryS = ROAD_HALF_LENGTH - (CROSSWALK_CENTER + 1.5); // 64.4m
    this.boxEntryS = ROAD_HALF_LENGTH - ROAD_HALF_WIDTH;      // 67.8m (intersection box start)
    this.centerS = ROAD_HALF_LENGTH;                          // 72.0m (intersection center)
    this.boxExitS = ROAD_HALF_LENGTH + ROAD_HALF_WIDTH;       // 76.2m (intersection box end)
    this.clearS = ROAD_HALF_LENGTH + INTERSECTION_EDGE;       // 79.8m (past far zebra crossing)
  }

  sample(s) {
    const clamped = Math.max(0, Math.min(this.totalLength, s));
    return {
      x: this.start.x + this.dirX * clamped,
      z: this.start.z + this.dirZ * clamped,
      dirX: this.dirX,
      dirZ: this.dirZ
    };
  }
}

/**
 * Builds the simplified four-way road network:
 * - 1 incoming lane and 1 outgoing lane per road (right-hand traffic)
 * - Straight-through vehicle paths only
 * - 4 aligned zebra crossings
 */
export function buildRoadNetwork() {
  const L = ROAD_HALF_LENGTH;
  const C = LANE_CENTER; // 2.1m

  const routes = {
    // North incoming: right-hand lane x = -2.1 heading South (+Z)
    north: new StraightLanePath({
      start: { x: -C, z: -L },
      end: { x: -C, z: L },
      approach: 'north',
      exitArm: 'south'
    }),
    // South incoming: right-hand lane x = +2.1 heading North (-Z)
    south: new StraightLanePath({
      start: { x: C, z: L },
      end: { x: C, z: -L },
      approach: 'south',
      exitArm: 'north'
    }),
    // East incoming: right-hand lane z = -2.1 heading West (-X)
    east: new StraightLanePath({
      start: { x: L, z: -C },
      end: { x: -L, z: -C },
      approach: 'east',
      exitArm: 'west'
    }),
    // West incoming: right-hand lane z = +2.1 heading East (+X)
    west: new StraightLanePath({
      start: { x: -L, z: C },
      end: { x: L, z: C },
      approach: 'west',
      exitArm: 'east'
    })
  };

  const crosswalks = {
    north: {
      axis: 'x',
      fixedCoord: -CROSSWALK_CENTER,
      curbAbs: ROAD_HALF_WIDTH + 0.85,
      spawnAbs: 30,
      conflictingSignals: ['north', 'south']
    },
    south: {
      axis: 'x',
      fixedCoord: CROSSWALK_CENTER,
      curbAbs: ROAD_HALF_WIDTH + 0.85,
      spawnAbs: 30,
      conflictingSignals: ['north', 'south']
    },
    east: {
      axis: 'z',
      fixedCoord: CROSSWALK_CENTER,
      curbAbs: ROAD_HALF_WIDTH + 0.85,
      spawnAbs: 30,
      conflictingSignals: ['east', 'west']
    },
    west: {
      axis: 'z',
      fixedCoord: -CROSSWALK_CENTER,
      curbAbs: ROAD_HALF_WIDTH + 0.85,
      spawnAbs: 30,
      conflictingSignals: ['east', 'west']
    }
  };

  return { routes, crosswalks };
}

export function getRouteForApproach(routesByDir, approach) {
  return routesByDir[approach];
}
