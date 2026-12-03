// Цвета (с сайта) и тема, которая меняется от выбранного фона

import { createContext, useContext } from 'react';
import type { Prefs } from '../types';
import { lighten } from '../utils/misc';
import { paletteColors, type Colors } from './palette';

/** Цвета по умолчанию (с сайта). */
export const DEFAULT_COLORS: Colors = {
  bg: '#121212',
  bg2: '#1c1c1e',
  bg3: '#2c2c2e',
  bg4: '#3a3a3c',
  text: '#ffffff',
  text2: 'rgba(235,235,245,0.8)',
  text3: 'rgba(235,235,245,0.6)',
  accent: '#0a84ff',
  accent2: '#30d158',
  red: '#ff453a',
  section: '#ff9f0a',
  chord: '#64d2ff',
  playing: '#1db954',
  sep: 'rgba(255,255,255,0.1)',
  onAccent: '#ffffff',                 // текст на кнопке цвета акцента
  tabbar: 'rgba(12,12,12,0.97)',       // нижняя панель вкладок
  tabOff: 'rgba(255,255,255,0.4)',     // невыбранная вкладка
};

/** Текущие цвета приложения. Меняются, когда выбрана палитра (setColors). */
export const C: Colors = { ...DEFAULT_COLORS };
let colorsVer = 0;
function setColors(next: Colors) {
  if ((Object.keys(next) as (keyof Colors)[]).every((k) => C[k] === next[k])) return;
  Object.assign(C, next);
  colorsVer++;
}

/** Стили, которые пересчитываются при смене цветов: const styles = themed(() => StyleSheet.create({...})). */
export function themed<T extends object>(make: () => T): T {
  let ver = -1;
  let cache = {} as T;
  const cur = () => { if (ver !== colorsVer) { cache = make(); ver = colorsVer; } return cache; };
  return new Proxy({} as T, {
    get: (_, k) => (cur() as Record<string | symbol, unknown>)[k],
    has: (_, k) => k in cur(),
    ownKeys: () => Reflect.ownKeys(cur()),
    getOwnPropertyDescriptor: (_, k) => ({ ...Reflect.getOwnPropertyDescriptor(cur(), k), configurable: true }),
  });
}

export const TAB_H = 50;

export type Theme = {
  bg: string; bg2: string; bg3: string; bg4: string;
  colors: Colors;         // все цвета (для палитры — свои)
  hasImage: boolean;
  overlayAlpha: number;   // затемнение поверх фона
};

/** Ползунок 50…90 → затемнение 0.53…0.85 (формула с сайта). */
export const overlayAlpha = (v: number) => 0.53 + ((v - 50) / 40) * 0.32;
export const overlayLabel = (v: number) => Math.round(((v - 50) / 40) * 100);

export function themeFromPrefs(prefs: Prefs): Theme {
  const bg = prefs.bg;
  if (bg.type === 'palette') {
    // Фон палитры уже подобран тёмным, поэтому затемнение мягче: ползунок 50…90 → 0…0.6
    // (на минимуме — фон палитры как есть). Тёмнее фон — текст только лучше читается.
    const c = paletteColors(bg.colors);
    return { bg: c.bg, bg2: c.bg2, bg3: c.bg3, bg4: c.bg4, colors: c, hasImage: false, overlayAlpha: ((prefs.overlay - 50) / 40) * 0.6 };
  }
  const D = DEFAULT_COLORS;
  if (bg.type === 'color') {
    return {
      bg: bg.value, bg2: lighten(bg.value, 8), bg3: lighten(bg.value, 16), bg4: lighten(bg.value, 24),
      colors: D, hasImage: false, overlayAlpha: overlayAlpha(prefs.overlay),
    };
  }
  return { bg: D.bg, bg2: D.bg2, bg3: D.bg3, bg4: D.bg4, colors: D, hasImage: bg.type === 'image', overlayAlpha: bg.type === 'image' ? overlayAlpha(prefs.overlay) : 0 };
}

/** Тема из настроек + применить её цвета ко всему приложению (вызывается в корне). */
export function applyTheme(prefs: Prefs): Theme {
  const t = themeFromPrefs(prefs);
  setColors(t.colors);
  return t;
}

export const ThemeContext = createContext<Theme>(themeFromPrefs({ bg: { type: 'none' }, overlay: 50, zoom: 1, speed: 3 }));
export const useTheme = () => useContext(ThemeContext);
