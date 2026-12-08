// Строки списков: плейлист и песня

import { createContext, memo, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle } from 'react-native';
import { sameStyle } from './common';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

import type { Playlist, Song } from '../types';
import { pluralSongs } from '../utils/misc';
import { C, themed } from './theme';
import { guard, onSwipeStart } from '../nav/swipe';
import { useIsScreen, type Screen } from '../nav/nav';
import { useReorderScroll } from './ReorderScroll';
import { CoverImage, PlaylistCover, SongCover } from './common';
import { dotSize, dotStyle, useGrid, useNear } from './ReorderGrid';

/** Лёгкий щелчок на каждый тап по строке */
const buzz = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
const click = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

/**
 * Строка, которая отзывается на касание как на сайте:
 * песня — сжимается до 0,96 и подсвечивается, плейлист — сжимается до 0,97
 * и бледнеет. Удержание 0,5 с — меню; перетаскивание за «≡» — в VirtualList / ReorderGrid.
 */
function PressRow({ kind, onPress, onLongPress, handle, children, big, side, info }: {
  kind: 'song' | 'pl'; onPress: () => void; onLongPress: () => void; handle?: ReactNode; children: ReactNode; info?: ReactNode;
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
      {/* Текст под картинкой — своя зона: тап открывает, удержание — бегущая строка */}
      {info}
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
      info={<MarqueeInfo width={cover} onPress={onPress} lines={[[pl.name, styles.plName], ...(desc ? [[desc, styles.sub]] as Line[] : [])]} />}
      side={<><DotBtn cols={cols} onPress={onCopy}><Feather name="copy" size={cols === 1 ? 19 : 16} color="#fff" /></DotBtn><BigDel cols={cols} onPress={onDelete} /></>}>
      <BigCover cover={cover} color={pl.color}><PlaylistCover pl={pl} size={cover} radius={14} /></BigCover>
    </PressRow>
  );
  return (
    <PressRow kind="pl" onPress={onPress} onLongPress={onLongPress} handle={handle}>
      <PlaylistCover pl={pl} />
      <View style={styles.info}>
        <Marquee text={pl.name} style={styles.plName} />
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
    <PressRow kind="song" big={{ cover, cols }} onPress={onPress} onLongPress={onLongPress} handle={handle} side={<BigDel cols={cols} onPress={onDelete} />}
      info={
        <MarqueeInfo
          width={cover} onPress={onPress}
          left={<View style={styles.bigHeart}>{fav ? <Text style={[styles.songName, { color: favColor || C.text }]}>♥</Text> : null}</View>}
          lines={[[song.title, styles.songName], ...(song.artist ? [[song.artist, [styles.sub, { marginTop: 2 }]]] as Line[] : [])]}
        />
      }>
      <BigCover cover={cover} color={pl?.color}><LiveSongCover song={song} pl={pl} size={cover} radius={14} /></BigCover>
    </PressRow>
  );
  return (
    <PressRow kind="song" onPress={onPress} onLongPress={onLongPress} handle={handle}>
      <LiveSongCover song={song} pl={pl} size={62} radius={10} />
      {/* Место под сердечко есть у всех песен — при отметке название и исполнитель не сдвигаются */}
      <View style={styles.songInfo}>
        <View style={styles.heartCol}>
          {fav ? <Text style={[styles.songName, { color: favColor || C.text }]}>♥</Text> : null}
        </View>
        <View style={styles.info}>
          <Marquee text={song.title} style={styles.songName} />
          {song.artist ? <Text style={[styles.sub, { marginTop: 2 }]}>{song.artist}</Text> : null}
        </View>
      </View>
      <DelBtn onPress={onDelete} />
    </PressRow>
  );
}

/**
 * Обложка песни. У плейлиста с GIF-обложкой GIF двигается у строк около видимой части
 * открытого экрана (видимая часть + 80 px сверху и снизу) — и во время прокрутки тоже.
 * Проверка — не чаще, чем каждые 24 px сдвига, и перерисовка только когда ответ меняется.
 * Неподвижный кадр лежит всегда, GIF — поверх него: пока GIF загружается, виден кадр,
 * поэтому ничего не мигает. Дальше от экрана — только кадр (десятки GIF тормозили листание).
 */
const LiveSongCover = memo(function LiveSongCover({ song, pl, size, radius }: { song: Song; pl?: Playlist; size: number; radius: number }) {
  const gif = !!pl?.imgStill && !!pl?.imgThumb && !song.cover;
  const screen = useContext(MarqueeScreenCtx);
  const active = useIsScreen(screen);
  const sc = useReorderScroll();
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const [near, setNear] = useState(false);
  const nearRef = useRef(false);
  useEffect(() => {
    if (!gif || !sc) return;
    let rowY = NaN; // верх строки в координатах списка (не зависит от прокрутки)
    let lastOff = -1e9;
    const check = (off: number, force = false) => {
      if (Number.isNaN(rowY)) return;
      if (!force && Math.abs(off - lastOff) < 24) return;
      lastOff = off;
      const { top, bottom } = sc.getEdges();
      const y = rowY - off + top;
      const v = y + size > top - 80 && y < bottom + 80;
      if (v !== nearRef.current) { nearRef.current = v; setNear(v); }
    };
    const measure = () => box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      if (!h) return;
      rowY = y - sc.getEdges().top + sc.getOffset();
      check(sc.getOffset(), true);
    });
    const t = setTimeout(measure, 50);
    const offSettle = sc.onSettle(measure);   // строки могли сдвинуться (удалили, переставили)
    const offPos = sc.onPos(check);
    return () => { clearTimeout(t); offSettle(); offPos(); };
  }, [gif, sc, size]);
  if (!gif || !pl) return <SongCover song={song} pl={pl} size={size} radius={radius} />;
  return (
    <View ref={box} collapsable={false} style={{ width: size, height: size }}>
      <SongCover song={song} pl={pl} size={size} radius={radius} />
      {near && active ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <CoverImage uri={pl.imgThumb!} crop={pl.imgCrop} size={size} radius={radius} />
        </View>
      ) : null}
    </View>
  );
});

/** Корзина как на сайте — эмодзи 🗑, слегка приглушённая */
function DelBtn({ onPress }: { onPress: () => void }) {
  return (
    <Pressable hitSlop={6} onPress={guard(onPress)} style={({ pressed }) => [styles.delBtn, { opacity: pressed ? 1 : 0.75, transform: [{ scale: pressed ? 1.15 : 1 }] }]}>
      <Text style={styles.delTxt}>🗑</Text>
    </Pressable>
  );
}

type Line = [string, StyleProp<TextStyle>];
const MQ_SPEED = 30;   // бегущая строка: пикселей в секунду
const MQ_GAP = 40;     // промежуток между концом текста и его началом, которое выплывает следом
const MQ_PAUSE = 1500; // после каждого круга текст стоит в начальном положении, чтобы его можно было прочитать
const MQ_START = 300;  // после остановки прокрутки (или открытия экрана) строка трогается почти сразу

/** Какой экран рисует списки (ListScreens): бегущие строки крутятся, только пока он открыт. */
export const MarqueeScreenCtx = createContext<Screen | null>(null);

/**
 * Строка в одну линию. Влезает — стоит на месте. Не влезает — бежит по кругу сама:
 * за последним словом через промежуток выплывает начало (текст нарисован дважды),
 * дойдя до исходного положения, стоит MQ_PAUSE и бежит снова.
 * Бежит, только если её экран открыт и сама строка видна (иначе стоит — не грузит iPhone).
 */
/** Не перерисовывается, пока текст и стиль те же (удаление другой песни её не трогает). */
export const Marquee = memo(MarqueeImpl, (a, b) => a.text === b.text && sameStyle(a.style, b.style));
function MarqueeImpl({ text, style }: { text: string; style: StyleProp<TextStyle> }) {
  const screen = useContext(MarqueeScreenCtx);
  const active = useIsScreen(screen);
  const sc = useReorderScroll();
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const boxW = useRef(0);
  const textW = useRef(0);
  const [over, setOver] = useState(0); // 0 — влезает, иначе ширина текста
  const [vis, setVis] = useState(!sc);
  const x = useRef(new Animated.Value(0)).current;

  // Одна перерисовка, и только если ответ «влезает / нет» поменялся
  const check = () => {
    const o = boxW.current > 0 && textW.current > boxW.current + 1 ? Math.ceil(textW.current) : 0;
    setOver((p) => (p === o ? p : o));
  };
  useEffect(() => {
    if (!sc || !over) return;
    const look = () => box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      const { top, bottom } = sc.getEdges();
      const v = h > 0 && y + h > top - 20 && y < bottom + 20;
      setVis((p) => (p === v ? p : v));
    });
    look();
    return sc.onSettle(look);
  }, [sc, over]);

  const run = over > 0 && vis && active;
  useEffect(() => {
    x.setValue(0);
    if (!run) return;
    const dist = over + MQ_GAP;
    const a = Animated.sequence([
      Animated.delay(MQ_START),
      Animated.loop(Animated.sequence([
        Animated.timing(x, { toValue: -dist, duration: (dist / MQ_SPEED) * 1000, easing: Easing.linear, useNativeDriver: true }),
        Animated.timing(x, { toValue: 0, duration: 0, useNativeDriver: true }),
        Animated.delay(MQ_PAUSE),
      ])),
    ]);
    a.start();
    return () => a.stop();
  }, [run, over, x]);

  return (
    <View ref={box} style={styles.mqBox} onLayout={(e) => { boxW.current = e.nativeEvent.layout.width; check(); }}>
      <Animated.View style={[styles.mqRow, { transform: [{ translateX: x }] }]}>
        <Text style={style} onLayout={(e) => { textW.current = e.nativeEvent.layout.width; check(); }}>{text}</Text>
        {over ? <Text style={[style, { marginLeft: MQ_GAP }]}>{text}</Text> : null}
      </Animated.View>
    </View>
  );
}

/** Название и подпись под картинкой крупного ярлыка: тап — открыть, длинное — бежит само. */
function MarqueeInfo({ width, lines, left, onPress }: { width: number; lines: Line[]; left?: ReactNode; onPress: () => void }) {
  return (
    <Pressable onPress={guard(() => { click(); onPress(); })} style={[styles.bigInfo, { width, flexDirection: 'row' }]}>
      {left}
      <View style={{ flex: 1, minWidth: 0 }}>
        {lines.map(([text, st], i) => <Marquee key={i} text={text} style={st} />)}
      </View>
    </Pressable>
  );
}

/** Картинка крупного ярлыка: далеко от экрана — просто цветной квадрат (бережём память iPhone) */
function BigCover({ cover, color, children }: { cover: number; color?: string; children: ReactNode }) {
  const near = useNear();
  if (near) return <>{children}</>;
  return <View style={{ width: cover, height: cover, borderRadius: 14, backgroundColor: color || C.bg4 }} />;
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
  mqBox: { overflow: 'hidden', alignSelf: 'stretch' },
  mqRow: { flexDirection: 'row', width: 4000 },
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
