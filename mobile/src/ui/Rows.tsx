// Строки списков: плейлист и песня

import { useRef, type ReactNode } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import type { Playlist, Song } from '../types';
import { pluralSongs } from '../utils/misc';
import { C, themed } from './theme';
import { guard, onSwipeStart } from '../nav/swipe';
import { PlaylistCover, SongCover } from './common';

/** Лёгкий щелчок на каждый тап по строке */
const buzz = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
const click = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

/**
 * Строка, которая отзывается на касание как на сайте:
 * песня — сжимается до 0,96 и подсвечивается, плейлист — сжимается до 0,97
 * и бледнеет. Удержание (меню, перетаскивание) — в ReorderList.
 */
function PressRow({ kind, onPress, onLongPress, handle, children }: {
  kind: 'song' | 'pl'; onPress: () => void; onLongPress: () => void; handle?: ReactNode; children: ReactNode;
}) {
  const v = useRef(new Animated.Value(0)).current; // 0 — отпущено, 1 — нажато
  const go = (to: number) => Animated.timing(v, {
    toValue: to, duration: to ? 100 : kind === 'song' ? 200 : 100, easing: Easing.ease, useNativeDriver: true,
  }).start();
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1, kind === 'song' ? 0.96 : 0.97] });
  const opacity = kind === 'pl' ? v.interpolate({ inputRange: [0, 1], outputRange: [1, 0.8] }) : 1;
  // Палец пошёл вбок (свайп экрана) — строка сразу «отжимается»
  const unsub = useRef<(() => void) | null>(null);
  const pressIn = () => { go(1); unsub.current?.(); unsub.current = onSwipeStart(() => { v.stopAnimation(); v.setValue(0); }); };
  const pressOut = () => { unsub.current?.(); unsub.current = null; go(0); };
  return (
    <View style={styles.row}>
      {kind === 'song' ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pressed, { opacity: v }]} /> : null}
      <Pressable style={styles.flex} onPress={guard(() => { click(); onPress(); })} onLongPress={guard(() => { buzz(); onLongPress(); })} delayLongPress={500} onPressIn={pressIn} onPressOut={pressOut}>
        <Animated.View style={[styles.inner, { paddingRight: handle ? 0 : 20, opacity, transform: [{ scale }] }]}>
          {children}
          {handle ? null : <Text style={styles.arr}>›</Text>}
        </Animated.View>
      </Pressable>
      {/* «≡» — отдельно от нажимаемой части строки, чтобы не спорить с нажатием */}
      {handle ? <View style={styles.handleBox}>{handle}</View> : null}
    </View>
  );
}

export function PlaylistRow({ pl, count, onPress, onLongPress, onCopy, onDelete, handle }: {
  pl: Playlist; count: number; onPress: () => void; onLongPress: () => void; onCopy: () => void; onDelete: () => void; handle?: ReactNode;
}) {
  const desc = [pl.desc, count ? pluralSongs(count) : ''].filter(Boolean).join(' · ');
  return (
    <PressRow kind="pl" onPress={onPress} onLongPress={onLongPress} handle={handle}>
      <PlaylistCover pl={pl} />
      <View style={styles.info}>
        <Text style={styles.plName} numberOfLines={1}>{pl.name}</Text>
        {desc ? <Text style={styles.sub}>{desc}</Text> : null}
      </View>
      <Pressable hitSlop={6} onPress={guard(onCopy)} style={({ pressed }) => [styles.copyBtn, pressed && { opacity: 0.5 }]}>
        <Feather name="copy" size={17} color={C.text3} />
      </Pressable>
      <DelBtn onPress={onDelete} />
    </PressRow>
  );
}

export function SongRow({ song, pl, fav, favColor, onPress, onLongPress, onDelete, handle }: {
  song: Song; pl?: Playlist; fav: boolean; favColor?: string; onPress: () => void; onLongPress: () => void; onDelete: () => void; handle?: ReactNode;
}) {
  return (
    <PressRow kind="song" onPress={onPress} onLongPress={onLongPress} handle={handle}>
      <SongCover song={song} pl={pl} size={62} />
      {/* Место под сердечко есть у всех песен — при отметке название и исполнитель не сдвигаются */}
      <View style={styles.songInfo}>
        <View style={styles.heartCol}>
          {fav ? <Text style={[styles.songName, { color: favColor || C.text }]}>♥</Text> : null}
        </View>
        <View style={styles.info}>
          <Text style={styles.songName} numberOfLines={1}>{song.title}</Text>
          {song.artist ? <Text style={[styles.sub, { marginTop: 2 }]}>{song.artist}</Text> : null}
        </View>
      </View>
      <DelBtn onPress={onDelete} />
    </PressRow>
  );
}

/** Корзина как на сайте — эмодзи 🗑, слегка приглушённая */
function DelBtn({ onPress }: { onPress: () => void }) {
  return (
    <Pressable hitSlop={6} onPress={guard(onPress)} style={({ pressed }) => [styles.delBtn, { opacity: pressed ? 1 : 0.75, transform: [{ scale: pressed ? 1.15 : 1 }] }]}>
      <Text style={styles.delTxt}>🗑</Text>
    </Pressable>
  );
}

export const Separator = () => <View style={styles.sep} />;

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  flex: { flex: 1 },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 20, paddingVertical: 10 },
  handleBox: { paddingRight: 20 },
  pressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  info: { flex: 1, minWidth: 0 },
  songInfo: { flex: 1, minWidth: 0, flexDirection: 'row' },
  // Сердечко по центру своего места, зазор до картинки и до названия одинаковый — 7
  heartCol: { width: 14, marginLeft: -7, marginRight: 7, alignItems: 'center' },
  plName: { color: C.text, fontSize: 16, fontWeight: '600' },
  songName: { color: C.text, fontSize: 16, fontWeight: '600' },
  sub: { color: C.text3, fontSize: 13, marginTop: 3, lineHeight: 17.5 },
  copyBtn: { paddingVertical: 6, paddingHorizontal: 4 },
  delBtn: { paddingVertical: 6, paddingLeft: 8, paddingRight: 2 },
  delTxt: { fontSize: 20, lineHeight: 24 },
  arr: { color: C.text3, fontSize: 18, fontWeight: '300', paddingLeft: 4 },
  sep: { height: StyleSheet.hairlineWidth, backgroundColor: C.sep },
}));
