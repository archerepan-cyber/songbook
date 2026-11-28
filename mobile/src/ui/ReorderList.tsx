// Список, который можно переставлять, потянув за «≡» справа.
// Строки бывают разной высоты (описание переносится на 2–3 строки),
// поэтому каждая строка сообщает свою высоту, и место считается по ним.

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  measure, scrollTo, useAnimatedStyle, useFrameCallback, useSharedValue, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import { useReorderScroll, type ReorderScrollCtx } from './ReorderScroll';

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
  tY: SharedValue<number>;       // насколько сдвинут палец
  fingerY: SharedValue<number>;  // где палец на экране
  extra: SharedValue<number>;    // на сколько список сам прокрутился за время перетаскивания
  startOff: SharedValue<number>;
  viewTop: SharedValue<number>;
  viewH: SharedValue<number>;
  sc: ReorderScrollCtx | null;
  setAuto: (on: boolean) => void;
};

const EDGE = 90;  // ближе стольких пикселей к краю — начинаем прокручивать
const SPEED = 14; // максимум пикселей за кадр

/** Пересчитать сдвиг строки и место, куда она встанет. */
function recalc(
  from: SharedValue<number>, to: SharedValue<number>, dy: SharedValue<number>,
  tY: SharedValue<number>, extra: SharedValue<number>,
  order: SharedValue<string[]>, heights: SharedValue<Record<string, number>>,
) {
  'worklet';
  const f = from.value;
  if (f < 0) return;
  dy.value = tY.value + extra.value;
  to.value = targetIndex(f, dy.value, order.value, heights.value);
}

export function ReorderList<T>({ items, keyOf, renderRow, onReorder }: Props<T>) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dy = useSharedValue(0);
  const ids = items.map(keyOf);
  const sig = ids.join('|');
  const order = useSharedValue<string[]>(ids);
  const heights = useSharedValue<Record<string, number>>({});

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

  const sc = useReorderScroll();
  const tY = useSharedValue(0);
  const fingerY = useSharedValue(0);
  const extra = useSharedValue(0);
  const startOff = useSharedValue(0);
  const viewTop = useSharedValue(0);
  const viewH = useSharedValue(0);

  // Каждый кадр, пока тянем: если палец у края — подкручиваем список
  const frame = useFrameCallback(() => {
    if (!sc || from.value < 0 || viewH.value <= 0) return;
    const top = viewTop.value;
    const bottom = viewTop.value + viewH.value - sc.bottomInset;
    const y = fingerY.value;
    let v = 0;
    if (y < top + EDGE) v = -SPEED * Math.min(1, (top + EDGE - y) / EDGE);
    else if (y > bottom - EDGE) v = SPEED * Math.min(1, (y - (bottom - EDGE)) / EDGE);
    if (v === 0) return;
    const maxOff = Math.max(0, sc.content.value - viewH.value);
    const cur = Math.max(sc.offset.value, 0);
    const next = Math.min(maxOff, Math.max(0, cur + v));
    if (next === cur) return;
    scrollTo(sc.ref, 0, next, false);
    extra.value = next - startOff.value;
    recalc(from, to, dy, tY, extra, order, heights);
  }, false);
  const setAuto = (on: boolean) => frame.setActive(on);

  const sh: Shared = {
    from, to, dy, order, heights, tY, fingerY, extra, startOff, viewTop, viewH, sc, setAuto,
  };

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
  const { from, to, dy, order, heights, tY, fingerY, extra, startOff, viewTop, viewH, sc, setAuto } = sh;

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      from.value = index; to.value = index; dy.value = 0;
      tY.value = 0; extra.value = 0; fingerY.value = e.absoluteY;
      if (sc) {
        const m = measure(sc.ref);
        if (m) { viewTop.value = m.pageY; viewH.value = m.height; }
        startOff.value = sc.offset.value;
        scheduleOnRN(setAuto, true);
      }
      scheduleOnRN(lift);
    })
    .onUpdate((e) => {
      tY.value = e.translationY;
      fingerY.value = e.absoluteY;
      // учитываем, на сколько список реально прокрутился с начала перетаскивания
      if (sc) extra.value = sc.offset.value - startOff.value;
      recalc(from, to, dy, tY, extra, order, heights);
    })
    .onFinalize(() => {
      if (sc) scheduleOnRN(setAuto, false);
      const f = from.value, t = to.value;
      if (f >= 0 && f !== t) scheduleOnRN(onDrop, f, t);
      else { from.value = -1; to.value = -1; dy.value = 0; extra.value = 0; }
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
