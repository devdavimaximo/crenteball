/** Where the stadium's fixed parts stand, in world metres. */
import { HALF_WIDTH, PITCH_LENGTH } from '@/engine/domain/pitch';

import type { Vec3 } from './camera';

/** Grass past the touchline, before the advertising boards. */
export const RUNOFF = 6;

const TOWER_X = HALF_WIDTH + 34;
const TOWER_Y = 34;

/** Floodlight banks, one per corner. The first is the key light. */
export const FLOODLIGHT_TOWERS: readonly Vec3[] = [
  [-TOWER_X, TOWER_Y, -30],
  [TOWER_X, TOWER_Y, -30],
  [TOWER_X, TOWER_Y, PITCH_LENGTH + 30],
  [-TOWER_X, TOWER_Y, PITCH_LENGTH + 30],
];
