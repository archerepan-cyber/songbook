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
  /** Рамка обложки-GIF (доли ширины/высоты исходника). GIF не режется — иначе пропадёт
   *  анимация; обложка показывается «через окошко». Нет — картинка показывается целиком. */
  imgCrop?: ImgCrop;
  /** Для обложки-GIF: неподвижный первый кадр (уже обрезанный, маленький). Его показывают
   *  песни плейлиста — десятки крутящихся GIF в списке тормозили листание. */
  imgStill?: string;
  /** Для обложки-GIF: маленькая (~128 px) обрезанная копия с анимацией — для строк песен
   *  и мелких обложек. Исходник в каждой строке съедал память (iOS закрывала приложение). */
  imgThumb?: string;
  /** По какой рамке сделаны imgThumb/imgStill (JSON imgCrop) — не совпадает с imgCrop → переделать. */
  imgCopiesKey?: string;
};

export type ImgCrop = { x: number; y: number; w: number; h: number };

export type Background =
  | { type: 'none' }
  | { type: 'color'; value: string }
  | { type: 'image'; uri: string }
  | { type: 'scheme' };   // фон из «Цветов с фото» (prefs.scheme.colors.bg)

/** «Цвета с фото»: 6 цветов, вытянутых из фото, и цвет каждой части приложения. */
export type ColorScheme = {
  photo: string[];
  colors: Record<string, string>;   // ключи — RoleKey из src/ui/scheme.ts
};

export type Prefs = {
  bg: Background;
  overlay: number;      // 50…90, как ползунок на сайте
  zoom: number;         // 1…3
  speed: number;        // 1/3…10 (бегунок: деление / 3)
  playBtn?: { x: number; y: number; size: number }; // кнопка ▶/■ в песне: центр (доли экрана) и размер
  scheme?: ColorScheme | null;   // свои цвета частей приложения (нет — стандартные)
  size?: 0 | 1 | 2;     // «Настройки → Размер»: 0 — Меньше (список), 1 — Больше (по 2 в ряд), 2 — Больше ×2 (по 1)
  big?: boolean;        // старая версия настройки (= size 1)
  chordsInText?: boolean; // экран песни: true — «Текст с аккордами» (строки аккордов над словами), нет — «без аккордов»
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
