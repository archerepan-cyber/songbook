// Разметка текста песни: метки [Куплет], [Припев] и превращение в HTML

import { esc } from './dom.js';

const LABEL_RE = /^(куплет\s*\d*|verse\s*\d*|припев|chorus|бридж|bridge|intro|outro|pre-?chorus|интро|аутро)\s*$/i;

/**
 * Если в тексте нет меток — расставляет их сама:
 * повторяющийся блок = [Припев], остальные = [Куплет N].
 */
export function autoFormatLyrics(raw) {
  if (!raw || !raw.trim()) return raw || '';
  const text = raw.replace(/\r\n?/g, '\n');

  // Уже размечено — не трогаем
  if (/\[.+\]/.test(text)) return text;

  // Метки без скобок («Припев», «Chorus») → в скобки
  const converted = text.split('\n').map((l) => (LABEL_RE.test(l.trim()) ? `[${l.trim()}]` : l)).join('\n');
  if (/\[.+\]/.test(converted)) return converted.replace(/\n{3,}/g, '\n\n').trim();

  // Режем на блоки по пустым строкам
  const blocks = [];
  let cur = [];
  for (const line of converted.split('\n')) {
    if (line.trim() === '') { if (cur.length) { blocks.push(cur); cur = []; } }
    else cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  if (!blocks.length) return raw;

  const keys = blocks.map((b) => b.join('\n').toLowerCase().trim());
  const freq = {};
  keys.forEach((k) => { freq[k] = (freq[k] || 0) + 1; });

  let verse = 0, chorusKey = '';
  const out = [];
  blocks.forEach((block, i) => {
    const k = keys[i];
    if (freq[k] > 1) {
      if (!chorusKey) chorusKey = k;
      out.push(k === chorusKey ? '[Припев]' : '[Бридж]');
    } else {
      out.push(`[Куплет ${++verse}]`);
    }
    out.push(...block, '');
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Убирает таймкоды [00:12.34] из синхронизированных текстов LRCLIB. */
export function stripTimestamps(text) {
  return (text || '').replace(/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/gm, '');
}

/** Нормализует переносы и лишние пустые строки. */
export function normalizeLyrics(text) {
  return (text || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// Неразрывный пробел вокруг знаков препинания, чтобы они не уезжали на новую строку
function fixPunct(line) {
  return esc(line)
    .replace(/([,.!?;:])(\s)/g, '$1&nbsp;')
    .replace(/\s([,.!?;:])/g, '&nbsp;$1');
}

/** HTML для экрана песни. У первой строки — карандаш «редактировать». */
export function lyricsToHtml(lyrics) {
  let first = true;
  return (lyrics || '').split('\n').map((line) => {
    const t = line.trim();
    if (/^\[.+\]$/.test(t)) return `<span class="vl">${esc(t.slice(1, -1))}</span>`;
    if (!t) return '<span class="ll-gap"></span>';
    if (first) {
      first = false;
      return `<span class="ll">${fixPunct(line)}<button class="inline-pencil" data-action="openMetaEdit">✎</button></span>`;
    }
    return `<span class="ll">${fixPunct(line)}</span>`;
  }).join('');
}
