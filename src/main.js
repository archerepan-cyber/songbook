// Точка входа: связывает кнопки страницы (data-action) с функциями модулей.
//
// Как это работает: у кнопки в HTML написано data-action="имяДействия".
// Один общий обработчик ловит клик и вызывает ACTIONS.имяДействия(кнопка).
// Так в разметке нет onclick="…", а все обработчики лежат в одном месте.

import { state, reorderPlaylists, reorderSongs } from './state.js';
import { closeSheet } from './utils/dom.js';
import { openTab, goBack, go, refreshLists } from './router.js';

import { renderPlaylists, openPlaylist, deletePlaylist, copyPlaylist } from './pages/playlists.js';
import { renderRepertoire, copyRepertoire } from './pages/repertoire.js';
import { renderSongs } from './pages/songs.js';
import {
  openSong, toggleMetaEdit, openMetaEdit, closeMetaEdit, saveMetaEdit,
  saveChords, showChordsBar, initChordsBar,
} from './pages/detail.js';
import {
  initSearch, runSearch, clearSearch, searchFromHistory, deleteHistoryItem, clearHistory,
  previewFound, addFound, createPlaylistForFound,
} from './pages/search.js';
import { initSettings, setBgColor, resetBg, pickBgImage, changeOverlay, exportForApp } from './pages/settings.js';

import { openAddChoice, choice, openSongModal, openEditPlaylist, saveModal, closeModal, pickPlaylistImage } from './components/songModal.js';
import { openAssign, assignToPlaylist, editAssigned, deleteAssigned, deleteWithConfirm } from './components/assignSheet.js';
import { openBatchImport, cancelBatchImport, batchPrimary } from './components/batchImport.js';
import { initPinchZoom, resetZoom } from './components/zoom.js';
import { toggleTeleprompter, changeSpeed } from './components/teleprompter.js';
import { initHoldGestures, initSwipeNav, shouldSuppressClick } from './components/gestures.js';

// ── Клики ──
const ACTIONS = {
  // навигация
  openTab: (el) => openTab(el.dataset.tab),
  goBack,
  openPlaylist: (el) => openPlaylist(el.dataset.id),
  openSong: (el) => openSong(el.dataset.id),

  // списки
  deletePlaylist: (el) => deletePlaylist(el.dataset.id),
  copyPlaylist: (el) => copyPlaylist(el.dataset.id),
  deleteSong: (el) => deleteWithConfirm(el.dataset.id),
  copyRepertoire,

  // добавление
  openAddChoice,
  choiceNewPlaylist: () => choice('pl'),
  choiceNewSong: () => choice('song'),
  addSongHere: () => openSongModal({ playlistId: state.openPlaylistId }),
  saveModal,
  closeModal,
  closeSheet: (el) => closeSheet(el.closest('.modal-bg').id),

  // меню песни (долгое нажатие)
  assignToPlaylist: (el) => assignToPlaylist(el.dataset.id),
  editAssignedSong: editAssigned,
  deleteAssignedSong: deleteAssigned,

  // экран песни
  openMetaEdit: toggleMetaEdit,
  closeMetaEdit,
  saveMetaEdit,
  saveChords,
  showChordsBar,
  resetZoom,
  toggleTeleprompter,
  changeSpeed: (el) => changeSpeed(Number(el.dataset.delta)),

  // поиск
  runSearch,
  clearSearch,
  searchFromHistory: (el) => searchFromHistory(el.dataset.q),
  deleteHistoryItem: (el) => deleteHistoryItem(el.dataset.q),
  clearHistory,
  previewFound,
  addFound: (el) => addFound(el.dataset.id),
  createPlaylistForFound,
  openBatchImport,
  cancelBatchImport,
  batchPrimary,

  // настройки
  setBgColor: (el) => setBgColor(el.dataset.color),
  resetBg,
  exportForApp,
};

// Ввод текста и выбор файлов/цвета
const INPUTS = {
  renderPlaylists,
  renderRepertoire,
  renderSongs,
  changeOverlay: (el) => changeOverlay(el.value),
};
const CHANGES = {
  pickBgColor: (el) => setBgColor(el.value),
  pickBgImage: (el) => pickBgImage(el),
  pickPlaylistImage: (el) => pickPlaylistImage(el),
};

document.addEventListener('click', (e) => {
  if (shouldSuppressClick()) { e.preventDefault(); e.stopPropagation(); return; }
  const el = e.target.closest('[data-action]');
  if (!el) return;
  // Затемнённый фон модалки закрывает её, только если нажали именно на фон
  if (el.hasAttribute('data-backdrop') && e.target !== el) return;
  const fn = ACTIONS[el.dataset.action];
  if (fn) fn(el, e);
  else console.warn('Нет действия:', el.dataset.action);
}, true);

document.addEventListener('input', (e) => {
  const fn = INPUTS[e.target.dataset?.input];
  if (fn) fn(e.target);
});
document.addEventListener('change', (e) => {
  const fn = CHANGES[e.target.dataset?.change];
  if (fn) fn(e.target);
});

// ── Жесты ──
initHoldGestures({
  onLongPress: (item) => {
    if (item.dataset.lp === 'song') openAssign(item.dataset.id);
    else if (item.dataset.lp === 'playlist') openEditPlaylist(item.dataset.id);
  },
  onReorder: (list, ids) => {
    if (list.dataset.dl === 'pl') reorderPlaylists(ids);
    else reorderSongs(ids, list.dataset.dl === 'songs' ? list.dataset.dlf : null);
    refreshLists();
  },
});
initSwipeNav();
initPinchZoom();
initChordsBar();
initSearch();
initSettings();

// ── Старт ──
go('pl');
renderRepertoire();
renderSongs();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// Для отладки из консоли: window.songbook.state
window.songbook = { state };
