// Экран песни: панель аккордов, текст, суфлёр, зум двумя пальцами, правка

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  type GestureResponderEvent, KeyboardAvoidingView, type LayoutChangeEvent, Platform, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKeepAwake } from 'expo-keep-awake';

import type { Song } from '../types';
import { getState, setFavColor, setPrefs, setPrefsQuiet, toggleFav, updateSong, useAppState } from '../store/store';
import { useNav } from '../nav/nav';
import { SwipeScrollView, setSwipeEditing, usePagerLock } from '../nav/swipe';
import { autoFormatLyrics, parseLyrics } from '../utils/lyrics';
import { clamp } from '../utils/misc';
import { C, TAB_H, useTheme, themed } from '../ui/theme';
import { alpha } from '../ui/scheme';
import { toast } from '../ui/Toast';
import { useFavWheel } from '../ui/FavWheel';
import { SpeedDial } from '../ui/SpeedDial';
import { PlayButton } from '../ui/PlayButton';

const ZOOM_MIN = 1, ZOOM_MAX = 3;
const PAD = 18; // отступ текста сверху

// Скорость суфлёра как на сайте: (speed × 0.08) px за каждые 30 мс, после 6 — × 0.10
const pxPerMs = (spd: number) => (spd > 6 ? spd * 0.1 : spd * 0.08) / 30;

/** Чем крупнее текст — тем жирнее, чтобы читалось со сцены. */
function weightFor(zoom: number, from: number, to: number) {
  const w = Math.round((from + ((zoom - 1) / (ZOOM_MAX - 1)) * (to - from)) / 100) * 100;
  return String(clamp(w, 100, 900)) as '400';
}

export function SongScreen() {
  useKeepAwake(); // экран не гаснет, пока открыта песня
  const nav = useNav();
  const app = useAppState();
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  // Предпросмотр найденной песни правится только локально, без сохранения
  const isPreview = !!nav.preview;
  const [previewSong, setPreviewSong] = useState<Song | null>(null);
  useEffect(() => {
    setPreviewSong(nav.preview ? { id: '__preview__', key: '', instr: 'Guitar', playlistId: '', ...nav.preview, cover: '' } : null);
  }, [nav.preview]);
  const stored = nav.songId ? app.songs.find((s) => s.id === nav.songId) : undefined;
  const song = isPreview ? previewSong : stored;
  const isFav = !!song && app.favs.includes(song.id);

  const patchSong = (patch: Partial<Song>) => {
    if (!song) return;
    if (isPreview) setPreviewSong({ ...song, ...patch });
    else updateSong(song.id, patch);
  };

  // ── Зум ──
  const zoom = app.prefs.zoom;
  const live = useSharedValue(1);        // масштаб во время щипка, относительно zoom
  const [pinching, setPinching] = useState(false);
  const [badge, setBadge] = useState(false);
  const badgeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── Суфлёр ──
  // Суфлёр: пуск/стоп — кнопкой ▶/■, скорость — бегунком внизу (деление / 3)
  const [running, setRunning] = useState(false);
  // Суфлёр и прокрутка — на обычном JS (requestAnimationFrame), как автопрокрутка
  // в списках. Анимационные useFrameCallback/scrollTo не используем: они роняли
  // Expo Go и мешали свайпу «назад».
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);
  const maxOffset = useRef(0);
  const dragging = useRef(false);
  const speedRef = useRef(app.prefs.speed);
  const onDial = useCallback((v: number) => { speedRef.current = v / 3; }, []);
  const onDialCommit = useCallback((v: number) => { setPrefsQuiet({ speed: v / 3 }); }, []);

  const setRun = (on: boolean) => { setRunning(on); };
  // ▶ в самом конце песни — начать сначала
  const togglePlay = useCallback(() => {
    setRunning((on) => {
      if (!on && maxOffset.current > 0 && offset.current >= maxOffset.current - 1) {
        offset.current = 0;
        scrollRef.current?.scrollTo({ y: 0, animated: false });
      }
      return !on;
    });
  }, []);

  // Длину текста знаем сразу, а не только после ручной прокрутки
  const sizes = useRef({ content: 0, view: 0 });
  const updateMax = () => { maxOffset.current = Math.max(0, sizes.current.content - sizes.current.view); };

  useEffect(() => {
    if (!running) return;
    let raf = 0;
    let last = 0;
    const tick = (t: number) => {
      const dt = last ? Math.min(t - last, 100) : 16;
      last = t;
      if (!dragging.current) {
        offset.current += pxPerMs(speedRef.current) * dt;
        // Дошёл до конца — стоп (кнопка снова ▶)
        if (offset.current >= maxOffset.current) {
          offset.current = maxOffset.current;
          scrollRef.current?.scrollTo({ y: offset.current, animated: false });
          setRunning(false);
          return;
        }
        scrollRef.current?.scrollTo({ y: offset.current, animated: false });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [running]);

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const ne = e.nativeEvent;
    if (!running || dragging.current) offset.current = ne.contentOffset.y;
    maxOffset.current = Math.max(0, ne.contentSize.height - ne.layoutMeasurement.height);
  };
  const onDragEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false; offset.current = e.nativeEvent.contentOffset.y;
  };

  // Новая песня → наверх, суфлёр стоп
  useEffect(() => {
    setRun(false);
    offset.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    setBarHidden(false);
    setChordsEdit(false);
    setMetaEdit(false);
    // «Редактировать» из меню песни — сразу открыть правку
    if (nav.songId && pendingEdit.songId === nav.songId) {
      pendingEdit.songId = '';
      setTimeout(() => openMetaEditRef.current(), 300);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nav.songId, nav.preview]);

  // ✕ на значке: обычный размер и в начало песни
  const resetZoom = () => {
    pending.current = null;
    commitZoom(1);
    offset.current = 0;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: false }));
  };

  const commitZoom = (z: number) => {
    const next = z < 1.08 ? 1 : clamp(z, ZOOM_MIN, ZOOM_MAX);
    setPinching(false);
    if (next === zoom) { live.value = 1; pending.current = null; }
    else {
      // Растянутая картинка остаётся, пока текст не перестроится в новом размере:
      // сброс растяжения и прокрутка к той же строке — в useLayoutEffect ниже,
      // до показа кадра. Иначе мелькал старый размер и строка «прыгала».
      if (pending.current) pending.current.until = Date.now() + 600;
      setPrefs({ zoom: next });
    }
    if (badgeTimer.current) clearTimeout(badgeTimer.current);
    badgeTimer.current = setTimeout(() => setBadge(false), 150); // как на сайте
    if (next > 1.01) { closeEditorsOnZoom(); }
  };
  const startPinch = () => { setPinching(true); setBadge(true); if (badgeTimer.current) clearTimeout(badgeTimer.current); };

  // Щипок — на простых касаниях, без библиотеки жестов: она перехватывала
  // палец, и в песне не работал свайп. Как только на тексте два пальца —
  // прокрутка и листание экранов замирают, пока идёт щипок.
  const lockPager = usePagerLock();
  const pinchD0 = useRef(0);
  // Точка между пальцами: где она на экране текста и откуда растёт масштаб
  const viewTop = useRef(0);
  const textBox = useRef<React.ComponentRef<typeof View>>(null);
  // Строка между пальцами: какая (номер), в каком месте строки (доля высоты)
  // и где на экране были пальцы. После увеличения текст переносится по-новому,
  // поэтому держим на месте именно эту строку, а не считаем пропорцию.
  const pending = useRef<{ i: number; frac: number; screenY: number; until: number } | null>(null);
  const lineBox = useRef<{ y: number; h: number }[]>([]);
  type LineNode = React.ComponentRef<typeof View> | React.ComponentRef<typeof Text>;
  const lineRefs = useRef<(LineNode | null)[]>([]);
  const lyricsRef = useRef<React.ComponentRef<typeof View>>(null);
  const [originY, setOriginY] = useState(0);
  const freeze = (on: boolean) => {
    lockPager(on);
    try { (scrollRef.current as unknown as { setNativeProps?: (p: object) => void })?.setNativeProps?.({ scrollEnabled: !on }); } catch {}
    setTextScroll(!on);
  };
  const [textScroll, setTextScroll] = useState(true);
  // Сами считаем пальцы на тексте: iPhone иногда сообщает и о пальце,
  // который уже убран, — тогда один палец казался щипком и всё замирало.
  const down = useRef(new Set<string>());
  const pts = (e: GestureResponderEvent) => e.nativeEvent.touches.filter((t) => down.current.has(String(t.identifier)));
  const gap = (t: { pageX: number; pageY: number }[]) => Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
  const stopPinch = (commit: boolean) => {
    if (!pinchD0.current) return;
    pinchD0.current = 0;
    freeze(false);
    if (commit) commitZoom(zoom * live.value);
    else { live.value = 1; pending.current = null; }
  };
  const onPinchStart = (e: GestureResponderEvent) => {
    e.nativeEvent.changedTouches.forEach((t) => down.current.add(String(t.identifier)));
    onPinchMove(e);
  };
  const onPinchMove = (e: GestureResponderEvent) => {
    const t = pts(e);
    if (down.current.size < 2 || t.length < 2) return;
    if (!pinchD0.current) {
      pinchD0.current = gap(t) || 1;
      const screenY = (t[0].pageY + t[1].pageY) / 2;
      const cy = Math.max(0, offset.current + screenY - viewTop.current - PAD);
      // какая строка под пальцами
      let i = -1;
      lineBox.current.forEach((b, k) => { if (b && b.y <= cy) i = k; });
      if (i >= 0) {
        const b = lineBox.current[i];
        pending.current = { i, frac: b.h > 0 ? Math.min(1, (cy - b.y) / b.h) : 0, screenY, until: 0 };
      } else pending.current = null;
      setOriginY(cy);
      freeze(true);
      startPinch();
      return;
    }
    live.value = Math.min(ZOOM_MAX / zoom, Math.max(ZOOM_MIN / zoom, gap(t) / pinchD0.current));
    setBadgeZoom(zoom * live.value);
  };
  const onPinchEnd = (e: GestureResponderEvent) => {
    e.nativeEvent.changedTouches.forEach((t) => down.current.delete(String(t.identifier)));
    if (e.nativeEvent.touches.length === 0) down.current.clear();
    if (down.current.size < 2) stopPinch(true);
  };
  const onPinchCancel = () => { down.current.clear(); stopPinch(true); };
  // Новая песня — никаких «зависших» пальцев и замороженной прокрутки
  useEffect(() => { down.current.clear(); stopPinch(false); setTextScroll(true); }, [nav.songId, nav.preview]); // eslint-disable-line react-hooks/exhaustive-deps

  const pinchStyle = useAnimatedStyle(() => ({ transform: [{ scale: live.value }] }));

  // Ставим строку из-под пальцев туда же на экране, где были пальцы
  const applyAnchor = () => {
    const p = pending.current;
    if (!p) return;
    if (p.until && Date.now() > p.until) { pending.current = null; return; }
    const place = (top: number, y: number, h: number) => {
      const target = Math.max(0, y + p.frac * h + PAD - (p.screenY - top));
      offset.current = target;
      scrollRef.current?.scrollTo({ y: target, animated: false });
    };
    textBox.current?.measureInWindow((_x, top) => {
      viewTop.current = top;
      const node = lineRefs.current[p.i];
      const box = lineBox.current[p.i];
      if (node && lyricsRef.current) {
        node.measureLayout(lyricsRef.current, (_lx, y, _w, h) => place(top, y, h), () => { if (box) place(top, box.y, box.h); });
      } else if (box) place(top, box.y, box.h);
    });
  };
  // Новый размер уже разложен, но ещё не показан: убираем растяжение и прокручиваем
  useLayoutEffect(() => {
    live.value = 1;
    applyAnchor();
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const [badgeZoom, setBadgeZoom] = useState(zoom);
  useEffect(() => { setBadgeZoom(zoom); }, [zoom]);

  // ── Панель аккордов: тап прячет, тап по верху экрана возвращает ──
  const [barHidden, setBarHidden] = useState(false);
  const barY0 = useRef(0); // смахнул панель вверх — она прячется
  const [barH, setBarH] = useState(44);
  const shown = useSharedValue(1);
  useEffect(() => { shown.value = withTiming(barHidden ? 0 : 1, { duration: 320 }); }, [barHidden, shown]);
  const barWrapStyle = useAnimatedStyle(() => ({ height: barH * shown.value }));

  // ── Правка аккордов ──
  const [chordsEdit, setChordsEdit] = useState(false);
  const [chordsVal, setChordsVal] = useState('');
  const openChordsEdit = () => { setMetaEdit(false); setChordsVal(song?.key || ''); setChordsEdit(true); };
  const saveChords = (val = chordsVal) => {
    patchSong({ key: val.trim() });
    setChordsEdit(false);
    toast('Аккорды сохранены');
  };

  // ── Правка названия / исполнителя / текста ──
  const [metaEdit, setMetaEdit] = useState(false);
  // Пока открыта правка текста, свайп не листает экраны (как на сайте)
  useEffect(() => { setSwipeEditing(metaEdit); return () => setSwipeEditing(false); }, [metaEdit]);
  const [mTitle, setMTitle] = useState('');
  const [mArtist, setMArtist] = useState('');
  const [mLyrics, setMLyrics] = useState('');
  const openMetaEdit = () => {
    if (!song) return;
    setChordsEdit(false);
    setMTitle(song.title); setMArtist(song.artist); setMLyrics(song.lyrics);
    setMetaEdit(true);
    setBarHidden(true);
  };
  const closeMetaEdit = () => { setMetaEdit(false); setBarHidden(false); };
  const saveMetaEdit = () => {
    const title = mTitle.trim();
    if (!title) { toast('Введите название'); return; }
    patchSong({ title, artist: mArtist.trim(), lyrics: autoFormatLyrics(mLyrics) });
    closeMetaEdit();
    toast('Сохранено');
  };
  const toggleMetaEdit = () => (metaEdit ? closeMetaEdit() : openMetaEdit());
  const openMetaEditRef = useRef(openMetaEdit);
  openMetaEditRef.current = openMetaEdit;

  // Как на сайте: при увеличении открытые редакторы сохраняются и закрываются
  const closeEditorsOnZoom = () => {
    if (chordsEdit) saveChords();
    if (metaEdit) saveMetaEdit();
  };

  const onFav = () => {
    if (!song || isPreview) return;
    toast(toggleFav(song.id) ? 'Добавлено в избранное ♥' : 'Удалено из избранного', 'center');
  };
  // Удержание сердечка — колесо цветов. «Добавлено в избранное» — когда колесо исчезло
  // (цвет выбран окончательно), а не на каждом отпускании пальца.
  const favAddedByWheel = useRef(false);
  const favWheel = useFavWheel({
    color: song ? app.favColors[song.id] : undefined,
    enabled: !!song && !isPreview,
    onTap: onFav,
    onPick: (c) => {
      if (!song || isPreview) return;
      if (!getState().favs.includes(song.id)) favAddedByWheel.current = true;
      setFavColor(song.id, c);
    },
    onDone: () => {
      if (!favAddedByWheel.current) return;
      favAddedByWheel.current = false;
      toast('Добавлено в избранное ♥', 'center');
    },
  });
  const heartColor = favWheel.preview || (song && app.favColors[song.id]) || C.text;

  const lines = useMemo(() => parseLyrics(song?.lyrics || ''), [song?.lyrics]);
  const firstLyric = lines.findIndex((l) => l.kind === 'lyric');
  useMemo(() => { lineBox.current = []; lineRefs.current = []; }, [lines]);

  if (!song) return <View style={styles.root} />;

  const fz = (n: number) => n * zoom;
  const lyricW = weightFor(zoom, 400, 800);
  const chordW = weightFor(zoom, 700, 900);

  return (
    <KeyboardAvoidingView style={styles.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={{ height: insets.top, backgroundColor: theme.hasImage ? 'transparent' : theme.bg2 }} />

      {/* Панель аккордов */}
      <Animated.View style={[styles.barWrap, barWrapStyle]}>
        <View
          style={[styles.bar, { backgroundColor: theme.hasImage ? 'rgba(0,0,0,0.35)' : theme.bg2 }]}
          onLayout={(e) => setBarH(e.nativeEvent.layout.height)}
          onTouchStart={(e) => { barY0.current = favWheel.isTouching() ? -Infinity : e.nativeEvent.pageY; }}
          onTouchEnd={(e) => { if (barY0.current - e.nativeEvent.pageY > 8) setBarHidden(true); }}
        >
          <Pressable style={styles.barTap} onPress={() => setBarHidden(true)}>
            <Text style={[styles.cbVal, { fontSize: fz(15) }]}>{song.key || '—'}</Text>
          </Pressable>
          {zoom <= 1.01 ? (
            <Pressable hitSlop={10} onPress={openChordsEdit} style={styles.cbEdit}><Text style={styles.cbEditTxt}>✎</Text></Pressable>
          ) : null}
          <Pressable style={styles.barFill} onPress={() => setBarHidden(true)} />
          {!isPreview && zoom < 1.5 ? (
            <View {...favWheel.heartProps} style={styles.favBox}>
              <Text style={[styles.fav, { color: heartColor }]}>{isFav || favWheel.preview ? '♥' : '♡'}</Text>
            </View>
          ) : null}
        </View>
      </Animated.View>

      {chordsEdit ? (
        <View style={[styles.editRow, { backgroundColor: theme.bg2 }]}>
          <TextInput
            value={chordsVal} onChangeText={setChordsVal} placeholder="Am - G - Em - C" placeholderTextColor={C.text3}
            style={[styles.chordsInput, { backgroundColor: theme.bg3 }]} autoFocus autoCapitalize="characters" autoCorrect={false}
            onSubmitEditing={() => saveChords()}
          />
          <Pressable style={styles.okBtn} onPress={() => saveChords()}><Text style={styles.okTxt}>OK</Text></Pressable>
        </View>
      ) : null}

      {metaEdit ? (
        <ScrollView style={[styles.metaPanel, { backgroundColor: theme.hasImage ? 'rgba(0,0,0,0.5)' : theme.bg2 }]} keyboardShouldPersistTaps="handled">
          <Text style={styles.mepLbl}>Название</Text>
          <TextInput value={mTitle} onChangeText={setMTitle} style={[styles.mepInput, { backgroundColor: theme.bg3 }]} placeholder="Название песни" placeholderTextColor={C.text3} />
          <Text style={styles.mepLbl}>Исполнитель</Text>
          <TextInput value={mArtist} onChangeText={setMArtist} style={[styles.mepInput, { backgroundColor: theme.bg3 }]} placeholder="Исполнитель" placeholderTextColor={C.text3} />
          <Text style={styles.mepLbl}>Текст песни</Text>
          <TextInput value={mLyrics} onChangeText={setMLyrics} multiline style={[styles.mepInput, styles.mepArea, { backgroundColor: theme.bg3 }]} placeholder="Вставьте текст..." placeholderTextColor={C.text3} />
          <View style={styles.mepActions}>
            <Pressable style={[styles.mepCancel, { backgroundColor: theme.bg3 }]} onPress={closeMetaEdit}><Text style={styles.mepCancelTxt}>Отмена</Text></Pressable>
            <Pressable style={styles.mepSave} onPress={saveMetaEdit}><Text style={styles.mepSaveTxt}>Сохранить</Text></Pressable>
          </View>
        </ScrollView>
      ) : null}

      {/* Текст песни */}
      <View
        ref={textBox}
        style={styles.flex}
        onLayout={() => {
          // панель аккордов растёт с увеличением — текст сдвигается, поправляем
          if (pending.current) applyAnchor();
          else textBox.current?.measureInWindow((_x, y) => { viewTop.current = y; });
        }}
        onTouchStart={onPinchStart}
        onTouchMove={onPinchMove}
        onTouchEnd={onPinchEnd}
        onTouchCancel={onPinchCancel}
      >
          <SwipeScrollView
            ref={scrollRef}
            scrollEnabled={textScroll}
            onScroll={onScroll}
            onScrollBeginDrag={() => { dragging.current = true; }}
            onScrollEndDrag={onDragEnd}
            onMomentumScrollEnd={onDragEnd}
            scrollEventThrottle={16}
            onContentSizeChange={(_, h) => { sizes.current.content = h; updateMax(); }}
            onLayout={(e) => { sizes.current.view = e.nativeEvent.layout.height; updateMax(); }}
            contentContainerStyle={{ padding: 18, paddingBottom: TAB_H + insets.bottom + 80 }}
          >
            <Animated.View ref={lyricsRef} style={[styles.lyrics, { transformOrigin: [0, originY, 0] }, pinchStyle]}>
              {lines.map((l, i) => {
                const lp = {
                  ref: (r: LineNode | null) => { lineRefs.current[i] = r; },
                  onLayout: (e: LayoutChangeEvent) => { const { y, height } = e.nativeEvent.layout; lineBox.current[i] = { y, h: height }; },
                };
                if (l.kind === 'gap') return <View key={l.key} {...lp} style={{ height: fz(10) }} />;
                if (l.kind === 'section') {
                  return <Text key={l.key} {...lp} style={[styles.section, { fontSize: fz(11), marginTop: fz(32), marginBottom: fz(14) }]}>{l.text}</Text>;
                }
                if (l.kind === 'chord') {
                  return <Text key={l.key} {...lp} style={[styles.chord, { fontSize: fz(15), lineHeight: fz(21), fontWeight: chordW }]}>{l.text}</Text>;
                }
                return (
                  <Text key={l.key} {...lp} style={[styles.lyric, { fontSize: fz(22), lineHeight: fz(27.5), marginBottom: fz(18), fontWeight: lyricW }]}>
                    {l.text}
                    {i === firstLyric ? <Text style={styles.inlinePencil} onPress={toggleMetaEdit}>{'  ✎'}</Text> : null}
                  </Text>
                );
              })}
              {!lines.some((l) => l.kind !== 'gap') ? (
                <Pressable onPress={openMetaEdit}><Text style={styles.noLyrics}>Текста нет. Нажмите, чтобы добавить ✎</Text></Pressable>
              ) : null}
            </Animated.View>
          </SwipeScrollView>

          {barHidden && !metaEdit ? <Pressable style={styles.showZone} onPress={() => setBarHidden(false)} /> : null}

          {badge && Math.abs(badgeZoom - 1) >= 0.05 ? (
            <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={styles.zoomBadgeWrap}>
              <Pressable style={styles.zoomBadge} onPress={resetZoom}>
                <Text style={styles.zoomBadgeTxt}>{`Zoom ×${badgeZoom.toFixed(1)}`}</Text>
              </Pressable>
            </Animated.View>
          ) : null}
      </View>

      {/* Нижняя панель внутри песни — бегунок скорости суфлёра (новая песня — с нуля) */}
      <View style={[styles.tabbar, { paddingBottom: insets.bottom, backgroundColor: C.tabbar }]}>
        <SpeedDial initial={app.prefs.speed * 3} onChange={onDial} onCommit={onDialCommit} />
      </View>
      {/* Плавающая кнопка ▶/■ — где угодно на экране песни, размер меняется */}
      {!metaEdit ? <PlayButton playing={running} onToggle={togglePlay} bottomGap={TAB_H + insets.bottom} /> : null}
      {favWheel.layer}
    </KeyboardAvoidingView>
  );
}

/** Для «Редактировать» из меню песни: открыть песню сразу в режиме правки. */
export const pendingEdit = { songId: '' as string };

const styles = themed(() => StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  barWrap: { overflow: 'hidden', justifyContent: 'flex-end' },
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  barTap: { paddingVertical: 2 },
  barFill: { flex: 1, alignSelf: 'stretch' },
  cbVal: { color: C.chordBar, fontWeight: '700' },
  cbEdit: { paddingHorizontal: 10, paddingVertical: 2 },
  cbEditTxt: { color: C.text3, fontSize: 20 },
  fav: { color: C.text, fontSize: 22 },
  favBox: { margin: -10, padding: 10 },

  editRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 18, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  chordsInput: { flex: 1, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 9, fontSize: 16, color: C.text },
  okBtn: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  okTxt: { color: C.onAccent, fontWeight: '700', fontSize: 14 },

  metaPanel: { maxHeight: '70%', paddingHorizontal: 16, paddingTop: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  mepLbl: { color: C.text3, fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  mepInput: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: C.text, marginBottom: 12 },
  mepArea: { minHeight: 200, textAlignVertical: 'top', lineHeight: 26 },
  mepActions: { flexDirection: 'row', gap: 10, marginBottom: 16 },
  mepCancel: { flex: 1, padding: 13, borderRadius: 12, alignItems: 'center' },
  mepCancelTxt: { color: C.text2, fontSize: 15, fontWeight: '600' },
  mepSave: { flex: 2, padding: 13, borderRadius: 12, alignItems: 'center', backgroundColor: C.accent },
  mepSaveTxt: { color: C.onAccent, fontSize: 15, fontWeight: '700' },

  lyrics: { transformOrigin: 'top left' },
  section: { color: C.section, fontWeight: '700', letterSpacing: 1.8, textTransform: 'uppercase' },
  chord: { color: C.chord, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), marginBottom: 2 },
  lyric: { color: C.text, letterSpacing: -0.2 },
  inlinePencil: { color: C.text3, fontSize: 20, fontWeight: '400' },
  noLyrics: { color: C.text3, fontSize: 17, marginTop: 20 },

  showZone: { position: 'absolute', top: 0, left: 0, right: 0, height: 44 },
  zoomBadgeWrap: { position: 'absolute', top: 10, right: 14 },
  zoomBadge: { backgroundColor: alpha(C.accent, 0.22), borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  zoomBadgeTxt: { color: C.accent, fontSize: 12, fontWeight: '600' },

  tabbar: { flexDirection: 'row', minHeight: TAB_H },
}));
