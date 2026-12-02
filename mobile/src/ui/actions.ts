// Действия с подтверждением, общие для нескольких экранов

import { Alert } from 'react-native';
import * as Clipboard from 'expo-clipboard';

import { deletePlaylist, deleteSong, getPlaylist, getSong, getState, playlistSongs } from '../store/store';
import { getNav, goBack } from '../nav/nav';
import { pluralSongs } from '../utils/misc';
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
        toast('Песня удалена');
      },
    },
  ]);
}

export function confirmDeletePlaylist(id: string) {
  const pl = getPlaylist(id);
  if (!pl) return;
  const cnt = playlistSongs(getState(), pl).length;
  Alert.alert(`Удалить плейлист «${pl.name}»?`, cnt ? `${pluralSongs(cnt)} останутся в репертуаре` : undefined, [
    { text: 'Отмена', style: 'cancel' },
    { text: 'Удалить', style: 'destructive', onPress: () => { deletePlaylist(id); toast('Плейлист удалён'); } },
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
