// Палитра из 4 цветов → цвета всего приложения.
// Самый тёмный → фон, самый светлый → названия, из двух оставшихся
// более насыщенный → акцент (значки, кнопки, аккорды), второй → подписи («серый»).
// Каждый цвет при необходимости подтягивается, чтобы текст читался
// (контраст по WCAG: 1 — одинаковые цвета, 21 — чёрное на белом).

type RGB = [number, number, number];

const toRgb = (hex: string): RGB => {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;
};
const toHex = (c: RGB) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');

/** Смешать два цвета: t = 0 → a, t = 1 → b. */
export const mix = (a: string, b: string, t: number) => {
  const x = toRgb(a), y = toRgb(b);
  return toHex([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB);
};

/** hex + прозрачность → rgba(...) */
export const alpha = (hex: string, a: number) => {
  if (!hex.startsWith('#')) return hex;
  const [r, g, b] = toRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
};

const lum = (hex: string) => {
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

/** Двигать цвет к target маленькими шагами, пока контраст с bg не станет ≥ min. */
function ensure(color: string, bg: string, min: number, target: string) {
  let c = color;
  for (let t = 0.05; contrast(c, bg) < min && t <= 1; t += 0.05) c = mix(color, target, t);
  return c;
}

// HSL — чтобы светлеть, не теряя насыщенности (смешивание с белым делает цвет «грязным»)
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = toRgb(hex).map((v) => v / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function fromHsl(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([r, g, b].map((v) => (v + m) * 255) as RGB);
}
/** Поднимать светлоту (оттенок и насыщенность те же), пока контраст с bg не станет ≥ min. */
function brighten(color: string, bg: string, min: number) {
  const [h, s, l0] = toHsl(color);
  let c = color;
  for (let l = l0; contrast(c, bg) < min && l < 0.97; l += 0.02) c = fromHsl(h, s, l);
  return ensure(c, bg, min, '#ffffff');
}

export type Colors = {
  bg: string; bg2: string; bg3: string; bg4: string;
  text: string; text2: string; text3: string;
  accent: string; accent2: string; onAccent: string;
  red: string; section: string; chord: string; playing: string;
  sep: string; tabbar: string; tabOff: string;
};

export function paletteColors(pal: string[]): Colors {
  const byLum = [...pal].sort((a, b) => lum(a) - lum(b));
  // Фон: самый тёмный, но не светлее «тёмной темы» — иначе текст не прочитать
  let bg = byLum[0];
  for (let t = 0.05; lum(bg) > 0.03 && t <= 1; t += 0.05) bg = mix(byLum[0], '#000000', t);

  const text = brighten(byLum[3], bg, 9);
  const [m1, m2] = [byLum[1], byLum[2]];
  const [accentRaw, neutralRaw] = chroma(m1) > chroma(m2) ? [m1, m2] : [m2, m1];

  const accent = brighten(accentRaw, bg, 4.5);
  const text2 = ensure(brighten(neutralRaw, bg, 4.5), bg, 6, text);
  // Третий уровень (подписи, неактивное) — между подписью и фоном, но читаемый
  let text3 = mix(text2, bg, 0.35);
  text3 = ensure(text3, bg, 4.5, text);
  const tabOff = ensure(mix(text, bg, 0.55), bg, 3, text);

  const onAccent = contrast(accent, '#ffffff') >= contrast(accent, '#111111') ? '#ffffff' : '#111111';

  return {
    bg,
    // Поверхности (карточки, кнопки, шторки) — фон, чуть подкрашенный подписью
    bg2: mix(bg, text2, 0.08), bg3: mix(bg, text2, 0.15), bg4: mix(bg, text2, 0.23),
    text, text2, text3,
    accent, accent2: accent, onAccent,
    red: '#ff453a',
    section: text2, chord: accent, playing: accent,
    sep: alpha(text, 0.12),
    tabbar: alpha(mix(bg, '#000000', 0.3), 0.97),
    tabOff,
  };
}
