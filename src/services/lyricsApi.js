// Поиск текстов песен через LRCLIB (бесплатно, без ключа)

import { autoFormatLyrics, stripTimestamps, normalizeLyrics } from '../utils/lyrics.js';

const API = 'https://lrclib.net/api/search';

/**
 * Ищет песню и возвращает { title, artist, lyrics } или null.
 * Бросает ошибку, если сервис недоступен.
 */
export async function findLyrics(query) {
  const r = await fetch(`${API}?q=${encodeURIComponent(query)}`);
  if (!r.ok) throw new Error('Сервис недоступен');
  const results = await r.json();
  if (!Array.isArray(results) || !results.length) return null;

  const hit = results.find((x) => x.plainLyrics) || results.find((x) => x.syncedLyrics);
  if (!hit) return null;

  const text = hit.plainLyrics || stripTimestamps(hit.syncedLyrics);
  return {
    title: hit.trackName || query,
    artist: hit.artistName || '',
    lyrics: autoFormatLyrics(normalizeLyrics(text)),
  };
}
