// Форма «Добавить песню» / «Новый плейлист» / «Редактировать плейлист»

import { state, addSong, addPlaylist, updatePlaylist, getPlaylist } from '../state.js';
import { $, toast, openSheet, closeSheet } from '../utils/dom.js';
import { autoFormatLyrics } from '../utils/lyrics.js';
import { readImageFile } from '../utils/image.js';
import { playlistOptions } from './cards.js';
import { refreshLists } from '../router.js';

// Что сейчас открыто в форме
let mode = 'song';            // 'song' | 'pl' | 'pl-edit'
let forcedPlaylistId = '';    // песня добавляется изнутри плейлиста
let editPlaylistId = null;
let pendingImg = '';
let onCreated = null;         // колбэк после создания плейлиста

// ── «Что добавить?» ──
export const openAddChoice = () => openSheet('choiceModal');
export function choice(kind) {
  closeSheet('choiceModal');
  setTimeout(() => (kind === 'pl' ? openPlaylistModal() : openSongModal()), 200);
}

// ── Песня ──
export function openSongModal({ playlistId = '' } = {}) {
  mode = 'song';
  forcedPlaylistId = playlistId || '';
  setForm('song', 'Добавить песню');
  ['fTitle', 'fArtist', 'fKey', 'fLyrics'].forEach((id) => { $(id).value = ''; });

  // Внутри плейлиста поле «Плейлист» не нужно
  $('fPlaylistWrap').hidden = !!forcedPlaylistId;
  if (!forcedPlaylistId) $('fPlaylist').innerHTML = playlistOptions('');

  openSheet('modal');
  setTimeout(() => $('fTitle').focus(), 150);
}

function saveSong() {
  const title = $('fTitle').value.trim();
  if (!title) { toast('Введите название!'); return; }
  addSong({
    title,
    artist: $('fArtist').value.trim() || 'Неизвестен',
    key: $('fKey').value.trim(),
    lyrics: autoFormatLyrics($('fLyrics').value),
    cover: '', // обложка берётся из плейлиста
  }, forcedPlaylistId || $('fPlaylist').value);
  closeModal();
  refreshLists();
  toast('Добавлено: ' + title);
}

// ── Плейлист ──
export function openPlaylistModal(opts = {}) {
  mode = 'pl';
  editPlaylistId = null;
  onCreated = opts.onCreated || null;
  pendingImg = '';
  setForm('pl', 'Новый плейлист');
  $('fPlName').value = '';
  $('fPlDesc').value = '';
  setImgPreview('');
  openSheet('modal');
  setTimeout(() => $('fPlName').focus(), 150);
}

export function openEditPlaylist(id) {
  const pl = getPlaylist(id);
  if (!pl) return;
  mode = 'pl-edit';
  editPlaylistId = id;
  onCreated = null;
  pendingImg = '';
  setForm('pl', 'Редактировать плейлист');
  $('fPlName').value = pl.name;
  $('fPlDesc').value = pl.desc || '';
  setImgPreview(pl.img || '');
  openSheet('modal');
}

export async function pickPlaylistImage(input) {
  const file = input.files[0];
  if (!file) return;
  pendingImg = await readImageFile(file, 400);
  setImgPreview(pendingImg);
  input.value = '';
}

function savePlaylist() {
  const name = $('fPlName').value.trim();
  if (!name) { toast('Введите название!'); return; }
  const desc = $('fPlDesc').value.trim();

  if (mode === 'pl-edit') {
    const wasOpen = state.openPlaylistId === editPlaylistId;
    updatePlaylist(editPlaylistId, { name, desc, img: pendingImg });
    closeModal();
    refreshLists();
    if (wasOpen) $('songsTitle').textContent = name;
    toast('Плейлист обновлён');
  } else {
    const pl = addPlaylist({ name, desc, img: pendingImg });
    const cb = onCreated;
    closeModal();
    refreshLists();
    toast('Плейлист создан: ' + name);
    if (cb) cb(pl);
  }
}

// ── Общее ──
export function saveModal() {
  if (mode === 'song') saveSong();
  else savePlaylist();
}

export function closeModal() {
  closeSheet('modal');
  onCreated = null;
}

function setForm(kind, title) {
  $('songForm').hidden = kind !== 'song';
  $('plForm').hidden = kind !== 'pl';
  $('mtitle').textContent = title;
  $('imgFile').value = '';
}

function setImgPreview(src) {
  const p = $('imgPreview');
  p.src = src || '';
  p.classList.toggle('show', !!src);
}
