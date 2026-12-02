// Список, который можно переставлять, потянув за «≡» справа.
// Строки бывают разной высоты (описание переносится на 2–3 строки),
// поэтому каждая строка сообщает свою высоту, и место считается по ним.

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import { useReorderScroll } from './ReorderScroll';
import { usePagerLock } from '../nav/swipe';

type Props<T> = {
  items: T[];
  keyOf: (item: T) => string;
  renderRow: (item: T, handle: ReactNode) => ReactNode;
  onReorder: (ids: string[]) => void;
};

type Shared = {
  from: SharedValue<number>;
  to: SharedValue<number>;
  dy: SharedValue<number>;
  order: SharedValue<string[]>;
  heights: SharedValue<Record<string, number>>;
  extra: SharedValue<number>; // на сколько список сам прокрутился, пока тянем
  onStart: () => void;
  onFinger: (y: number, t?: number) => void;
  onEnd: () => void;
};

const EDGE = 90;  // ближе стольких пикселей к краю — начинаем прокручивать
const SPEED = 14; // максимум пикселей за кадр

export function ReorderList<T>({ items, keyOf, renderRow, onReorder }: Props<T>) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dy = useSharedValue(0);
  const ids = items.map(keyOf);
  const sig = ids.join('|');
  const order = useSharedValue<string[]>(ids);
  const heights = useSharedValue<Record<string, number>>({});
  const extra = useSharedValue(0);
  const tY = useRef(0);

  // После перестановки React отрисует новый порядок — тогда и убираем сдвиги
  useLayoutEffect(() => {
    order.value = ids;
    from.value = -1; to.value = -1; dy.value = 0; extra.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const drop = (f: number, t: number) => {
    const next = [...ids];
    const [moved] = next.splice(f, 1);
    next.splice(t, 0, moved);
    onReorder(next);
  };

  // Высоты копим здесь: строки присылают их почти одновременно,
  // и если каждый раз читать общее значение, прошлые записи теряются.
  const known = useRef<Record<string, number>>({});
  const setHeight = (id: string, h: number) => {
    if (known.current[id] === h) return;
    known.current = { ...known.current, [id]: h };
    heights.value = known.current;
  };

  // ── Автопрокрутка у края (обычный JavaScript, раз в кадр) ──
  const sc = useReorderScroll();
  const lockPager = usePagerLock(); // пока тащат строку, экраны не листаются
  const finger = useRef(0);
  const startOff = useRef(0);
  const raf = useRef<number | null>(null);

  const tick = () => {
    raf.current = null;
    if (!sc || from.value < 0) return;
    const { top, bottom } = sc.getEdges();
    const y = finger.current;
    let v = 0;
    if (bottom > top) {
      if (y < top + EDGE) v = -SPEED * Math.min(1, (top + EDGE - y) / EDGE);
      else if (y > bottom - EDGE) v = SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE);
    }
    if (v !== 0) {
      const ex = sc.scrollBy(v) - startOff.current;
      if (ex !== extra.value) {
        extra.value = ex;
        const d = tY.current + ex;
        dy.value = d;
        to.value = targetIndex(from.value, d, order.value, heights.value);
      }
    }
    raf.current = requestAnimationFrame(tick);
  };
  const onStart = () => {
    lockPager(true);
    startOff.current = sc ? sc.getOffset() : 0;
    extra.value = 0;
    tY.current = 0;
    if (sc && raf.current == null) raf.current = requestAnimationFrame(tick);
  };
  const onFinger = (y: number, t?: number) => {
    finger.current = y;
    if (t !== undefined) tY.current = t;
  };
  const onEnd = () => {
    lockPager(false);
    if (raf.current != null) cancelAnimationFrame(raf.current);
    raf.current = null;
  };

  const sh: Shared = { from, to, dy, order, heights, extra, onStart, onFinger, onEnd };

  return (
    <View>
      {items.map((item, i) => (
        <Row key={ids[i]} id={ids[i]} index={i} sh={sh} onDrop={drop} onHeight={setHeight}>
          {(handle) => renderRow(item, handle)}
        </Row>
      ))}
    </View>
  );
}

const lift = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

/** Куда встанет строка f, если её сдвинули на dy пикселей. */
function targetIndex(f: number, dy: number, order: string[], hs: Record<string, number>) {
  'worklet';
  const h = (i: number) => hs[order[i]] || 0;
  let t = f;
  if (dy > 0) {
    let passed = 0;
    while (t + 1 < order.length && dy > passed + h(t + 1) / 2) { passed += h(t + 1); t++; }
  } else if (dy < 0) {
    let passed = 0;
    while (t - 1 >= 0 && -dy > passed + h(t - 1) / 2) { passed += h(t - 1); t--; }
  }
  return t;
}

function Row({ id, index, sh, onDrop, onHeight, children }: {
  id: string; index: number; sh: Shared;
  onDrop: (f: number, t: number) => void;
  onHeight: (id: string, h: number) => void;
  children: (handle: ReactNode) => ReactNode;
}) {
  const { from, to, dy, order, heights, extra, onStart, onFinger, onEnd } = sh;

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      from.value = index; to.value = index; dy.value = 0; extra.value = 0;
      scheduleOnRN(lift);
      scheduleOnRN(onStart);
      scheduleOnRN(onFinger, e.absoluteY, 0);
    })
    .onUpdate((e) => {
      const d = e.translationY + extra.value;
      dy.value = d;
      to.value = targetIndex(index, d, order.value, heights.value);
      scheduleOnRN(onFinger, e.absoluteY, e.translationY);
    })
    .onFinalize(() => {
      scheduleOnRN(onEnd);
      const f = from.value, t = to.value;
      if (f >= 0 && f !== t) scheduleOnRN(onDrop, f, t);
      else { from.value = -1; to.value = -1; dy.value = 0; }
    });

  const style = useAnimatedStyle(() => {
    const f = from.value, t = to.value;
    if (f < 0) return { transform: [{ translateY: 0 }], zIndex: 0, opacity: 1 };
    if (index === f) return { transform: [{ translateY: dy.value }], zIndex: 10, opacity: 0.92 };
    const hf = heights.value[order.value[f]] || 0;
    let shift = 0;
    if (f < t && index > f && index <= t) shift = -hf;
    else if (f > t && index < f && index >= t) shift = hf;
    return { transform: [{ translateY: withTiming(shift, { duration: 150 }) }], zIndex: 0, opacity: 1 };
  });

  const handle = (
    <GestureDetector gesture={pan}>
      <View hitSlop={10} style={{ paddingLeft: 8, paddingVertical: 8 }}>
        <Ionicons name="reorder-three" size={24} color={C.text3} />
      </View>
    </GestureDetector>
  );

  return (
    <Animated.View style={style} onLayout={(e) => onHeight(id, e.nativeEvent.layout.height)}>
      {children(handle)}
    </Animated.View>
  );
}
