// Список, строки которого можно переставлять:
//  • потянул за «≡» справа — строка сразу «отрывается» и едет за пальцем;
//  • или подержал строку полсекунды (щелчок) и повёл пальцем — то же самое;
//  • подержал и отпустил, не двигая, — меню (песни или плейлиста).
// Пока строку тащат, сам список пальцем не прокручивается, а у верхнего и
// нижнего края экрана едет сам — так строку можно донести куда угодно.
// На месте, куда она встанет, — её бледная копия.
// Если onReorder не передан — только меню (песни без плейлиста).
// Строки бывают разной высоты, поэтому каждая сообщает свою высоту.

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { C, useTheme } from './theme';
import { useReorderScroll } from './ReorderScroll';
import { suppressPress, usePagerLock } from '../nav/swipe';

const HOLD_MS = 500;
const EDGE = 90;  // ближе стольких точек к краю — список едет сам
const SPEED = 20; // максимум точек за кадр (как на сайте)

type Props<T> = {
  items: T[];
  keyOf: (item: T) => string;
  renderRow: (item: T, handle?: ReactNode) => ReactNode; // handle — «≡», если строки переставляются
  onHold: (item: T) => void;                 // подержал и отпустил — меню
  onReorder?: (ids: string[]) => void;       // нет — строки не перетаскиваются
};

type Shared = {
  from: SharedValue<number>;
  to: SharedValue<number>;
  dy: SharedValue<number>;
  moved: SharedValue<boolean>;
  owner: SharedValue<number>; // кто сейчас тащит: 0 — никто, 1 — удержание, 2 — «≡»
  order: SharedValue<string[]>;
  heights: SharedValue<Record<string, number>>;
  extra: SharedValue<number>; // на сколько список сам прокрутился, пока тянем
  canDrag: boolean;
  onLift: (index: number) => void;
  onFinger: (y: number, t: number) => void;
  onRelease: (index: number, moved: boolean, f: number, t: number, byHandle: boolean) => void;
  onCancel: () => void;
};

export function ReorderList<T>({ items, keyOf, renderRow, onHold, onReorder }: Props<T>) {
  const theme = useTheme();
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dy = useSharedValue(0);
  const moved = useSharedValue(false);
  const owner = useSharedValue(0);
  const ids = items.map(keyOf);
  const sig = ids.join('|');
  const order = useSharedValue<string[]>(ids);
  const heights = useSharedValue<Record<string, number>>({});
  const extra = useSharedValue(0);
  const tY = useRef(0);
  const [ghost, setGhost] = useState(-1); // какая строка сейчас «оторвана»

  // После перестановки React отрисует новый порядок — тогда и убираем сдвиги
  useLayoutEffect(() => {
    order.value = ids;
    from.value = -1; to.value = -1; dy.value = 0; extra.value = 0;
    setGhost(-1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  // Высоты копим здесь: строки присылают их почти одновременно
  const known = useRef<Record<string, number>>({});
  const setHeight = (id: string, h: number) => {
    if (known.current[id] === h) return;
    known.current = { ...known.current, [id]: h };
    heights.value = known.current;
  };
  const topOf = (i: number) => ids.slice(0, i).reduce((sum, id) => sum + (known.current[id] || 0), 0);

  // ── Автопрокрутка у края (обычный JavaScript, раз в кадр) ──
  const sc = useReorderScroll();
  const lockPager = usePagerLock(); // это касание экраны не листает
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
      if (y < top + EDGE && y > top) v = -SPEED * (1 - (y - top) / EDGE);
      else if (y > bottom - EDGE && y < bottom) v = SPEED * (1 - (bottom - y) / EDGE);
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
  const stopTick = () => {
    if (raf.current != null) cancelAnimationFrame(raf.current);
    raf.current = null;
  };

  const onLift = (index: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    lockPager(true);
    suppressPress(); // отпускание пальца не откроет песню
    if (!onReorder) return;
    setGhost(index);
    sc?.setScrollEnabled(false);
    sc?.measure();
    startOff.current = sc ? sc.getOffset() : 0;
    tY.current = 0;
    if (sc && raf.current == null) raf.current = requestAnimationFrame(tick);
  };
  const onFinger = (y: number, t: number) => { finger.current = y; tY.current = t; };
  const finish = () => { stopTick(); sc?.setScrollEnabled(true); suppressPress(); };
  const onRelease = (index: number, didMove: boolean, f: number, t: number, byHandle: boolean) => {
    finish();
    if (!didMove) { setGhost(-1); if (!byHandle) onHold(items[index]); return; }
    if (onReorder && f >= 0 && f !== t) {
      const next = [...ids];
      const [m] = next.splice(f, 1);
      next.splice(t, 0, m);
      onReorder(next); // сдвиги уберутся, когда React отрисует новый порядок
    } else setGhost(-1);
  };
  const onCancel = () => { finish(); setGhost(-1); };

  const sh: Shared = { from, to, dy, moved, owner, order, heights, extra, canDrag: !!onReorder, onLift, onFinger, onRelease, onCancel };

  // «Оторванная» строка — едет за пальцем поверх списка
  const ghostStyle = useAnimatedStyle(() => ({ transform: [{ translateY: dy.value }] }));

  return (
    <View>
      {items.map((item, i) => (
        <Row key={ids[i]} id={ids[i]} index={i} sh={sh} onHeight={setHeight}>
          {(handle) => renderRow(item, handle)}
        </Row>
      ))}
      {ghost >= 0 && ghost < items.length ? (
        <Animated.View
          pointerEvents="none"
          style={[styles.ghost, { top: topOf(ghost), backgroundColor: theme.bg2 }, ghostStyle]}
        >
          {renderRow(items[ghost], onReorder ? <HandleIcon /> : undefined)}
        </Animated.View>
      ) : null}
    </View>
  );
}

/** Куда встанет строка f, если её сдвинули на dy точек. */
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

const HandleIcon = () => (
  <View hitSlop={10} style={styles.handle}>
    <Ionicons name="reorder-three" size={24} color={C.text3} />
  </View>
);

function Row({ id, index, sh, onHeight, children }: {
  id: string; index: number; sh: Shared;
  onHeight: (id: string, h: number) => void;
  children: (handle?: ReactNode) => ReactNode;
}) {
  const { from, to, dy, moved, owner, order, heights, extra, canDrag, onLift, onFinger, onRelease, onCancel } = sh;
  const me = (byHandle: boolean) => { 'worklet'; return byHandle ? 2 : 1; };

  // Удержание 0,5 с без движения → строка «оторвана». Повёл раньше — это
  // была прокрутка или свайп, жест не срабатывает.
  const hold = makePan(Gesture.Pan().activateAfterLongPress(HOLD_MS), false);
  // «≡» — строка отрывается сразу при касании
  const grab = makePan(Gesture.Pan().minDistance(0), true);

  function makePan(g: ReturnType<typeof Gesture.Pan>, byHandle: boolean) {
    return g
    .onStart((e) => {
      owner.value = byHandle ? 2 : 1;
      from.value = index; to.value = index; dy.value = 0; extra.value = 0; moved.value = false;
      scheduleOnRN(onLift, index);
      scheduleOnRN(onFinger, e.absoluteY, 0);
    })
    .onUpdate((e) => {
      if (owner.value !== me(byHandle)) return;
      if (!moved.value && Math.abs(e.translationY) > (byHandle ? 3 : 10)) moved.value = true;
      if (!canDrag || !moved.value) return;
      const d = e.translationY + extra.value;
      dy.value = d;
      to.value = targetIndex(index, d, order.value, heights.value);
      scheduleOnRN(onFinger, e.absoluteY, e.translationY);
    })
    .onEnd(() => {
      if (owner.value !== me(byHandle)) return;
      owner.value = 0;
      const f = from.value, t = to.value;
      if (!(canDrag && moved.value && f >= 0 && f !== t)) { from.value = -1; to.value = -1; dy.value = 0; }
      scheduleOnRN(onRelease, index, moved.value, f, t, byHandle);
    })
    .onFinalize((_e, success) => {
      // Отменился именно тот жест, что тащил (не соседний, который просто не начался)
      if (!success && owner.value === me(byHandle) && from.value === index) {
        owner.value = 0;
        from.value = -1; to.value = -1; dy.value = 0;
        scheduleOnRN(onCancel);
      }
    });
  }

  const style = useAnimatedStyle(() => {
    const f = from.value, t = to.value;
    if (f < 0 || !canDrag) return { transform: [{ translateY: 0 }], opacity: 1 };
    const hf = heights.value[order.value[f]] || 0;
    if (index === f) {
      // Бледная копия стоит там, куда встанет строка
      let shift = 0;
      if (t > f) for (let i = f + 1; i <= t; i++) shift += heights.value[order.value[i]] || 0;
      else for (let i = t; i < f; i++) shift -= heights.value[order.value[i]] || 0;
      return { transform: [{ translateY: withTiming(shift, { duration: 150 }) }], opacity: 0.2 };
    }
    let shift = 0;
    if (f < t && index > f && index <= t) shift = -hf;
    else if (f > t && index < f && index >= t) shift = hf;
    return { transform: [{ translateY: withTiming(shift, { duration: 150 }) }], opacity: 1 };
  });

  return (
    <GestureDetector gesture={hold}>
      <Animated.View style={style} onLayout={(e) => onHeight(id, e.nativeEvent.layout.height)}>
        {children(canDrag ? (
          <GestureDetector gesture={grab}>
            {/* касание «≡» не «нажимает» саму строку */}
            <View collapsable={false} onStartShouldSetResponder={() => true}><HandleIcon /></View>
          </GestureDetector>
        ) : undefined)}
      </Animated.View>
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  handle: { paddingLeft: 8, paddingVertical: 8 },
  ghost: {
    position: 'absolute', left: 0, right: 0, zIndex: 10, opacity: 0.92, borderRadius: 12,
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 12, shadowOffset: { width: 0, height: 8 },
  },
});
