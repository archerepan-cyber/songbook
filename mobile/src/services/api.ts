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

type ItunesHit = { trackName?: string; artistName?: string };

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
/** Убираем из официального названия приписки «(Remastered 2011)», «- Live», «[feat. …]». */
const cleanTitle = (t: string) => t.replace(/\s*[([][^)\]]*(remaster|live|version|edit|mix|feat|ft\.|mono|stereo|deluxe|bonus|acoustic|demo)[^)\]]*[)\]]/gi, '').replace(/\s+-\s+(live|remaster(ed)?|single version).*$/i, '').trim();

/**
 * Официальные название и исполнитель из каталога Apple (iTunes Search, бесплатно, без ключа).
 * hint — «исполнитель название» как удалось понять со страницы. Берём первый результат,
 * у которого название или исполнитель совпадает хотя бы словом с подсказкой. null — не нашли.
 */
export async function officialName(hint: string): Promise<{ title: string; artist: string } | null> {
  const q = hint.trim();
  if (!q) return null;
  const words = new Set(norm(q).split(' ').filter((w) => w.length > 2));
  // Российский каталог — там русские артисты так, как пишут себя сами («Кино», «5'Nizza»),
  // а не латиницей, как в американском («Kino»). Не нашлось там — американский.
  for (const country of ['ru', 'us']) {
    const hit = await searchStore(q, country, words);
    if (hit) return hit;
  }
  return null;
}

async function searchStore(q: string, country: string, words: Set<string>): Promise<{ title: string; artist: string } | null> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 4000);
  try {
    const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(q)}&media=music&entity=song&limit=8&country=${country}`, { signal: ctl.signal });
    const d = await r.json();
    const hits: ItunesHit[] = Array.isArray(d?.results) ? d.results : [];
    const hit = hits.find((h) => {
      const t = norm(cleanTitle(h.trackName || '')).split(' ');
      const a = norm(h.artistName || '').split(' ');
      return t.some((w) => w.length > 2 && words.has(w)) && (a.some((w) => w.length > 1 && words.has(w)) || t.filter((w) => words.has(w)).length >= 2);
    });
    return hit?.trackName ? { title: cleanTitle(hit.trackName), artist: hit.artistName || '' } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
