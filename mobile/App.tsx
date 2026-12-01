// Корень приложения: фон, экраны, таб-бар, свайпы, шторки

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { BackHandler, ImageBackground, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { loadState, useAppState, useLoaded } from './src/store/store';
import { PagerLockCtx, markSwipe } from './src/nav/swipe';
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
  // Экраны стоят в ряд в горизонтальной ленте с постраничным листанием —
  // это родной механизм iPhone (так листаются рабочие столы): экран едет за
  // пальцем с любого места, отпустил дальше середины или махнул — доезжает,
  // иначе возвращается. Вбок — листает, вверх-вниз — прокручивает текст.
  // В ленте видны только текущий экран и его соседи, остальные скрыты
  // (но остаются «живыми» — поиск и прокрутка не сбрасываются).
  const { width: W } = useWindowDimensions();
  const prev = swipeTarget('right', nav);
  const next = swipeTarget('left', nav);
  const shown = ORDER.filter((s) => s === nav.screen || s === prev || s === next);
  const curIdx = shown.indexOf(nav.screen);

  const ref = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [locked, setLocked] = useState(false);
  const lock = useCallback((on: boolean) => setLocked(on), []);
  // Запрет листания никогда не «залипает»: снимается при любом отпускании
  // пальца и при любом переходе между экранами.
  const unlock = () => setLocked(false);
  useEffect(unlock, [nav.screen, nav.playlistId, nav.songId, nav.preview]);

  // При каждом переходе ставим ленту на текущий экран в том же кадре, где
  // меняется набор экранов (иначе на миг мелькнул бы соседний).
  // Крошечная добавка меняется каждый раз, чтобы значение точно «обновилось».
  const flip = useRef({ deps: [] as unknown[], v: 0 });
  const deps = [curIdx, W, nav.screen, nav.playlistId, nav.songId, nav.preview];
  if (deps.some((d, i) => d !== flip.current.deps[i])) {
    flip.current = { deps, v: flip.current.v ? 0 : 0.01 };
  }
  const offsetX = curIdx * W + flip.current.v;
  useLayoutEffect(() => {
    ref.current?.scrollTo({ x: curIdx * W, animated: false }); // запасной вариант
  }, [offsetX]);

  // ── ВРЕМЕННО: строка отладки вверху экрана ──
  const [dbg, setDbg] = useState({ ev: '-', x: 0, n: 0 });
  const note = (ev: string, x: number) => setDbg((d) => ({ ev, x: Math.round(x), n: d.n + 1 }));

  // Лента остановилась: если на соседнем экране — переходим туда
  const settle = (x: number) => {
    note('settle', x);
    markSwipe(false);
    const page = Math.round(x / W);
    if (page < curIdx) swipe('right');
    else if (page > curIdx) swipe('left');
  };

  // Вкладки остаются «живыми» в фоне — поиск и прокрутка не сбрасываются.
  const slot = (s: Screen, child: ReactNode) => (
    <View key={s} pointerEvents={s === nav.screen ? 'auto' : 'none'} style={shown.includes(s) ? { width: W } : styles.hidden}>
      {child}
    </View>
  );

  return (
    <PagerLockCtx.Provider value={lock}>
      <View style={styles.flex} onTouchEndCapture={unlock} onTouchCancelCapture={unlock}>
        <ScrollView
          ref={ref}
          horizontal
          pagingEnabled
          scrollEnabled={!locked}
          bounces
          directionalLockEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: offsetX, y: 0 }}
          scrollEventThrottle={16}
          onScrollBeginDrag={(e) => { note('begin', e.nativeEvent.contentOffset.x); markSwipe(true); }}
          onScrollEndDrag={(e) => {
            const x = e.nativeEvent.contentOffset.x;
            const v = e.nativeEvent.velocity?.x ?? 0;
            note(`end v${v.toFixed(1)}`, x);
            if (v === 0 && Math.abs(x - Math.round(x / W) * W) < 1) settle(x); // встал ровно, без доезда
          }}
          onMomentumScrollEnd={(e) => settle(e.nativeEvent.contentOffset.x)}
          keyboardShouldPersistTaps="handled"
          style={styles.flex}
          contentContainerStyle={{ flexGrow: 1 }}
        >
          {slot('pl', <PlaylistsM />)}
          {slot('songs', nav.playlistId ? <SongsM key={nav.playlistId} playlistId={nav.playlistId} /> : null)}
          {slot('rep', <RepertoireM />)}
          {slot('inet', <SearchM />)}
          {slot('settings', <SettingsM />)}
          {nav.screen === 'detail' ? slot('detail', <SongScreen />) : null}
        </ScrollView>
        {nav.screen === 'detail' ? null : <TabBar active={tabOf(nav.screen)} />}
        <View pointerEvents="none" style={styles.dbg}>
          <Text style={styles.dbgTxt}>
            {`${nav.screen} [${shown.join(',')}] i${curIdx} W${Math.round(W)} off${Math.round(offsetX)} ${locked ? 'LOCK' : 'free'} | #${dbg.n} ${dbg.ev} x${dbg.x}`}
          </Text>
        </View>
      </View>
    </PagerLockCtx.Provider>
  );
}

// Порядок экранов в ленте: «предыдущий» экран всегда левее текущего.
// Скрытые не занимают места, так что рядом видны только соседи.
const ORDER: Screen[] = ['pl', 'songs', 'rep', 'inet', 'settings', 'detail'];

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
  dbg: { position: 'absolute', top: 50, left: 6, right: 6, backgroundColor: 'rgba(200,0,0,0.75)', borderRadius: 6, padding: 4 },
  dbgTxt: { color: '#fff', fontSize: 11, fontWeight: '600' },
  tabbar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', minHeight: TAB_H },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingTop: 8, paddingBottom: 5, gap: 3 },
  tabLbl: { fontSize: 10, fontWeight: '500', letterSpacing: 0.2 },
});
