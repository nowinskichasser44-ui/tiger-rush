// On-screen touch controls (landscape). Multi-touch, and a finger can slide from one
// button to another (e.g. ◀ to ▶) without lifting. Writes into the shared input object.
import { settings } from './settings.js';

export function createTouchControls(input, { onAny } = {}) {
  const root = document.getElementById('touch-controls');
  const nitroRing = document.getElementById('touch-nitro-ring');
  const buttons = [...root.querySelectorAll('.tbtn')];
  const pointerOn = new Map(); // pointerId -> button
  let visible = false;

  function act(btn, down) {
    const a = btn.dataset.act;
    if (a in input) input[a] = down;
    btn.classList.toggle('on', down);
  }

  function refresh() {
    // a button is held if any pointer is on it
    const held = new Set(pointerOn.values());
    for (const b of buttons) {
      const want = held.has(b);
      if (b.classList.contains('on') !== want) act(b, want);
    }
  }

  function hit(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest('.tbtn') : null;
  }

  root.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('.tbtn');
    if (!b) return;
    e.preventDefault();
    b.setPointerCapture?.(e.pointerId);
    pointerOn.set(e.pointerId, b);
    refresh();
    onAny?.();
    if (navigator.vibrate && b.dataset.act === 'drift') navigator.vibrate(8);
  });
  root.addEventListener('pointermove', (e) => {
    if (!pointerOn.has(e.pointerId)) return;
    const b = hit(e.clientX, e.clientY);
    const cur = pointerOn.get(e.pointerId);
    // only allow sliding within the same cluster (steer <-> steer)
    if (b && b !== cur && b.classList.contains('tsteer') === cur.classList.contains('tsteer')) {
      pointerOn.set(e.pointerId, b);
      refresh();
    }
  });
  const end = (e) => {
    if (!pointerOn.has(e.pointerId)) return;
    pointerOn.delete(e.pointerId);
    refresh();
  };
  root.addEventListener('pointerup', end);
  root.addEventListener('pointercancel', end);
  root.addEventListener('lostpointercapture', end);
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  function applySettings() {
    root.dataset.size = settings.get('touchSize');
    root.classList.toggle('auto-accel', !!settings.get('autoAccel'));
  }
  settings.onChange(applySettings);
  applySettings();

  return {
    show() {
      visible = true;
      root.classList.remove('hidden');
    },
    hide() {
      visible = false;
      pointerOn.clear();
      refresh();
      root.classList.add('hidden');
    },
    releaseAll() {
      pointerOn.clear();
      refresh();
    },
    /** auto-accelerate: hold throttle unless braking */
    get autoAccel() {
      return visible && !!settings.get('autoAccel');
    },
    setNitro(pct) {
      nitroRing.style.height = `${Math.round(pct)}%`;
    }
  };
}
