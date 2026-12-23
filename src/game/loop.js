/*
 * Fixed-step game loop. The simulation always advances in 1/60 s steps, whatever the display does
 * (30 fps phone, 144 Hz monitor), so handling and rival difficulty are the same on every device.
 * Rendering happens once per display frame and interpolates between the last two steps.
 */
export const STEP = 1 / 60;
const MAX_FRAME = 0.1; // after a hitch, drop time instead of fast-forwarding the race

export function createStepper() {
  let acc = 0;
  return {
    /** Run as many steps as fit into this frame; returns alpha (0..1) for interpolation. */
    advance(frameSec, step) {
      acc += Math.min(MAX_FRAME, frameSec);
      while (acc >= STEP) {
        acc -= STEP;
        step(STEP);
      }
      return acc / STEP;
    },
    reset() {
      acc = 0;
    }
  };
}
