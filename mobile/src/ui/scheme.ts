// «Цвета с фото»: выжимка 6 главных цветов из фото и раскладка их по частям приложения.
// Каждую часть потом можно перекрасить вручную («Настройки» → «Цвета»).
//
// Раскладка: самый тёмный → фон, самый светлый → названия, самый насыщенный → акцент,
// следующий по насыщенности → аккорды и т.д. Каждый цвет при необходимости подтягивается,
// чтобы текст читался (контраст по WCAG: 1 — одинаковые цвета, 21 — чёрное на белом).

import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as jpeg from 'jpeg-js';

// ── Части приложения, которые можно перекрасить ──
export const ROLES = [
  { key: 'bg', label: 'Фон приложения' },
  { key: 'surface', label: 'Карточки, кнопки, поля' },
  { key: 'search', label: 'Поле поиска' },
  { key: 'searchText', label: 'Текст в поле поиска' },
  { key: 'searchHint', label: 'Подсказка в поле поиска' },
  { key: 'text', label: 'Названия и заголовки' },
  { key: 'text2', label: 'Подписи (исполнитель, тональность)' },
  { key: 'text3', label: 'Подсказки и неактивное' },
  { key: 'accent', label: 'Акцент: кнопки, значки, выбранное' },
  { key: 'chord', label: 'Аккорды' },
  { key: 'section', label: 'Части песни (куплет, припев)' },
  { key: 'tabbar', label: 'Панель вкладок' },
  { key: 'tabOff', label: 'Невыбранные вкладки' },
  { key: 'sep', label: 'Полоски между строками' },
] as const;
export type RoleKey = (typeof ROLES)[number]['key'];
export type SchemeColors = Record<RoleKey, string>;

// ── Работа с цветом ──
type RGB = [number, number, number];
const toRgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
};
export const toHex = (c: number[]) => '#' + c.slice(0, 3).map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Смешать два цвета: t = 0 → a, t = 1 → b. */
export const mix = (a: string, b: string, t: number) => {
  const x = toRgb(a), y = toRgb(b);
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t));
};

/** Любой цвет (#hex или rgba(...)) → #hex, полупрозрачный — как он выглядит поверх over. */
export function solid(color: string, over: string) {
  if (color.startsWith('#')) return color.length === 4 ? '#' + [1, 2, 3].map((i) => color[i] + color[i]).join('') : color.slice(0, 7);
  const m = color.match(/rgba?\(([^)]+)\)/);
  if (!m) return over;
  const [r, g, b, a = 1] = m[1].split(',').map(Number);
  return mix(over, toHex([r, g, b]), a);
}

/** hex + прозрачность → rgba(...) */
export const alpha = (hex: string, a: number) => {
  if (!hex.startsWith('#')) return hex;
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

export const lum = (hex: string) => {
  const [r, g, b] = toRgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const chroma = (hex: string) => { const c = toRgb(hex); return Math.max(...c) - Math.min(...c); };

/** Двигать цвет к target, пока контраст с bg не станет ≥ min. */
function ensure(color: string, bg: string, min: number, target: string) {
  let c = color;
  for (let t = 0.05; contrast(c, bg) < min && t <= 1; t += 0.05) c = mix(color, target, t);
  return c;
}

export function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
/** h 0…360, s и l 0…1 */
export function fromHsl(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r, g, b].map((v) => (v + m) * 255));
}
/** Светлее, не теряя насыщенности (смешивание с белым делает цвет «грязным»). */
function brighten(color: string, bg: string, min: number) {
  const [h, s, l0] = toHsl(color);
  let c = color;
  for (let l = l0; contrast(c, bg) < min && l < 0.97; l += 0.02) c = fromHsl(h, s, l);
  return ensure(c, bg, min, '#ffffff');
}

// ── Раскладка 6 цветов по частям приложения ──
export function schemeFromColors(cols: string[]): SchemeColors {
  const byLum = [...cols].sort((a, b) => lum(a) - lum(b));
  const dark = byLum[0], light = byLum[byLum.length - 1];
  // Фон — самый тёмный, но не светлее «тёмной темы», иначе текст не прочитать
  let bg = dark;
  for (let t = 0.05; lum(bg) > 0.03 && t <= 1; t += 0.05) bg = mix(dark, '#000000', t);
  const text = brighten(light, bg, 9);

  // Остальные — по насыщенности: самый насыщенный → акцент, следующий → аккорды…
  const rest = byLum.slice(1, -1).sort((a, b) => chroma(b) - chroma(a));
  const pick = (i: number) => rest[Math.min(i, rest.length - 1)] ?? light;
  const accent = brighten(pick(0), bg, 4.5);
  let chord = brighten(pick(1), bg, 4.5);
  if (contrast(chord, text) < 1.3) chord = accent;          // аккорды должны отличаться от текста
  const section = brighten(pick(2), bg, 4.5);
  const neutral = pick(rest.length - 1);                     // самый спокойный — подписи и поверхности
  const text2 = ensure(brighten(neutral, bg, 4.5), bg, 6, text);
  const text3 = ensure(mix(text2, bg, 0.35), bg, 4.5, text);

  const surface = mix(bg, neutral, 0.2);
  return {
    bg, surface,
    search: surface, searchText: text, searchHint: ensure(mix(text, surface, 0.4), surface, 3.5, text),
    text, text2, text3,
    accent, chord, section,
    tabbar: mix(bg, '#000000', 0.3),
    tabOff: ensure(mix(text, bg, 0.55), bg, 3, text),
    sep: mix(bg, text, 0.14),
  };
}

// ── Выжимка цветов из фото ──
function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** k-средних: сгруппировать пиксели в k цветов, вернуть от самых частых к редким. */
function kmeans(px: RGB[], k: number): string[] {
  // Старт — пиксели, равномерно разнесённые по яркости (так не теряются редкие тёмные и светлые)
  const sorted = [...px].sort((a, b) => a[0] + a[1] + a[2] - (b[0] + b[1] + b[2]));
  let centers: RGB[] = Array.from({ length: k }, (_, i) => [...sorted[Math.floor(((i + 0.5) / k) * sorted.length)]] as RGB);
  let counts = new Array(k).fill(0);
  for (let iter = 0; iter < 12; iter++) {
    const sum = centers.map(() => [0, 0, 0]);
    counts = new Array(k).fill(0);
    for (const p of px) {
      let best = 0, bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d = (p[0] - centers[c][0]) ** 2 + (p[1] - centers[c][1]) ** 2 + (p[2] - centers[c][2]) ** 2;
        if (d < bd) { bd = d; best = c; }
      }
      sum[best][0] += p[0]; sum[best][1] += p[1]; sum[best][2] += p[2]; counts[best]++;
    }
    centers = centers.map((c, i) => (counts[i] ? [sum[i][0] / counts[i], sum[i][1] / counts[i], sum[i][2] / counts[i]] : c) as RGB);
  }
  return centers.map((c, i) => ({ c, n: counts[i] })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n).map((x) => toHex(x.c));
}

/** Из многих цветов выбрать n самых непохожих: первый — самый частый, дальше каждый раз
 *  самый далёкий от уже выбранных (редкие крупинки — меньше 1% фото — не берём). */
function distinct(cols: { hex: string; n: number }[], n: number, total: number): string[] {
  const pool = cols.filter((c) => c.n / total >= 0.01);
  const src = pool.length >= n ? pool : cols;
  const dist = (a: string, b: string) => { const x = toRgb(a), y = toRgb(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
  const out = [src[0].hex];
  while (out.length < Math.min(n, src.length)) {
    let best = '', bd = -1;
    for (const c of src) {
      if (out.includes(c.hex)) continue;
      const d = Math.min(...out.map((o) => dist(o, c.hex))) * (1 + Math.log10(1 + (100 * c.n) / total) * 0.15);
      if (d > bd) { bd = d; best = c.hex; }
    }
    out.push(best);
  }
  while (out.length < n) out.push(out[out.length - 1]);
  return out;
}

/** 6 главных цветов фото (uri файла из галереи). */
export async function colorsFromPhoto(uri: string): Promise<string[]> {
  const ctx = ImageManipulator.manipulate(uri);
  ctx.resize({ width: 64 });
  const img = await ctx.renderAsync();
  const res = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.9, base64: true });
  if (!res.base64) throw new Error('Не удалось прочитать фото');
  const { data, width, height } = jpeg.decode(base64ToBytes(res.base64), { useTArray: true });
  const px: RGB[] = [];
  for (let i = 0; i < width * height; i++) px.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  // 12 групп по похожести, из них 6 самых непохожих друг на друга
  const groups = kmeans(px, 12);
  const counts = new Map<string, number>();
  for (const p of px) {
    let best = groups[0], bd = Infinity;
    for (const g of groups) { const c = toRgb(g); const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2 + (p[2] - c[2]) ** 2; if (d < bd) { bd = d; best = g; } }
    counts.set(best, (counts.get(best) || 0) + 1);
  }
  return distinct(groups.map((hex) => ({ hex, n: counts.get(hex) || 0 })), 6, px.length);
}
