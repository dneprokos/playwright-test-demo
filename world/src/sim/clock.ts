import { useSim } from './store';

/** Wall-clock time of the last committed simulation tick. */
let lastTickWall = performance.now();
export const markTick = () => {
  lastTickWall = performance.now();
};

/**
 * Smooth simulation time for rendering: the store ticks at ~10 Hz, the
 * renderer at display rate, so extrapolate between ticks.
 */
export function simNow() {
  const s = useSim.getState();
  if (s.paused) return s.time;
  return s.time + Math.min(0.2, (performance.now() - lastTickWall) / 1000) * s.speed;
}
