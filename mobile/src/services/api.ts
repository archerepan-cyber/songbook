// Внешние сервисы: тексты песен (LRCLIB) и обложки (iTunes). Оба бесплатные, без ключей.

import type { FoundSong } from '../types';
import { autoFormatLyrics, normalizeLyrics, stripTimestamps } from '../utils/lyrics';

type LrcHit = { trackName?: string; artistName?: string; plainLyrics?: string | null; syncedLyrics?: string | null };

/** Ищет текст. null — не нашлось; ошибка — сервис недоступен. */
export async function findLyrics(query: string): Promise<Omit<FoundSong, 'cover'> | null> {
  const r = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`);
  if (!r.ok) throw new Error('Сервис недоступен');
  const results = (await r.json()) as LrcHit[];
  if (!Array.isArray(results) || !results.length) return null;
  const hit = results.find((x) => x.plainLyrics) || results.find((x) => x.syncedLyrics);
  if (!hit) return null;
  const text = hit.plainLyrics || stripTimestamps(hit.syncedLyrics || '');
  return {
    title: hit.trackName || query,
    artist: hit.artistName || '',
    lyrics: autoFormatLyrics(normalizeLyrics(text)),
  };
}

/** URL обложки или ''. */
export async function findCover(artist: string, title: string, size = 600): Promise<string> {
  const term = `${artist || ''} ${title || ''}`.trim();
  if (!term) return '';
  try {
    const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=1`);
    const d = await r.json();
    const url: string | undefined = d?.results?.[0]?.artworkUrl100;
    return url ? url.replace('100x100', `${size}x${size}`) : '';
  } catch {
    return '';
  }
}
