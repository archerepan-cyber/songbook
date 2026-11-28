// Экран «Плейлисты» (+ песни без плейлиста под списком)

import { state, getPlaylist, playlistSongs, looseSongs, deletePlaylist as removePlaylist } from '../state.js';
import { $, toast } from '../utils/dom.js';
import { playlistCard, songCard, emptyState } from '../components/cards.js';
import { copyText } from '../services/clipboard.js';
import { go, refreshLists } from '../router.js';

export function renderPlaylists() {
  const q = $('plSrch').value.toLowerCase().trim();
  const list = q
    ? state.playlists.filter((p) => p.name.toLowerCase().includes(q) || (p.desc || '').toLowerCase().includes(q))
    : state.playlists;

  $('plList').innerHTML = list.length ? list.map(playlistCard).join('') : emptyState('📋', 'Нет плейлистов');

  const loose = looseSongs();
  $('looseSongsSection').hidden = !loose.length;
  $('looseSongList').innerHTML = loose.map(songCard).join('');
}

export function openPlaylist(id) {
  if (!getPlaylist(id)) return;
  state.openPlaylistId = id;
  $('songSrch').value = '';
  go('songs');
}

export function deletePlaylist(id) {
  const pl = getPlaylist(id);
  if (!pl) return;
  const cnt = playlistSongs(pl).length;
  if (!confirm(`Удалить плейлист «${pl.name}»?${cnt ? ` (${cnt} песен останутся в репертуаре)` : ''}`)) return;
  removePlaylist(id);
  refreshLists();
  toast('Плейлист удалён');
}

export function copyPlaylist(id) {
  const pl = getPlaylist(id);
  const list = playlistSongs(pl);
  if (!list.length) { toast('Нет песен'); return; }
  copyText(`${pl.name}\n${list.map((s, i) => `${i + 1}. ${s.title}`).join('\n')}`);
}
