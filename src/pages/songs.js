// Экран «Песни» одного плейлиста

import { state, getPlaylist, playlistSongs } from '../state.js';
import { $ } from '../utils/dom.js';
import { songCard, emptyState } from '../components/cards.js';
import { matchesQuery } from './repertoire.js';

export function renderSongs() {
  const pl = getPlaylist(state.openPlaylistId);
  const q = $('songSrch').value.toLowerCase().trim();
  const base = pl ? playlistSongs(pl) : state.songs;
  const list = base.filter((s) => matchesQuery(s, q));

  $('songsTitle').textContent = pl ? pl.name : 'Песни';
  const el = $('songList');
  el.dataset.dlf = pl ? pl.id : '';   // для перетаскивания: какой плейлист сортируем
  el.innerHTML = list.length ? list.map(songCard).join('') : emptyState('🎵', 'Нет песен. Нажмите Add!');
}
