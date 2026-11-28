// Экран песни: текст, панель аккордов, избранное, редактирование

import { state, getSong, isFav, toggleFav, saveSongs, PREVIEW_ID } from '../state.js';
import { $, toast } from '../utils/dom.js';
import { lyricsToHtml, autoFormatLyrics } from '../utils/lyrics.js';
import { go, refreshLists } from '../router.js';
import { applyZoom, getZoom } from '../components/zoom.js';
import { stopTeleprompter } from '../components/teleprompter.js';

let barHidden = false;
let zoomScale = 1;

const isPreview = () => state.currentSong?.id === PREVIEW_ID;

// ── Открыть / закрыть ──
export function openSong(id) {
  const song = getSong(id);
  if (!song) return;
  if (state.screen !== 'detail') state.detailReturn = state.screen;
  showDetail(song);
}

/** Просмотр найденной в интернете песни без сохранения. */
export function openPreview(found) {
  state.detailReturn = 'inet';
  showDetail({ ...found, id: PREVIEW_ID, instr: 'Guitar', cover: '' });
}

function showDetail(song) {
  state.currentSong = song;
  closeChordsEdit();
  closeMetaEdit();
  stopTeleprompter();
  $('chordsVal').textContent = song.key || '—';
  renderLyrics();
  go('detail');
  showChordsBar();
  applyZoom(getZoom(), false);
  updateFavBtn();
  requestAnimationFrame(() => {
    $('lscroll').scrollTop = 0;
    syncLyricsOffset();
  });
}

/** Вызывается роутером при уходе с экрана. Возвращает true, если это был предпросмотр. */
export function leaveDetail() {
  stopTeleprompter();
  closeChordsEdit();
  closeMetaEdit();
  const wasPreview = isPreview();
  state.currentSong = null;
  return wasPreview;
}

export function renderLyrics() {
  $('lb').innerHTML = lyricsToHtml(state.currentSong?.lyrics);
  applyZoom(getZoom(), false); // вес шрифта зависит от зума — пересчитать для новых строк
}

// ── Избранное ──
function updateFavBtn() {
  const fb = $('favBtn');
  const song = state.currentSong;
  fb.hidden = !song || isPreview() || zoomScale >= 1.5;
  if (song) fb.textContent = isFav(song.id) ? '♥' : '♡';
}

export function toggleFavorite() {
  const song = state.currentSong;
  if (!song || isPreview()) return;
  const nowFav = toggleFav(song.id);
  updateFavBtn();
  refreshLists();
  toast(nowFav ? 'Добавлено в избранное ♥' : 'Убрано из избранного');
}

// ── Аккорды ──
export function openChordsEdit() {
  closeMetaEdit();
  $('chordsInput').value = state.currentSong?.key || '';
  $('chordsEditWrap').classList.add('open');
  setTimeout(() => $('chordsInput').focus(), 100);
}

export function closeChordsEdit() {
  $('chordsEditWrap').classList.remove('open');
}

export function saveChords() {
  const song = state.currentSong;
  if (!song) return;
  song.key = $('chordsInput').value.trim();
  if (!isPreview()) saveSongs(); // song — та же ссылка, что и в state.songs
  $('chordsVal').textContent = song.key || '—';
  closeChordsEdit();
  toast('Аккорды сохранены');
}

// ── Название / исполнитель / текст ──
export function toggleMetaEdit() {
  if ($('metaEditPanel').classList.contains('open')) closeMetaEdit();
  else openMetaEdit();
}

export function openMetaEdit() {
  const song = state.currentSong;
  if (!song) return;
  closeChordsEdit();
  $('titleInput').value = song.title || '';
  $('artistInput').value = song.artist || '';
  $('lyricsTextarea').value = song.lyrics || '';
  $('metaEditPanel').classList.add('open');
  hideChordsBar();
  updateShowZone();
  setTimeout(() => $('titleInput').focus(), 80);
}

export function closeMetaEdit() {
  const panel = $('metaEditPanel');
  if (!panel.classList.contains('open')) return;
  panel.classList.remove('open');
  showChordsBar();
}

export function saveMetaEdit() {
  const song = state.currentSong;
  if (!song) return;
  const title = $('titleInput').value.trim();
  if (!title) { toast('Введите название'); return; }
  song.title = title;
  song.artist = $('artistInput').value.trim();
  song.lyrics = autoFormatLyrics($('lyricsTextarea').value);
  if (!isPreview()) saveSongs();
  closeMetaEdit();
  renderLyrics();
  refreshLists();
  toast('Сохранено');
}

/** Из меню долгого нажатия: открыть песню сразу в режиме правки. */
export function editSong(id) {
  openSong(id);
  setTimeout(openMetaEdit, 300);
}

// ── Панель аккордов: тап или свайп вверх прячет, тап по верху экрана возвращает ──
export function hideChordsBar() {
  if (barHidden) return;
  barHidden = true;
  const wrap = $('chordsBarWrap');
  wrap.style.height = $('chordsBar').offsetHeight + 'px';
  requestAnimationFrame(() => {
    wrap.classList.add('hidden-up');
    wrap.style.height = '0';
  });
  syncLyricsOffset();
  updateShowZone();
}

export function showChordsBar() {
  if (!barHidden) return;
  barHidden = false;
  const wrap = $('chordsBarWrap');
  wrap.classList.remove('hidden-up');
  wrap.style.height = ($('chordsBar').offsetHeight || 44) + 'px';
  setTimeout(() => { if (!barHidden) wrap.style.height = ''; }, 340);
  syncLyricsOffset();
  updateShowZone();
}

function updateShowZone() {
  $('chordsShowZone').hidden = !barHidden || $('metaEditPanel').classList.contains('open');
}

/**
 * Панель аккордов масштабируется через transform, а transform не двигает соседей.
 * Поэтому сдвигаем текст вниз на «лишнюю» высоту увеличенной панели.
 */
export function syncLyricsOffset() {
  const h = $('chordsBar').offsetHeight || 44;
  $('lscroll').style.marginTop = barHidden ? '0' : `${h * (zoomScale - 1)}px`;
}

/** Зум сообщает сюда новый масштаб: прячем мелкие кнопки, закрываем редакторы. */
export function onZoomApplied(scale) {
  zoomScale = scale;
  $('chordsPencil').hidden = scale > 1.01;
  updateFavBtn();
  if (scale > 1.01) {
    if ($('chordsEditWrap').classList.contains('open')) saveChords();
    if ($('metaEditPanel').classList.contains('open')) saveMetaEdit();
  }
}

export function initChordsBar() {
  const bar = $('chordsBar');
  let y0 = 0, t0 = 0, dy = 0, active = false;

  bar.addEventListener('pointerdown', (e) => {
    active = true; y0 = e.clientY; t0 = Date.now(); dy = 0;
    bar.setPointerCapture(e.pointerId);
  });
  bar.addEventListener('pointermove', (e) => { if (active) dy = y0 - e.clientY; });
  bar.addEventListener('pointercancel', () => { active = false; });
  bar.addEventListener('pointerup', (e) => {
    if (!active) return;
    active = false;
    const isTap = Math.abs(dy) < 15 && Date.now() - t0 < 400;
    const hit = document.elementFromPoint(e.clientX, e.clientY);
    if (isTap && hit?.closest('#chordsPencil')) return openChordsEdit();
    if (isTap && hit?.closest('#favBtn')) return toggleFavorite();
    if (isTap || dy > 8) hideChordsBar();
  });
}
