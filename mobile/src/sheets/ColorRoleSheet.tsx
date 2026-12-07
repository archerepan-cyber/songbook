// Шторка «цвет одной части приложения» («Настройки» → «Цвета» → строка).
// Цвета с фото, цвета, которые уже есть в приложении, и свой цвет ползунками.
// Цвет применяется сразу — видно за шторкой. «Отмена» возвращает как было.

import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Slider from '@react-native-community/slider';

import { setPrefs, usePrefs } from '../store/store';
import { Buttons, Sheet } from '../ui/common';
import { C, currentScheme, themed, useTheme } from '../ui/theme';
import { ROLES, contrast, fromHsl, toHsl, type RoleKey, type SchemeColors } from '../ui/scheme';
import { closeSheet } from './sheets';

/** С чем сравнивать читаемость: текст — с его фоном, фон — с текстом на нём. */
const READ_AGAINST: Record<RoleKey, RoleKey> = {
  bg: 'text', surface: 'text', search: 'searchText', searchText: 'search', searchHint: 'search',
  text: 'bg', text2: 'bg', text3: 'bg', accent: 'bg', chord: 'bg', section: 'bg',
  tabbar: 'tabOff', tabOff: 'tabbar', sep: 'bg',
};

const NEUTRALS = ['#ffffff', '#d9d9d9', '#a6a6a6', '#737373', '#404040', '#1c1c1c', '#000000'];

/** Задать цвет одной части. Своих цветов ещё нет — создаются из того, как приложение выглядит сейчас. */
export function setRoleColor(base: SchemeColors, role: RoleKey, hex: string, photo: string[]) {
  const colors = { ...base, [role]: hex };
  setPrefs({ scheme: { photo, colors }, ...(role === 'bg' ? { bg: { type: 'scheme' as const } } : {}) });
}

export function ColorRoleSheet({ visible, role: roleProp }: { visible: boolean; role: RoleKey | null }) {
  // Последний открытый элемент — чтобы шторка уезжала с анимацией, а не пропадала
  const last = useRef<RoleKey | null>(roleProp);
  if (roleProp) last.current = roleProp;
  const role = last.current;
  const app = { prefs: usePrefs() }; // только настройки — песни их не перерисовывают
  const theme = useTheme();
  const scheme = currentScheme(app.prefs, theme);
  const photo = app.prefs.scheme?.photo ?? [];
  const cur = role ? scheme[role] : '#000000';

  // Как было до открытия — для «Отмены»
  const orig = useRef<{ prefs: typeof app.prefs } | null>(null);
  const [hsl, setHsl] = useState<[number, number, number]>([0, 0, 0]);
  const [preview, setPreview] = useState(cur);
  useEffect(() => {
    if (visible && role) {
      orig.current = { prefs: app.prefs };
      const h = toHsl(cur);
      setHsl([h[0], h[1], h[2]]);
      setPreview(cur);
    }
    // только при открытии
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, role]);

  if (!role) return null;
  const label = ROLES.find((r) => r.key === role)?.label ?? '';

  const apply = (hex: string) => {
    setPreview(hex);
    setRoleColor(scheme, role, hex, photo);
  };
  const pick = (hex: string) => {
    const h = toHsl(hex);
    setHsl([h[0], h[1], h[2]]);
    apply(hex);
  };
  const slide = (i: 0 | 1 | 2, v: number, commit: boolean) => {
    const next = [...hsl] as [number, number, number];
    next[i] = v;
    setHsl(next);
    const hex = fromHsl(next[0], next[1], next[2]);
    if (commit) apply(hex); else setPreview(hex);
  };
  const cancel = () => {
    if (orig.current) setPrefs({ scheme: orig.current.prefs.scheme ?? null, bg: orig.current.prefs.bg });
    closeSheet();
  };

  const other = scheme[READ_AGAINST[role]];
  const ratio = contrast(preview, other);
  const textRole = !['bg', 'surface', 'search', 'tabbar', 'sep'].includes(role);
  // Из приложения: цвета других частей (без повторов)
  const inApp = [...new Set(Object.values(scheme))];

  const Row = ({ title, colors }: { title: string; colors: string[] }) => (
    colors.length ? (
      <>
        <Text style={styles.sub}>{title}</Text>
        <View style={styles.swatches}>
          {colors.map((c, i) => (
            <Pressable key={c + i} onPress={() => pick(c)} style={[styles.sw, { backgroundColor: c }, c === preview && styles.swOn]} />
          ))}
        </View>
      </>
    ) : null
  );

  return (
    // Свайп вниз / тап по фону — оставить выбранное (оно уже видно); вернуть как было — «Отмена»
    <Sheet visible={visible} onClose={closeSheet} title={label}>
      <View style={styles.body}>
      <View style={styles.previewRow}>
        <View style={[styles.preview, { backgroundColor: preview }]} />
        <View style={{ flex: 1 }}>
          <Text style={styles.hex}>{preview.toUpperCase()}</Text>
          {role !== 'sep' && ratio < 3
            ? <Text style={styles.warn}>Плохо читается — слишком похож на {textRole ? 'фон' : 'текст'}</Text>
            : null}
        </View>
      </View>

      <Row title="С фото" colors={photo} />
      <Row title="Уже в приложении" colors={inApp} />
      <Row title="Белый — серый — чёрный" colors={NEUTRALS} />

      <Text style={styles.sub}>Свой цвет</Text>
      <Text style={styles.sl}>Оттенок</Text>
      <Slider minimumValue={0} maximumValue={359} step={1} value={hsl[0]}
        onValueChange={(v) => slide(0, v, false)} onSlidingComplete={(v) => slide(0, v, true)}
        minimumTrackTintColor={fromHsl(hsl[0], 0.7, 0.55)} maximumTrackTintColor={theme.bg4} />
      <Text style={styles.sl}>Насыщенность</Text>
      <Slider minimumValue={0} maximumValue={1} step={0.01} value={hsl[1]}
        onValueChange={(v) => slide(1, v, false)} onSlidingComplete={(v) => slide(1, v, true)}
        minimumTrackTintColor={preview} maximumTrackTintColor={theme.bg4} />
      <Text style={styles.sl}>Яркость</Text>
      <Slider minimumValue={0} maximumValue={1} step={0.01} value={hsl[2]}
        onValueChange={(v) => slide(2, v, false)} onSlidingComplete={(v) => slide(2, v, true)}
        minimumTrackTintColor={preview} maximumTrackTintColor={theme.bg4} />
      </View>

      <Buttons onCancel={cancel} onSave={closeSheet} saveLabel="Готово" />
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  body: { paddingHorizontal: 20, paddingBottom: 14 },  // отступы как у полей в других шторках
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 6 },
  preview: { width: 56, height: 56, borderRadius: 14, borderWidth: 2, borderColor: C.sep },
  hex: { color: C.text, fontSize: 17, fontWeight: '600' },
  warn: { color: C.red, fontSize: 13, marginTop: 4 },
  sub: { color: C.text3, fontSize: 13, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5, marginTop: 16, marginBottom: 8 },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  sw: { width: 38, height: 38, borderRadius: 19, borderWidth: 2, borderColor: C.sep },
  swOn: { borderColor: C.accent, borderWidth: 3 },
  sl: { color: C.text2, fontSize: 13, marginTop: 6 },
}));
