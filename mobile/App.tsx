// Корень приложения: фон, экраны, таб-бар, свайпы, шторки

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, ImageBackground, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { loadState, useLoaded, usePrefs } from './src/store/store';
import { initCloud } from './src/services/cloud';
import { WelcomeHost } from './src/ui/WelcomeScreen';
import { PagerLockCtx, markSwipe, useSwipeEditing } from './src/nav/swipe';
import { TABS, canGoBack, getNav, goBack, openTab, tabOf, useNav, type Tab } from './src/nav/nav';
import { C, TAB_H, ThemeContext, applyTheme, useTheme } from './src/ui/theme';
import { ToastHost } from './src/ui/Toast';
import { PlaylistsScreen, RepertoireScreen, SongsScreen } from './src/screens/ListScreens';
import { SongScreen } from './src/screens/SongScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SheetHost } from './src/sheets/SheetHost';
import { WebSearchHost } from './src/ui/WebSearch';
import { closeSheet, useSheet } from './src/sheets/sheets';

// Экраны-вкладки не перерисовываются при каждом переходе (открыть песню,
// плейлист): раньше открытие песни заново рисовало ВСЕ списки, отсюда задержка,
// и чем длиннее списки — тем медленнее.
const PlaylistsM = memo(PlaylistsScreen);
const RepertoireM = memo(RepertoireScreen);
const SearchM = memo(SearchScreen);
const SettingsM = memo(SettingsScreen);
const SongsM = memo(SongsScreen);

// Вкладка, над которой сейчас лента (пока листаешь) — таб-бар подсвечивает её
// сразу, не дожидаясь, пока лента доедет и вкладка откроется.
let liveTab: Tab | null = null;
const liveSubs = new Set<() => void>();
function setLiveTab(t: Tab | null) {
  if (t === liveTab) return;
  liveTab = t;
  liveSubs.forEach((f) => f());
}
function useLiveTab() {
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((n) => n + 1);
    liveSubs.add(f);
    return () => { liveSubs.delete(f); };
  }, []);
  return liveTab;
}

export default function App() {
  useEffect(() => { loadState(); initCloud().catch((e) => console.warn('[cloud] init', e)); }, []);
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: C.bg }}>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Root />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

function Root() {
  const loaded = useLoaded();
  // Только настройки: удаление/добавление песни не перерисовывает всё приложение
  const p = usePrefs();
  // Тема зависит только от фона, затемнения и своих цветов — остальные настройки её не пересчитывают
  const theme = useMemo(() => applyTheme(p), [p.bg, p.overlay, p.scheme]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const bg = p.bg;
  const content = (
    <>
      {theme.overlayAlpha > 0 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${theme.overlayAlpha})` }]} /> : null}
      <Screens />
      <SheetHost />
      <WebSearchHost />
      <ToastHost />
      <WelcomeHost />
    </>
  );

  return (
    <ThemeContext.Provider value={theme}>
      {bg.type === 'image'
        ? <ImageBackground source={{ uri: bg.uri }} style={styles.flex} resizeMode="cover">{content}</ImageBackground>
        : <View style={[styles.flex, { backgroundColor: theme.bg }]}>{content}</View>}
    </ThemeContext.Provider>
  );
}

function Screens() {
  const nav = useNav();
  const sheet = useSheet();

  // Кнопка «назад» на Android
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (sheet.kind !== 'none') { closeSheet(); return true; }
      if (canGoBack()) { goBack(); return true; }
      return false;
    });
    return () => sub.remove();
  }, [sheet.kind]);

  // ── Листание — родным механизмом iPhone ──
  // Четыре вкладки стоят в ряд в горизонтальной ленте и НИКОГДА не
  // перестраиваются: листаешь — лента едет за пальцем, отпустил дальше
  // середины или махнул — доезжает до соседней вкладки. iPhone сам решает,
  // вбок это или вверх-вниз, и сам отменяет нажатие строки под пальцем.
  // Плейлист и песня лежат поверх вкладок; свайп вправо сдвигает их
  // и открывает то, что под ними (как «назад» в приложениях iPhone).
  const { width: W } = useWindowDimensions();
  const [locked, setLocked] = useState(false);
  const lock = useCallback((on: boolean) => setLocked(on), []);
  const unlock = () => setLocked(false); // запрет листания живёт одно касание
  const editing = useSwipeEditing();

  const underTab = nav.screen === 'detail' ? tabOf(nav.preview ? 'inet' : nav.detailReturn) : tabOf(nav.screen);
  const showSongs = !!nav.playlistId && (nav.screen === 'songs' || (nav.screen === 'detail' && !nav.preview && nav.detailReturn === 'songs'));

  return (
    <PagerLockCtx.Provider value={lock}>
      <View style={styles.flex} onTouchEndCapture={unlock} onTouchCancelCapture={unlock}>
        <TabsPager tab={underTab} W={W} enabled={!locked && nav.screen !== 'songs' && nav.screen !== 'detail'} />
        {showSongs ? (
          <BackPager key={`songs-${nav.playlistId}`} W={W} enabled={!locked && nav.screen === 'songs'} onBack={goBack}>
            <SongsM playlistId={nav.playlistId!} />
          </BackPager>
        ) : null}
        {nav.screen === 'detail' ? <TabBar active={underTab} hidden /> : <TabBar active={underTab} />}
        {nav.screen === 'detail' ? (
          <BackPager key={`detail-${nav.songId ?? 'preview'}`} W={W} enabled={!locked && !editing} onBack={goBack}>
            <SongScreen />
          </BackPager>
        ) : null}
      </View>
    </PagerLockCtx.Provider>
  );
}

/** Лента из четырёх вкладок. Набор страниц постоянный — ничего не перестраивается. */
function TabsPager({ tab, W, enabled }: { tab: Tab; W: number; enabled: boolean }) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const idx = TABS.indexOf(tab);
  const x = useRef(idx * W);
  const moving = useRef(false);   // лента в движении (тащат или доезжает)
  const dragging = useRef(false); // палец на ленте
  const target = useRef<number | null>(null); // куда доедет лента после отпускания

  // Вкладку выбрали кнопкой внизу (или вернулись из песни) — ставим ленту туда
  useLayoutEffect(() => {
    if (moving.current) return;
    if (Math.abs(x.current - idx * W) < 1) return;
    x.current = idx * W;
    ref.current?.scrollTo({ x: idx * W, animated: false });
  }, [idx, W]);

  // Лента встала: открываем ту вкладку, на которой остановилась
  const settle = (pos: number) => {
    x.current = pos;
    if (!moving.current) return;
    moving.current = false;
    markSwipe(false);
    const page = Math.max(0, Math.min(TABS.length - 1, Math.round(pos / W)));
    if (TABS[page] !== getNav().screen) openTab(TABS[page]);
    target.current = null;
    setLiveTab(null);
  };
  const pageAt = (pos: number) => TABS[Math.max(0, Math.min(TABS.length - 1, Math.round(pos / W)))];

  return (
    <ScrollView
      ref={ref}
      horizontal
      pagingEnabled
      bounces={false}
      directionalLockEnabled
      scrollEnabled={enabled}
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: idx * W, y: 0 }}
      onLayout={() => { if (!moving.current) ref.current?.scrollTo({ x: idx * W, animated: false }); }}
      scrollEventThrottle={16}
      onScroll={(e) => {
        const pos = e.nativeEvent.contentOffset.x;
        x.current = pos;
        // Подсветка вкладки — сразу, по ходу ленты (после отпускания — та, куда доедет)
        if (moving.current) setLiveTab(dragging.current || target.current === null ? pageAt(pos) : TABS[target.current]);
        // Доехал ровно до страницы без пальца — встал (сигнал «остановился»
        // iPhone присылает не всегда, если отпустить медленно)
        if (moving.current && !dragging.current && Math.abs(pos - Math.round(pos / W) * W) < 0.5) settle(pos);
      }}
      onScrollBeginDrag={() => { moving.current = true; dragging.current = true; target.current = null; markSwipe(true); }}
      onScrollEndDrag={(e) => {
        dragging.current = false;
        markSwipe(false); // нажатия снова работают (через 0,3 с)
        const pos = e.nativeEvent.contentOffset.x;
        // Отпустил — iPhone уже знает, куда доедет лента: подсвечиваем ту вкладку
        const t = (e.nativeEvent as { targetContentOffset?: { x: number } }).targetContentOffset;
        if (t) { target.current = TABS.indexOf(pageAt(t.x)); setLiveTab(TABS[target.current]); }
        if (Math.abs(pos - Math.round(pos / W) * W) < 0.5) settle(pos); // уже стоит ровно
      }}
      onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
      keyboardShouldPersistTaps="handled"
      style={styles.flex}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View style={{ width: W }}><PlaylistsM /></View>
      <View style={{ width: W }}><RepertoireM /></View>
      <View style={{ width: W }}><SearchM /></View>
      <View style={{ width: W }}><SettingsM /></View>
    </ScrollView>
  );
}

/**
 * Экран поверх вкладок (плейлист, песня). Лента из двух страниц: слева
 * пустая (сквозь неё видно то, что под экраном), справа сам экран.
 * Свайп вправо — экран уезжает, отпустил дальше середины — «назад».
 */
function BackPager({ W, enabled, onBack, children }: { W: number; enabled: boolean; onBack: () => void; children: ReactNode }) {
  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const done = useRef(false);
  const moving = useRef(false);
  const dragging = useRef(false);
  const end = (pos: number) => {
    if (!moving.current) return;
    moving.current = false;
    markSwipe(false);
    if (pos < W / 2 && !done.current) { done.current = true; onBack(); }
  };
  const aligned = (pos: number) => Math.abs(pos - Math.round(pos / W) * W) < 0.5;
  return (
    <ScrollView
      ref={ref}
      horizontal
      pagingEnabled
      bounces={false}
      directionalLockEnabled
      scrollEnabled={enabled}
      showsHorizontalScrollIndicator={false}
      contentOffset={{ x: W, y: 0 }}
      onLayout={() => { if (!moving.current) ref.current?.scrollTo({ x: W, animated: false }); }}
      scrollEventThrottle={16}
      onScroll={(e) => {
        const pos = e.nativeEvent.contentOffset.x;
        if (moving.current && !dragging.current && aligned(pos)) end(pos); // доехал без пальца — встал
      }}
      onScrollBeginDrag={() => { moving.current = true; dragging.current = true; markSwipe(true); }}
      onScrollEndDrag={(e) => {
        dragging.current = false;
        markSwipe(false);
        const pos = e.nativeEvent.contentOffset.x;
        if (aligned(pos)) end(pos);
      }}
      onMomentumScrollEnd={(e) => end(e.nativeEvent.contentOffset.x)}
      keyboardShouldPersistTaps="handled"
      style={StyleSheet.absoluteFill}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      <View style={{ width: W }} pointerEvents="none" />
      <View style={{ width: W }}>
        <ScreenBg />
        {children}
      </View>
    </ScrollView>
  );
}

/** Фон под экраном поверх вкладок — тот же, что у приложения (цвет или картинка с затемнением). */
function ScreenBg() {
  const prefs = usePrefs();
  const theme = useTheme();
  const bg = prefs.bg;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bg.type === 'image'
        ? <ImageBackground source={{ uri: bg.uri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
        : <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]} />}
      {theme.overlayAlpha > 0 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${theme.overlayAlpha})` }]} /> : null}
    </View>
  );
}

const TAB_ITEMS: { tab: Tab; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { tab: 'pl', icon: 'grid-outline', label: 'Плейлисты' },
  { tab: 'rep', icon: 'musical-notes-outline', label: 'Репертуар' },
  { tab: 'inet', icon: 'search-outline', label: 'Поиск' },
  { tab: 'settings', icon: 'settings-outline', label: 'Настройки' },
];

function TabBar({ active, hidden }: { active: Tab; hidden?: boolean }) {
  const insets = useSafeAreaInsets();
  useTheme(); // перерисовка при смене цветов
  const live = useLiveTab();
  if (hidden) return null;
  if (live) active = live;
  return (
    <View style={[styles.tabbar, { paddingBottom: insets.bottom, backgroundColor: C.tabbar }]}>
      {TAB_ITEMS.map(({ tab, icon, label }) => {
        const on = tab === active;
        return <TabItem key={tab} on={on} icon={icon} label={label} onPress={() => openTab(tab)} />;
      })}
    </View>
  );
}

/** Вкладка: у выбранной значок чуть крупнее (×1.08) и белый — плавно, за 0,2 с, как на сайте. */
function TabItem({ on, icon, label, onPress }: { on: boolean; icon: keyof typeof Ionicons.glyphMap; label: string; onPress: () => void }) {
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => { Animated.timing(v, { toValue: on ? 1 : 0, duration: 200, useNativeDriver: true }).start(); }, [on, v]);
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  const color = on ? C.text : C.tabOff;
  return (
    <Pressable style={styles.tab} onPress={onPress}>
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons name={icon} size={24} color={color} />
      </Animated.View>
      <Text style={[styles.tabLbl, { color }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', minHeight: TAB_H },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 5, gap: 3 },
  tabLbl: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2 },
});
