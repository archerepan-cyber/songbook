// Навигация: какой экран открыт и куда вести кнопку «назад».
// Устроено как на сайте: 4 вкладки + экран плейлиста + экран песни.

import { useSyncExternalStore } from 'react';
import type { FoundSong } from '../types';
import { getPlaylist } from '../store/store';

export type Tab = 'pl' | 'rep' | 'inet' | 'settings';
export type Screen = Tab | 'songs' | 'detail';
export const TABS: Tab[] = ['pl', 'rep', 'inet', 'settings'];

type NavState = {
  screen: Screen;
  playlistId: string | null;   // открытый плейлист (экран 'songs')
  songId: string | null;       // открытая песня (экран 'detail')
  preview: FoundSong | null;   // предпросмотр найденной песни
  detailReturn: Screen;        // куда вернуться из песни
};

let nav: NavState = { screen: 'pl', playlistId: null, songId: null, preview: null, detailReturn: 'rep' };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
function set(patch: Partial<NavState>) { nav = { ...nav, ...patch }; listeners.forEach((l) => l()); }

export const useNav = () => useSyncExternalStore(subscribe, () => nav);
export const getNav = () => nav;
/** Открыт ли сейчас экран s (null — «неважно», всегда да). Перерисовка только при смене ответа. */
export const useIsScreen = (s: Screen | null) => useSyncExternalStore(subscribe, () => s == null || nav.screen === s);

/** Какая вкладка подсвечена внизу. */
export const tabOf = (s: Screen): Tab => (s === 'songs' || s === 'detail' ? 'pl' : s);

// Нажали значок вкладки, на которой уже стоишь, — её список едет в начало
const topSubs = new Set<(tab: Tab) => void>();
export function onScrollTop(fn: (tab: Tab) => void) { topSubs.add(fn); return () => { topSubs.delete(fn); }; }

export function openTab(tab: Tab) {
  if (nav.screen === tab) { topSubs.forEach((f) => f(tab)); return; }
  set({ screen: tab, playlistId: null, songId: null, preview: null });
}

export function openPlaylist(id: string) {
  set({ screen: 'songs', playlistId: id });
}

export function openSong(id: string) {
  set({ screen: 'detail', songId: id, preview: null, detailReturn: nav.screen === 'detail' ? nav.detailReturn : nav.screen });
}

export function openPreview(found: FoundSong) {
  set({ screen: 'detail', songId: null, preview: found, detailReturn: 'inet' });
}

export const canGoBack = () => nav.screen === 'detail' || nav.screen === 'songs';

export function goBack() {
  if (nav.screen === 'detail') {
    let to = nav.preview ? 'inet' : nav.detailReturn;
    if (to === 'songs' && !getPlaylist(nav.playlistId)) to = 'pl'; // плейлист пропал (последнее сердечко снято)
    set({ screen: to, songId: null, preview: null, playlistId: to === 'songs' ? nav.playlistId : null });
  } else if (nav.screen === 'songs') {
    set({ screen: 'pl', playlistId: null });
  }
}

/** Свайп влево/вправо между вкладками (как на сайте). */
export function swipe(direction: 'left' | 'right') {
  const idx = TABS.indexOf(nav.screen as Tab);
  if (direction === 'right') {
    if (canGoBack()) goBack();
    else if (idx > 0) openTab(TABS[idx - 1]);
  } else if (!canGoBack() && idx >= 0 && idx < TABS.length - 1) {
    openTab(TABS[idx + 1]);
  }
}

/** Какой экран откроется свайпом в эту сторону (null — некуда). Палец вправо = экран слева. */
export function swipeTarget(direction: 'left' | 'right', n: NavState = nav): Screen | null {
  if (direction === 'right') {
    if (n.screen === 'detail') return n.preview ? 'inet' : n.detailReturn;
    if (n.screen === 'songs') return 'pl';
    const idx = TABS.indexOf(n.screen as Tab);
    return idx > 0 ? TABS[idx - 1] : null;
  }
  if (n.screen === 'detail' || n.screen === 'songs') return null;
  const idx = TABS.indexOf(n.screen as Tab);
  return idx >= 0 && idx < TABS.length - 1 ? TABS[idx + 1] : null;
}
