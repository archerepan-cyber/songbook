// Стартовые данные — видны только при самом первом запуске
import type { AppState } from '../types';

export const FAV_ID = 'pfav';
export const FAV_NAME = 'Избранное';

export const DEFAULT_STATE: AppState = {
  playlists: [
    { id: 'p1', name: 'Рок', desc: 'Список с новыми композициями', emoji: '🎸', color: '#e8375a', img: '' },
    { id: 'p2', name: 'Популярные', desc: 'Список всех музыкантов и исполнителей', emoji: '🎤', color: '#ff6b35', img: '' },
    { id: 'p3', name: 'Иностранные', desc: 'Песня для начинающих музыкантов', emoji: '🌍', color: '#0a84ff', img: '' },
    { id: 'p6', name: 'Лаунж', desc: 'Песни, которые часто играются на радио', emoji: '🎹', color: '#ff9f0a', img: '' },
    { id: 'p7', name: 'Танцевальные', desc: 'Музыка для танцев', emoji: '💃', color: '#ff375f', img: '' },
  ],
  // Свой демо-текст: чужие тексты в магазинное приложение класть нельзя
  songs: [
    {
      id: 's1', title: 'Пример песни', artist: 'Мой репертуар', key: 'Am-G-C-F', instr: 'Guitar',
      cover: '', playlistId: 'p1',
      lyrics: `[Куплет 1]
Am            G
Это пример, как выглядит песня
C                F
Строка с аккордами подсвечена голубым

[Припев]
Am           G
Нажми ✎, чтобы вставить свой текст
C              F
Или найди песню во вкладке «Поиск»

[Куплет 2]
Am            G
Нажми «Суфлёр» внизу экрана
C                F
И текст сам поедет вверх

[Финал]
Долгое нажатие на песню в списке —
перенос в плейлист или удаление`,
    },
  ],
  favs: [],
  favColors: {},
  history: [],
  prefs: { bg: { type: 'none' }, overlay: 50, zoom: 1, speed: 3 },
};
