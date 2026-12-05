// Экран песни: панель аккордов, текст, суфлёр, зум двумя пальцами, правка

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type GestureResponderEvent, Keyboard, KeyboardAvoidingView, Platform, type NativeScrollEvent, type NativeSyntheticEvent, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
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
  const metaScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [metaH, setMetaH] = useState(0);
  const lyricsY = useRef(0);
  // ── При печати текста поле всегда целиком видно над клавиатурой ──
  // Меряем, где на экране форма, поле и верх клавиатуры, и подвигаем прокрутку формы.
  // Поле не выше видимой части; снизу добавляем запас под клавиатуру, если экран сам не сжался.
  const lyricsRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const lyricsFocused = useRef(false);
  const metaY = useRef(0);
  const kbTop = useRef(Infinity);
  const [visH, setVisH] = useState(0);
  const [kbPad, setKbPad] = useState(0);
  const metaBox = useRef<React.ComponentRef<typeof View>>(null);
  // Кнопки «Отмена / Сохранить» стоят под прокруткой и всегда над клавиатурой (как в шторке):
  // если экран сам не ужался, панель получает снизу отступ на высоту клавиатуры.
  const fitPanel = () => {
    metaBox.current?.measureInWindow((_x: number, by: number, _w: number, bh: number) => {
      if (!bh) return;
      const pad = Math.max(0, Math.round(by + bh - kbTop.current));
      setKbPad((p) => (Math.abs(p - pad) > 2 ? pad : p));
    });
  };
  const revealLyrics = () => {
    const sv = metaScroll.current; const inp = lyricsRef.current;
    if (!lyricsFocused.current || !sv || !inp) return;
    const host: any = (sv as any).getNativeScrollRef?.() ?? sv;
    host.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
      if (!sh) return;
      const bottom = Math.min(sy + sh, kbTop.current);
      const vis = bottom - sy;
      setVisH((v) => (Math.abs(v - vis) > 2 ? vis : v));
      inp.measureInWindow((_x: number, y: number, _w: number, h: number) => {
        if (!h) return;
        const below = y + h + 12 - bottom;  // низ поля ушёл под клавиатуру
        const above = sy - (y - 28);        // поле с подписью ушло вверх
        let d = 0;
        if (below > 0) d = below;
        else if (above > 0) d = -above;
        if (Math.abs(d) < 1) return;
        sv.scrollTo({ y: Math.max(0, metaY.current + d), animated: true });
      });
    });
  };
  const revealRef = useRef(revealLyrics);
  revealRef.current = revealLyrics;
  const fitRef = useRef(fitPanel);
  fitRef.current = fitPanel;
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', (e) => {
      kbTop.current = e.endCoordinates.screenY;
      fitRef.current();
      setTimeout(() => revealRef.current(), 60);
    });
    const hide = Keyboard.addListener('keyboardWillHide', () => { kbTop.current = Infinity; setKbPad(0); setVisH(0); });
    return () => { show.remove(); hide.remove(); };
  }, []);
  const lyricsMaxH = visH > 0 ? Math.max(120, visH - 44) : metaH > 0 ? Math.max(200, metaH - 24) : undefined;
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
        <View
          ref={metaBox}
          style={[styles.metaPanel, styles.metaFull, { backgroundColor: theme.hasImage ? 'rgba(0,0,0,0.5)' : theme.bg2, paddingBottom: kbPad }]}
          onLayout={() => setTimeout(() => fitRef.current(), 30)}
        >
        <ScrollView
          ref={metaScroll}
          style={styles.flex}
          keyboardShouldPersistTaps="handled"
          onLayout={(e) => { setMetaH(e.nativeEvent.layout.height); setTimeout(() => revealRef.current(), 60); }}
          onScroll={(e) => { metaY.current = e.nativeEvent.contentOffset.y; }}
          scrollEventThrottle={16}
        >
          <Text style={styles.mepLbl}>Название</Text>
          <TextInput value={mTitle} onChangeText={setMTitle} style={[styles.mepInput, { backgroundColor: theme.bg3 }]} placeholder="Название песни" placeholderTextColor={C.text3} autoFocus />
          <Text style={styles.mepLbl}>Исполнитель</Text>
          <TextInput value={mArtist} onChangeText={setMArtist} style={[styles.mepInput, { backgroundColor: theme.bg3 }]} placeholder="Исполнитель" placeholderTextColor={C.text3} />
          <Text style={styles.mepLbl}>Текст песни</Text>
          {/* Поле текста не выше видимой части формы: тогда оно прокручивается само
              и строка, которую печатаешь, не уходит под клавиатуру */}
          <TextInput
            value={mLyrics} onChangeText={setMLyrics} multiline
            ref={lyricsRef}
            style={[styles.mepInput, styles.mepArea, { backgroundColor: theme.bg3 },
              lyricsMaxH ? { maxHeight: lyricsMaxH, minHeight: Math.min(200, lyricsMaxH) } : null]}
            placeholder="Вставьте текст..." placeholderTextColor={C.text3}
            onLayout={(e) => { lyricsY.current = e.nativeEvent.layout.y; }}
            onFocus={() => { lyricsFocused.current = true; setTimeout(() => revealRef.current(), 350); }}
            onBlur={() => { lyricsFocused.current = false; }}
            onContentSizeChange={() => requestAnimationFrame(() => revealRef.current())}
          />
        </ScrollView>
          <View style={styles.mepActions}>
            <Pressable style={[styles.mepCancel, { backgroundColor: theme.bg3 }]} onPress={closeMetaEdit}><Text style={styles.mepCancelTxt}>Отмена</Text></Pressable>
            <Pressable style={styles.mepSave} onPress={saveMetaEdit}><Text style={styles.mepSaveTxt}>Сохранить</Text></Pressable>
          </View>
        </View>
      ) : null}

      {/* Текст песни */}
      <View
        ref={textBox}
        style={[styles.flex, metaEdit ? styles.hidden : null]}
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
                if (l.kind === 'chord') {
                  return <Text key={l.key} style={[styles.chord, { fontSize: fz(15), lineHeight: fz(21), fontWeight: chordW }]}>{l.text}</Text>;
                }
                return (
                  <Text key={l.key} style={[styles.lyric, { fontSize: fz(22), lineHeight: fz(27.5), marginBottom: fz(18), fontWeight: lyricW }]}>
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
      {/* В правке (текст, аккорды) бегунка и текста песни внизу нет */}
      {!metaEdit && !chordsEdit ? (
        <View style={[styles.tabbar, { paddingBottom: insets.bottom, backgroundColor: C.tabbar }]}>
          <SpeedDial initial={Math.round(speedRef.current * 3)} onChange={onDial} onCommit={onDialCommit} />
        </View>
      ) : null}
      {/* Плавающая кнопка ▶/■ — где угодно на экране песни, размер меняется */}
      {!metaEdit && !chordsEdit ? <PlayButton playing={running} onToggle={togglePlay} bottomGap={TAB_H + insets.bottom} /> : null}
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
  noLyrics: { color: C.text3, fontSize: 17, marginTop: 20 },

  showZone: { position: 'absolute', top: 0, left: 0, right: 0, height: 44 },
  zoomBadgeWrap: { position: 'absolute', top: 10, right: 14 },
  zoomBadge: { backgroundColor: alpha(C.accent, 0.22), borderRadius: 20, paddingHorizontal: 14, paddingVertical: 6 },
  zoomBadgeTxt: { color: C.accent, fontSize: 12, fontWeight: '600' },

  tabbar: { flexDirection: 'row', minHeight: TAB_H },
}));
