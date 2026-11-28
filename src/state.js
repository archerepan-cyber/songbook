// Все данные приложения и операции над ними.
// Экраны НЕ меняют state.songs / state.playlists напрямую — только через функции отсюда,
// чтобы сохранение в localStorage не забывалось.

import { load, save } from './utils/storage.js';
import { DEFAULT_PLAYLISTS, DEFAULT_SONGS } from './data/defaults.js';

// Ключи оставлены прежними — у пользователей ничего не потеряется
export const KEYS = {
  songs: 'sb_s_v6',
  playlists: 'sb_p_v6',
  favs: 'sb_f_v6',
  bg: 'sb_bg',
  zoom: 'sb_zoom',
  history: 'sb_inet_history',
};

export const FAV_ID = 'pfav';
const FAV_NAME = 'Избранное';
const LEGACY_FAV_COPY = '__fav__';
export const PREVIEW_ID = '__preview__';

export const state = {
  playlists: load(KEYS.playlists, structuredClone(DEFAULT_PLAYLISTS)),
  songs: load(KEYS.songs, structuredClone(DEFAULT_SONGS)),
  favs: load(KEYS.favs, []),        // id песен в избранном, по порядку

  // Навигация
  screen: 'pl',
  detailReturn: 'rep',              // куда вернуться из песни
  openPlaylistId: null,             // какой плейлист открыт на экране «Песни»
  currentSong: null,                // песня на детальном экране
};

export const saveSongs = () => save(KEYS.songs, state.songs);
export const savePlaylists = () => save(KEYS.playlists, state.playlists);
export const saveFavs = () => save(KEYS.favs, state.favs);

export const newId = (prefix) => prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// ── Миграция со старой версии ──
// Раньше «Избранное» хранило КОПИИ песен (id "__fav__s1"): правка оригинала
// не попадала в копию. Теперь «Избранное» — просто список id.
function migrate() {
  let changed = false;
  const favPl = state.playlists.find((p) => p.id === FAV_ID);
  const favName = favPl ? favPl.name : FAV_NAME;

  const before = state.songs.length;
  state.songs = state.songs.filter((s) => !String(s.id).startsWith(LEGACY_FAV_COPY) && s.id !== PREVIEW_ID);
  if (state.songs.length !== before) changed = true;

  state.songs.forEach((s) => {
    if (favPl && s.playlist === favName) {
      s.playlist = '';
      if (!state.favs.includes(s.id)) state.favs.push(s.id);
      changed = true;
    }
  });

  const validFavs = state.favs.filter((id) => state.songs.some((s) => s.id === id));
  if (validFavs.length !== state.favs.length) { state.favs = validFavs; changed = true; }

  if (state.favs.length && !favPl) { ensureFavPlaylist(); changed = true; }

  if (changed) { saveSongs(); savePlaylists(); saveFavs(); }
}

// ── Чтение ──
export const getSong = (id) => state.songs.find((s) => s.id === id);
export const getPlaylist = (id) => state.playlists.find((p) => p.id === id);
export const isFavPlaylist = (pl) => !!pl && pl.id === FAV_ID;
export const isFav = (songId) => state.favs.includes(songId);
export const looseSongs = () => state.songs.filter((s) => !s.playlist);

export function playlistSongs(pl) {
  if (!pl) return [];
  if (isFavPlaylist(pl)) return state.favs.map(getSong).filter(Boolean);
  return state.songs.filter((s) => (s.playlist || '') === pl.name);
}

/** Плейлист, к которому относится песня (для обложки по умолчанию). */
export const songPlaylist = (song) => state.playlists.find((p) => !isFavPlaylist(p) && p.name === song.playlist);

// ── Песни ──
export function addSong(data, playlistId = '') {
  const song = {
    id: newId('s'), title: '', artist: '', key: '', instr: 'Guitar', lyrics: '', cover: '', playlist: '',
    ...data,
  };
  state.songs.unshift(song);
  moveSongToPlaylist(song, playlistId, { silent: true });
  saveSongs();
  return song;
}

export function updateSong(id, patch) {
  const song = getSong(id);
  if (!song) return null;
  Object.assign(song, patch);
  saveSongs();
  return song;
}

export function deleteSong(id) {
  state.songs = state.songs.filter((s) => s.id !== id);
  state.favs = state.favs.filter((f) => f !== id);
  saveSongs();
  saveFavs();
}

/** Переносит песню в плейлист. Для «Избранного» — добавляет в избранное, не трогая основной плейлист. */
export function moveSongToPlaylist(song, playlistId, { silent = false } = {}) {
  const pl = getPlaylist(playlistId);
  if (isFavPlaylist(pl)) {
    if (!isFav(song.id)) { state.favs.unshift(song.id); saveFavs(); }
  } else {
    song.playlist = pl ? pl.name : '';
  }
  if (!silent) saveSongs();
}

/** Возвращает true, если песня теперь в избранном. */
export function toggleFav(songId) {
  if (isFav(songId)) {
    state.favs = state.favs.filter((f) => f !== songId);
  } else {
    ensureFavPlaylist();
    state.favs.unshift(songId);
  }
  saveFavs();
  return isFav(songId);
}

function ensureFavPlaylist() {
  if (getPlaylist(FAV_ID)) return;
  state.playlists.unshift({ id: FAV_ID, name: FAV_NAME, desc: 'Любимые песни', emoji: '❤️', color: '#e8375a', img: '' });
  savePlaylists();
}

// ── Плейлисты ──
export function addPlaylist({ name, desc = '', img = '' }) {
  const pl = { id: newId('p'), name, desc, emoji: '🎵', color: '#636366', img };
  state.playlists.push(pl);
  savePlaylists();
  return pl;
}

export function updatePlaylist(id, { name, desc, img }) {
  const pl = getPlaylist(id);
  if (!pl) return null;
  if (name && name !== pl.name && !isFavPlaylist(pl)) {
    state.songs.forEach((s) => { if (s.playlist === pl.name) s.playlist = name; });
    saveSongs();
  }
  if (name) pl.name = name;
  if (desc !== undefined) pl.desc = desc;
  if (img) pl.img = img;
  savePlaylists();
  return pl;
}

/** Песни удалённого плейлиста попадают в «Песни без плейлиста». */
export function deletePlaylist(id) {
  const pl = getPlaylist(id);
  if (!pl) return;
  if (isFavPlaylist(pl)) {
    state.favs = [];
    saveFavs();
  } else {
    state.songs.forEach((s) => { if (s.playlist === pl.name) s.playlist = ''; });
    saveSongs();
  }
  state.playlists = state.playlists.filter((p) => p.id !== id);
  savePlaylists();
}

// ── Порядок (перетаскивание) ──
export function reorderPlaylists(ids) {
  const sorted = ids.map(getPlaylist).filter(Boolean);
  const rest = state.playlists.filter((p) => !ids.includes(p.id));
  state.playlists = [...sorted, ...rest];
  savePlaylists();
}

/**
 * Меняет порядок части песен (например, одного плейлиста), а остальные песни
 * остаются на своих местах в общем репертуаре.
 */
export function reorderSongs(ids, playlistId) {
  const pl = getPlaylist(playlistId);
  if (isFavPlaylist(pl)) {
    state.favs = ids.filter(isFavId);
    saveFavs();
    return;
  }
  const set = new Set(ids);
  const slots = [];
  state.songs.forEach((s, i) => { if (set.has(s.id)) slots.push(i); });
  const ordered = ids.map(getSong).filter(Boolean);
  slots.forEach((slot, k) => { state.songs[slot] = ordered[k]; });
  saveSongs();
}
const isFavId = (id) => state.favs.includes(id);

migrate();
