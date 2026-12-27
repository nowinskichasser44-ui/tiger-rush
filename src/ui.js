// Menus & dialogs: title screen, language picker, sound toggle, How to Play,
// Settings, Pause, toast and the rotating "Did you know?" card.
import { t, getLang, setLang, LANGS, STR, onLangChange } from './i18n/index.js';
import { settings, isTouchDevice } from './settings.js';
import { clearBestRecords } from './hud.js';

const $ = (id) => document.getElementById(id);
const FACT_COUNT = 6;

export function createUI({ audio, onPlay, onSelectBack, onResume, onRestart, onQuitToSelect, onQuitToTitle, onQualityChange }) {
  const topbar = $('topbar');
  const titleScreen = $('screen-title');
  const langBtn = $('btn-lang');
  const langMenu = $('lang-menu');
  const langCurrent = $('lang-current');
  const soundBtn = $('btn-sound');
  const howto = $('modal-howto');
  const settingsModal = $('modal-settings');
  const pauseModal = $('modal-pause');
  const toastEl = $('toast');
  const modalStack = [];

  /* ---------- language picker ---------- */
  function buildLangMenu() {
    langMenu.innerHTML = '';
    for (const code of LANGS) {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = STR[code].langName;
      b.dataset.lang = code;
      b.className = code === getLang() ? 'on' : '';
      b.setAttribute('role', 'option');
      b.addEventListener('click', () => {
        setLang(code);
        closeLangMenu();
      });
      li.appendChild(b);
      langMenu.appendChild(li);
    }
    langCurrent.textContent = STR[getLang()].langName;
    const sel = $('set-lang');
    sel.innerHTML = '';
    for (const code of LANGS) {
      const o = document.createElement('option');
      o.value = code;
      o.textContent = STR[code].langName;
      o.selected = code === getLang();
      sel.appendChild(o);
    }
  }
  function closeLangMenu() {
    langMenu.classList.add('hidden');
    langBtn.setAttribute('aria-expanded', 'false');
  }
  langBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const open = langMenu.classList.toggle('hidden') === false;
    langBtn.setAttribute('aria-expanded', String(open));
  });
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.lang-picker')) closeLangMenu();
  });
  $('set-lang').addEventListener('change', (e) => setLang(e.target.value));

  /* ---------- sound toggle ---------- */
  function syncSound() {
    soundBtn.classList.toggle('muted', !!settings.get('muted'));
  }
  soundBtn.addEventListener('click', () => {
    audio.init();
    settings.set('muted', !settings.get('muted'));
  });

  /* ---------- title ---------- */
  $('btn-play').addEventListener('click', () => onPlay());
  $('btn-howto').addEventListener('click', () => openModal(howto));
  $('btn-settings').addEventListener('click', () => openModal(settingsModal));
  $('btn-select-back').addEventListener('click', () => onSelectBack());

  const brandImg = $('brand-logo');
  // Licensed brand slot: drop an official logo at public/brand/mizzou-logo.png to replace the text wordmark.
  brandImg.onload = () => {
    brandImg.classList.remove('hidden');
    $('brand-wordmark').classList.add('hidden');
  };
  brandImg.onerror = () => brandImg.classList.add('hidden');
  brandImg.src = import.meta.env.BASE_URL + 'brand/mizzou-logo.png';

  let factIdx = Math.floor(Math.random() * FACT_COUNT);
  let factTimer = null;
  const factCard = document.querySelector('.fact-card');
  function showFact() {
    $('fact-text').textContent = t(`facts.${(factIdx % FACT_COUNT) + 1}`);
  }
  function rotateFacts() {
    clearInterval(factTimer);
    factTimer = setInterval(() => {
      factCard.classList.add('fade');
      setTimeout(() => {
        factIdx++;
        showFact();
        factCard.classList.remove('fade');
      }, 400);
    }, 9000);
  }
  function randomFact() {
    return t(`facts.${1 + Math.floor(Math.random() * FACT_COUNT)}`);
  }

  /* ---------- modals (single visible top modal; underlying pause modal suspends cleanly) ---------- */
  const topModal = () => modalStack[modalStack.length - 1]?.el || null;
  function openModal(el) {
    if (modalStack.some((m) => m.el === el)) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (modalStack.length) {
      const under = modalStack[modalStack.length - 1].el;
      under.classList.add('hidden');
      under.setAttribute('aria-hidden', 'true');
    }
    modalStack.push({ el, prevFocus });
    el.classList.remove('hidden');
    el.removeAttribute('aria-hidden');
    if (el === howto) setPage(isTouchDevice && howPage === 0 ? 0 : howPage);
    if (el === settingsModal) syncSettings();
    el.querySelector('button:not([disabled]), input, select')?.focus({ preventScroll: true });
  }
  function closeTop({ restoreFocus = true } = {}) {
    const entry = modalStack.pop();
    if (!entry) return null;
    entry.el.classList.add('hidden');
    entry.el.setAttribute('aria-hidden', 'true');
    const under = modalStack[modalStack.length - 1];
    if (under) {
      under.el.classList.remove('hidden');
      under.el.removeAttribute('aria-hidden');
      if (restoreFocus) {
        const target = entry.prevFocus && under.el.contains(entry.prevFocus)
          ? entry.prevFocus
          : under.el.querySelector('button:not([disabled]), input, select');
        target?.focus({ preventScroll: true });
      }
    } else if (restoreFocus && entry.prevFocus && entry.prevFocus.isConnected && !entry.prevFocus.closest('.hidden')) {
      entry.prevFocus.focus({ preventScroll: true });
    }
    return entry.el;
  }
  for (const m of [howto, settingsModal]) {
    m.querySelector('[data-close]').addEventListener('click', (e) => {
      e.stopPropagation();
      if (topModal() === m) closeTop();
    });
    m.addEventListener('pointerdown', (e) => {
      if (e.target === m && topModal() === m) {
        e.preventDefault();
        closeTop();
      }
    });
  }

  /* How to play pages */
  let howPage = 0;
  const pages = [...howto.querySelectorAll('.howto-page')];
  const tabs = [...howto.querySelectorAll('.tabs button')];
  const dots = [...howto.querySelectorAll('#howto-dots i')];
  function setPage(i) {
    howPage = Math.max(0, Math.min(pages.length - 1, i));
    pages.forEach((p, k) => p.classList.toggle('on', k === howPage));
    tabs.forEach((b, k) => b.classList.toggle('on', k === howPage));
    dots.forEach((d, k) => d.classList.toggle('on', k === howPage));
    $('howto-prev').style.visibility = howPage === 0 ? 'hidden' : 'visible';
    const next = $('howto-next');
    next.dataset.i18n = howPage === pages.length - 1 ? 'ui.close' : 'ui.next';
    next.textContent = t(next.dataset.i18n);
    howto.querySelector('.howto-pages').scrollTop = 0;
  }
  tabs.forEach((b) => b.addEventListener('click', () => setPage(+b.dataset.page)));
  $('howto-prev').addEventListener('click', () => setPage(howPage - 1));
  $('howto-next').addEventListener('click', () => {
    if (howPage === pages.length - 1) closeTop();
    else setPage(howPage + 1);
  });

  /* Settings */
  function syncSettings() {
    const s = settings.all();
    settingsModal.querySelectorAll('input[data-set]').forEach((r) => (r.value = s[r.dataset.set]));
    settingsModal.querySelectorAll('[data-toggle]').forEach((b) => {
      const on = !!s[b.dataset.toggle];
      b.classList.toggle('on', on);
      b.setAttribute('aria-checked', String(on));
    });
    settingsModal.querySelectorAll('[data-seg]').forEach((seg) =>
      seg.querySelectorAll('button').forEach((b) => {
        const on = b.dataset.v === s[seg.dataset.seg];
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', String(on));
      })
    );
    $('reset-times-msg').textContent = '';
  }
  settingsModal.querySelectorAll('input[data-set]').forEach((r) =>
    r.addEventListener('input', () => {
      audio.init();
      settings.set(r.dataset.set, +r.value);
    })
  );
  settingsModal.querySelectorAll('[data-toggle]').forEach((b) =>
    b.addEventListener('click', () => {
      settings.set(b.dataset.toggle, !settings.get(b.dataset.toggle));
      syncSettings();
    })
  );
  settingsModal.querySelectorAll('[data-seg]').forEach((seg) =>
    seg.querySelectorAll('button').forEach((b) =>
      b.addEventListener('click', () => {
        settings.set(seg.dataset.seg, b.dataset.v);
        syncSettings();
        if (seg.dataset.seg === 'quality') onQualityChange?.();
      })
    )
  );
  let resetArmed = false;
  $('btn-reset-times').addEventListener('click', () => {
    if (!resetArmed) {
      resetArmed = true;
      $('reset-times-msg').textContent = t('settings.resetConfirm');
      setTimeout(() => {
        resetArmed = false;
        if ($('reset-times-msg').textContent === t('settings.resetConfirm')) $('reset-times-msg').textContent = '';
      }, 4000);
      return;
    }
    resetArmed = false;
    clearBestRecords();
    $('reset-times-msg').textContent = '';
    toast(t('settings.resetDone'));
  });

  /* Pause */
  $('btn-resume').addEventListener('click', () => onResume());
  $('btn-pause-restart').addEventListener('click', () => onRestart());
  $('btn-pause-howto').addEventListener('click', () => openModal(howto));
  $('btn-pause-settings').addEventListener('click', () => openModal(settingsModal));
  $('btn-pause-tracks').addEventListener('click', () => onQuitToSelect());
  $('btn-pause-menu').addEventListener('click', () => onQuitToTitle());

  /* toast */
  let toastTimer = null;
  function toast(msg, ms = 2200) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add('hidden'), ms);
  }

  /* UI click sounds (any button) */
  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b || b.closest('#touch-controls')) return;
    if (b.classList.contains('track-card') || b.id === 'btn-play') audio.sfx('select');
    else if (b.matches('[data-close], #btn-select-back')) audio.sfx('uiBack');
    else audio.sfx('ui');
  });

  settings.onChange((k) => {
    if (k === 'muted') syncSound();
  });
  onLangChange(() => {
    buildLangMenu();
    showFact();
    setPage(howPage);
  });

  buildLangMenu();
  syncSound();
  syncSettings();
  showFact();
  setPage(0);

  return {
    showTitle() {
      titleScreen.classList.remove('hidden');
      topbar.classList.remove('hidden');
      rotateFacts();
      setTimeout(() => $('btn-play').focus({ preventScroll: true }), 50);
    },
    hideTitle() {
      titleScreen.classList.add('hidden');
      clearInterval(factTimer);
    },
    get titleVisible() {
      return !titleScreen.classList.contains('hidden');
    },
    showTopbar(v) {
      topbar.classList.toggle('hidden', !v);
      if (!v) closeLangMenu();
    },
    showPause(trackName) {
      $('pause-track').textContent = trackName;
      openModal(pauseModal);
    },
    hidePause() {
      while (modalStack.length) closeTop({ restoreFocus: false });
    },
    /** Esc handling: close the top dialog. Returns true if something was closed. */
    closeTopModal() {
      if (!langMenu.classList.contains('hidden')) {
        closeLangMenu();
        return true;
      }
      const top = topModal();
      if (!top || top === pauseModal) return false;
      closeTop();
      return true;
    },
    get modalOpen() {
      return modalStack.length > 0;
    },
    get pauseOpen() {
      return modalStack.some((m) => m.el === pauseModal);
    },
    randomFact,
    toast
  };
}
