// «Настройки»: фон приложения и перенос данных с сайта

import { useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useNoSwipe, useScrollWithSwipe } from '../nav/swipe';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import * as ImagePicker from 'expo-image-picker';
import * as Clipboard from 'expo-clipboard';

import { exportData, importFromWeb, setPrefs, useAppState } from '../store/store';
import { Header, SectionLabel } from '../ui/common';
import { C, TAB_H, overlayLabel, useTheme } from '../ui/theme';
import { toast } from '../ui/Toast';
import { hslToHex, pluralSongs } from '../utils/misc';

const PRESETS: [string, string][] = [
  ['#121212', 'Чёрный'], ['#B8A04B', 'Бежевый'], ['#BA7272', 'Розовый'], ['#3d2a1a', 'Cacao'],
  ['#5a2e08', 'Pumpkin'], ['#2d3520', 'Moss'], ['#3d1010', 'Rosehip'], ['#182028', 'Lagoon'],
  ['#6b5535', 'Beige'], ['#5a5830', 'Olive'], ['#7a4540', 'Rose'],
];

export function SettingsScreen() {
  const app = useAppState();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const swipeScroll = useScrollWithSwipe();
  const noSwipe0 = useNoSwipe(); // ползунки не листают экран
  const noSwipe1 = useNoSwipe();
  const bg = app.prefs.bg;
  const [hue, setHue] = useState(210);

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.5 });
    if (res.canceled || !res.assets?.[0]?.base64) return;
    const a = res.assets[0];
    setPrefs({ bg: { type: 'image', uri: `data:${a.mimeType || 'image/jpeg'};base64,${a.base64}` } });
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
      <GestureDetector gesture={swipeScroll}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + TAB_H + 20 }}>
        <SectionLabel style={styles.label}>Фон приложения</SectionLabel>
        <View style={styles.presets}>
          {PRESETS.map(([c]) => (
            <Pressable
              key={c}
              onPress={() => setPrefs({ bg: { type: 'color', value: c } })}
              style={[styles.preset, { backgroundColor: c }, bg.type === 'color' && bg.value === c && styles.presetActive]}
            />
          ))}
        </View>

        <View style={styles.customRow}>
          <Text style={styles.customTxt}>Свой цвет</Text>
          <GestureDetector gesture={noSwipe0}>
          <Slider
            style={{ flex: 1 }}
            minimumValue={0} maximumValue={360} step={1} value={hue}
            onValueChange={setHue}
            minimumTrackTintColor={custom} maximumTrackTintColor={theme.bg4} thumbTintColor="#fff"
          />
          </GestureDetector>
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
        <GestureDetector gesture={noSwipe1}>
        <Slider
          minimumValue={50} maximumValue={90} step={1} value={app.prefs.overlay}
          onSlidingComplete={(v) => setPrefs({ overlay: v })}
          minimumTrackTintColor={C.accent} maximumTrackTintColor={theme.bg4}
        />
        </GestureDetector>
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
      </ScrollView>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  label: { marginBottom: 12 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  preset: { width: 44, height: 44, borderRadius: 12, borderWidth: 2, borderColor: C.sep },
  presetActive: { borderColor: C.accent },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  customTxt: { color: C.text2, fontSize: 15 },
  btn: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  btnTxt: { fontSize: 15 },
  small: { color: C.text3, fontSize: 13, marginTop: 4 },
});
