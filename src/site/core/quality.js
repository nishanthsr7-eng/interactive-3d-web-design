/**
 * Adaptive quality: watches real frame times and steps a scene down when the GPU
 * cannot hold them, so slower laptops get a slightly softer picture instead of a
 * stuttering one. It only ever steps down — climbing back up would resize every
 * render target again and could oscillate around the limit.
 */

/** A frame slower than this (about 45 fps) counts as missed. */
const SLOW_MS = 22;
/** Longer than this is a hidden tab or a one-off stall, not the scene's own cost. */
const IGNORE_MS = 250;
const WINDOW = 45;

/**
 * @param {number} levels  how many steps there are, best first
 * @param {(level: number) => void} onChange
 */
export function createGovernor(levels, onChange) {
  let level = 0;
  let frames = 0;
  let slow = 0;
  let limit = SLOW_MS;
  let resting = 0;
  return {
    get level() {
      return level;
    },
    /**
     * Frame time while nothing is being drawn. A display that only refreshes 30 times a
     * second (battery saver, some remote sessions) is not a slow GPU, so it moves the bar.
     * @param {number} ms
     */
    rest(ms) {
      if (ms > IGNORE_MS) return;
      resting = resting ? resting + (ms - resting) * 0.1 : ms;
      limit = Math.max(SLOW_MS, resting * 1.4);
    },
    /** @param {number} ms  time since the previous drawn frame */
    sample(ms) {
      if (level >= levels - 1 || ms > IGNORE_MS) return;
      frames++;
      if (ms > limit) slow++;
      if (frames < WINDOW) return;
      const struggling = slow > WINDOW / 2;
      frames = slow = 0;
      if (struggling) onChange(++level);
    },
  };
}
