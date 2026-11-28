// Меню по долгому нажатию на песню: перенести в плейлист, редактировать, удалить

import { state, getSong, isFav, isFavPlaylist, moveSongToPlaylist, deleteSong } from '../state.js';
import { $, esc, toast, openSheet, closeSheet } from '../utils/dom.js';
import { playlistCover } from './cards.js';
import { refreshLists, goBack } from '../router.js';
import { editSong } from '../pages/detail.js';

let songId = null;

export function openAssign(id) {
  const song = getSong(id);
  if (!song) return;
  songId = id;
  $('assignModalTitle').textContent = song.title;
  $('assignList').innerHTML = state.playlists.map((pl) => {
    const current = isFavPlaylist(pl) ? isFav(id) : song.playlist === pl.name;
    return `<button class="assign-item${current ? ' current' : ''}" data-action="assignToPlaylist" data-id="${esc(pl.id)}">
      ${playlistCover(pl, 'assign-cover')}<span>${esc(pl.name)}${current ? ' ✓' : ''}</span>
    </button>`;
  }).join('');
  openSheet('assignModal');
}

export function assignToPlaylist(playlistId) {
  const song = getSong(songId);
  const pl = state.playlists.find((p) => p.id === playlistId);
  if (!song || !pl) return;
  moveSongToPlaylist(song, playlistId);
  closeSheet('assignModal');
  refreshLists();
  toast(`«${song.title}» → ${pl.name}`);
}

export function editAssigned() {
  closeSheet('assignModal');
  if (songId) editSong(songId);
}

/** Удалить с подтверждением (раньше удаляло сразу). */
export function deleteWithConfirm(id) {
  if (!confirm('Удалить эту песню?')) return;
  deleteSong(id);
  refreshLists();
  if (state.currentSong?.id === id) goBack();
  toast('Песня удалена');
}

export function deleteAssigned() {
  closeSheet('assignModal');
  if (songId) deleteWithConfirm(songId);
}
