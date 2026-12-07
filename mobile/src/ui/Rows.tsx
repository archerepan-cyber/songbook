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
import { dotSize, dotStyle, useGrid } from './ReorderGrid';

/** Лёгкий щелчок на каждый тап по строке */
const buzz = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
const click = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

/**
 * Строка, которая отзывается на касание как на сайте:
 * песня — сжимается до 0,96 и подсвечивается, плейлист — сжимается до 0,97
 * и бледнеет. Удержание (меню, перетаскивание) — в ReorderList.
 */
function PressRow({ kind, onPress, onLongPress, handle, children, big, side }: {
  kind: 'song' | 'pl'; onPress: () => void; onLongPress: () => void; handle?: ReactNode; children: ReactNode;
  big?: { cover: number; cols: number }; side?: ReactNode; // big — крупный ярлык (картинка, ярлыков в ряду)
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
  const press = { onPress: guard(() => { click(); onPress(); }), onLongPress: guard(() => { buzz(); onLongPress(); }), delayLongPress: 500, onPressIn: pressIn, onPressOut: pressOut };
  const shade = kind === 'song' ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.pressed, { opacity: v }]} /> : null;
  // Крупный ярлык: картинка, под ней название; внутри картинки у правого края
  // столбиком ≡, копировать, удалить (кружки поверх картинки, вне нажимаемой части)
  if (big) return (
    <View>
      <Pressable {...press}>
        <Animated.View style={{ opacity, transform: [{ scale }] }}>
          {children}
          {kind === 'song' ? <Animated.View pointerEvents="none" style={[styles.bigShade, { width: big.cover, height: big.cover, opacity: v }]} /> : null}
        </Animated.View>
      </Pressable>
      <View style={[styles.bigSide, { height: big.cover, padding: big.cols === 1 ? 12 : 8 }]} pointerEvents="box-none">
        {handle}
        {side}
      </View>
    </View>
  );
  return (
    <View style={styles.row}>
      {shade}
      <Pressable style={styles.flex} {...press}>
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

/** size: 0 — строка списка, 1 — ярлык по 2 в ряд, 2 — ярлык по 1 в ряд */
export function PlaylistRow({ pl, count, onPress, onLongPress, onCopy, onDelete, handle, size = 0 }: {
  pl: Playlist; count: number; onPress: () => void; onLongPress: () => void; onCopy: () => void; onDelete: () => void; handle?: ReactNode; size?: number;
}) {
  const desc = [pl.desc, count ? pluralSongs(count) : ''].filter(Boolean).join(' · ');
  const cols = size === 2 ? 1 : 2;
  const { cover } = useGrid(cols);
  if (size) return (
    <PressRow kind="pl" big={{ cover, cols }} onPress={onPress} onLongPress={onLongPress} handle={handle}
      side={<><DotBtn cols={cols} onPress={onCopy}><Feather name="copy" size={cols === 1 ? 19 : 16} color="#fff" /></DotBtn><BigDel cols={cols} onPress={onDelete} /></>}>
      <PlaylistCover pl={pl} size={cover} radius={14} />
      <View style={[styles.bigInfo, { width: cover }]}>
        <Text style={styles.plName} numberOfLines={1}>{pl.name}</Text>
        {desc ? <Text style={styles.sub} numberOfLines={1}>{desc}</Text> : null}
      </View>
    </PressRow>
  );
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

export function SongRow({ song, pl, fav, favColor, onPress, onLongPress, onDelete, handle, size = 0 }: {
  song: Song; pl?: Playlist; fav: boolean; favColor?: string; onPress: () => void; onLongPress: () => void; onDelete: () => void; handle?: ReactNode; size?: number;
}) {
  const cols = size === 2 ? 1 : 2;
  const { cover } = useGrid(cols);
  if (size) return (
    <PressRow kind="song" big={{ cover, cols }} onPress={onPress} onLongPress={onLongPress} handle={handle} side={<BigDel cols={cols} onPress={onDelete} />}>
      <SongCover song={song} pl={pl} size={cover} radius={14} />
      <View style={[styles.bigInfo, { width: cover, flexDirection: 'row' }]}>
        <View style={styles.bigHeart}>
          {fav ? <Text style={[styles.songName, { color: favColor || C.text }]}>♥</Text> : null}
        </View>
        <View style={styles.info}>
          <Text style={styles.songName} numberOfLines={1}>{song.title}</Text>
          {song.artist ? <Text style={[styles.sub, { marginTop: 2 }]} numberOfLines={1}>{song.artist}</Text> : null}
        </View>
      </View>
    </PressRow>
  );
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

/** Кружок со значком внутри картинки крупного ярлыка */
function DotBtn({ cols, onPress, children }: { cols: number; onPress: () => void; children: ReactNode }) {
  return (
    <Pressable hitSlop={6} onPress={guard(onPress)} style={({ pressed }) => [dotStyle(cols), pressed && { opacity: 0.6, transform: [{ scale: 1.1 }] }]}>
      {children}
    </Pressable>
  );
}
const BigDel = ({ cols, onPress }: { cols: number; onPress: () => void }) => (
  <DotBtn cols={cols} onPress={onPress}><Text style={{ fontSize: dotSize(cols) * 0.5, lineHeight: dotSize(cols) * 0.62 }}>🗑</Text></DotBtn>
);

export const Separator = () => <View style={styles.sep} />;

const styles = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  flex: { flex: 1 },
  inner: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 20, paddingVertical: 10 },
  handleBox: { paddingRight: 20 },
  // Крупный ярлык: картинка и название слева, столбик значков справа на высоту картинки
  bigInfo: { marginTop: 8 },
  bigHeart: { width: 14, marginRight: 4, alignItems: 'center' },
  bigSide: { position: 'absolute', top: 0, right: 0, alignItems: 'center', justifyContent: 'space-between' },
  bigShade: { position: 'absolute', top: 0, left: 0, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.12)' },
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
