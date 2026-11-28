// «☰» на вкладке поиска: добавить сразу много песен списком

import { state, addSong, deleteSong } from '../state.js';
import { $, esc, toast } from '../utils/dom.js';
import { findLyrics } from '../services/lyricsApi.js';
import { playlistOptions } from './cards.js';
import { refreshLists } from '../router.js';

let running = false;
let finished = false;
let addedIds = [];

export function openBatchImport() {
  $('batchPlaylist').innerHTML = playlistOptions('');
  $('batchInput').value = '';
  $('batchProgress').hidden = true;
  $('batchResult').hidden = true;
  setButtons('idle');
  addedIds = [];
  running = false;
  finished = false;
  $('batchModal').classList.add('open');
}

function close() {
  running = false;
  $('batchModal').classList.remove('open');
}

/** «Отмена» во время загрузки удаляет уже добавленные песни. */
export function cancelBatchImport() {
  if (running) {
    running = false;
    addedIds.forEach(deleteSong);
    addedIds = [];
    refreshLists();
    toast('Загрузка отменена, песни удалены');
  }
  close();
}

/** Главная кнопка: «Найти и добавить», а после окончания — «Закрыть». */
export function batchPrimary() {
  if (finished) close();
  else startBatchImport();
}

function setButtons(phase) {
  const start = $('batchStartBtn');
  const cancel = $('batchCancelBtn');
  start.hidden = phase === 'running';
  cancel.hidden = phase === 'done';
  start.textContent = phase === 'done' ? 'Закрыть' : 'Найти и добавить';
}

// "Исполнитель - Название" → { artist, title }
function parseLine(line) {
  const i = line.indexOf(' - ');
  return i > 0 ? { artist: line.slice(0, i).trim(), title: line.slice(i + 3).trim() } : { artist: '', title: line };
}

async function startBatchImport() {
  const lines = $('batchInput').value.split('\n').map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return;
  const playlistId = $('batchPlaylist').value;

  running = true;
  addedIds = [];
  setButtons('running');
  $('batchProgress').hidden = false;
  $('batchResult').hidden = true;

  const notFound = [];
  for (let i = 0; i < lines.length; i++) {
    if (!running) return; // нажали «Отмена»
    const line = lines[i];
    $('batchProgressText').textContent = `Ищу ${i + 1}/${lines.length}: ${line}`;
    $('batchProgressBar').style.width = `${((i + 1) / lines.length) * 100}%`;

    const { artist, title } = parseLine(line);
    try {
      const hit = await findLyrics(artist ? `${artist} ${title}` : title);
      if (!running) return;
      if (hit) {
        const song = addSong({ title: hit.title || title, artist: hit.artist || artist, lyrics: hit.lyrics }, playlistId);
        addedIds.push(song.id);
      } else {
        notFound.push(line);
      }
    } catch {
      notFound.push(line);
    }
    await new Promise((r) => setTimeout(r, 300)); // не долбим сервис
  }

  running = false;
  finished = true;
  refreshLists();
  $('batchProgressText').textContent = 'Готово!';
  $('batchProgressBar').style.width = '100%';
  const res = $('batchResult');
  res.hidden = false;
  res.innerHTML = `✅ Добавлено: <b>${addedIds.length}</b> из <b>${lines.length}</b>` +
    (notFound.length ? `<br>❌ Не найдено: ${notFound.map(esc).join(', ')}` : '');
  setButtons('done');

  if (addedIds.length) {
    const pl = state.playlists.find((p) => p.id === playlistId);
    toast(`Добавлено ${addedIds.length} песен` + (pl ? ` в «${pl.name}»` : ''));
  }
}
