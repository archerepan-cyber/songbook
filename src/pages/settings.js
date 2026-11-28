// Экран «Настройки»: фон приложения

import { KEYS, state } from '../state.js';
import { copyText } from '../services/clipboard.js';
import { $, esc } from '../utils/dom.js';
import { load, save, remove } from '../utils/storage.js';
import { lighten } from '../utils/color.js';
import { readImageFile } from '../utils/image.js';

const DEFAULT_BG = '#121212';
const PRESETS = [
  ['#121212', 'Чёрный'], ['#B8A04B', 'Бежевый'], ['#BA7272', 'Розовый'], ['#3d2a1a', 'Cacao'],
  ['#5a2e08', 'Pumpkin'], ['#2d3520', 'Moss'], ['#3d1010', 'Rosehip'], ['#182028', 'Lagoon'],
  ['#6b5535', 'Beige'], ['#5a5830', 'Olive'], ['#7a4540', 'Rose'],
];

const root = document.documentElement;

function setPalette(base) {
  root.style.setProperty('--bg', base);
  root.style.setProperty('--bg2', base === DEFAULT_BG ? '#1c1c1e' : lighten(base, 8));
  root.style.setProperty('--bg3', base === DEFAULT_BG ? '#2c2c2e' : lighten(base, 16));
  root.style.setProperty('--bg4', base === DEFAULT_BG ? '#3a3a3c' : lighten(base, 24));
}

function setImage(url) {
  const app = $('app');
  app.style.backgroundImage = url ? `url(${url})` : '';
  app.style.backgroundSize = url ? 'cover' : '';
  app.style.backgroundPosition = url ? 'center' : '';
}

// Ползунок 50…90 → затемнение 0.53…0.85; на экране показываем 0…100
const overlayAlpha = (v) => (0.53 + ((v - 50) / 40) * 0.32).toFixed(2);
const overlayLabel = (v) => Math.round(((v - 50) / 40) * 100);

function applyOverlay(v) {
  root.style.setProperty('--overlay-alpha', overlayAlpha(v));
  $('bgOverlay').value = v;
  $('bgOverlayVal').textContent = overlayLabel(v);
}

const currentOverlay = () => parseInt($('bgOverlay').value, 10) || 50;

function markPreset(color) {
  document.querySelectorAll('.bg-preset').forEach((b) => {
    b.classList.toggle('active', b.dataset.color.toLowerCase() === String(color).toLowerCase());
  });
}

export function setBgColor(color) {
  setImage('');
  document.body.classList.remove('has-bg-image');
  document.body.classList.add('has-bg-color');
  setPalette(color);
  applyOverlay(currentOverlay());
  $('bgColorPicker').value = color;
  markPreset(color);
  save(KEYS.bg, { type: 'color', value: color, overlay: currentOverlay() });
}

export function setBgImage(dataUrl, overlay) {
  setPalette(DEFAULT_BG);
  setImage(dataUrl);
  document.body.classList.remove('has-bg-color');
  document.body.classList.add('has-bg-image');
  applyOverlay(overlay ?? currentOverlay());
  markPreset('');
  save(KEYS.bg, { type: 'image', value: dataUrl, overlay: currentOverlay() });
}

export function resetBg() {
  setPalette(DEFAULT_BG);
  setImage('');
  document.body.classList.remove('has-bg-image', 'has-bg-color');
  markPreset('');
  remove(KEYS.bg);
}

export async function pickBgImage(input) {
  const file = input.files[0];
  if (!file) return;
  setBgImage(await readImageFile(file, 1600, 0.8));
  input.value = '';
}

export function changeOverlay(v) {
  applyOverlay(parseInt(v, 10));
  const saved = load(KEYS.bg, null);
  if (saved) save(KEYS.bg, { ...saved, overlay: currentOverlay() });
}

export function initSettings() {
  $('bgPresets').innerHTML = PRESETS.map(([c, name]) =>
    `<button class="bg-preset" style="background:${c}" title="${esc(name)}" data-action="setBgColor" data-color="${c}"></button>`).join('');

  const saved = load(KEYS.bg, null);
  if (!saved) return;
  if (saved.overlay) applyOverlay(saved.overlay);
  if (saved.type === 'color') setBgColor(saved.value);
  else if (saved.type === 'image') setBgImage(saved.value, saved.overlay);
}

/** Копирует все данные в буфер обмена — для импорта в мобильное приложение. */
export function exportForApp() {
  copyText(JSON.stringify({
    version: 1,
    playlists: state.playlists,
    songs: state.songs,
    favs: state.favs,
    bg: load(KEYS.bg, null),
  }));
}
