// Корень приложения: фон, экраны, таб-бар, свайпы, шторки

import { memo, useEffect, useLayoutEffect, useMemo, type ReactNode } from 'react';
import { BackHandler, ImageBackground, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { StatusBar } from 'expo-status-bar';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { loadState, useAppState, useLoaded } from './src/store/store';
import { SwipeCtx, markSwipe } from './src/nav/swipe';
import { canGoBack, goBack, openTab, swipe, swipeTarget, tabOf, useNav, type Screen, type Tab } from './src/nav/nav';
import { C, TAB_H, ThemeContext, themeFromPrefs, useTheme } from './src/ui/theme';
import { ToastHost } from './src/ui/Toast';
import { PlaylistsScreen, RepertoireScreen, SongsScreen } from './src/screens/ListScreens';
import { SongScreen } from './src/screens/SongScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SheetHost } from './src/sheets/SheetHost';
import { closeSheet, useSheet } from './src/sheets/sheets';

// Экраны-вкладки не перерисовываются при каждом переходе (открыть песню,
// плейлист): раньше открытие песни заново рисовало ВСЕ списки, отсюда задержка,
// и чем длиннее списки — тем медленнее.
const PlaylistsM = memo(PlaylistsScreen);
const RepertoireM = memo(RepertoireScreen);
const SearchM = memo(SearchScreen);
const SettingsM = memo(SettingsScreen);
const SongsM = memo(SongsScreen);

export default function App() {
  useEffect(() => { loadState(); }, []);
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
  const app = useAppState();
  const theme = useMemo(() => themeFromPrefs(app.prefs), [app.prefs]);
  if (!loaded) return <View style={{ flex: 1, backgroundColor: C.bg }} />;

  const bg = app.prefs.bg;
  const content = (
    <>
      {theme.overlayAlpha > 0 ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: `rgba(0,0,0,${theme.overlayAlpha})` }]} /> : null}
      <Screens />
      <SheetHost />
      <ToastHost />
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

  // ── Свайп как листание рабочих столов iPhone ──
  // Экран едет за пальцем, соседний выезжает рядом. Отпустил дальше трети
  // экрана (или быстро махнул) — доезжает, иначе возвращается на место.
  // Работает с любого места экрана, одновременно с прокруткой списков.
  const { width: W } = useWindowDimensions();
  const tx = useSharedValue(0);
  const wSV = useSharedValue(W);
  const marked = useSharedValue(false);
  const canPrev = useSharedValue(false); // есть экран слева (палец вправо)
  const canNext = useSharedValue(false); // есть экран справа (палец влево)
  const prev = swipeTarget('right', nav);
  const next = swipeTarget('left', nav);
  useEffect(() => { wSV.value = W; }, [W, wSV]);
  useEffect(() => { canPrev.value = !!prev; canNext.value = !!next; }, [prev, next, canPrev, canNext]);
  // Новый экран открылся (свайпом или кнопкой) — всё на место
  useLayoutEffect(() => { tx.value = 0; }, [nav.screen, nav.playlistId, nav.songId, tx]);

  const finish = (dir: 'left' | 'right') => { swipe(dir); };

  // Новый способ жестов (библиотека жестов v3): прокрутки списков и текста
  // объявлены «одновременными» с этим свайпом, поэтому он ловится с любого места.
  const pan = usePanGesture({
    maxPointers: 1,
    activeOffsetX: [-12, 12],
    failOffsetY: [-30, 30],     // палец может идти чуть наискосок
    cancelsJSResponder: true,   // начался свайп — нажатие на строку сразу отменяется
    onUpdate: (e) => {
      'worklet';
      if (!marked.value) { marked.value = true; scheduleOnRN(markSwipe, true); } // идёт свайп — нажатия не считаются
      let x = e.translationX;
      if (x > 0 && !canPrev.value) x = x * 0.15;  // некуда — лёгкое сопротивление
      if (x < 0 && !canNext.value) x = x * 0.15;
      tx.value = x;
    },
    onDeactivate: (e) => {
      'worklet';
      const w = wSV.value;
      const goPrev = canPrev.value && (e.translationX > w / 3 || (e.velocityX > 500 && e.translationX > 20));
      const goNext = canNext.value && (e.translationX < -w / 3 || (e.velocityX < -500 && e.translationX < -20));
      if (goPrev) {
        tx.value = withTiming(w, { duration: 180 }, (done) => { if (done) scheduleOnRN(finish, 'right'); });
      } else if (goNext) {
        tx.value = withTiming(-w, { duration: 180 }, (done) => { if (done) scheduleOnRN(finish, 'left'); });
      } else {
        tx.value = withTiming(0, { duration: 180 });
      }
    },
    // Только если экран реально ехал: обычный тап тоже проходит через onFinalize
    onFinalize: () => {
      'worklet';
      if (marked.value) { marked.value = false; scheduleOnRN(markSwipe, false); }
    },
  });

  const curStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));
  const prevStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value - wSV.value }] }));
  const nextStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value + wSV.value }] }));

  // Вкладки остаются «живыми» в фоне — поиск и прокрутка не сбрасываются.
  // Видны только текущий экран и соседи (они стоят за краем экрана).
  const slot = (s: Screen, child: ReactNode) => {
    const style = s === nav.screen ? curStyle : s === prev ? prevStyle : s === next ? nextStyle : null;
    return (
      <Animated.View key={s} pointerEvents={s === nav.screen ? 'auto' : 'none'} style={style ? [StyleSheet.absoluteFill, style] : styles.hidden}>
        {child}
      </Animated.View>
    );
  };

  return (
    <SwipeCtx.Provider value={pan}>
    <GestureDetector gesture={pan}>
      <View style={styles.flex}>
        {slot('pl', <PlaylistsM />)}
        {slot('rep', <RepertoireM />)}
        {slot('inet', <SearchM />)}
        {slot('settings', <SettingsM />)}
        {slot('songs', nav.playlistId ? <SongsM key={nav.playlistId} playlistId={nav.playlistId} /> : null)}
        {nav.screen === 'detail' ? slot('detail', <SongScreen />) : <TabBar active={tabOf(nav.screen)} />}
      </View>
    </GestureDetector>
    </SwipeCtx.Provider>
  );
}

const TAB_ITEMS: { tab: Tab; icon: keyof typeof Ionicons.glyphMap; label: string }[] = [
  { tab: 'pl', icon: 'grid-outline', label: 'Плейлисты' },
  { tab: 'rep', icon: 'musical-notes-outline', label: 'Репертуар' },
  { tab: 'inet', icon: 'search-outline', label: 'Поиск' },
  { tab: 'settings', icon: 'settings-outline', label: 'Настройки' },
];

function TabBar({ active }: { active: Tab }) {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  return (
    <View style={[styles.tabbar, { paddingBottom: insets.bottom, backgroundColor: theme.hasImage ? 'rgba(0,0,0,0.5)' : 'rgba(12,12,12,0.97)' }]}>
      {TAB_ITEMS.map(({ tab, icon, label }) => {
        const on = tab === active;
        const color = on ? '#fff' : 'rgba(255,255,255,0.4)';
        return (
          <Pressable key={tab} style={styles.tab} onPress={() => openTab(tab)}>
            <Ionicons name={icon} size={24} color={color} />
            <Text style={[styles.tabLbl, { color }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hidden: { display: 'none' },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', minHeight: TAB_H },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 5, gap: 3 },
  tabLbl: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2 },
});
