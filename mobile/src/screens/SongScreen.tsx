// Экран песни: панель аккордов, текст, суфлёр, зум двумя пальцами, правка

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type GestureResponderEvent, KeyboardAvoidingView, Platform, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { FadeIn, FadeOut, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useKeepAwake } from 'expo-keep-awake';
import { Ionicons } from '@expo/vector-icons';

import type { Song } from '../types';
import { getState, setFavColor, setPrefs, setPrefsQuiet, toggleFav, updateSong, useAppState } from '../store/store';
import { useNav } from '../nav/nav';
import { SwipeScrollView, setSwipeEditing, usePagerLock } from '../nav/swipe';
import { autoFormatLyrics, parseLyrics, withoutChords } from '../utils/lyrics';
import { clamp } from '../utils/misc';
import { C, TAB_H, useTheme, themed } from '../ui/theme';
import { alpha } from '../ui/scheme';
import { toast } from '../ui/Toast';
import { useFavWheel } from '../ui/FavWheel';
import { SpeedDial } from '../ui/SpeedDial';
import { PlayButton } from '../ui/PlayButton';
import { Buttons, Field, Input, Sheet } from '../ui/common';
import { openWeb, songQuery, WebFindButton } from '../ui/WebSearch';
import { mergeTaken } from '../utils/chordImport';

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
    anchor.current = { mid: 0 };
    commitZoom(1);
    offset.current = 0;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: 0, animated: false }));
  };

  const commitZoom = (z: number) => {
    const next = z < 1.08 ? 1 : clamp(z, ZOOM_MIN, ZOOM_MAX);
    const ratio = next / zoom;
    live.value = 1;
    setPinching(false);
    setPrefs({ zoom: next });
    // Держим на месте ту строку, что была между пальцами (как на сайте)
    const a = anchor.current;
    const y = Math.max(0, (offset.current + a.mid - PAD) * ratio + PAD - a.mid);
    offset.current = y;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y, animated: false }));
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
  const anchor = useRef({ mid: 0 });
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
    else live.value = 1;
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
      const mid = (t[0].pageY + t[1].pageY) / 2 - viewTop.current;
      anchor.current = { mid };
      setOriginY(Math.max(0, offset.current + mid - PAD));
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
  const [mKey, setMKey] = useState('');
  const openMetaEdit = () => {
    if (!song) return;
    setChordsEdit(false);
    setMTitle(song.title); setMArtist(song.artist); setMKey(song.key || ''); setMLyrics(song.lyrics);
    setMetaEdit(true);
  };
  const closeMetaEdit = () => { setMetaEdit(false); };
  const saveMetaEdit = () => {
    const title = mTitle.trim();
    if (!title) { toast('Введите название!'); return; }
    patchSong({ title, artist: mArtist.trim() || 'Неизвестен', key: mKey.trim(), lyrics: autoFormatLyrics(mLyrics) });
    closeMetaEdit();
    // как в «Добавить песню»: уведомление по центру, после того как шторка уехала
    setTimeout(() => toast('Сохранено: ' + title, 'center'), 350);
  };
  const toggleMetaEdit = () => (metaEdit ? closeMetaEdit() : openMetaEdit());

  /** Песня без текста (например, из «Загрузить список»): найти и сразу сохранить. */
  const findOnlineDirect = () => {
    if (!song) return;
    openWeb({
      query: songQuery(song.title, song.artist),
      onTake: (t) => {
        const x = mergeTaken({ title: song.title, artist: song.artist, key: song.key || '', lyrics: song.lyrics }, t);
        patchSong({ ...x, lyrics: autoFormatLyrics(x.lyrics) });
        setTimeout(() => toast('Текст и аккорды добавлены', 'center'), 400);
      },
    });
  };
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

  // «Текст с аккордами» / «Текст без аккордов» — шестерёнка рядом с ✎
  const withChords = !!app.prefs.chordsInText;
  const [viewMenu, setViewMenu] = useState(false);
  const lines = useMemo(() => {
    const all = parseLyrics(song?.lyrics || '');
    return withChords ? all : withoutChords(all);
  }, [song?.lyrics, withChords]);
  const firstLyric = lines.findIndex((l) => l.kind === 'lyric');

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

      {/* Текст песни */}
      <View
        ref={textBox}
        style={styles.flex}
        onLayout={() => textBox.current?.measureInWindow((_x, y) => { viewTop.current = y; })}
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
            <Animated.View style={[styles.lyrics, { transformOrigin: [0, originY, 0] }, pinchStyle]}>
              {lines.map((l, i) => {
                if (l.kind === 'gap') return <View key={l.key} style={{ height: fz(10) }} />;
                if (l.kind === 'section') {
                  return <Text key={l.key} style={[styles.section, { fontSize: fz(11), marginTop: fz(32), marginBottom: fz(14) }]}>{l.text}</Text>;
                }
                const chordStyle = [styles.chord, { fontSize: fz(15), lineHeight: fz(21), fontWeight: chordW }];
                const lyricStyle = [styles.lyric, { fontSize: fz(22), lineHeight: fz(27.5), fontWeight: lyricW }];
                const tools = i === firstLyric ? (
                  <>
                    <Text style={styles.inlinePencil} onPress={toggleMetaEdit}>{'  ✎'}</Text>
                    <Text style={styles.inlineGear} onPress={() => setViewMenu(true)}>{'   ⚙\uFE0E'}</Text>
                  </>
                ) : null;
                if (l.kind === 'chord') {
                  // строка аккордов над словами — рисуется вместе со словами (ниже)
                  if (withChords && lines[i + 1]?.kind === 'lyric') return null;
                  return <Text key={l.key} style={chordStyle}>{l.text}</Text>;
                }
                const prev = lines[i - 1];
                if (withChords && prev?.kind === 'chord') {
                  // С аккордами: тот же шрифт, что без аккордов; каждый аккорд стоит над своим
                  // кусочком строки (кусочки переносятся вместе со своими аккордами)
                  const segs = chordSegments(prev.text, l.raw ?? l.text);
                  return (
                    <View key={l.key} style={[styles.pair, { marginBottom: fz(18) }]}>
                      {segs.map((sg, k) => (
                        <View key={k} style={styles.seg}>
                          <Text style={[chordStyle, sg.chord ? { paddingRight: fz(6) } : null]}>{sg.chord || ' '}</Text>
                          <Text style={lyricStyle}>{sg.text}</Text>
                        </View>
                      ))}
                      {tools ? (
                        <View style={styles.seg}>
                          <Text style={chordStyle}>{' '}</Text>
                          <Text style={lyricStyle}>{tools}</Text>
                        </View>
                      ) : null}
                    </View>
                  );
                }
                return (
                  <Text key={l.key} style={[lyricStyle, { marginBottom: fz(18) }]}>
                    {l.text}
                    {tools}
                  </Text>
                );
              })}
              {!lines.some((l) => l.kind !== 'gap') ? (
                <View>
                  <Pressable onPress={openMetaEdit}><Text style={styles.noLyrics}>Текста нет. Нажмите, чтобы добавить ✎</Text></Pressable>
                  <View style={{ alignItems: 'center', marginTop: 8 }}><WebFindButton onPress={findOnlineDirect} /></View>
                </View>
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
      {/* В правке аккордов бегунка нет; правка песни — шторка поверх, под ней всё стоит как было */}
      {!chordsEdit ? (
        <View style={[styles.tabbar, { paddingBottom: insets.bottom, backgroundColor: C.tabbar }]}>
          <SpeedDial initial={Math.round(speedRef.current * 3)} onChange={onDial} onCommit={onDialCommit} />
        </View>
      ) : null}
      {/* Плавающая кнопка ▶/■ — где угодно на экране песни, размер меняется */}
      {!chordsEdit ? <PlayButton playing={running} onToggle={togglePlay} bottomGap={TAB_H + insets.bottom} /> : null}
      {favWheel.layer}

      {/* «Версия 2» — правка песни: та же шторка, что «Добавить песню» («версия 1»):
          те же поля, кнопки, анимация появления, свайп вниз, подъём над клавиатурой */}
      {/* Шестерёнка рядом с ✎: как показывать текст */}
      <Sheet visible={viewMenu} onClose={() => setViewMenu(false)} title="Вид текста" scroll={false}>
        {[
          { on: false, label: 'Текст без аккордов' },
          { on: true, label: 'Текст с аккордами' },
        ].map((o) => (
          <Pressable
            key={o.label}
            style={({ pressed }) => [styles.viewRow, pressed && { opacity: 0.6 }]}
            onPress={() => { setPrefs({ chordsInText: o.on }); setViewMenu(false); }}
          >
            <Text style={styles.viewTxt}>{o.label}</Text>
            {withChords === o.on ? <Ionicons name="checkmark" size={22} color={C.accent} /> : null}
          </Pressable>
        ))}
      </Sheet>

      <Sheet visible={metaEdit} onClose={closeMetaEdit} title="Редактировать песню" full>
        <Field label="Название *"><Input value={mTitle} onChangeText={setMTitle} placeholder="Название песни" /></Field>
        <Field label="Исполнитель"><Input value={mArtist} onChangeText={setMArtist} placeholder="Исполнитель" /></Field>
        <Field label="Тональность / Аккорды"><Input value={mKey} onChangeText={setMKey} placeholder="Am, G, F#m... или Am-G-Em-C" autoCapitalize="none" autoCorrect={false} /></Field>
        <Field label="Текст"><Input value={mLyrics} onChangeText={setMLyrics} placeholder={'[Куплет]\nAm    G\nТекст строки...'} multiline /></Field>
        <Buttons onCancel={closeMetaEdit} onSave={saveMetaEdit} />
      </Sheet>
    </KeyboardAvoidingView>
  );
}

/** Строка аккордов + строка слов под ней → кусочки «аккорд над своим куском слов».
 *  Места аккордов — по колонкам строки аккордов (как на сайте). */
function chordSegments(chordLine: string, lyricRaw: string): { chord: string; text: string }[] {
  const lead = lyricRaw.length - lyricRaw.trimStart().length;
  const text = lyricRaw.trimStart();
  const toks = [...chordLine.matchAll(/\S+/g)].map((m) => ({ col: Math.min(text.length, Math.max(0, (m.index ?? 0) - lead)), name: m[0] }));
  const out: { chord: string; text: string }[] = [];
  if (!toks.length || toks[0].col > 0) out.push({ chord: '', text: text.slice(0, toks.length ? toks[0].col : text.length) });
  toks.forEach((t, k) => out.push({ chord: t.name, text: text.slice(t.col, k + 1 < toks.length ? toks[k + 1].col : text.length) }));
  // пробелы на краях кусочков — неразрывные, иначе iOS их съедает и слова слипаются
  const nb = (x: string) => x.replace(/^ +| +$/g, (m) => '\u00a0'.repeat(m.length));
  return out.filter((x) => x.chord || x.text).map((x) => ({ chord: x.chord, text: nb(x.text) }));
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

  // Правка открыта — текста песни под формой нет, форма на весь экран
  metaFull: { maxHeight: '100%', flex: 1 },
  hidden: { display: 'none' },
  metaPanel: { maxHeight: '70%', paddingHorizontal: 16, paddingTop: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  mepLbl: { color: C.text3, fontSize: 11, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  mepInput: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: C.text, marginBottom: 12 },
  mepArea: { minHeight: 200, textAlignVertical: 'top', lineHeight: 26 },
  mepActions: { flexDirection: 'row', gap: 10, paddingTop: 8, paddingBottom: 10 },
  mepCancel: { flex: 1, padding: 13, borderRadius: 12, alignItems: 'center' },
  mepCancelTxt: { color: C.text2, fontSize: 15, fontWeight: '600' },
  mepSave: { flex: 2, padding: 13, borderRadius: 12, alignItems: 'center', backgroundColor: C.accent },
  mepSaveTxt: { color: C.onAccent, fontSize: 15, fontWeight: '700' },

  lyrics: { transformOrigin: 'top left' },
  section: { color: C.section, fontWeight: '700', letterSpacing: 1.8, textTransform: 'uppercase' },
  chord: { color: C.chord, fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }), marginBottom: 2 },
  lyric: { color: C.text, letterSpacing: -0.2 },
  inlinePencil: { color: C.text3, fontSize: 20, fontWeight: '400' },
  inlineGear: { color: C.text3, fontSize: 25, fontWeight: '400' },
  pair: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end' },
  seg: { maxWidth: '100%' },
  viewRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  viewTxt: { color: C.text, fontSize: 17 },
  noLyrics: { color: C.text3, fontSize: 17, marginTop: 20 },

  showZone: { position: 'absolute', top: 0, left: 0, right: 0, height: 44 },
  zoomBadgeWrap: { position: 'absolute', top: 10, right: 14 },
  zoomBadge: { backgroundColor: alpha(C.accent, 0.22), borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  zoomBadgeTxt: { color: C.accent, fontSize: 12, fontWeight: '600' },

  tabbar: { flexDirection: 'row', minHeight: TAB_H },
}));
