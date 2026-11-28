// Экран «Поиск песен»: история запросов, найденная песня, добавление в плейлист

import { state, KEYS, addSong } from '../state.js';
import { $, esc, toast } from '../utils/dom.js';
import { load, save } from '../utils/storage.js';
import { findLyrics } from '../services/lyricsApi.js';
import { findCover } from '../services/coverApi.js';
import { playlistCover } from '../components/cards.js';
import { openPlaylistModal } from '../components/songModal.js';
import { openPreview } from './detail.js';
import { refreshLists } from '../router.js';

let found = null;   // { title, artist, key, lyrics, cover }

// ── История ──
const getHistory = () => load(KEYS.history, []);
const setHistory = (h) => save(KEYS.history, h);

function renderHistory() {
  const el = $('inetHistory');
  const h = getHistory();
  if ($('inetQ').value.trim() || !h.length) { el.innerHTML = ''; return; }
  el.innerHTML = `<div class="ihistory">
    <div class="ihistory-title">
      <span>История поиска</span>
      ${h.length > 3 ? '<button class="ihistory-clear" data-action="clearHistory">🗑 Очистить всё</button>' : ''}
    </div>
    ${h.map((q) => `<div class="ihistory-item" data-action="searchFromHistory" data-q="${esc(q)}">
        <span class="ihistory-text">${esc(q)}</span>
        <button class="ihistory-del" data-action="deleteHistoryItem" data-q="${esc(q)}">✕</button>
      </div>`).join('')}
  </div>`;
}

export function deleteHistoryItem(q) { setHistory(getHistory().filter((i) => i !== q)); renderHistory(); }
export function clearHistory() { setHistory([]); renderHistory(); }
export function searchFromHistory(q) { $('inetQ').value = q; runSearch(); }

function updateClearBtn() { $('inetClearBtn').hidden = !$('inetQ').value; }

/** Вызывается при переходе на вкладку. Найденная песня остаётся на месте. */
export function renderSearchHome() {
  renderHistory();
  updateClearBtn();
}

export function clearSearch() {
  $('inetQ').value = '';
  $('inetRes').innerHTML = '';
  found = null;
  renderSearchHome();
  $('inetQ').focus();
}

// ── Поиск ──
export async function runSearch() {
  const q = $('inetQ').value.trim();
  if (!q) return;
  setHistory([q, ...getHistory().filter((i) => i !== q)].slice(0, 10));
  renderSearchHome();
  $('inetQ').blur();

  const el = $('inetRes');
  el.innerHTML = `<div class="ildr">🔍 Ищем «${esc(q)}»...</div>`;
  try {
    const hit = await findLyrics(q);
    if (!hit) {
      el.innerHTML = '<div class="ildr">😔 Текст не найден.<br><small>Попробуйте уточнить запрос</small></div>';
      return;
    }
    found = { ...hit, key: '', cover: '' };
    const cover = await findCover(hit.artist, hit.title);
    if (cover) found.cover = cover.url;
    renderFound();
  } catch (e) {
    el.innerHTML = `<div class="ildr">⚠️ ${esc(e.message || 'Ошибка поиска')}</div>`;
  }
}

export function renderFound() {
  if (!found) return;
  const s = found;
  const plButtons = state.playlists.map((pl) =>
    `<button class="ifound-pl-btn" data-action="addFound" data-id="${esc(pl.id)}">
      ${pl.img ? `<img src="${esc(pl.img)}" alt="">` : `<span class="emoji">${esc(pl.emoji || '🎵')}</span>`}
      <span>${esc(pl.name)}</span>
    </button>`).join('');

  $('inetRes').innerHTML = `<div class="ifound">
    <div class="ifound-header">
      ${s.cover ? `<img src="${esc(s.cover)}" alt="">` : ''}
      <div>
        <div class="ifound-title">${esc(s.title)}</div>
        <div class="ifound-artist">${esc(s.artist)}</div>
      </div>
    </div>
    <div class="ifound-lyrics" data-action="previewFound">${esc(s.lyrics)}</div>
    <div class="ifound-actions">
      <button class="ifound-link ifound-link--accent" data-action="createPlaylistForFound">＋ Создать плейлист</button>
      <div class="ifound-label">Добавить в плейлист</div>
      <div class="ifound-pl-list">${plButtons}</div>
      <button class="ifound-link" data-action="addFound" data-id="">Добавить без плейлиста</button>
    </div>
  </div>`;
}

export function previewFound() {
  if (found) openPreview(found);
}

/** Сохранить найденную песню. Обложку специально не берём — песня покажет обложку плейлиста. */
export function addFound(playlistId) {
  if (!found) return;
  const song = addSong({ title: found.title, artist: found.artist, key: found.key, lyrics: found.lyrics }, playlistId);
  found = null;
  refreshLists();

  const el = $('inetRes');
  el.innerHTML = `<div class="ildr ildr--ok">✓ «${esc(song.title)}» добавлена!</div>`;
  setTimeout(() => {
    const d = el.querySelector('.ildr--ok');
    if (d) { d.style.opacity = '0'; setTimeout(() => { if (el.contains(d)) el.innerHTML = ''; }, 500); }
  }, 1000);
  $('inetQ').value = '';
  renderSearchHome();
  toast('Добавлено: ' + song.title);
}

/** «＋ Создать плейлист» — после создания сразу кладём туда песню. */
export function createPlaylistForFound() {
  openPlaylistModal({ onCreated: (pl) => addFound(pl.id) });
}

export function initSearch() {
  const input = $('inetQ');
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
  input.addEventListener('input', renderSearchHome);
  input.addEventListener('focus', renderSearchHome);
}
