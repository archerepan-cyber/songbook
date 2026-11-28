// Жесты: удержание (перетаскивание + меню) и свайп между вкладками

import { state } from '../state.js';
import { anySheetOpen } from '../utils/dom.js';
import { TABS, canGoBack, goBack, openTab } from '../router.js';
import { isPinching } from './zoom.js';

const HOLD_MS = 500;
let dragging = false;
let suppressClickUntil = 0;

export const isDragging = () => dragging;
/** После удержания браузер присылает «клик» — его надо проглотить, иначе откроется песня. */
export const shouldSuppressClick = () => Date.now() < suppressClickUntil;

function findScrollParent(el) {
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight + 4) return p;
  }
  return null;
}

/**
 * Удержание элемента [data-di] на 0.5 с:
 *  • повёл пальцем — перетаскивание внутри списка [data-dl], потом onReorder(list, ids);
 *  • отпустил не двигая — onLongPress(item) (меню песни / правка плейлиста).
 */
export function initHoldGestures({ onLongPress, onReorder }) {
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length > 1) return;
    const item = e.target.closest('[data-di]');
    if (!item || e.target.closest('button')) return;
    const list = item.closest('[data-dl]');   // нет списка → только меню, без перетаскивания

    const t0 = e.touches[0];
    const startX = t0.clientX, startY = t0.clientY;
    let lifted = false, moved = false, dragMoved = false;
    let ghost = null, ghostOffY = 0, scrollEl = null, raf = 0, touchY = startY;

    item.classList.add('pressing');

    const timer = setTimeout(() => {
      if (moved) return;
      lifted = true;
      dragging = true;
      item.classList.remove('pressing');
      navigator.vibrate?.(40);
      if (!list) return;
      scrollEl = findScrollParent(item);
      if (scrollEl) scrollEl.style.touchAction = 'none';
      const r = item.getBoundingClientRect();
      ghost = item.cloneNode(true);
      ghost.classList.add('drag-ghost');
      Object.assign(ghost.style, { left: r.left + 'px', width: r.width + 'px', height: r.height + 'px', top: r.top + 'px' });
      ghostOffY = startY - r.top;
      document.body.appendChild(ghost);
      item.style.opacity = '0.2';
      raf = requestAnimationFrame(tick);
    }, HOLD_MS);

    // Автопрокрутка у краёв списка + перестановка под пальцем
    function tick() {
      if (!dragging) return;
      if (scrollEl) {
        const r = scrollEl.getBoundingClientRect();
        const ZONE = 90, MAX = 20;
        const top = touchY - r.top, bot = r.bottom - touchY;
        if (top > 0 && top < ZONE) scrollEl.scrollTop -= MAX * (1 - top / ZONE);
        else if (bot > 0 && bot < ZONE) scrollEl.scrollTop += MAX * (1 - bot / ZONE);
      }
      if (dragMoved) reorder();
      raf = requestAnimationFrame(tick);
    }

    function reorder() {
      const parent = item.parentElement;
      const siblings = [...parent.children].filter((el) => el !== item && el.dataset.di);
      for (const sib of siblings) {
        const r = sib.getBoundingClientRect();
        if (touchY < r.top + r.height / 2) { parent.insertBefore(item, sib); return; }
      }
      parent.appendChild(item);
    }

    function onMove(ev) {
      const t = ev.touches[0];
      if (!lifted) {
        if (Math.abs(t.clientY - startY) > 8 || Math.abs(t.clientX - startX) > 8) {
          moved = true;
          clearTimeout(timer);
          item.classList.remove('pressing');
        }
        return;
      }
      ev.preventDefault();
      touchY = t.clientY;
      if (Math.abs(touchY - startY) > 10) dragMoved = true;
      if (ghost) ghost.style.top = (touchY - ghostOffY) + 'px';
    }

    function onEnd() {
      clearTimeout(timer);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      item.classList.remove('pressing');
      if (lifted) {
        suppressClickUntil = Date.now() + 400;
        if (ghost && dragMoved) onReorder(list, [...item.parentElement.querySelectorAll('[data-di]')].map((el) => el.dataset.di));
        else onLongPress(item);
      }
      dragging = false;
      cancelAnimationFrame(raf);
      ghost?.remove();
      item.style.opacity = '';
      if (scrollEl) scrollEl.style.touchAction = '';
    }

    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
  }, { passive: true });

  // На компьютере то же меню — по правой кнопке мыши
  document.addEventListener('contextmenu', (e) => {
    const item = e.target.closest('[data-di]');
    if (!item) return;
    e.preventDefault();
    onLongPress(item);
  });
}

/** Свайп вправо — назад или на вкладку левее; влево — на вкладку правее. */
export function initSwipeNav() {
  let sx = 0, sy = 0, armed = false;

  document.addEventListener('touchstart', (e) => {
    armed = e.touches.length === 1 && !isPinching() && !e.target.closest('input, textarea, select');
    if (!armed) return;
    sx = e.touches[0].clientX;
    sy = e.touches[0].clientY;
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (e.touches.length > 1 || isPinching()) armed = false;
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (!armed || dragging || anySheetOpen() || document.querySelector('.meta-edit-panel.open')) return;
    armed = false;
    const dx = e.changedTouches[0].clientX - sx;
    const dy = e.changedTouches[0].clientY - sy;
    if (Math.abs(dx) < 50 || Math.abs(dy) > Math.abs(dx)) return;

    const idx = TABS.indexOf(state.screen);
    let action = null;
    if (dx > 0) action = canGoBack() ? goBack : idx > 0 ? () => openTab(TABS[idx - 1]) : null;
    else if (!canGoBack() && idx >= 0 && idx < TABS.length - 1) action = () => openTab(TABS[idx + 1]);
    if (!action) return;

    const cur = document.querySelector('.screen.active');
    cur.style.transition = 'opacity .2s ease';
    cur.style.opacity = '0';
    setTimeout(() => { cur.style.opacity = ''; cur.style.transition = ''; action(); }, 200);
  }, { passive: true });
}
