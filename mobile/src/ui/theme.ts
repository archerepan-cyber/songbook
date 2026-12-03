// Цвета (с сайта) и тема, которая меняется от выбранного фона

import { createContext, useContext } from 'react';
import type { Prefs } from '../types';
import { lighten } from '../utils/misc';
import { ROLES, contrast, mix, solid, type RoleKey, type SchemeColors } from './scheme';

export type Colors = {
  bg: string; bg2: string; bg3: string; bg4: string;
  text: string; text2: string; text3: string;
  accent: string; accent2: string; onAccent: string;
  red: string; section: string; chord: string; playing: string;
  sep: string; tabbar: string; tabOff: string;
  searchText: string; searchHint: string;
  chordBar: string;       // аккорды на панели над текстом песни
};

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
  searchText: '#ffffff',               // текст в поле поиска
  searchHint: 'rgba(235,235,245,0.6)', // подсказка в поле поиска («Поиск»…)
  chordBar: '#0a84ff',                 // аккорды на панели суфлёра (как акцент)
};

/** Текущие цвета приложения. Меняются, когда заданы «Цвета с фото» (setColors). */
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
  search: string;         // фон поля поиска
  colors: Colors;         // все цвета (с «Цветами с фото» — свои)
  hasImage: boolean;
  overlayAlpha: number;   // затемнение поверх фона
};

/** Ползунок 50…90 → затемнение 0.53…0.85 (формула с сайта). */
export const overlayAlpha = (v: number) => 0.53 + ((v - 50) / 40) * 0.32;
export const overlayLabel = (v: number) => Math.round(((v - 50) / 40) * 100);

/** Свои цвета частей приложения поверх стандартных. */
function schemeToColors(c: SchemeColors): Colors {
  const onAccent = contrast(c.accent, '#ffffff') >= contrast(c.accent, '#111111') ? '#ffffff' : '#111111';
  return {
    bg: c.bg, bg2: mix(c.bg, c.surface, 0.55), bg3: c.surface, bg4: mix(c.surface, c.text, 0.12),
    text: c.text, text2: c.text2, text3: c.text3,
    accent: c.accent, accent2: c.accent, onAccent,
    red: DEFAULT_COLORS.red, section: c.section, chord: c.chord, playing: c.accent,
    sep: c.sep, tabbar: c.tabbar, tabOff: c.tabOff,
    searchText: c.searchText, searchHint: c.searchHint ?? mix(c.searchText, c.search, 0.4),   // ?? — сохранённые раньше без подсказки
    chordBar: c.chord,
  };
}

export function themeFromPrefs(prefs: Prefs): Theme {
  const bg = prefs.bg;
  const sc = prefs.scheme ? (prefs.scheme.colors as SchemeColors) : null;
  const D = sc ? schemeToColors(sc) : DEFAULT_COLORS;
  // Поверхности: со своими цветами — из них, иначе как раньше
  const surf = (b2: string, b3: string, b4: string) =>
    sc ? { bg2: D.bg2, bg3: D.bg3, bg4: D.bg4 } : { bg2: b2, bg3: b3, bg4: b4 };

  if (bg.type === 'scheme' && sc) {
    // Фон из «Цветов с фото» уже тёмный, поэтому затемнение мягче: ползунок 50…90 → 0…0.6
    return { bg: sc.bg, ...surf('', '', ''), search: sc.search, colors: D, hasImage: false, overlayAlpha: ((prefs.overlay - 50) / 40) * 0.6 };
  }
  if (bg.type === 'color') {
    const s = surf(lighten(bg.value, 8), lighten(bg.value, 16), lighten(bg.value, 24));
    return { bg: bg.value, ...s, search: sc ? sc.search : s.bg3, colors: D, hasImage: false, overlayAlpha: overlayAlpha(prefs.overlay) };
  }
  const s = surf(DEFAULT_COLORS.bg2, DEFAULT_COLORS.bg3, DEFAULT_COLORS.bg4);
  return {
    bg: DEFAULT_COLORS.bg, ...s, search: sc ? sc.search : s.bg3, colors: D,
    hasImage: bg.type === 'image', overlayAlpha: bg.type === 'image' ? overlayAlpha(prefs.overlay) : 0,
  };
}

/** Цвета всех частей приложения сейчас — свои, если заданы, иначе как выглядят стандартные. */
export function currentScheme(prefs: Prefs, t: Theme): SchemeColors {
  if (prefs.scheme) {
    const raw = prefs.scheme.colors as SchemeColors;
    const sc = raw.searchHint ? raw : { ...raw, searchHint: mix(raw.searchText, raw.search, 0.4) };
    // Фон потом выбрали обычный (цвет, картинка) — показываем настоящий
    return prefs.bg.type === 'scheme' ? sc : { ...sc, bg: t.bg };
  }
  const c = t.colors, bg = t.bg;
  const v: Record<RoleKey, string> = {
    bg, surface: solid(t.bg3, bg), search: solid(t.search, bg), searchText: solid(c.searchText, bg),
    searchHint: solid(c.searchHint, solid(t.search, bg)),
    text: solid(c.text, bg), text2: solid(c.text2, bg), text3: solid(c.text3, bg),
    accent: c.accent, chord: c.chordBar, section: c.section,
    tabbar: solid(c.tabbar, bg), tabOff: solid(c.tabOff, solid(c.tabbar, bg)), sep: solid(c.sep, bg),
  };
  return Object.fromEntries(ROLES.map((r) => [r.key, v[r.key]])) as SchemeColors;
}

/** Тема из настроек + применить её цвета ко всему приложению (вызывается в корне). */
export function applyTheme(prefs: Prefs): Theme {
  const t = themeFromPrefs(prefs);
  setColors(t.colors);
  return t;
}

export const ThemeContext = createContext<Theme>(themeFromPrefs({ bg: { type: 'none' }, overlay: 50, zoom: 1, speed: 3 }));
export const useTheme = () => useContext(ThemeContext);
