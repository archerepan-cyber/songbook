// Обложки альбомов через iTunes Search API (бесплатно, без ключа)

/** Возвращает { url, trackName, artistName } или null. */
export async function findCover(artist, title, size = 600) {
  const term = `${artist || ''} ${title || ''}`.trim();
  if (!term) return null;
  try {
    const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=1`);
    const d = await r.json();
    const item = d.results && d.results[0];
    if (!item || !item.artworkUrl100) return null;
    return {
      url: item.artworkUrl100.replace('100x100', `${size}x${size}`),
      trackName: item.trackName,
      artistName: item.artistName,
    };
  } catch {
    return null;
  }
}
