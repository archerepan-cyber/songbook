// Цвета (с сайта) и тема, которая меняется от выбранного фона

import { createContext, useContext } from 'react';
import type { Prefs } from '../types';
import { lighten } from '../utils/misc';

export const C = {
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
} as const;

export const TAB_H = 50;

export type Theme = {
  bg: string; bg2: string; bg3: string; bg4: string;
  hasImage: boolean;
  overlayAlpha: number;   // затемнение поверх фона
};

/** Ползунок 50…90 → затемнение 0.53…0.85 (формула с сайта). */
export const overlayAlpha = (v: number) => 0.53 + ((v - 50) / 40) * 0.32;
export const overlayLabel = (v: number) => Math.round(((v - 50) / 40) * 100);

export function themeFromPrefs(prefs: Prefs): Theme {
  const bg = prefs.bg;
  if (bg.type === 'color') {
    return {
      bg: bg.value, bg2: lighten(bg.value, 8), bg3: lighten(bg.value, 16), bg4: lighten(bg.value, 24),
      hasImage: false, overlayAlpha: overlayAlpha(prefs.overlay),
    };
  }
  return { bg: C.bg, bg2: C.bg2, bg3: C.bg3, bg4: C.bg4, hasImage: bg.type === 'image', overlayAlpha: bg.type === 'image' ? overlayAlpha(prefs.overlay) : 0 };
}

export const ThemeContext = createContext<Theme>(themeFromPrefs({ bg: { type: 'none' }, overlay: 50, zoom: 1, speed: 3 }));
export const useTheme = () => useContext(ThemeContext);
