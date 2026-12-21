/**
 * Adaptive resolution for the "Auto" quality setting.
 *
 * Phones differ wildly in GPU fill rate, so instead of guessing a pixel ratio we watch
 * real frame times: if the game runs under ~48 FPS for a while, render fewer pixels
 * (down to 60 % of the quality preset); when it is comfortably at the display rate
 * again, step back up. Fixed High/Medium/Low settings are never touched.
 *
 * Disabled under automation (navigator.webdriver) so screenshots and tests stay
 * deterministic on software-rendered CI browsers.
 */
export function createPerfGovernor(renderer, { getBaseRatio, isAuto }) {
  const enabled = typeof navigator === 'undefined' || !navigator.webdriver;
  const MIN_SCALE = 0.6;
  const WINDOW_S = 1.5;
  let scale = 1;
  let acc = 0;
  let frames = 0;
  let slowFrames = 0;
  let goodWindows = 0;
  let warmup = 1.0; // ignore shader compiles / texture uploads right after a scene change

  function apply() {
    renderer.setPixelRatio(getBaseRatio() * scale);
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  return {
    get scale() {
      return scale;
    },
    /** Call after a new scene or a quality change. */
    reset({ keepScale = true } = {}) {
      if (!keepScale) scale = 1;
      acc = frames = slowFrames = 0;
      goodWindows = 0;
      warmup = 1.0;
      apply();
    },
    /** Feed the raw (unclamped) frame interval in ms, only while gameplay frames are rendering. */
    sample(frameMs) {
      if (!enabled || !isAuto()) return;
      if (frameMs > 1000) return; // tab switch / resume: not a steady-state signal
      frameMs = Math.min(frameMs, 250); // one long hitch must not dominate the average
      if (warmup > 0) {
        warmup -= frameMs / 1000;
        return;
      }
      acc += frameMs;
      frames++;
      if (frameMs > 21) slowFrames++;
      if (acc < WINDOW_S * 1000) return;
      const avg = acc / frames;
      const slowShare = slowFrames / frames;
      acc = frames = slowFrames = 0;
      if ((avg > 21 || slowShare > 0.35) && scale > MIN_SCALE) {
        scale = Math.max(MIN_SCALE, +(scale * 0.85).toFixed(3));
        goodWindows = 0;
        apply();
      } else if (avg < 17.8 && slowShare < 0.08 && scale < 1) {
        if (++goodWindows >= 3) {
          scale = Math.min(1, +(scale * 1.1).toFixed(3));
          goodWindows = 0;
          apply();
        }
      } else {
        goodWindows = 0;
      }
    }
  };
}
