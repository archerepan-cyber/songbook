// «Настройки»: фон приложения и цвета с фото

import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NoSwipe, SwipeScrollView } from '../nav/swipe';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Slider from '@react-native-community/slider';
import * as ImagePicker from 'expo-image-picker';

import { devFakeLibrary, devRealLibrary, setPrefs, setSize, useDevLibrary, usePrefs, useSize, useSizeBusy } from '../store/store';
import { Header, SectionLabel } from '../ui/common';
import { C, TAB_H, currentScheme, overlayLabel, themed, useTheme } from '../ui/theme';
import { ROLES, colorsFromPhoto, schemeFromColors } from '../ui/scheme';
import { openSheet } from '../sheets/sheets';
import { toast } from '../ui/Toast';
import { hslToHex } from '../utils/misc';
import { PICK_FAST, pickedImageUri } from '../utils/pickedImage';

const PRESETS: [string, string][] = [
  ['#121212', 'Чёрный'], ['#B8A04B', 'Бежевый'], ['#BA7272', 'Розовый'], ['#3d2a1a', 'Cacao'],
  ['#5a2e08', 'Pumpkin'], ['#2d3520', 'Moss'], ['#3d1010', 'Rosehip'], ['#182028', 'Lagoon'],
  ['#6b5535', 'Beige'], ['#5a5830', 'Olive'], ['#7a4540', 'Rose'],
];

export function SettingsScreen() {
  const app = { prefs: usePrefs() }; // только настройки — песни их не перерисовывают
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const bg = app.prefs.bg;
  const [hue, setHue] = useState(210);

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync(PICK_FAST);
    if (res.canceled || !res.assets?.[0]) return;
    // Фон — по размеру экрана iPhone (длинная сторона ~2800 px), этого хватает для чёткости
    const uri = await pickedImageUri(res.assets[0], 2000);
    if (uri) setPrefs({ bg: { type: 'image', uri } });
  };

  const custom = hslToHex(hue, 35, 22);

  // ── Цвета с фото ──
  const [busy, setBusy] = useState(false);
  const scheme = currentScheme(app.prefs, theme);
  const pickPhotoColors = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (res.canceled || !res.assets?.[0]) return;
    setBusy(true);
    try {
      const photo = await colorsFromPhoto(res.assets[0].uri);
      setPrefs({ scheme: { photo, colors: schemeFromColors(photo) }, bg: { type: 'scheme' } });
      toast('Цвета применены ✓', 'center');
    } catch (e) {
      Alert.alert('Не получилось', e instanceof Error ? e.message : 'Не удалось прочитать фото');
    } finally {
      setBusy(false);
    }
  };
  const resetColors = () => {
    Alert.alert('Вернуть стандартные цвета?', 'Свои цвета частей приложения сбросятся.', [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Вернуть', onPress: () => setPrefs({ scheme: null, ...(bg.type === 'scheme' ? { bg: { type: 'none' as const } } : {}) }) },
    ]);
  };

  return (
    <View style={styles.root}>
      <Header title="Настройки" />
      <SwipeScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 16, paddingBottom: insets.bottom + TAB_H + 20 }}>
        <SectionLabel style={styles.label}>Размер</SectionLabel>
        <SizeToggle />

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

        {__DEV__ ? <DevLibrary /> : null}

        <SectionLabel style={[styles.label, { marginTop: 28 }]}>Цвета</SectionLabel>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }, busy && { opacity: 0.6 }]} onPress={pickPhotoColors} disabled={busy}>
          <Text style={[styles.btnTxt, { color: C.accent }]}>{busy ? '⏳ Смотрю на цвета…' : '🎨 Цвета с фото'}</Text>
        </Pressable>
        {app.prefs.scheme?.photo.length ? (
          <View style={styles.photoRow}>
            {app.prefs.scheme.photo.map((c, i) => <View key={c + i} style={[styles.photoSw, { backgroundColor: c }]} />)}
          </View>
        ) : (
          <Text style={[styles.small, { marginBottom: 10 }]}>Выберите фото — приложение возьмёт из него 6 цветов и раскрасит всё само. Любую часть можно поправить ниже.</Text>
        )}
        <View style={[styles.roles, { backgroundColor: theme.bg3 }]}>
          {ROLES.map((r, i) => (
            <Pressable
              key={r.key}
              onPress={() => openSheet({ kind: 'colorRole', role: r.key })}
              style={({ pressed }) => [styles.roleRow, i > 0 && styles.roleSep, pressed && { opacity: 0.6 }]}
            >
              <Text style={styles.roleTxt} numberOfLines={1}>{r.label}</Text>
              <View style={[styles.dot, { backgroundColor: scheme[r.key] }]} />
            </Pressable>
          ))}
        </View>
        {app.prefs.scheme ? (
          <Pressable style={[styles.btn, { backgroundColor: theme.bg3, marginTop: 10 }]} onPress={resetColors}>
            <Text style={[styles.btnTxt, { color: C.red }]}>↺ Вернуть стандартные цвета</Text>
          </Pressable>
        ) : null}

      </SwipeScrollView>
    </View>
  );
}

/**
 * «Размер»: Меньше / Больше / Больше ×2. Подсветка сразу едет к нажатому слову (0,12 с;
 * быстрее значка в нижней панели). Списки перестраиваются в фоне (setSize + useDeferredValue
 * в ListScreens), поэтому переключатель не ждёт их и не застревает.
 */
const SIZES = ['Меньше', 'Больше', 'Больше ×2'] as const;
function SizeToggle() {
  const theme = useTheme();
  const size = useSize();
  // Пока списки перестраиваются под новый размер — кружок на выбранной кнопке
  const busy = useSizeBusy();
  const [on, setOn] = useState<number>(size);
  const [w, setW] = useState(0);
  const v = useRef(new Animated.Value(size)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pick = (next: 0 | 1 | 2) => {
    if (next === on) return;
    setOn(next);
    Animated.timing(v, { toValue: next, duration: 120, useNativeDriver: true }).start();
    // Списки перестраиваем, когда подсветка уже доехала: иначе iPhone сначала
    // занят перестройкой, и подсветка стоит на месте.
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setSize(next), 140);
  };
  const cell = (w - 8 - 8) / 3;
  return (
    <View style={[styles.seg, { backgroundColor: theme.bg3 }]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
      {w ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.segPill, { width: cell, backgroundColor: theme.bg4, transform: [{ translateX: v.interpolate({ inputRange: [0, 2], outputRange: [0, (cell + 4) * 2] }) }] }]}
        />
      ) : null}
      {SIZES.map((t, i) => (
        <Pressable key={t} onPress={() => pick(i as 0 | 1 | 2)} style={styles.segBtn}>
          <View style={styles.segIn}>
            <Text style={[styles.btnTxt, { color: on === i ? C.text : C.text3, fontWeight: on === i ? '600' : '400' }]}>{t}</Text>
            {on === i && busy ? <ActivityIndicator size="small" color={C.text2} style={styles.segSpin} /> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1 },
  label: { marginBottom: 12 },
  seg: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4, marginBottom: 24 },
  segBtn: { flex: 1, alignItems: 'center', borderRadius: 10, paddingVertical: 10 },
  segIn: { flexDirection: 'row', alignItems: 'center' },
  segSpin: { marginLeft: 6, transform: [{ scale: 0.75 }] },
  segPill: { position: 'absolute', left: 4, top: 4, bottom: 4, borderRadius: 10 },
  presets: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 16 },
  preset: { width: 44, height: 44, borderRadius: 12, borderWidth: 2, borderColor: C.sep },
  presetActive: { borderColor: C.accent },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  customTxt: { color: C.text2, fontSize: 15 },
  btn: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  btnTxt: { fontSize: 15 },
  small: { color: C.text3, fontSize: 13, marginTop: 4 },
  photoRow: { flexDirection: 'row', gap: 8, marginBottom: 12, marginTop: 2 },
  photoSw: { flex: 1, height: 28, borderRadius: 8, borderWidth: 1, borderColor: C.sep },
  roles: { borderRadius: 14, overflow: 'hidden' },
  roleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 13, gap: 12 },
  roleSep: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  roleTxt: { flex: 1, color: C.text, fontSize: 15 },
  dot: { width: 26, height: 26, borderRadius: 13, borderWidth: 1.5, borderColor: C.sep },
}));

/** Только в режиме разработки: временная библиотека для проверки длинных списков (убрать перед App Store). */
function DevLibrary() {
  const n = useDevLibrary();
  const theme = useTheme();
  const btn = (label: string, onPress: () => void) => (
    <Pressable key={label} style={[styles.btn, { backgroundColor: theme.bg3, flex: 1 }]} onPress={onPress}>
      <Text style={[styles.btnTxt, { color: C.accent }]}>{label}</Text>
    </Pressable>
  );
  return (
    <>
      <SectionLabel style={[styles.label, { marginTop: 28 }]}>Проверка (только разработка)</SectionLabel>
      <Text style={[styles.small, { marginBottom: 8 }]}>
        {n ? `Сейчас тестовые песни: ${n}. Ничего не сохраняется.` : 'Сейчас ваши песни.'}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {btn('100', () => devFakeLibrary(100))}
        {btn('1000', () => devFakeLibrary(1000))}
        {btn('3000', () => devFakeLibrary(3000))}
        {n ? btn('Мои', devRealLibrary) : null}
      </View>
    </>
  );
}
