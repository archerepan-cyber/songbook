// Разметка текста песни: метки [Куплет], [Припев], строки аккордов

const LABEL_RE = /^(куплет\s*\d*|verse\s*\d*|припев|chorus|бридж|bridge|intro|outro|pre-?chorus|интро|аутро)\s*$/i;

/**
 * Если в тексте нет меток — расставляет их сама:
 * повторяющийся блок = [Припев], остальные = [Куплет N]. Как на сайте.
 */
export function autoFormatLyrics(raw: string): string {
  if (!raw || !raw.trim()) return raw || '';
  const text = raw.replace(/\r\n?/g, '\n');
  if (/\[.+\]/.test(text)) return text;

  const converted = text
    .split('\n')
    .map((l) => (LABEL_RE.test(l.trim()) ? `[${l.trim()}]` : l))
    .join('\n');
  if (/\[.+\]/.test(converted)) return converted.replace(/\n{3,}/g, '\n\n').trim();

  const blocks: string[][] = [];
  let cur: string[] = [];
  for (const line of converted.split('\n')) {
    if (line.trim() === '') {
      if (cur.length) { blocks.push(cur); cur = []; }
    } else cur.push(line);
  }
  if (cur.length) blocks.push(cur);
  if (!blocks.length) return raw;

  const keys = blocks.map((b) => b.join('\n').toLowerCase().trim());
  const freq: Record<string, number> = {};
  keys.forEach((k) => { freq[k] = (freq[k] || 0) + 1; });

  let verse = 0;
  let chorusKey = '';
  const out: string[] = [];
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
export function stripTimestamps(text: string): string {
  return (text || '').replace(/^\s*\[\d{1,2}:\d{2}(?:[.:]\d{1,3})?\]\s*/gm, '');
}

export function normalizeLyrics(text: string): string {
  return (text || '').replace(/\r\n?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

// ── Разбор строк для экрана песни ──
export type LineKind = 'section' | 'chord' | 'gap' | 'lyric';
export type Line = { key: string; kind: LineKind; text: string; raw?: string };

/** Один аккорд: Am, F#m7, Cmaj7, A7sus4, Dm6/F, H7, C#m7b5, Esus2… */
export const CHORD_TOKEN_RE = /^[A-H][#b]?(m|maj|min|dim|aug|sus|add|M)?[0-9]*(sus[24]?|add[0-9]+|maj[0-9]*|dim[0-9]*|aug|[b#+-][0-9]+|[0-9]+)*(\/[A-H][#b]?)?\*?$/;
const CHORD_RE = CHORD_TOKEN_RE;

/** Строка — аккорды, если ≥60% слов похожи на аккорды (isChord с сайта). */
export function isChordLine(line: string): boolean {
  if (!line || line.length > 80) return false;
  const words = line.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return false;
  return words.filter((w) => CHORD_RE.test(w)).length >= words.length * 0.6;
}

export function parseLyrics(lyrics: string): Line[] {
  return (lyrics || '').split('\n').map((raw, i) => {
    const t = raw.trim();
    if (!t) return { key: String(i), kind: 'gap', text: '' };
    if (/^\[.+\]$/.test(t)) return { key: String(i), kind: 'section', text: t.slice(1, -1) };
    if (isChordLine(t)) return { key: String(i), kind: 'chord', text: raw.replace(/\s+$/, '') };
    return { key: String(i), kind: 'lyric', text: t, raw: raw.replace(/\s+$/, '') };
  });
}

/** «Текст без аккордов»: строки аккордов скрыты, части без слов (вступление, проигрыш) — тоже. */
export function withoutChords(lines: Line[]): Line[] {
  const out: Line[] = [];
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (l.kind === 'chord') continue;
    if (l.kind === 'section') {
      let j = i + 1;
      while (j < lines.length && lines[j].kind !== 'section' && lines[j].kind !== 'lyric') j++;
      if (j >= lines.length || lines[j].kind !== 'lyric') continue;
    }
    if (l.kind === 'gap' && (!out.length || out[out.length - 1].kind === 'gap')) continue;
    out.push(l);
  }
  while (out.length && out[out.length - 1].kind === 'gap') out.pop();
  return out;
}
