// Строки списков: плейлист и песня

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import type { Playlist, Song } from '../types';
import { pluralSongs } from '../utils/misc';
import { C } from './theme';
import { guard } from '../nav/swipe';
import { PlaylistCover, SongCover } from './common';

const buzz = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
/** Лёгкий щелчок на каждый тап по строке */
const click = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

export function PlaylistRow({ pl, count, onPress, onLongPress, onCopy, onDelete, handle }: {
  pl: Playlist; count: number; onPress: () => void; onLongPress: () => void;
  onCopy: () => void; onDelete: () => void; handle?: ReactNode;
}) {
  const desc = [pl.desc, count ? pluralSongs(count) : ''].filter(Boolean).join(' · ');
  return (
    <Pressable
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={guard(() => { click(); onPress(); })}
      onLongPress={guard(() => { buzz(); onLongPress(); })}
      delayLongPress={500}
    >
      <PlaylistCover pl={pl} />
      <View style={styles.info}>
        <Text style={styles.plName} numberOfLines={1}>{pl.name}</Text>
        {desc ? <Text style={styles.sub}>{desc}</Text> : null}
      </View>
      <Pressable hitSlop={6} onPress={guard(onCopy)} style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.5 }]}>
        <Feather name="copy" size={17} color={C.text3} />
      </Pressable>
      <DelBtn onPress={onDelete} />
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
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      onPress={guard(() => { click(); onPress(); })}
      onLongPress={guard(() => { buzz(); onLongPress(); })}
      delayLongPress={500}
    >
      <SongCover song={song} pl={pl} />
      <View style={styles.info}>
        <Text style={styles.songName} numberOfLines={1}>{song.title}{fav ? ' ♥' : ''}</Text>
        {song.artist ? <Text style={[styles.sub, { marginTop: 2 }]}>{song.artist}</Text> : null}
      </View>
      <DelBtn onPress={onDelete} />
      {handle ?? <Text style={styles.arr}>›</Text>}
    </Pressable>
  );
}

/** Корзина как на сайте — эмодзи 🗑, слегка приглушённая */
function DelBtn({ onPress }: { onPress: () => void }) {
  return (
    <Pressable hitSlop={6} onPress={guard(onPress)} style={({ pressed }) => [styles.delBtn, { opacity: pressed ? 1 : 0.75 }]}>
      <Text style={styles.delTxt}>🗑</Text>
    </Pressable>
  );
}

export const Separator = () => <View style={styles.sep} />;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  pressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  info: { flex: 1, minWidth: 0 },
  plName: { color: C.text, fontSize: 16, fontWeight: '600' },
  songName: { color: C.text, fontSize: 16, fontWeight: '500' },
  sub: { color: C.text3, fontSize: 13, marginTop: 3, lineHeight: 17.5 },
  copyBtn: { paddingVertical: 6, paddingHorizontal: 4 },
  delBtn: { paddingVertical: 6, paddingLeft: 8, paddingRight: 2 },
  delTxt: { fontSize: 20, lineHeight: 24 },
  arr: { color: C.text3, fontSize: 18, fontWeight: '300', paddingLeft: 4 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.sep },
});
