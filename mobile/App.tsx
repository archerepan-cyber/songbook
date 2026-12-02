// Корень приложения: фон, экраны, таб-бар, свайпы, шторки

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureDetector, GestureHandlerRootView, usePanGesture } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { loadState, useAppState, useLoaded } from './src/store/store';
import { PagerLockCtx, SwipeCtx, isSwipeEditing, markSwipe } from './src/nav/swipe';
import { canGoBack, getNav, goBack, openTab, swipe, swipeTarget, tabOf, useNav, type Screen, type Tab } from './src/nav/nav';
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

  // ── Свайп как на сайте ──
  // Настоящий жест «вбок», который работает одновременно с прокрутками
  // (раньше прокрутка отбирала палец, и свайп срабатывал через раз).
  // Палец пошёл вбок — нажатие на строку под ним сразу отменяется.
  // Отпустил дальше 50 точек вбок — экран мгновенно гаснет и открывается
  // соседний. Ползунки, «≡», щипок и правка текста свайп не запускают.
  const blocked = useRef(false);
  const lock = useCallback((on: boolean) => { if (on) blocked.current = true; }, []);

  const fade = useRef(new Animated.Value(1)).current;
  const busy = useRef(false);
  // Новый экран показан — возвращаем видимость (в том же кадре)
  useLayoutEffect(() => { busy.current = false; fade.setValue(1); }, [nav.screen, nav.playlistId, nav.songId, nav.preview, fade]);

  const finish = (dx: number, dy: number) => {
    markSwipe(false);
    if (blocked.current || busy.current || isSwipeEditing()) return;
    if (Math.abs(dx) <= 50 || Math.abs(dy) > Math.abs(dx)) return;
    const dir = dx > 0 ? 'right' : 'left';
    if (!swipeTarget(dir, getNav())) return;
    busy.current = true;
    Animated.timing(fade, { toValue: 0, duration: 60, easing: Easing.ease, useNativeDriver: true })
      .start(() => swipe(dir));
  };

  const pan = usePanGesture({
    runOnJS: true,
    maxPointers: 1,            // два пальца — это щипок, не свайп
    activeOffsetX: [-12, 12],
    failOffsetY: [-25, 25],    // ушёл вверх-вниз раньше — это прокрутка
    cancelsJSResponder: true,  // палец пошёл вбок — строка не нажимается
    onActivate: () => { if (!blocked.current) markSwipe(true); },
    onDeactivate: (e) => finish(e.translationX, e.translationY),
    onFinalize: () => markSwipe(false),
  });

  // Вкладки остаются «живыми» в фоне — поиск и прокрутка не сбрасываются.
  // Виден только текущий экран.
  const slot = (s: Screen, child: ReactNode) => (
    <View key={s} style={s === nav.screen ? styles.flex : styles.hidden}>{child}</View>
  );

  return (
    <PagerLockCtx.Provider value={lock}>
    <SwipeCtx.Provider value={pan}>
      <GestureDetector gesture={pan}>
        <View
          style={styles.flex}
          onTouchStartCapture={(e) => { blocked.current = e.nativeEvent.touches.length > 1; }}
          onTouchMoveCapture={(e) => { if (e.nativeEvent.touches.length > 1) blocked.current = true; }}
        >
          <Animated.View style={[styles.flex, { opacity: fade }]}>
            {slot('pl', <PlaylistsM />)}
            {slot('songs', nav.playlistId ? <SongsM key={nav.playlistId} playlistId={nav.playlistId} /> : null)}
            {slot('rep', <RepertoireM />)}
            {slot('inet', <SearchM />)}
            {slot('settings', <SettingsM />)}
            {nav.screen === 'detail' ? slot('detail', <SongScreen />) : null}
          </Animated.View>
          {nav.screen === 'detail' ? null : <TabBar active={tabOf(nav.screen)} />}
        </View>
      </GestureDetector>
    </SwipeCtx.Provider>
    </PagerLockCtx.Provider>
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
  const color = on ? '#fff' : 'rgba(255,255,255,0.4)';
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
