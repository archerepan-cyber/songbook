// Все данные приложения и операции над ними.
// Экраны не меняют данные напрямую — только через функции отсюда,
// а сохранение в память телефона происходит само.

import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';

import type { AppState, Playlist, Prefs, Song } from '../types';
import { DEFAULT_STATE, FAV_ID, FAV_NAME } from '../data/defaults';
import { newId } from '../utils/misc';
import { copiesKey, gifCopies } from '../utils/gifThumb';

const STORAGE_KEY = 'songbook_state_v1';

let state: AppState = DEFAULT_STATE;
let loaded = false;
const listeners = new Set<() => void>();

function emit() { listeners.forEach((l) => l()); }
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

/** Весь стейт. Компонент перерисуется при любом изменении данных. */
export function useAppState(): AppState {
  return useSyncExternalStore(subscribe, () => state);
}
// «Размер» меняется отдельно от остального: перерисовываются только списки, а не всё приложение
const sizeSubs = new Set<() => void>();
const subscribeSize = (l: () => void) => { sizeSubs.add(l); return () => { sizeSubs.delete(l); }; };
const sizeOf = () => (state.prefs.size ?? (state.prefs.big ? 1 : 0)) as 0 | 1 | 2;
export const useSize = () => useSyncExternalStore(subscribeSize, sizeOf);
export function setSize(size: 0 | 1 | 2) {
  set({ prefs: { ...state.prefs, size, big: undefined } }, true);
  sizeSubs.forEach((l) => l());
  updateSizeBusy();
}
/** Только настройки: компонент не перерисовывается, когда меняются песни и плейлисты. */
export const usePrefs = () => useSyncExternalStore(subscribe, () => state.prefs);
// ── Какие списки ещё не перестроились под новый «Размер» (для кружка загрузки в «Настройках») ──
const sizeShown = new Map<string, number>();
const busySubs = new Set<() => void>();
let sizeBusy = false;
function updateSizeBusy() {
  const want = sizeOf();
  const b = [...sizeShown.values()].some((s) => s !== want);
  if (b !== sizeBusy) { sizeBusy = b; busySubs.forEach((l) => l()); }
}
/** Список сообщает, какой размер он сейчас показывает (null — список закрылся). */
export function reportShownSize(id: string, size: number | null) {
  if (size == null) sizeShown.delete(id); else sizeShown.set(id, size);
  updateSizeBusy();
}
/** true — хоть один открытый список ещё в старом размере. */
export const useSizeBusy = () => useSyncExternalStore((l) => { busySubs.add(l); return () => { busySubs.delete(l); }; }, () => sizeBusy);
export const useLoaded = () => useSyncExternalStore(subscribe, () => loaded);
export const getState = () => state;

// ── Сохранение (с задержкой, чтобы не писать на каждую букву) ──
let saveTimer: ReturnType<typeof setTimeout> | null = null;

// ── Только для проверки (режим разработки): временная библиотека из выдуманных песен ──
// Настоящие данные откладываются в сторону, тестовые НЕ сохраняются; «вернуть» — всё как было.
// Перезапуск приложения тоже возвращает настоящие данные. Убрать перед App Store вместе с кнопкой в «Настройках».
let devReal: AppState | null = null;
const devListeners = new Set<() => void>();
export const useDevLibrary = () => useSyncExternalStore(
  (f) => { devListeners.add(f); return () => { devListeners.delete(f); }; },
  () => (devReal ? state.songs.length : 0),
);
export function devFakeLibrary(n: number) {
  if (!devReal) devReal = state;
  const real = devReal;
  const pls = real.playlists.filter((p) => p.id !== FAV_ID);
  const words = ['Ночь', 'Город', 'Дождь', 'Река', 'Огни', 'Ветер', 'Небо', 'Звезда', 'Дорога', 'Песня', 'Море', 'Зима'];
  const songs: Song[] = Array.from({ length: n }, (_, i) => ({
    id: 'test' + i,
    title: `${i + 1}. ${words[i % words.length]} ${words[(i * 7) % words.length].toLowerCase()}` + (i % 9 === 0 ? ' — очень длинное название, чтобы бежала строка' : ''),
    artist: i % 4 === 0 ? '' : `Исполнитель ${(i % 37) + 1}`,
    key: 'Am - C - Dm - G', instr: 'Guitar', lyrics: 'Тестовая песня', cover: '',
    playlistId: pls.length && i % 5 !== 0 ? pls[i % pls.length].id : '',
  }));
  const favs = songs.filter((_, i) => i % 50 === 0).map((x) => x.id);
  state = favRule({ ...real, songs, favs, favColors: {} });
  emit(); devListeners.forEach((f) => f());
}
export function devRealLibrary() {
  if (!devReal) return;
  state = devReal; devReal = null;
  emit(); devListeners.forEach((f) => f());
}
/** «Избранное» есть ровно тогда, когда есть хоть одно сердечко. */
function favRule(st: AppState): AppState {
  const hasPl = st.playlists.some((p) => p.id === FAV_ID);
  if (!st.favs.length && hasPl) st = { ...st, playlists: st.playlists.filter((p) => p.id !== FAV_ID) };
  else if (st.favs.length && !hasPl) st = { ...st, favs: [] };
  // Цвет сердечка живёт, только пока песня в избранном
  const colors = st.favColors || {};
  const keys = Object.keys(colors);
  if (!st.favColors || keys.some((k) => !st.favs.includes(k))) {
    st = { ...st, favColors: Object.fromEntries(keys.filter((k) => st.favs.includes(k)).map((k) => [k, colors[k]])) };
  }
  return st;
}

function set(next: Partial<AppState>, quiet = false) {
  state = favRule({ ...state, ...next });
  if (!quiet) emit();
  if (devReal) return; // тестовая библиотека — ничего не сохраняем
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state)).catch(() => {});
  }, 300);
}

/**
 * Обложки-GIF: маленькие копии всего GIF для песен (анимация и неподвижный кадр); рамку
 * песни показывают «через окошко», поэтому смена рамки копий не трогает.
 * В фоне, по одной обложке; зовётся после запуска и после сохранения плейлиста.
 * Копии от другого GIF (или старые, обрезанные) — переделываются.
 */
const centerSquare = (w: number, h: number) =>
  (w > h ? { x: (1 - h / w) / 2, y: 0, w: h / w, h: 1 } : { x: 0, y: (1 - w / h) / 2, w: 1, h: w / h });
let copiesRun: Promise<void> | null = null;
let copiesAgain = false;
export function refreshGifCopies() {
  if (copiesRun) { copiesAgain = true; return; }
  copiesRun = makeGifStills().catch(() => {}).finally(() => {
    copiesRun = null;
    if (copiesAgain) { copiesAgain = false; refreshGifCopies(); }
  });
}
async function makeGifStills() {
  for (const pl0 of state.playlists) {
    const pl = state.playlists.find((p) => p.id === pl0.id);
    if (!pl) continue;
    if (!pl.img.startsWith('data:image/gif')) continue;
    const key = copiesKey(pl.img);
    if (pl.imgThumb && pl.imgStill && pl.imgCopiesKey === key) continue;
    const c = await gifCopies(pl.img);
    const now = state.playlists.find((p) => p.id === pl.id);
    if (!now || now.img !== pl.img) continue; // пока делали — обложку сменили
    // Рамки нет (GIF выбран до обрезки) — квадрат из середины, иначе копия растянулась бы в квадрат
    const crop = now.imgCrop || (c.w && c.h && c.w !== c.h ? centerSquare(c.w, c.h) : undefined);
    if (c.anim && c.still) set({ playlists: state.playlists.map((p) => (p.id === pl.id ? { ...p, imgThumb: c.anim, imgStill: c.still, imgCopiesKey: key, ...(crop ? { imgCrop: crop } : {}) } : p)) });
  }
}

export async function loadState() {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<AppState>;
      state = { ...DEFAULT_STATE, ...saved, prefs: { ...DEFAULT_STATE.prefs, ...(saved.prefs || {}) } };
      state = favRule(state);
    }
  } catch {}
  loaded = true;
  emit();
  setTimeout(refreshGifCopies, 1500);
}

// ── Чтение ──
export const getSong = (id: string) => state.songs.find((s) => s.id === id);
export const getPlaylist = (id: string | null | undefined) => (id ? state.playlists.find((p) => p.id === id) : undefined);
export const isFavPlaylist = (pl?: Playlist | null) => !!pl && pl.id === FAV_ID;

export function playlistSongs(s: AppState, pl: Playlist | undefined): Song[] {
  if (!pl) return [];
  if (pl.id === FAV_ID) {
    const byId = new Map(s.songs.map((x) => [x.id, x]));
    return s.favs.map((id) => byId.get(id)).filter(Boolean) as Song[];
  }
  return s.songs.filter((x) => x.playlistId === pl.id);
}
export const looseSongs = (s: AppState) => s.songs.filter((x) => !x.playlistId);
export const songPlaylist = (s: AppState, song: Song) => s.playlists.find((p) => p.id === song.playlistId);

// ── Песни ──
export function addSong(data: Partial<Song>, playlistId = ''): Song {
  const song: Song = {
    id: newId('s'), title: '', artist: '', key: '', instr: 'Guitar', lyrics: '', cover: '', playlistId: '',
    ...data,
  };
  set({ songs: [song, ...state.songs] });
  if (playlistId) moveSongToPlaylist(song.id, playlistId);
  return song;
}

export function updateSong(id: string, patch: Partial<Song>) {
  set({ songs: state.songs.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
}

export function deleteSong(id: string) {
  set({ songs: state.songs.filter((s) => s.id !== id), favs: state.favs.filter((f) => f !== id) });
}

/** Перенос в плейлист. «Избранное» — просто добавляет в избранное, основной плейлист не меняется. */
export function moveSongToPlaylist(songId: string, playlistId: string) {
  if (playlistId === FAV_ID) {
    if (!state.favs.includes(songId)) set({ favs: [songId, ...state.favs] });
    return;
  }
  updateSong(songId, { playlistId: getPlaylist(playlistId) ? playlistId : '' });
}

/** Возвращает true, если песня теперь в избранном. */
export function toggleFav(songId: string): boolean {
  if (state.favs.includes(songId)) {
    set({ favs: state.favs.filter((f) => f !== songId) });
    return false;
  }
  // Первое сердечко — плейлист «Избранное» создаётся вместе с ним
  const playlists = getPlaylist(FAV_ID) ? state.playlists
    : [{ id: FAV_ID, name: FAV_NAME, desc: 'Любимые песни', emoji: '❤️', color: '#e8375a', img: '' }, ...state.playlists];
  set({ playlists, favs: [songId, ...state.favs] });
  return true;
}

/** Сердечко выбранного цвета (белый — обычное). Песня попадает в избранное, если её там не было. */
export function setFavColor(songId: string, color: string) {
  if (!state.favs.includes(songId)) toggleFav(songId);
  const favColors = { ...state.favColors };
  if (!color || color.toUpperCase() === '#FFFFFF') delete favColors[songId];
  else favColors[songId] = color;
  set({ favColors });
}

// ── Плейлисты ──
export function addPlaylist(data: { name: string; desc?: string; img?: string; imgCrop?: Playlist['imgCrop']; imgStill?: string; imgThumb?: string; imgCopiesKey?: string }): Playlist {
  const pl: Playlist = { id: newId('p'), name: data.name, desc: data.desc || '', emoji: '🎵', color: '#636366', img: data.img || '', ...(data.imgCrop ? { imgCrop: data.imgCrop } : {}), ...(data.imgStill ? { imgStill: data.imgStill } : {}), ...(data.imgThumb ? { imgThumb: data.imgThumb, imgCopiesKey: data.imgCopiesKey } : {}) };
  set({ playlists: [...state.playlists, pl] });
  return pl;
}

export function updatePlaylist(id: string, patch: Partial<Playlist>) {
  set({ playlists: state.playlists.map((p) => (p.id === id ? { ...p, ...patch } : p)) });
}

/** Песни удалённого плейлиста попадают в «Песни без плейлиста». */
export function deletePlaylist(id: string) {
  if (id === FAV_ID) set({ favs: [] });
  else set({ songs: state.songs.map((s) => (s.playlistId === id ? { ...s, playlistId: '' } : s)) });
  set({ playlists: state.playlists.filter((p) => p.id !== id) });
}

// ── Порядок ──
export function reorderPlaylists(ids: string[]) {
  const sorted = ids.map((id) => getPlaylist(id)).filter(Boolean) as Playlist[];
  set({ playlists: [...sorted, ...state.playlists.filter((p) => !ids.includes(p.id))] });
}

/** Меняет порядок части песен, остальные остаются на своих местах в общем репертуаре. */
export function reorderSongs(ids: string[], playlistId: string | null) {
  const idSet = new Set(ids);
  // «Избранное»: при поиске переставляют только найденные — остальные сердечки остаются на своих местах
  if (playlistId === FAV_ID) { let j = 0; set({ favs: state.favs.map((id) => (idSet.has(id) ? ids[j++] : id)) }); return; }
  const byId = new Map(state.songs.map((x) => [x.id, x]));
  const ordered = ids.map((id) => byId.get(id)).filter(Boolean) as Song[];
  let k = 0;
  set({ songs: state.songs.map((s) => (idSet.has(s.id) ? ordered[k++] : s)) });
}

// ── Настройки и история поиска ──
export function setPrefs(patch: Partial<Prefs>) {
  set({ prefs: { ...state.prefs, ...patch } });
}
/** Запомнить настройку без перерисовки экранов (место кнопки ▶/■, скорость бегунка):
 *  перерисовка всего приложения в этот момент давала рывок анимации. */
export function setPrefsQuiet(patch: Partial<Prefs>) {
  set({ prefs: { ...state.prefs, ...patch } }, true);
}

export function pushHistory(q: string) {
  set({ history: [q, ...state.history.filter((h) => h !== q)] });
}
export const removeHistory = (q: string) => set({ history: state.history.filter((h) => h !== q) });
export const clearHistory = () => set({ history: [] });

// ── Перенос данных с сайта ──
type WebSong = { id: string; title?: string; artist?: string; key?: string; instr?: string; lyrics?: string; cover?: string; playlist?: string };
type WebPlaylist = { id: string; name: string; desc?: string; emoji?: string; color?: string; img?: string };

/**
 * Принимает JSON, скопированный кнопкой «Перенести в приложение» на сайте
 * (или сырые ключи sb_s_v6 / sb_p_v6 / sb_f_v6). Заменяет данные в приложении.
 */
export function importFromWeb(json: string): { songs: number; playlists: number } {
  const data = JSON.parse(json);
  const webSongs: WebSong[] = data.songs || data.sb_s_v6;
  const webPls: WebPlaylist[] = data.playlists || data.sb_p_v6;
  const webFavs: string[] = data.favs || data.sb_f_v6 || [];
  if (!Array.isArray(webSongs) || !Array.isArray(webPls)) throw new Error('Не похоже на данные сборника');

  const playlists: Playlist[] = webPls.map((p) => ({
    id: String(p.id), name: String(p.name || 'Без названия'), desc: p.desc || '',
    emoji: p.emoji || '🎵', color: p.color || '#636366', img: p.img || '',
  }));
  const favPl = playlists.find((p) => p.id === FAV_ID);
  const byName = new Map(playlists.filter((p) => p.id !== FAV_ID).map((p) => [p.name, p.id]));

  const favs = new Set(webFavs.map(String));
  const songs: Song[] = [];
  for (const s of webSongs) {
    const id = String(s.id);
    if (id.startsWith('__fav__') || id === '__preview__') continue; // старые копии избранного
    if (favPl && s.playlist === favPl.name) favs.add(id);
    songs.push({
      id, title: s.title || 'Без названия', artist: s.artist || '', key: s.key || '',
      instr: s.instr === 'Piano' || s.instr === 'Both' ? s.instr : 'Guitar',
      lyrics: s.lyrics || '', cover: s.cover || '',
      playlistId: (s.playlist && byName.get(s.playlist)) || '',
    });
  }
  const favList = [...favs].filter((id) => songs.some((s) => s.id === id));
  if (!favList.length && favPl) playlists.splice(playlists.indexOf(favPl), 1);
  else if (favList.length && !favPl) {
    playlists.unshift({ id: FAV_ID, name: FAV_NAME, desc: 'Любимые песни', emoji: '❤️', color: '#e8375a', img: '' });
  }
  // Фон с сайта: { type: 'image' | 'color', value, overlay }
  let prefs = state.prefs;
  const bg = data.bg;
  if (bg && typeof bg.value === 'string' && bg.value) {
    const overlay = typeof bg.overlay === 'number' ? Math.max(50, Math.min(90, bg.overlay)) : prefs.overlay;
    if (bg.type === 'image') prefs = { ...prefs, bg: { type: 'image', uri: bg.value }, overlay };
    else if (bg.type === 'color') prefs = { ...prefs, bg: { type: 'color', value: bg.value }, overlay };
  }
  const webColors = data.favColors && typeof data.favColors === 'object' ? data.favColors : {};
  const favColors = Object.fromEntries(Object.entries(webColors).map(([k, v]) => [String(k), String(v)]));
  set({ songs, playlists, favs: favList, favColors, prefs });
  return { songs: songs.length, playlists: playlists.length };
}

/** Резервная копия всех песен и плейлистов в формате сайта. */
export function exportData(): string {
  const plName = new Map(state.playlists.map((p) => [p.id, p.name]));
  return JSON.stringify({
    version: 1,
    playlists: state.playlists,
    songs: state.songs.map(({ playlistId, ...s }) => ({ ...s, playlist: plName.get(playlistId) || '' })),
    favs: state.favs,
    favColors: state.favColors,
  });
}
