// «Настройки»: фон приложения и перенос данных с сайта

import { useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NoSwipe, SwipeScrollView } from '../nav/swipe';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';

import { exportData, importFromWeb, setPrefs, useAppState } from '../store/store';
import { Header, SectionLabel } from '../ui/common';
import { C, TAB_H, overlayLabel, useTheme, themed } from '../ui/theme';
import { toast } from '../ui/Toast';
import { hslToHex, pluralSongs } from '../utils/misc';
import { pickedImageUri } from '../utils/pickedImage';

const PRESETS: [string, string][] = [
  ['#121212', 'Чёрный'], ['#B8A04B', 'Бежевый'], ['#BA7272', 'Розовый'], ['#3d2a1a', 'Cacao'],
  ['#5a2e08', 'Pumpkin'], ['#2d3520', 'Moss'], ['#3d1010', 'Rosehip'], ['#182028', 'Lagoon'],
  ['#6b5535', 'Beige'], ['#5a5830', 'Olive'], ['#7a4540', 'Rose'],
];

// «Палитры» — 11 наборов по 4 сочетающихся цвета (вторая часть ленты фона)
const PALETTES: string[][] = [
  ['#c6aa53', '#f95033', '#00ab91', '#afe0e1'],
  ['#e2382a', '#ffeca9', '#c19b67', '#47656a'],
  ['#fdadb2', '#f5e9bd', '#797331', '#c8879e'],
  ['#fa748a', '#ab4827', '#00693d', '#121414'],
  ['#b9662a', '#ebcd9b', '#60663b', '#2c3c42'],
  ['#b9bc8c', '#356c3c', '#202b20', '#49143c'],
  ['#a32732', '#ffaa2e', '#00453d', '#ba9faa'],
  ['#af8888', '#c5562b', '#60736c', '#006683'],
  ['#a32732', '#758738', '#0d2f44', '#2c3c42'],
  ['#fdadb2', '#a53a24', '#f5e9bd', '#ffbd79'],
  ['#fa748a', '#b87e30', '#aca8d1', '#683b4d'],
];
const SQ = 44, SQ_GAP = 8, PAL_PAD = 6, PAL_BORDER = 1.5;
const PAL_W = SQ * 2 + SQ_GAP + PAL_PAD * 2 + PAL_BORDER * 2;  // ширина одной палитры
const PAL_GAP = 10;

export function SettingsScreen() {
  const app = useAppState();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bg = app.prefs.bg;
  const [hue, setHue] = useState(210);
  const [stripW, setStripW] = useState(0);        // ширина видимой части ленты
  const [onPalettes, setOnPalettes] = useState(false);
  const onPalRef = useRef(false);
  const stripRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.5 });
    if (res.canceled || !res.assets?.[0]) return;
    const uri = await pickedImageUri(res.assets[0]);
    if (uri) setPrefs({ bg: { type: 'image', uri } });
  };

  const importWeb = async () => {
    const text = await Clipboard.getStringAsync();
    if (!text.trim().startsWith('{')) {
      Alert.alert('В буфере обмена нет данных', 'Откройте сайт в Safari → «Настройки» → «Перенести в приложение», затем вернитесь сюда.');
      return;
    }
    Alert.alert('Заменить песни в приложении?', 'Песни и плейлисты из приложения заменятся данными с сайта.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Перенести', onPress: () => {
          try {
            const r = importFromWeb(text);
            toast(`Перенесено: ${pluralSongs(r.songs)}`);
          } catch (e) {
            Alert.alert('Не получилось', e instanceof Error ? e.message : 'Данные не распознаны');
          }
        },
      },
    ]);
  };

  const backup = async () => {
    await Clipboard.setStringAsync(exportData());
    toast('Резервная копия скопирована ✓');
  };

  const custom = hslToHex(hue, 35, 22);

  return (
    <View style={styles.root}>
      <Header title="Настройки" />
      <SwipeScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + TAB_H + 20 }}>
        <SectionLabel style={styles.label}>{onPalettes ? 'Палитры' : 'Фон приложения'}</SectionLabel>
        {/* Лента: первая страница — цвета фона, дальше палитры. Пока палец на ней, вкладки не листаются. */}
        <NoSwipe style={styles.strip}>
          <ScrollView
            ref={stripRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            decelerationRate="fast"
            snapToOffsets={stripW ? [0, ...PALETTES.map((_, i) => stripW + i * (PAL_W + PAL_GAP))] : undefined}
            onLayout={(e) => setStripW(e.nativeEvent.layout.width)}
            scrollEventThrottle={16}
            onScroll={(e) => {
              const on = stripW > 0 && e.nativeEvent.contentOffset.x > stripW / 2;
              if (on !== onPalRef.current) { onPalRef.current = on; setOnPalettes(on); }
            }}
          >
            <View style={[styles.presets, { width: stripW || undefined }]}>
              {PRESETS.map(([c]) => (
                <Pressable
                  key={c}
                  onPress={() => setPrefs({ bg: { type: 'color', value: c } })}
                  style={[styles.preset, { backgroundColor: c }, bg.type === 'color' && bg.value === c && styles.presetActive]}
                />
              ))}
              {/* Стрелка «дальше — палитры»: тонкий уголок цвета полосок между строками */}
              <Pressable style={styles.arrow} hitSlop={10} onPress={() => stripRef.current?.scrollTo({ x: stripW, animated: true })}>
                <View style={styles.chevron} />
              </Pressable>
            </View>
            <View style={styles.palettes}>
              {PALETTES.map((pal, i) => {
                const on = bg.type === 'palette' && bg.colors.join() === pal.join();
                return (
                  <Pressable
                    key={i}
                    onPress={() => setPrefs({ bg: { type: 'palette', colors: pal } })}
                    style={({ pressed }) => [styles.palette, on && styles.presetActive, pressed && { opacity: 0.7 }]}
                  >
                    {pal.map((c, j) => <View key={j} style={[styles.preset, { backgroundColor: c }]} />)}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </NoSwipe>

        <View style={styles.customRow}>
          <Text style={styles.customTxt}>Свой цвет</Text>
          <NoSwipe style={{ flex: 1 }}>
          <Slider
            minimumValue={0} maximumValue={360} step={1} value={hue}
            onValueChange={setHue}
            minimumTrackTintColor={custom} maximumTrackTintColor={theme.bg4} thumbTintColor="#fff"
          />
          </NoSwipe>
          <Pressable onPress={() => setPrefs({ bg: { type: 'color', value: custom } })} style={[styles.preset, { backgroundColor: custom }]} />
        </View>

        <SectionLabel style={styles.label}>Картинка на фон</SectionLabel>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={pickImage}>
          <Text style={[styles.btnTxt, { color: C.accent }]}>🖼 Выбрать из галереи</Text>
        </Pressable>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={() => setPrefs({ bg: { type: 'none' } })}>
          <Text style={[styles.btnTxt, { color: C.red }]}>✕ Сбросить фон</Text>
        </Pressable>

        <SectionLabel style={[styles.label, { marginTop: 20 }]}>Затемнение</SectionLabel>
        <NoSwipe>
        <Slider
          minimumValue={50} maximumValue={90} step={1} value={app.prefs.overlay}
          onSlidingComplete={(v) => setPrefs({ overlay: v })}
          minimumTrackTintColor={C.accent} maximumTrackTintColor={theme.bg4}
        />
        </NoSwipe>
        <Text style={styles.small}>{overlayLabel(app.prefs.overlay)}</Text>

        <SectionLabel style={[styles.label, { marginTop: 28 }]}>Данные</SectionLabel>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={importWeb}>
          <Text style={[styles.btnTxt, { color: C.accent }]}>⬇︎ Перенести песни с сайта</Text>
        </Pressable>
        <Text style={[styles.small, { marginBottom: 12 }]}>
          На сайте в «Настройках» нажмите «Перенести в приложение», потом эту кнопку.
        </Text>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={backup}>
          <Text style={[styles.btnTxt, { color: C.text2 }]}>📋 Скопировать резервную копию</Text>
        </Pressable>
        <Text style={styles.small}>{pluralSongs(app.songs.length)} · плейлистов: {app.playlists.length}</Text>
      </SwipeScrollView>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1 },
  label: { marginBottom: 12 },
  strip: { marginHorizontal: -20, marginBottom: 16 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', gap: 10, paddingHorizontal: 20 },
  arrow: { position: 'absolute', right: 14, top: 0, bottom: 0, width: 24, alignItems: 'center', justifyContent: 'center' },
  chevron: {
    width: 11, height: 11, marginRight: 4, transform: [{ rotate: '45deg' }],
    borderTopWidth: 1.5, borderRightWidth: 1.5, borderColor: C.text3, opacity: 0.55,
  },
  palettes: { flexDirection: 'row', gap: PAL_GAP, paddingLeft: 20, paddingRight: 20 },
  palette: {
    width: PAL_W, flexDirection: 'row', flexWrap: 'wrap', gap: SQ_GAP, padding: PAL_PAD,
    borderWidth: PAL_BORDER, borderColor: C.sep, borderRadius: 16,
  },
  preset: { width: 44, height: 44, borderRadius: 12, borderWidth: 2, borderColor: C.sep },
  presetActive: { borderColor: C.accent },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  customTxt: { color: C.text2, fontSize: 15 },
  btn: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  btnTxt: { fontSize: 15 },
  small: { color: C.text3, fontSize: 13, marginTop: 4 },
}));
