// Список «Меньше»: на экране и рядом с ним нарисованы только видимые строки,
// остальные появляются по мере прокрутки — 3000 песен грузят iPhone почти как 30.
//
// Перетаскивание за «≡» — своё (по образцу прежнего ReorderList):
// • жест висит на всём списке и включается, только когда нажали «≡» (иначе мешал бы
//   листать вкладки вбок);
// • под пальцем едет копия строки поверх списка: сама строка, уехав далеко за экран,
//   убирается списком — копия остаётся;
// • строки между старым и новым местом раздвигаются; у края список едет сам.
// Высоты строк запоминаются, пока строки видны; для ещё не нарисованных — средняя.

import {
  createContext, memo, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState,
  type ReactElement, type ReactNode,
} from 'react';
import { FlatList, Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import { ReorderScrollProvider, useScrollCtx } from './ReorderScroll';
import { usePagerLock } from '../nav/swipe';
import type { Tab } from '../nav/nav';

const EDGE = 90;  // ближе стольких пикселей к краю — список едет сам
const HANDLE_ZONE = 72; // полоса справа, где у строк «≡»: только там касание может стать перетаскиванием
const SPEED = 14; // максимум пикселей за кадр

type DragCtxT = {
  from: SharedValue<number>;
  to: SharedValue<number>;
  dragH: SharedValue<number>;
  start: (key: string) => void;
  pressOut: () => void;
  onLayout: (key: string, y: number, h: number) => void;
};
const DragCtx = createContext<DragCtxT | null>(null);

const lift = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

const handleStyle = { paddingLeft: 8, paddingVertical: 8 };
const HandleIcon = () => <Ionicons name="reorder-three" size={24} color={C.text3} />;

/** «≡» справа у строки: нажал — строка поднялась и едет за пальцем. */
function DragHandle({ k }: { k: string }) {
  const d = useContext(DragCtx);
  return (
    <Pressable hitSlop={10} style={handleStyle} onPressIn={() => d?.start(k)} onPressOut={() => d?.pressOut()}>
      <HandleIcon />
    </Pressable>
  );
}

/** Ячейка списка: запоминает своё место и высоту, раздвигается во время перетаскивания. */
const Cell = memo(function Cell(props: {
  cellKey: string; index: number; style?: StyleProp<ViewStyle>; children?: ReactNode;
  onLayout?: (e: LayoutChangeEvent) => void; onFocusCapture?: () => void;
}) {
  const { cellKey, index, style, children, onLayout, onFocusCapture } = props;
  const d = useContext(DragCtx)!;
  const { from, to, dragH } = d;
  const st = useAnimatedStyle(() => {
    const f = from.value, t = to.value;
    if (f < 0) return { opacity: 1, transform: [{ translateY: 0 }] };
    if (index === f) return { opacity: 0, transform: [{ translateY: 0 }] }; // вместо неё — копия под пальцем
    let shift = 0;
    if (f < t && index > f && index <= t) shift = -dragH.value;
    else if (f > t && index < f && index >= t) shift = dragH.value;
    return { opacity: 1, transform: [{ translateY: withTiming(shift, { duration: 150 }) }] };
  });
  return (
    <Animated.View
      style={[style, st]}
      onFocusCapture={onFocusCapture}
      onLayout={(e) => {
        onLayout?.(e);
        d.onLayout(cellKey, e.nativeEvent.layout.y, e.nativeEvent.layout.height);
      }}
    >
      {children}
    </Animated.View>
  );
});

type Props<T> = {
  data: T[];
  keyOf: (item: T) => string;
  /** handle — «≡», если эту строку можно тащить */
  renderItem: (item: T, handle: ReactNode | undefined, index: number) => ReactElement;
  /** Нет — перетаскивания нет совсем */
  onReorder?: (from: number, to: number) => void;
  /** Какие строки можно тащить (по умолчанию все) */
  canDrag?: (item: T) => boolean;
  bottomInset: number;
  topTab?: Tab;
  contentContainerStyle?: StyleProp<ViewStyle>;
  ListEmptyComponent?: ReactElement;
};

export function VList<T>({
  data, keyOf, renderItem, onReorder, canDrag, bottomInset, topTab, contentContainerStyle, ListEmptyComponent,
}: Props<T>) {
  const list = useRef<FlatList<T>>(null);
  const { ctx, box, remeasure, onOffset, onContentH } = useScrollCtx(
    bottomInset,
    (y) => list.current?.scrollToOffset({ offset: y, animated: false }),
    topTab,
    () => list.current?.scrollToOffset({ offset: 0, animated: true }),
  );
  const lockPager = usePagerLock();

  const keys = data.map(keyOf);
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const dataRef = useRef(data);
  dataRef.current = data;
  const onReorderRef = useRef(onReorder);
  onReorderRef.current = onReorder;

  // ── Где какая строка (по ключу): верх в списке и высота ──
  const tops = useRef<Record<string, number>>({});
  const heights = useRef<Record<string, number>>({});
  const avgH = () => {
    const hs = Object.values(heights.current);
    return hs.length ? hs.reduce((a, b) => a + b, 0) / hs.length : 64;
  };

  // ── Общие значения для «рабочего» потока (анимации) ──
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dragH = useSharedValue(0);
  const active = useSharedValue(false);   // строку держат
  const panOn = useSharedValue(false);    // жест списка включился
  const fingerT = useSharedValue(0);      // сдвиг пальца от места касания
  const floatY0 = useSharedValue(0);      // где была строка на экране, когда её подняли
  const down = useSharedValue({ x: 0, y: 0, t: 0 });
  const boxW = useSharedValue(0);
  const canReorder = useSharedValue(!!onReorder);
  const reorderable = !!onReorder;
  useEffect(() => { canReorder.value = reorderable; }, [reorderable, canReorder]);

  // ── Перетаскивание (обычный JavaScript) ──
  const drag = useRef<{ index: number; startOff: number; t: number; absY: number; dropped: boolean; t0?: number } | null>(null);
  const [floating, setFloating] = useState<{ item: T; index: number } | null>(null);
  const raf = useRef<number | null>(null);

  /** Куда встанет строка f, если её сдвинули на dy пикселей (с учётом прокрутки). */
  const targetIndex = (f: number, dy: number) => {
    const ks = keysRef.current;
    const avg = avgH();
    const h = (i: number) => heights.current[ks[i]] ?? avg;
    let t = f;
    if (dy > 0) {
      let passed = 0;
      while (t + 1 < ks.length && dy > passed + h(t + 1) / 2) { passed += h(t + 1); t++; }
    } else if (dy < 0) {
      let passed = 0;
      while (t - 1 >= 0 && -dy > passed + h(t - 1) / 2) { passed += h(t - 1); t--; }
    }
    return t;
  };
  const recompute = () => {
    const g = drag.current;
    if (!g || g.dropped) return;
    const dy = g.t + (ctx.getOffset() - g.startOff);
    const t = targetIndex(g.index, dy);
    if (to.value !== t) to.value = t;
  };

  const tick = () => {
    raf.current = null;
    const g = drag.current;
    if (!g || g.dropped) return;
    const { top, bottom } = ctx.getEdges();
    const y = g.absY;
    let v = 0;
    if (bottom > top && y > 0) {
      if (y < top + EDGE) v = -SPEED * Math.min(1, (top + EDGE - y) / EDGE);
      else if (y > bottom - EDGE) v = SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE);
    }
    if (v !== 0) {
      ctx.scrollBy(v);
      recompute();
    }
    raf.current = requestAnimationFrame(tick);
  };

  const reset = () => {
    if (raf.current != null) cancelAnimationFrame(raf.current);
    raf.current = null;
    drag.current = null;
    active.value = false;
    from.value = -1;
    to.value = -1;
    fingerT.value = 0;
    setFloating(null);
  };

  const start = (key: string) => {
    if (drag.current || !onReorderRef.current) return;
    const index = keysRef.current.indexOf(key);
    const y = tops.current[key];
    const h = heights.current[key];
    if (index < 0 || y === undefined || h === undefined) return;
    lockPager(true);
    lift();
    const startOff = ctx.getOffset();
    drag.current = { index, startOff, t: 0, absY: 0, dropped: false };
    floatY0.value = y - startOff;
    fingerT.value = 0;
    dragH.value = h;
    to.value = index;
    from.value = index;
    panOn.value = false;
    active.value = true;
    setFloating({ item: dataRef.current[index], index });
    raf.current = requestAnimationFrame(tick);
  };

  const onMove = (t: number, absY: number) => {
    const g = drag.current;
    if (!g) return;
    g.t = t;
    g.absY = absY;
    recompute();
  };

  const release = () => {
    const g = drag.current;
    if (!g || g.dropped) return;
    g.dropped = true;
    if (raf.current != null) cancelAnimationFrame(raf.current);
    raf.current = null;
    lockPager(false);
    const f = from.value, t = to.value;
    if (f >= 0 && t >= 0 && f !== t) {
      const t0 = Date.now();
      onReorderRef.current?.(f, t); // новый порядок придёт сверху — тогда и уберём сдвиги
      if (__DEV__) { g.t0 = t0; console.log(`[VList] перестановка ${f}→${t}: данные ${Date.now() - t0} мс`); }
      // Порядок не поменялся (например, плейлист бросили среди песен) — всё равно убрать
      setTimeout(() => { if (drag.current?.dropped) reset(); }, 300);
    } else reset();
  };

  // Палец отпустили так быстро, что жест списка не успел включиться
  const pressOut = () => {
    setTimeout(() => {
      if (drag.current && !drag.current.dropped && !panOn.value) release();
    }, 60);
  };

  // Новый порядок отрисован — убираем сдвиги и копию
  const sig = keys.join('|');
  useLayoutEffect(() => {
    if (__DEV__ && drag.current?.t0) {
      const t0 = drag.current.t0;
      console.log(`[VList] новый порядок отрисован через ${Date.now() - t0} мс (${keys.length} строк)`);
      setTimeout(() => console.log(`[VList] JavaScript освободился через ${Date.now() - t0} мс`), 0);
    }
    if (drag.current?.dropped) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  // Стабильные «мостики»: жест и строки созданы один раз, а зовут всегда свежие функции
  const fresh = useRef({ start, pressOut, onMove, release });
  fresh.current = { start, pressOut, onMove, release };
  const [onMoveRN] = useState(() => (t: number, y: number) => fresh.current.onMove(t, y));
  const [releaseRN] = useState(() => () => fresh.current.release());
  const dragCtx = useMemo<DragCtxT>(() => ({
    from, to, dragH,
    start: (k) => fresh.current.start(k),
    pressOut: () => fresh.current.pressOut(),
    onLayout: (k, y, h) => { tops.current[k] = y; heights.current[k] = h; },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  // ── Жест на весь список: включается, только когда строку подняли за «≡» ──
  const pan = useMemo(() => Gesture.Pan()
    .manualActivation(true)
    .onTouchesDown((e, m) => {
      const p = e.allTouches[0];
      // Палец не на «≡» — это прокрутка, свайп вкладок или нажатие: жест сразу уходит и не мешает
      if (!p || !canReorder.value || p.x < boxW.value - HANDLE_ZONE) { m.fail(); return; }
      down.value = { x: p.absoluteX, y: p.absoluteY, t: Date.now() };
    })
    .onTouchesMove((e, m) => {
      if (active.value) { m.activate(); return; }
      const p = e.allTouches[0];
      if (!p) return;
      const moved = Math.abs(p.absoluteX - down.value.x) > 12 || Math.abs(p.absoluteY - down.value.y) > 12;
      if (moved && Date.now() - down.value.t > 150) m.fail(); // это прокрутка или свайп вкладок
    })
    .onStart(() => { panOn.value = true; })
    .onUpdate((e) => {
      if (!active.value) return;
      fingerT.value = e.translationY;
      scheduleOnRN(onMoveRN, e.translationY, e.absoluteY);
    })
    .onFinalize(() => {
      const was = panOn.value;
      panOn.value = false;
      if (active.value && was) scheduleOnRN(releaseRN);
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);

  const floatStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: floatY0.value + fingerT.value }],
  }));

  return (
    <ReorderScrollProvider value={ctx}>
      <DragCtx.Provider value={dragCtx}>
        <GestureDetector gesture={pan}>
          <View ref={box} style={{ flex: 1 }} onLayout={(e) => { boxW.value = e.nativeEvent.layout.width; remeasure(); }} collapsable={false}>
            <FlatList
              ref={list}
              data={data}
              keyExtractor={keyOf}
              renderItem={({ item, index }) => renderItem(
                item,
                onReorder && (!canDrag || canDrag(item)) ? <DragHandle k={keyOf(item)} /> : undefined,
                index,
              )}
              CellRendererComponent={Cell as never}
              scrollEnabled={!floating}
              onScroll={(e) => onOffset(e.nativeEvent.contentOffset.y)}
              scrollEventThrottle={16}
              onContentSizeChange={(_w, h) => onContentH(h)}
              contentContainerStyle={contentContainerStyle}
              ListEmptyComponent={ListEmptyComponent}
              keyboardShouldPersistTaps="handled"
              // Сколько рисовать про запас: экран сверху и два снизу
              initialNumToRender={12}
              maxToRenderPerBatch={10}
              windowSize={5}
            />
            {floating ? (
              <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: 0, right: 0, top: 0, opacity: 0.92 }, floatStyle]}>
                {renderItem(floating.item, <View style={handleStyle}><HandleIcon /></View>, floating.index)}
              </Animated.View>
            ) : null}
          </View>
        </GestureDetector>
      </DragCtx.Provider>
    </ReorderScrollProvider>
  );
}
