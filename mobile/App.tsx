// Корень приложения: фон, экраны, таб-бар, свайпы, шторки

import { useEffect, useMemo, useRef } from 'react';
import { BackHandler, ImageBackground, Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { loadState, useAppState, useLoaded } from './src/store/store';
import { SwipeCtx } from './src/nav/swipe';
import { canGoBack, goBack, openTab, swipe, tabOf, useNav, type Screen, type Tab } from './src/nav/nav';
import { C, TAB_H, ThemeContext, themeFromPrefs, useTheme } from './src/ui/theme';
import { ToastHost } from './src/ui/Toast';
import { PlaylistsScreen, RepertoireScreen, SongsScreen } from './src/screens/ListScreens';
import { SongScreen } from './src/screens/SongScreen';
import { SearchScreen } from './src/screens/SearchScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { SheetHost } from './src/sheets/SheetHost';
import { closeSheet, useSheet } from './src/sheets/sheets';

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

  // Свайп вправо — назад или на вкладку левее, влево — на вкладку правее
  const swipeFired = useRef(false);
  const pan = useMemo(() => Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .activeOffsetX([-20, 20])
    .failOffsetY([-30, 30])
    .onBegin(() => { swipeFired.current = false; })
    .onFinalize(() => { swipeFired.current = false; })
    .onEnd(() => { swipeFired.current = false; })
    // Срабатывает во время движения, не дожидаясь, пока палец отпустят
    .onUpdate((e) => {
      if (swipeFired.current) return;
      if (Math.abs(e.translationX) < 55 || Math.abs(e.translationY) * 1.5 > Math.abs(e.translationX)) return;
      swipeFired.current = true;
      swipe(e.translationX > 0 ? 'right' : 'left');
    }), []);

  // Свайп от левого края вправо — назад (в плейлисте список прокручивается
  // и перехватывает обычный свайп, а полоска у края с прокруткой не спорит)
  const edgeFired = useRef(false);
  const edgePan = Gesture.Pan()
    .runOnJS(true)
    .maxPointers(1)
    .activeOffsetX(12)
    .failOffsetX(-12)
    .failOffsetY([-40, 40])
    .onBegin(() => { edgeFired.current = false; })
    .onFinalize(() => { edgeFired.current = false; })
    .onEnd(() => { edgeFired.current = false; })
    .onUpdate((e) => {
      if (edgeFired.current) return;
      if (e.translationX > 45 || (e.translationX > 20 && e.velocityX > 600)) {
        edgeFired.current = true; goBack();
      }
    });

  // Вкладки остаются «живыми» в фоне — поиск и прокрутка не сбрасываются
  const show = (s: Screen) => (nav.screen === s ? styles.flex : styles.hidden);

  return (
    <SwipeCtx.Provider value={pan}>
    <GestureDetector gesture={pan}>
      <View style={styles.flex}>
        <View style={show('pl')}><PlaylistsScreen /></View>
        <View style={show('rep')}><RepertoireScreen /></View>
        <View style={show('inet')}><SearchScreen /></View>
        <View style={show('settings')}><SettingsScreen /></View>
        <View style={show('songs')}>{nav.playlistId ? <SongsScreen key={nav.playlistId} /> : null}</View>
        {nav.screen === 'songs' ? (
          <GestureDetector gesture={edgePan}>
            <View style={styles.edgeZone} />
          </GestureDetector>
        ) : null}
        {nav.screen === 'detail' ? <View style={styles.flex}><SongScreen /></View> : <TabBar active={tabOf(nav.screen)} />}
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
  edgeZone: { position: 'absolute', top: 0, bottom: 0, left: 0, width: 30 },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', minHeight: TAB_H },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 5, gap: 3 },
  tabLbl: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2 },
});
