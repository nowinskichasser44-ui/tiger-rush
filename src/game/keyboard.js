const KEYS = {
  KeyW: 'forward', ArrowUp: 'forward',
  KeyS: 'backward', ArrowDown: 'backward',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
  Space: 'drift',
  ShiftLeft: 'nitro', ShiftRight: 'nitro'
};

/** Keyboard → the shared input object, plus menu keys. The app decides what each key may do. */
export function bindKeyboard(input, { isRacing, isDriving, isIntro, onIntroSkip, onEscape, onPause, onEnter, onReset }) {
  function handle(e, down) {
    const drive = KEYS[e.code];
    if (drive && isRacing() && (e.code === 'Space' || e.code.startsWith('Arrow'))) e.preventDefault();
    if (down && !e.repeat && isIntro?.()) {
      if (e.code === 'Space' || e.code === 'Enter' || e.code === 'Escape') {
        e.preventDefault();
        onIntroSkip?.();
        return;
      }
    }
    if (down && !e.repeat) {
      if (e.code === 'Escape') return onEscape();
      if (e.code === 'KeyP' && isRacing()) return onPause();
      if (e.code === 'Enter' && onEnter(e)) return;
    }
    if (!isDriving()) return;
    if (drive) input[drive] = down;
    else if (e.code === 'KeyR' && down && !e.repeat) onReset(e.shiftKey);
  }
  window.addEventListener('keydown', (e) => handle(e, true));
  window.addEventListener('keyup', (e) => handle(e, false));
}
