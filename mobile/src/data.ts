// Seed data: playlists from index.html defPL; songs are original demo text
// (shipping third-party lyrics in a store app is a copyright problem).
//
// NOTE ON THE MODEL: the web app links songs to playlists by NAME (song.playlist = 'Рок')
// and implements favourites by duplicating the whole song row with a '__fav__' id prefix.
// Both are carried over here ONLY so the prototype matches what you see today.
// The real port replaces them with playlist_id FKs + a join table — see MOBILE_APP_PLAN.md §1.

export type Song = {
  id: string;
  title: string;
  artist: string;
  key: string; // free text, e.g. 'Am-G-Em-C' — never parsed
  instr: 'Guitar' | 'Piano' | 'Both';
  playlist: string; // playlist NAME, not id (see above)
  lyrics: string;
};

export type Playlist = {
  id: string;
  name: string;
  desc: string;
  emoji: string;
  color: string;
};

export const PLAYLISTS: Playlist[] = [
  { id: 'p1', name: 'Рок', desc: 'Список с новыми композициями', emoji: '🎸', color: '#e8375a' },
  { id: 'p2', name: 'Популярные', desc: 'Список всех музыкантов и исполнителей', emoji: '🎤', color: '#ff6b35' },
  { id: 'p3', name: 'Иностранные', desc: 'Песня для начинающих музыкантов', emoji: '🌍', color: '#0a84ff' },
  { id: 'p4', name: 'Новый Плейлист 1', desc: 'Песни, которые часто звучат на каналах', emoji: '🎵', color: '#30d158' },
  { id: 'p5', name: 'Новый Плейлист 2', desc: 'Музыка для маленьких детей', emoji: '🎀', color: '#bf5af2' },
  { id: 'p6', name: 'Лаунж', desc: 'Песни, которые часто играются на радио', emoji: '🎹', color: '#ff9f0a' },
  { id: 'p7', name: 'Танцевальные', desc: 'Список всех музыкантов, играющих на органе', emoji: '💃', color: '#ff375f' },
];

export const SONGS: Song[] = [
  {
    id: 's1',
    title: 'Пример: дорога домой',
    artist: 'Мой репертуар',
    key: 'Am-G-C-F',
    instr: 'Guitar',
    playlist: 'Рок',
    lyrics: `[Куплет 1]
Am            G
Это пример, как выглядит песня
C                F
Строка с аккордами подсвечена голубым

[Припев]
Am           G
А текст под ней — обычным белым
C              F
Чтобы со сцены было видно сразу

[Куплет 2]
Am            G
Нажми «Суфлёр» внизу экрана
C                F
И текст сам поедет вверх`,
  },
  {
    id: 's2',
    title: 'Пример: медленная',
    artist: 'Мой репертуар',
    key: 'G-D-Em-C',
    instr: 'Guitar',
    playlist: 'Популярные',
    lyrics: `[Куплет]
G                    D
Для медленной песни поставь
Em              C
Скорость суфлёра поменьше

[Припев]
G        D       Em     C
Плюс и минус — внизу справа`,
  },
  {
    id: 's3',
    title: 'Пример: пианино',
    artist: 'Мой репертуар',
    key: 'Dm-Bb-F-C',
    instr: 'Piano',
    playlist: 'Лаунж',
    lyrics: `[Тема]
Dm              Bb
Песня без аккордов в тексте
F               C
Тоже читается нормально

[Кода]
Последняя строка`,
  },
];

/**
 * Russian plural forms: песня / песни / песен.
 *
 * Hand-rolled, exactly as index.html does it — NOT Intl.PluralRules.
 * Hermes ships no Intl.PluralRules, so `new Intl.PluralRules(...)` is `new undefined()`,
 * which throws "Cannot read property 'prototype' of undefined" at module load and takes
 * the whole runtime down before render. The web app's approach was right.
 */
export function songCount(n: number): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  let word: string;
  if (mod10 === 1 && mod100 !== 11) word = 'песня';
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) word = 'песни';
  else word = 'песен';
  return `${n} ${word}`;
}
