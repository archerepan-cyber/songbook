// Масштаб текста песни двумя пальцами (и Ctrl+колесо на компьютере)

import { KEYS } from '../state.js';
import { $ } from '../utils/dom.js';
import { load, save } from '../utils/storage.js';
import { onZoomApplied, syncLyricsOffset } from '../pages/detail.js';

const MIN = 1, MAX = 3;
let scale = 1;
let pinching = false;
let badgeTimer = null;

export const getZoom = () => scale;
export const isPinching = () => pinching;

export function applyZoom(s, animate = false) {
  scale = Math.max(MIN, Math.min(MAX, s));

  const wrap = $('lyricsScaleWrap');
  wrap.classList.toggle('snapping', !!animate);
  wrap.style.transform = `scale(${scale})`;
  wrap.style.width = `${100 / scale}%`;
  wrap.style.paddingBottom = `${10 * scale}px`;

  // Чем крупнее — тем жирнее, чтобы со сцены читалось
  const t = (scale - 1) / (MAX - 1);
  const lw = Math.round(400 + t * 400);
  const cw = Math.round(700 + t * 200);
  document.querySelectorAll('#lb .ll').forEach((el) => { el.style.fontWeight = lw; });
  document.querySelectorAll('#lb .cl').forEach((el) => { el.style.fontWeight = cw; });

  // Панель аккордов растёт вместе с текстом
  const chords = $('chordsBarWrap');
  chords.style.transform = `scale(${scale})`;
  chords.style.width = `${100 / scale}%`;

  if (Math.abs(scale - 1) > 0.05) $('zoomResetBtn').textContent = `Zoom ×${scale.toFixed(1)}`;

  onZoomApplied(scale);
  syncLyricsOffset();
}

function showBadge() {
  if (Math.abs(scale - 1) < 0.05) return;
  clearTimeout(badgeTimer);
  $('zoomResetBtn').classList.add('visible');
}
function hideBadgeSoon() {
  clearTimeout(badgeTimer);
  badgeTimer = setTimeout(() => $('zoomResetBtn').classList.remove('visible'), 150);
}

export function resetZoom() {
  applyZoom(1, true);
  $('lscroll').scrollTop = 0;
  clearTimeout(badgeTimer);
  $('zoomResetBtn').classList.remove('visible');
  save(KEYS.zoom, 1);
}

const dist = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

export function initPinchZoom() {
  const saved = parseFloat(load(KEYS.zoom, 1));
  if (saved > 1.05) scale = Math.min(MAX, saved);

  const el = $('scr-detail');
  const scroller = $('lscroll');
  let d0 = 0, s0 = 1, anchorY = 0;

  el.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2) return;
    pinching = true;
    clearTimeout(badgeTimer);
    d0 = dist(e.touches[0], e.touches[1]);
    s0 = scale;
    // Точка текста под пальцами должна остаться под пальцами
    const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - scroller.getBoundingClientRect().top;
    anchorY = (scroller.scrollTop + midY) / scale;
    e.preventDefault();
  }, { passive: false });

  el.addEventListener('touchmove', (e) => {
    if (!pinching || e.touches.length !== 2) return;
    e.preventDefault();
    const next = Math.max(MIN, Math.min(MAX, s0 * (dist(e.touches[0], e.touches[1]) / d0)));
    applyZoom(next, false);
    showBadge();
    const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - scroller.getBoundingClientRect().top;
    scroller.scrollTop = anchorY * next - midY;
  }, { passive: false });

  el.addEventListener('touchend', (e) => {
    if (!pinching || e.touches.length >= 2) return;
    pinching = false;
    if (scale < 1.08) {
      applyZoom(1, true);
      clearTimeout(badgeTimer);
      $('zoomResetBtn').classList.remove('visible');
      save(KEYS.zoom, 1);
    } else {
      hideBadgeSoon();
      save(KEYS.zoom, scale);
    }
  });

  el.addEventListener('touchcancel', () => { pinching = false; hideBadgeSoon(); });

  el.addEventListener('wheel', (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    applyZoom(scale * (e.deltaY > 0 ? 0.9 : 1.1));
    showBadge();
    hideBadgeSoon();
  }, { passive: false });
}
