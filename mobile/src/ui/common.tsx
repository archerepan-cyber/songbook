// Общие кусочки интерфейса: шапка, строка поиска, обложки, нижняя шторка, пустой список

import { Children, createContext, isValidElement, memo, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { Extrapolation, interpolate, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import {
  Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
  type StyleProp, type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import type { ImgCrop, Playlist, Song } from '../types';
import { C, useTheme, themed } from './theme';

// ── Шапка экрана: большой заголовок + кнопка справа ──
export function Header({ title, right, children }: { title: string; right?: ReactNode; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  // как на сайте: clamp(18px, 6vw, 34px)
  const fontSize = Math.min(34, Math.max(18, width * 0.06));
  return (
    <View style={[styles.ph, { paddingTop: insets.top + 14 }]}>
      <View style={styles.phRow}>
        <Text style={[styles.phTitle, { fontSize }]} numberOfLines={1}>{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function AddButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.addBtn, pressed && { opacity: 0.75 }]} onPress={onPress}>
      <Text style={styles.addTxt}>＋ Add</Text>
    </Pressable>
  );
}

export function IconBtn({ name, onPress, color = C.text3, size = 20, style }: {
  name: keyof typeof Ionicons.glyphMap; onPress: () => void; color?: string; size?: number; style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable hitSlop={8} onPress={onPress} style={({ pressed }) => [styles.iconBtn, style, pressed && { opacity: 0.5 }]}>
      <Ionicons name={name} size={size} color={color} />
    </Pressable>
  );
}

// ── Строка поиска ──
export function SearchBar(props: {
  value: string; onChangeText: (t: string) => void; placeholder?: string;
  onSubmit?: () => void; style?: StyleProp<ViewStyle>; clearable?: boolean; onFocus?: () => void;
}) {
  const t = useTheme();
  return (
    <View style={[styles.sbar, { backgroundColor: t.search }, props.style]}>
      <Text style={{ fontSize: 15 }}>🔍</Text>
      <TextInput
        value={props.value}
        onChangeText={props.onChangeText}
        placeholder={props.placeholder || 'Поиск'}
        placeholderTextColor={C.searchHint}
        style={styles.sbarInput}
        returnKeyType="search"
        onSubmitEditing={props.onSubmit}
        onFocus={props.onFocus}
        autoCorrect={false}
        clearButtonMode={props.clearable === false ? 'never' : 'while-editing'}
      />
    </View>
  );
}

// ── Обложки ──
/** Одинаковый ли стиль по содержимому (массивы стилей создаются заново на каждой перерисовке). */
export function sameStyle(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  return JSON.stringify(StyleSheet.flatten(a as never)) === JSON.stringify(StyleSheet.flatten(b as never));
}

/** Квадратная картинка; с crop — показывается только выбранный кусок (обложка-GIF, «окошко»). */
export function CoverImage({ uri, crop, size, radius }: { uri: string; crop?: ImgCrop; size: number; radius: number }) {
  if (!crop || !(crop.w > 0) || !(crop.h > 0)) return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: radius }} />;
  const W = size / crop.w, H = size / crop.h;
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden' }}>
      <Image source={{ uri }} style={{ position: 'absolute', width: W, height: H, left: -crop.x * W, top: -crop.y * H }} />
    </View>
  );
}

// Обложки не перерисовываются, пока их песня/плейлист и размер те же
export const PlaylistCover = memo(PlaylistCoverImpl);
function PlaylistCoverImpl({ pl, size = 62, radius = 10 }: { pl: Playlist; size?: number; radius?: number }) {
  // Мелкая обложка GIF — маленькая копия (меньше памяти); крупный ярлык — исходник
  if (pl.imgThumb && size <= 140) return <CoverImage uri={pl.imgThumb} crop={pl.imgCrop} size={size} radius={radius} />;
  if (pl.img) return <CoverImage uri={pl.img} crop={pl.imgCrop} size={size} radius={radius} />;
  return (
    <View style={[styles.cover, { width: size, height: size, borderRadius: radius, backgroundColor: pl.color }]}>
      <Text style={{ fontSize: size * 0.45 }}>{pl.emoji || '🎵'}</Text>
    </View>
  );
}

/** Своя обложка → обложка плейлиста → иконка инструмента на цвете плейлиста. */
export const SongCover = memo(SongCoverImpl);
function SongCoverImpl({ song, pl, size = 52, radius = 10 }: { song: Song; pl?: Playlist; size?: number; radius?: number }) {
  if (song.cover) return <Image source={{ uri: song.cover }} style={{ width: size, height: size, borderRadius: radius }} />;
  // У GIF-обложки песни показывают неподвижный кадр — иначе список тормозит
  if (pl?.imgStill) return <CoverImage uri={pl.imgStill} crop={pl.imgCrop} size={size} radius={radius} />;
  // GIF без готовых копий (ещё делаются после запуска) — не исходник: он в каждой строке съедает память
  if (pl?.img && !pl.img.startsWith('data:image/gif')) return <CoverImage uri={pl.img} crop={pl.imgCrop} size={size} radius={radius} />;
  return (
    <View style={[styles.cover, { width: size, height: size, borderRadius: radius, backgroundColor: pl?.color || C.bg4 }]}>
      <Text style={{ fontSize: size * 0.45 }}>{song.instr === 'Piano' ? '🎹' : '🎸'}</Text>
    </View>
  );
}

export function Empty({ icon, text }: { icon: string; text: string }) {
  return (
    <View style={styles.empty}>
      <Text style={styles.emptyIcon}>{icon}</Text>
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

export function SectionLabel({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={style}><Text style={styles.sectionLabel}>{children}</Text></View>;
}

// Шторка сообщает большим полям ввода свою видимую высоту и умеет подвинуть прокрутку к полю,
// чтобы печатаемая строка не уходила под кнопки и клавиатуру.
type TI = React.ComponentRef<typeof TextInput>;
type SheetCtx = {
  boxH: number; contentH: number; pinned: boolean;
  reveal: (node: TI) => void;
  fit: (node: TI, setLimit: (h: number | null) => void) => void;
  setActive: (fn: (() => void) | null) => void;
};
const SheetScrollCtx = createContext<SheetCtx | null>(null);

// ── Нижняя шторка (модальное окно) ──
// Кнопки «Отмена / Сохранить» вынимаются из прокрутки и всегда стоят внизу шторки,
// чтобы клавиатура их не закрывала; поля над ними прокручиваются.
export function Sheet({ visible, onClose, title, children, scroll = true }: {
  visible: boolean; onClose: () => void; title?: string; children: ReactNode; scroll?: boolean;
}) {
  const insets = useSafeAreaInsets();
  const t = useTheme();
  const kb = useKeyboardShown();
  const all = Children.toArray(children);
  const footer = all.filter((c) => isValidElement(c) && c.type === Buttons);
  const body = all.filter((c) => !(isValidElement(c) && c.type === Buttons));

  // ── Свайп вниз закрывает шторку ──
  // Жест — нативный (Gesture Handler), шторка едет за пальцем на Reanimated.
  // Отпустил ниже трети высоты или резко — уезжает и закрывается, иначе пружинит назад.
  // Тянуть можно за полоску/заголовок всегда, а за всю шторку — когда внутри нечего прокручивать.
  // Пока открыта клавиатура — выключено, чтобы не потерять ввод.
  const dragY = useSharedValue(0);
  const sheetH = useSharedValue(400);
  const closing = useSharedValue(0);
  const [boxH, setBoxH] = useState(0);
  const [contentH, setContentH] = useState(0);
  const needScroll = scroll && contentH > boxH + 1;

  // ── Клавиатура спряталась — шторка не падает вниз ──
  // Пока клавиатура открыта, запоминаем, где верх шторки. Когда клавиатура уходит
  // (например, тап мимо поля), шторка остаётся на том же месте и тянется до низа экрана,
  // а большое поле текста растёт, чтобы весь текст было видно.
  const { height: winH } = useWindowDimensions();
  const [pinTop, setPinTop] = useState<number | null>(null);
  useEffect(() => { if (!visible) setPinTop(null); }, [visible]);
  const pinned = scroll && !kb && pinTop != null;

  // ── Поле, в котором печатают, всегда целиком видно ──
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  const active = useRef<(() => void) | null>(null);
  // Пока выезжает клавиатура, шторка меняет размер несколько раз подряд. Если на каждое
  // изменение подвигать поле — текст выезжает рывками. Поэтому на это время все подвижки
  // молчат, а когда клавиатура встала — поле подгоняется ОДНИМ плавным движением (fit).
  const busy = useRef(false);
  const busyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdBusy = (ms: number) => {
    busy.current = true;
    if (busyTimer.current) clearTimeout(busyTimer.current);
    busyTimer.current = setTimeout(() => { busy.current = false; }, ms);
  };
  useEffect(() => {
    if (!scroll) return;
    const a = Keyboard.addListener('keyboardWillShow', () => holdBusy(1200));
    const b = Keyboard.addListener('keyboardWillHide', () => { busy.current = false; });
    return () => { a.remove(); b.remove(); if (busyTimer.current) clearTimeout(busyTimer.current); };
  }, [scroll]);
  const fit = (node: TI, setLimit: (h: number | null) => void) => {
    const sv = scrollRef.current;
    if (!sv || !node) { busy.current = false; return; }
    const host: any = (sv as any).getNativeScrollRef?.() ?? sv;
    host.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
      node.measureInWindow((_x, y, _w, h) => {
        if (!sh || !h) { busy.current = false; return; }
        const room = Math.floor(sh - 28 - 14);   // подпись сверху + отступ снизу
        const newH = room > 60 ? Math.min(h, room) : h;
        let d = 0;
        const below = y + newH + 14 - (sy + sh);
        if (below > 0) d = below;
        if (y - d - 28 < sy) d = y - 28 - sy;    // верх с подписью не уходит за край
        if (room > 60) setLimit(room);
        if (Math.abs(d) >= 1) sv.scrollTo({ y: Math.max(0, scrollY.current + d), animated: true });
        holdBusy(400); // дать плавной прокрутке доехать
      });
    });
  };
  const reveal = (node: TI) => {
    const sv = scrollRef.current;
    if (!sv || !node || busy.current) return;
    const host: any = (sv as any).getNativeScrollRef?.() ?? sv;
    host.measureInWindow((_sx: number, sy: number, _sw: number, sh: number) => {
      node.measureInWindow((_x, y, _w, h) => {
        if (!sh || !h) return;
        const below = y + h + 14 - (sy + sh); // насколько низ поля ушёл под кнопки
        const above = sy - (y - 28);          // насколько поле (с подписью) ушло вверх
        let d = 0;
        if (below > 0) d = below;
        else if (above > 0) d = -above;
        if (Math.abs(d) < 1) return;
        sv.scrollTo({ y: Math.max(0, scrollY.current + d), animated: true });
      });
    });
  };
  const ctx: SheetCtx = { boxH, contentH, pinned, reveal, fit, setActive: (fn) => { active.current = fn; } };
  useEffect(() => {
    if (!kb && pinTop != null) scrollRef.current?.scrollTo({ y: 0, animated: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kb]);

  useEffect(() => {
    if (visible) { closing.value = 0; dragY.value = 0; }
  }, [visible, closing, dragY]);

  const makePan = (enabled: boolean) => Gesture.Pan()
    .enabled(enabled)
    .activeOffsetY(10)
    .failOffsetY(-10)
    .failOffsetX([-20, 20])
    .onUpdate((e) => {
      if (closing.value) return;
      dragY.value = Math.max(0, e.translationY);
    })
    .onEnd((e) => {
      if (closing.value) return;
      if (e.translationY > Math.min(120, sheetH.value * 0.3) || e.velocityY > 800) {
        closing.value = 1;
        dragY.value = withTiming(sheetH.value + 40, { duration: 200 }, (done) => {
          if (done) scheduleOnRN(onClose);
        });
      } else {
        dragY.value = withSpring(0, { damping: 20, stiffness: 260 });
      }
    });
  const sheetPan = makePan(!kb && !needScroll);
  const headPan = makePan(!kb);

  const closeAnimated = () => {
    if (closing.value) return;
    closing.value = 1;
    dragY.value = withTiming(sheetH.value + 40, { duration: 200 }, (done) => {
      if (done) scheduleOnRN(onClose);
    });
  };

  const sheetStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.value }] }));
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: interpolate(dragY.value, [0, 500], [1, 0], Extrapolation.CLAMP),
  }));

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Animated.View style={[{ flex: 1 }, backdropStyle]}>
            <Pressable style={styles.backdrop} onPress={onClose} />
          </Animated.View>
          <GestureDetector gesture={sheetPan}>
            <Animated.View
              onLayout={(e) => {
                sheetH.value = e.nativeEvent.layout.height;
                if (kb && scroll) {
                  const y = e.nativeEvent.layout.y;
                  setPinTop((p) => (p == null || y < p - 1 ? y : p));
                }
              }}
              style={[styles.sheet, {
                backgroundColor: t.hasImage ? 'rgba(20,20,20,0.97)' : t.bg2,
                paddingBottom: kb ? 10 : insets.bottom + 12,
              }, pinned ? { height: winH - (pinTop as number), maxHeight: '100%' } : null, sheetStyle]}
            >
              <GestureDetector gesture={headPan}>
                <View>
                  <View style={styles.drag} />
                  {title ? <Text style={styles.sheetTitle} numberOfLines={2}>{title}</Text> : null}
                </View>
              </GestureDetector>
              {scroll
                ? (
                  <ScrollView
                    ref={scrollRef}
                    style={pinned ? styles.flex1 : styles.sheetBody}
                    keyboardShouldPersistTaps="handled"
                    scrollEnabled={needScroll || kb}
                    onLayout={(e) => {
                      setBoxH(e.nativeEvent.layout.height);
                      // клавиатура открылась/закрылась — шторка сменила высоту: поле снова в кадр
                      const fn = active.current;
                      if (fn) setTimeout(fn, 60);
                    }}
                    onContentSizeChange={(_w, h) => { setContentH(h); const fn = active.current; if (fn) requestAnimationFrame(fn); }}
                    onScroll={(e) => { scrollY.current = e.nativeEvent.contentOffset.y; }}
                    scrollEventThrottle={16}
                    onScrollEndDrag={(e) => {
                      // длинный список: оттянул вниз от самого верха — закрыть
                      if (!kb && e.nativeEvent.contentOffset.y < -60) closeAnimated();
                    }}
                  >
                    <SheetScrollCtx.Provider value={ctx}>{body}</SheetScrollCtx.Provider>
                  </ScrollView>
                )
                : <View style={styles.sheetBody}>{body}</View>}
              {footer.length ? <View style={styles.sheetFooter}>{footer}</View> : null}
            </Animated.View>
          </GestureDetector>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

function useKeyboardShown() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const a = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow', () => setShown(true));
    const b = Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setShown(false));
    return () => { a.remove(); b.remove(); };
  }, []);
  return shown;
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.fg}>
      <Text style={styles.fl}>{label}</Text>
      {children}
    </View>
  );
}

/** Клавиатура — только от настоящего касания, не от прокрутки.
 *  На iOS TextInput сам вызывает focus() при отпускании пальца, даже если палец
 *  прокручивал текст (или шторку) — и выезжала клавиатура. Здесь focus() срабатывает,
 *  только если палец почти не двигался и текст не прокручивался. */
function useTapOnlyFocus(props: React.ComponentProps<typeof TextInput>) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  const setRef = useCallback((inst: React.ComponentRef<typeof TextInput> | null) => {
    ref.current = inst;
    const i: any = inst;
    if (i && !i.__tapOnly) {
      const orig = i.focus.bind(i);
      i.focus = () => { if (!moved.current) orig(); };
      i.__tapOnly = true;
    }
  }, []);
  const handlers = {
    onTouchStart: (e: any) => {
      moved.current = false;
      start.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
      props.onTouchStart?.(e);
    },
    onTouchMove: (e: any) => {
      const s = start.current;
      if (s && Math.abs(e.nativeEvent.pageX - s.x) + Math.abs(e.nativeEvent.pageY - s.y) > 8) moved.current = true;
      props.onTouchMove?.(e);
    },
    onScroll: (e: any) => { if (start.current) moved.current = true; props.onScroll?.(e); },
    onTouchEnd: (e: any) => { setTimeout(() => { start.current = null; }, 0); props.onTouchEnd?.(e); },
  };
  return { ref, setRef, handlers };
}

export function Input(props: React.ComponentProps<typeof TextInput>) {
  const t = useTheme();
  const sheet = useContext(SheetScrollCtx);
  const { ref, setRef, handlers: tapOnly } = useTapOnlyFocus(props);
  const lastText = useRef(props.value);
  const seed = useRef(0);
  const focused = useRef(false);
  const [ownH, setOwnH] = useState(0);
  // Низ поля не должен уходить под клавиатуру: иначе последние строки длинного текста
  // (например, забранного из интернета) не промотать в видимую часть.
  const [kbLimit, setKbLimit] = useState<number | null>(null);
  const kbUp = useRef(false);
  useEffect(() => {
    if (!props.multiline || !sheet) return;
    const a = Keyboard.addListener('keyboardDidShow', () => {
      kbUp.current = true;
      // клавиатура встала — подогнать поле одним движением
      if (focused.current) setTimeout(() => { if (ref.current) sheet.fit(ref.current, setKbLimit); }, 50);
    });
    const b = Keyboard.addListener('keyboardWillHide', () => { kbUp.current = false; setKbLimit(null); });
    return () => { a.remove(); b.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.multiline, !!sheet]);
  if (!props.multiline || !sheet) {
    return <TextInput ref={setRef} placeholderTextColor={C.text3} {...props} {...tapOnly} style={[styles.fi, { backgroundColor: t.bg3 }, props.multiline && styles.fiMulti, props.style]} />;
  }
  // Большое поле в шторке: не выше видимой части шторки (иначе низ уходит под кнопки/клавиатуру),
  // дальше текст прокручивается внутри поля, а шторка сама подвигается, чтобы поле было целиком видно.
  // Клавиатура спряталась и шторка осталась на месте — поле занимает всё свободное место,
  // чтобы весь текст было видно.
  const baseH = sheet.pinned && sheet.contentH > 0 && ownH > 0
    ? Math.max(90, Math.floor(ownH + sheet.boxH - sheet.contentH - 2))
    : sheet.boxH > 0 ? Math.max(90, Math.min(240, sheet.boxH - 46)) : 240;
  const maxH = kbLimit != null ? Math.min(baseH, kbLimit) : baseH;
  const show = () => {
    if (focused.current && ref.current) sheet.reveal(ref.current);
  };
  // Текст НЕ гоняем туда-обратно на каждую букву (value): на iOS, если после Enter JS присылает
  // тот же текст обратно, поле сбрасывает прокрутку и догоняет курсор — текст дёргается.
  // Поэтому поле само хранит текст (defaultValue), а если текст поменяли снаружи
  // (например, «Забрать в песню») — поле пересоздаётся с новым текстом.
  const { value, ...rest } = props;
  if (value !== lastText.current) { lastText.current = value; seed.current += 1; focused.current = false; }
  return (
    <TextInput
      key={seed.current}
      ref={setRef}
      placeholderTextColor={C.text3}
      {...rest}
      defaultValue={value}
      onChangeText={(txt) => { lastText.current = txt; props.onChangeText?.(txt); }}
      {...tapOnly}
      onFocus={(e) => { focused.current = true; sheet.setActive(show); props.onFocus?.(e);
        // клавиатура уже открыта (перешёл из другого поля) — подогнать сразу; иначе это сделает fit
        if (kbUp.current) setTimeout(() => { if (ref.current) sheet.fit(ref.current, setKbLimit); }, 60);
      }}
      onBlur={(e) => { focused.current = false; sheet.setActive(null); props.onBlur?.(e); }}
      onContentSizeChange={(e) => { props.onContentSizeChange?.(e); requestAnimationFrame(show); }}
      onLayout={(e) => { setOwnH(e.nativeEvent.layout.height); props.onLayout?.(e); }}
      style={[styles.fi, { backgroundColor: t.bg3 }, styles.fiMulti, { maxHeight: maxH, minHeight: Math.min(140, maxH) }, props.style]}
    />
  );
}

/** above — то, что стоит прямо над кнопками и, как они, всегда видно (не прокручивается,
 *  не уходит под клавиатуру): например, выбор плейлиста в «Добавить песню». */
export function Buttons({ onCancel, onSave, saveLabel = 'Сохранить', disabled, above }: {
  onCancel: () => void; onSave: () => void; saveLabel?: string; disabled?: boolean; above?: ReactNode;
}) {
  const t = useTheme();
  return (
    <>
    {above}
    <View style={styles.actions}>
      <Pressable style={[styles.btnC, { backgroundColor: t.bg3 }]} onPress={onCancel}><Text style={styles.btnCTxt}>Отмена</Text></Pressable>
      <Pressable style={({ pressed }) => [styles.btnS, (pressed || disabled) && { opacity: 0.6 }]} onPress={onSave} disabled={disabled}>
        <Text style={styles.btnSTxt}>{saveLabel}</Text>
      </Pressable>
    </View>
    </>
  );
}

export const styles = themed(() => StyleSheet.create({
  ph: { paddingHorizontal: 20, paddingBottom: 10 },
  phRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', height: 44, marginBottom: 12 },
  phTitle: { flex: 1, color: C.text, fontSize: 32, fontWeight: '700', letterSpacing: -0.5, marginRight: 10 },
  addBtn: { backgroundColor: C.accent, borderRadius: 20, paddingVertical: 8, paddingHorizontal: 16 },
  addTxt: { color: C.onAccent, fontSize: 15, fontWeight: '600' },
  iconBtn: { padding: 6 },

  sbar: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 13, height: 40 },
  sbarInput: { flex: 1, color: C.searchText, fontSize: 16, paddingVertical: 0 },

  cover: { alignItems: 'center', justifyContent: 'center' },
  empty: { alignItems: 'center', paddingVertical: 60, paddingHorizontal: 24 },
  emptyIcon: { fontSize: 52, marginBottom: 12 },
  emptyText: { color: C.text3, fontSize: 15, textAlign: 'center' },
  sectionLabel: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.8, textTransform: 'uppercase' },

  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)' },
  sheet: { borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '92%' },
  drag: { width: 36, height: 4, borderRadius: 2, backgroundColor: C.bg4, alignSelf: 'center', marginTop: 10, marginBottom: 16 },
  sheetBody: { flexShrink: 1 },
  flex1: { flex: 1 },
  sheetFooter: { paddingTop: 4 },
  sheetTitle: { color: C.text, fontSize: 18, fontWeight: '700', paddingHorizontal: 20, paddingBottom: 16 },

  fg: { paddingHorizontal: 20, paddingBottom: 14 },
  fl: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', marginBottom: 6 },
  fi: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: C.text },
  fiMulti: { minHeight: 140, maxHeight: 240, // выше не растёт — прокручивается само, печать не уходит под клавиатуру
  textAlignVertical: 'top', lineHeight: 24 },
  actions: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingTop: 8 },
  btnC: { flex: 1, padding: 14, borderRadius: 14, alignItems: 'center' },
  btnCTxt: { color: C.text2, fontSize: 15, fontWeight: '600' },
  btnS: { flex: 2, padding: 14, borderRadius: 14, alignItems: 'center', backgroundColor: C.accent },
  btnSTxt: { color: C.onAccent, fontSize: 15, fontWeight: '700' },
}));
