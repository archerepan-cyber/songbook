// HTML-карточки для списков. Клики обрабатываются через data-action (см. main.js).

import { esc, pluralSongs } from '../utils/dom.js';
import { state, isFav, playlistSongs, songPlaylist } from '../state.js';

const COPY_ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';

/** Обложка плейлиста: фото или эмодзи на цветном фоне. cls — CSS-класс размера. */
export function playlistCover(pl, cls = 'pl-cover') {
  if (pl.img) return `<img class="${cls}" src="${esc(pl.img)}" alt="">`;
  return `<div class="${cls}" style="background:${esc(pl.color)}">${esc(pl.emoji || '🎵')}</div>`;
}

/** Обложка песни: своя → обложка плейлиста → иконка инструмента. */
export function songCover(s) {
  if (s.cover) return `<img class="s-cover" src="${esc(s.cover)}" alt="">`;
  const pl = songPlaylist(s);
  if (pl && pl.img) return `<img class="s-cover" src="${esc(pl.img)}" alt="">`;
  const icon = s.instr === 'Piano' ? '🎹' : '🎸';
  return `<div class="s-cover" style="background:${esc(pl ? pl.color : '#3a3a3c')}">${icon}</div>`;
}

export function playlistCard(pl) {
  const cnt = playlistSongs(pl).length;
  const id = esc(pl.id);
  const desc = [pl.desc, cnt ? pluralSongs(cnt) : ''].filter(Boolean).join(' · ');
  return `<div class="pl-item" data-di="${id}" data-id="${id}" data-action="openPlaylist" data-lp="playlist">
    ${playlistCover(pl)}
    <div class="pl-info">
      <div class="pl-name">${esc(pl.name)}</div>
      <div class="pl-desc">${esc(desc)}</div>
    </div>
    <button class="icon-btn" data-action="copyPlaylist" data-id="${id}" title="Скопировать список">${COPY_ICON}</button>
    <button class="del-btn" data-action="deletePlaylist" data-id="${id}">🗑</button>
    <div class="arr">›</div>
  </div>`;
}

export function songCard(s) {
  const id = esc(s.id);
  return `<div class="s-item" data-di="${id}" data-id="${id}" data-action="openSong" data-lp="song">
    ${songCover(s)}
    <div class="s-info">
      <div class="s-name">${esc(s.title)}${isFav(s.id) ? ' ♥' : ''}</div>
      <div class="s-artist">${esc(s.artist)}</div>
    </div>
    <button class="del-btn" data-action="deleteSong" data-id="${id}">🗑</button>
    <div class="arr">›</div>
  </div>`;
}

export function emptyState(icon, text) {
  return `<div class="empty"><span class="empty-icon">${icon}</span>${esc(text)}</div>`;
}

/** <option> со всеми плейлистами для выпадающих списков. */
export function playlistOptions(selectedId = '') {
  return '<option value="">— Без плейлиста —</option>' +
    state.playlists.map((p) => `<option value="${esc(p.id)}"${p.id === selectedId ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
}
