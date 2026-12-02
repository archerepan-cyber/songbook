// Корень приложения: фон, экраны, таб-бар, свайпы, шторки

import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, ImageBackground, Pressable, StyleSheet, Text, View, type GestureResponderEvent } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { loadState, useAppState, useLoaded } from './src/store/store';
import { PagerLockCtx, isSwipeEditing, markSwipe } from './src/nav/swipe';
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
  // Касания только «подсматриваем», ничего не перехватывая. Направление
  // решается после первых 8 точек: вбок — свайп, вверх-вниз — прокрутка.
  // Отпустил палец дальше 50 точек вбок — текущий экран за 0,2 с
  // быстро растворяется, затем открывается соседний (новый — сразу целиком).
  const t = useRef({ sx: 0, sy: 0, lx: 0, ly: 0, axis: null as 'x' | 'y' | null, dragging: false, blocked: false });
  const lock = useCallback((on: boolean) => { if (on) { t.current.blocked = true; t.current.dragging = false; markSwipe(false); } }, []);

  const fade = useRef(new Animated.Value(1)).current;
  const [fading, setFading] = useState<{ from: Screen; dir: 'left' | 'right' } | null>(null);
  useEffect(() => {
    if (!fading) return;
    fade.setValue(1);
    const anim = Animated.timing(fade, { toValue: 0, duration: 90, easing: Easing.ease, useNativeDriver: true });
    anim.start(() => swipe(fading.dir));
    return () => anim.stop();
  }, [fading, fade]);
  // Перешли на новый экран — старый уже скрыт, возвращаем ему видимость
  useEffect(() => { setFading(null); fade.setValue(1); }, [nav.screen, nav.playlistId, nav.songId, nav.preview, fade]);

  const onStart = (e: GestureResponderEvent) => {
    const g = t.current;
    const touches = e.nativeEvent.touches;
    const p = touches[0] ?? e.nativeEvent;
    g.sx = g.lx = p.pageX; g.sy = g.ly = p.pageY;
    g.axis = null; g.dragging = false;
    g.blocked = touches.length > 1; // второй палец (щипок) — не свайп
    if (g.blocked) markSwipe(false);
  };
  const onMove = (e: GestureResponderEvent) => {
    const g = t.current;
    const touches = e.nativeEvent.touches;
    if (touches.length > 1) { g.blocked = true; g.dragging = false; markSwipe(false); return; }
    if (g.blocked || !touches[0]) return;
    g.lx = touches[0].pageX; g.ly = touches[0].pageY;
    const dx = g.lx - g.sx, dy = g.ly - g.sy;
    if (!g.axis && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) g.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
    if (g.axis !== 'x' || g.dragging) return;
    const n = getNav();
    if (dx > 0 && swipeTarget('right', n)) g.dragging = true;
    if (dx < 0 && swipeTarget('left', n)) g.dragging = true;
    if (g.dragging) markSwipe(true); // нажатие на строку под пальцем не сработает
  };
  const onEnd = (e: GestureResponderEvent, cancelled: boolean) => {
    const g = t.current;
    if (!g.dragging || g.blocked) { g.axis = null; g.dragging = false; return; }
    g.dragging = false; g.axis = null;
    markSwipe(false);
    if (isSwipeEditing() || fading) return;
    // Если касание отобрала система — берём последнее известное положение пальца
    const p = cancelled ? null : e.nativeEvent.changedTouches[0];
    const dx = (p ? p.pageX : g.lx) - g.sx;
    const dy = (p ? p.pageY : g.ly) - g.sy;
    if (Math.abs(dx) <= 50 || Math.abs(dy) > Math.abs(dx)) return;
    const dir = dx > 0 ? 'right' : 'left';
    if (!swipeTarget(dir, getNav())) return;
    setFading({ from: getNav().screen, dir });
  };

  // Вкладки остаются «живыми» в фоне — поиск и прокрутка не сбрасываются.
  // Виден только текущий экран.
  const slot = (s: Screen, child: ReactNode) => (
    <Animated.View
      key={s}
      style={s === nav.screen ? [styles.flex, fading?.from === s ? { opacity: fade } : null] : styles.hidden}
    >
      {child}
    </Animated.View>
  );

  return (
    <PagerLockCtx.Provider value={lock}>
      <View
        style={styles.flex}
        onTouchStartCapture={onStart}
        onTouchMoveCapture={onMove}
        onTouchEndCapture={(e) => onEnd(e, false)}
        onTouchCancelCapture={(e) => onEnd(e, true)}
      >
        {slot('pl', <PlaylistsM />)}
        {slot('songs', nav.playlistId ? <SongsM key={nav.playlistId} playlistId={nav.playlistId} /> : null)}
        {slot('rep', <RepertoireM />)}
        {slot('inet', <SearchM />)}
        {slot('settings', <SettingsM />)}
        {nav.screen === 'detail' ? slot('detail', <SongScreen />) : null}
        {nav.screen === 'detail' ? null : <TabBar active={tabOf(nav.screen)} />}
      </View>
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
