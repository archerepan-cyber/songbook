// Мелкие помощники

/** 1 песня, 2 песни, 5 песен, 21 песня… (Intl.PluralRules в Hermes нет) */
export function pluralSongs(n: number): string {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} песня`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return `${n} песни`;
  return `${n} песен`;
}

export const newId = (prefix: string) =>
  prefix + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

/** Осветляет hex-цвет на amount по каждому каналу. */
export function lighten(hex: string, amount: number): string {
  const ch = (i: number) => Math.min(255, parseInt(hex.slice(i, i + 2), 16) + amount);
  return '#' + [ch(1), ch(3), ch(5)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/** HSL → hex, для «своего цвета» фона. */
export function hslToHex(h: number, s: number, l: number): string {
  s /= 100; l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
