// Действия с подтверждением, общие для нескольких экранов

import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { deletePlaylist, deleteSong, getPlaylist, getSong, getState, playlistSongs, toggleFav } from '../store/store';
import { getNav, goBack } from '../nav/nav';
import { pluralSongs } from '../utils/misc';
import { FAV_ID } from '../data/defaults';
import { toast } from './Toast';

export function confirmDeleteSong(id: string) {
  const song = getSong(id);
  if (!song) return;
  Alert.alert('Удалить эту песню?', song.title, [
    { text: 'Отмена', style: 'cancel' },
    {
      text: 'Удалить', style: 'destructive',
      onPress: () => {
        const nav = getNav();
        if (nav.screen === 'detail' && nav.songId === id) goBack();
        deleteSong(id);
        // ждём, пока окно подтверждения закроется и песня уйдёт с экрана
        setTimeout(() => toast('Песня удалена', 'center'), 400);
      },
    },
  ]);
}

/** В «Избранном» крестик убирает песню только из избранного (снимает сердечко), в репертуаре она остаётся. */
export function confirmUnfav(id: string) {
  const song = getSong(id);
  if (!song) return;
  Alert.alert('Убрать из избранного?', song.title, [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Убрать', style: 'destructive', onPress: () => { if (getState().favs.includes(id)) toggleFav(id); toast('Удалено из избранного', 'center'); } },
  ]);
}

export function confirmDeletePlaylist(id: string) {
  const pl = getPlaylist(id);
  if (!pl) return;
  const cnt = playlistSongs(getState(), pl).length;
  const msg = pl.id === FAV_ID
    ? (cnt ? `Сердечки снимутся, ${pluralSongs(cnt)} останутся в репертуаре` : undefined)
    : (cnt ? `${pluralSongs(cnt)} останутся в репертуаре` : undefined);
  Alert.alert(`Удалить плейлист «${pl.name}»?`, msg, [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Удалить', style: 'destructive', onPress: () => { deletePlaylist(id); setTimeout(() => toast('Плейлист удалён', 'center'), 400); } },
  ]);
}

export async function copyText(text: string) {
  await Clipboard.setStringAsync(text);
  toast('Скопировано ✓', 'center');
}

export function copyPlaylist(id: string) {
  const pl = getPlaylist(id);
  if (!pl) return;
  const list = playlistSongs(getState(), pl);
  if (!list.length) { toast('Нет песен', 'center'); return; }
  copyText(`${pl.name}\n${list.map((s, i) => `${i + 1}. ${s.title}`).join('\n')}`);
}

export function copyRepertoire() {
  const songs = getState().songs;
  if (!songs.length) { toast('Нет песен', 'center'); return; }
  copyText('Весь репертуар\n' + songs.map((s, i) => `${i + 1}. ${s.title}`).join('\n'));
}
