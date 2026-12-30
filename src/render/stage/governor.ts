/**
 * Decides when the picture is costing too much.
 *
 * Spec sheets lie and phones heat up, so the only honest measure of a device
 * is how long its frames actually take. Two bad windows in a row, because one
 * is a notification or a garbage collection.
 */
const WARM_UP = 45;
const WINDOW = 60;
/** Slower than about 42fps is visibly not smooth. */
const TOO_SLOW_MS = 24;
/** Longer than this was not rendering: the tab was hidden or the phone locked. */
const NOT_A_FRAME_MS = 250;
const STRIKES = 2;

export class FrameGovernor {
  private warm = 0;
  private count = 0;
  private total = 0;
  private strikes = 0;

  /** Feed it each frame's duration; true means "step the quality down". */
  push(ms: number): boolean {
    if (ms > NOT_A_FRAME_MS) return false;
    if (this.warm < WARM_UP) {
      this.warm += 1;
      return false;
    }

    this.count += 1;
    this.total += ms;
    if (this.count < WINDOW) return false;

    const average = this.total / this.count;
    this.count = 0;
    this.total = 0;
    this.strikes = average > TOO_SLOW_MS ? this.strikes + 1 : 0;
    return this.strikes >= STRIKES;
  }
}
