// Модель данных приложения

export type Song = {
  id: string;
  title: string;
  artist: string;
  key: string;          // аккорды/тональность свободным текстом: «Am-G-Em-C»
  instr: 'Guitar' | 'Piano' | 'Both';
  lyrics: string;
  cover: string;        // URL или data:image… ('' — берётся обложка плейлиста)
  playlistId: string;   // '' — без плейлиста
};

export type Playlist = {
  id: string;
  name: string;
  desc: string;
  emoji: string;
  color: string;
  img: string;          // data:image… или ''
};

export type Background =
  | { type: 'none' }
  | { type: 'color'; value: string }
  | { type: 'image'; uri: string }
  | { type: 'palette'; colors: string[] };   // 4 цвета палитры («Настройки» → «Палитры»)

export type Prefs = {
  bg: Background;
  overlay: number;      // 50…90, как ползунок на сайте
  zoom: number;         // 1…3
  speed: number;        // 1…10
};

export type AppState = {
  playlists: Playlist[];
  songs: Song[];
  favs: string[];       // id песен в «Избранном», по порядку
  favColors: Record<string, string>; // цвет сердечка песни (нет записи — белое)
  history: string[];    // история поиска
  prefs: Prefs;
};

/** Найденная в интернете песня (ещё не сохранена). */
export type FoundSong = {
  title: string;
  artist: string;
  lyrics: string;
  cover: string;
};
