// Строки списков: плейлист и песня

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';

import type { Playlist, Song } from '../types';
import { pluralSongs } from '../utils/misc';
import { C } from './theme';
import { IconBtn, PlaylistCover, SongCover } from './common';

export const PL_ROW_H = 82;
export const SONG_ROW_H = 72;

const buzz = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

export function PlaylistRow({ pl, count, onPress, onLongPress, onCopy, onDelete, handle }: {
  pl: Playlist; count: number; onPress: () => void; onLongPress: () => void;
  onCopy: () => void; onDelete: () => void; handle?: ReactNode;
}) {
  const desc = [pl.desc, count ? pluralSongs(count) : ''].filter(Boolean).join(' · ');
  return (
    <Pressable
      style={({ pressed }) => [styles.row, { height: PL_ROW_H }, pressed && styles.pressed]}
      onPress={onPress}
      onLongPress={() => { buzz(); onLongPress(); }}
      delayLongPress={500}
    >
      <PlaylistCover pl={pl} />
      <View style={styles.info}>
        <Text style={styles.plName} numberOfLines={1}>{pl.name}</Text>
        {desc ? <Text style={styles.sub} numberOfLines={2}>{desc}</Text> : null}
      </View>
      <IconBtn name="copy-outline" size={18} onPress={onCopy} />
      <IconBtn name="trash-outline" size={19} color={C.red} onPress={onDelete} />
      {handle ?? <Text style={styles.arr}>›</Text>}
    </Pressable>
  );
}

export function SongRow({ song, pl, fav, onPress, onLongPress, onDelete, handle }: {
  song: Song; pl?: Playlist; fav: boolean; onPress: () => void; onLongPress: () => void;
  onDelete: () => void; handle?: ReactNode;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.row, { height: SONG_ROW_H }, pressed && styles.pressed]}
      onPress={onPress}
      onLongPress={() => { buzz(); onLongPress(); }}
      delayLongPress={500}
    >
      <SongCover song={song} pl={pl} />
      <View style={styles.info}>
        <Text style={styles.songName} numberOfLines={1}>{song.title}{fav ? ' ♥' : ''}</Text>
        {song.artist ? <Text style={styles.sub} numberOfLines={1}>{song.artist}</Text> : null}
      </View>
      <IconBtn name="trash-outline" size={19} color={C.red} onPress={onDelete} />
      {handle ?? <Text style={styles.arr}>›</Text>}
    </Pressable>
  );
}

export const Separator = () => <View style={styles.sep} />;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  pressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  info: { flex: 1, minWidth: 0 },
  plName: { color: C.text, fontSize: 16, fontWeight: '600' },
  songName: { color: C.text, fontSize: 16, fontWeight: '500' },
  sub: { color: C.text3, fontSize: 13, marginTop: 3, lineHeight: 17 },
  arr: { color: C.text3, fontSize: 22, fontWeight: '300', paddingLeft: 4 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.sep },
});
