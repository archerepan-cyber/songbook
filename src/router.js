// Переключение экранов и кнопка «назад»

import { state } from './state.js';
import { $ } from './utils/dom.js';
import { setViewport } from './utils/viewport.js';
import { renderPlaylists } from './pages/playlists.js';
import { renderRepertoire } from './pages/repertoire.js';
import { renderSongs } from './pages/songs.js';
import { renderSearchHome } from './pages/search.js';
import { leaveDetail } from './pages/detail.js';

/** Вкладки в том порядке, в каком по ним листают свайпом. */
export const TABS = ['pl', 'rep', 'inet', 'settings'];

// Какая вкладка подсвечена на каждом экране
const TAB_OF = { pl: 'pl', songs: 'pl', rep: 'rep', inet: 'inet', settings: 'settings' };

const RENDER = {
  pl: renderPlaylists,
  rep: renderRepertoire,
  songs: renderSongs,
  inet: renderSearchHome,
};

/** Показывает экран (без логики «откуда пришли»). */
export function go(id) {
  state.screen = id;
  document.querySelectorAll('.screen').forEach((s) => s.classList.toggle('active', s.id === `scr-${id}`));
  $('tabbar').classList.toggle('in-detail', id === 'detail');
  document.querySelectorAll('.nav-tab').forEach((t) => t.classList.toggle('active', t.dataset.tab === TAB_OF[id]));
  setViewport({ zoomable: id === 'detail' });
  RENDER[id]?.();
}

/** Нажатие на вкладку внизу. */
export function openTab(id) {
  if (state.screen === 'detail') leaveDetail();
  state.openPlaylistId = null;
  go(id);
}

export function goBack() {
  if (state.screen === 'detail') {
    const wasPreview = leaveDetail();
    go(wasPreview ? 'inet' : state.detailReturn || 'rep');
  } else if (state.screen === 'songs') {
    state.openPlaylistId = null;
    go('pl');
  }
}

export const canGoBack = () => state.screen === 'detail' || state.screen === 'songs';

/** Перерисовать все списки после изменения данных. */
export function refreshLists() {
  renderPlaylists();
  renderRepertoire();
  renderSongs();
}
