// Крупные ярлыки («Настройки → Размер»): «Больше» — по два в ряд, «Больше ×2» — по одному.
// Переставляются так же, как строки списка, — потянув за «≡»,
// только ярлык ездит и вбок: встаёт в ту клетку, над которой его отпустили.
// Все клетки одного размера, поэтому место считается по номеру клетки.

import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';
import { View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { useReorderScroll } from './ReorderScroll';
import { usePagerLock } from '../nav/swipe';

// ── Размеры клетки ──
export const GRID_PAD = 20;   // отступ слева и справа
export const GRID_GAP = 14;   // между ярлыками в ряду
export const GRID_ROW_GAP = 18; // между рядами
export const INFO_H = 44;     // название и подпись под картинкой (по одной строке)

/** Кружок значка внутри картинки */
export const dotSize = (cols: number) => (cols === 1 ? 40 : 34);
export const dotStyle = (cols: number) => {
  const d = dotSize(cols);
  return { width: d, height: d, borderRadius: d / 2, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center' } as const;
};

/** cols — ярлыков в ряду. Картинка на всю ширину клетки, значки внутри неё. */
export function useGrid(cols: number) {
  const { width } = useWindowDimensions();
  const cellW = Math.floor((width - GRID_PAD * 2 - GRID_GAP * (cols - 1)) / cols);
  const cover = cellW;
  const cellH = cover + 8 + INFO_H;
  return { cellW, cellH, cover };
}

type G = { cellW: number; cellH: number; n: number; cols: number };

function slotX(i: number, g: G) { 'worklet'; return (i % g.cols) * (g.cellW + GRID_GAP); }
function slotY(i: number, g: G) { 'worklet'; return Math.floor(i / g.cols) * (g.cellH + GRID_ROW_GAP); }

/** Куда встанет ярлык f, если его сдвинули на dx, dy. */
function targetIndex(f: number, dx: number, dy: number, g: G) {
  'worklet';
  const rows = Math.ceil(g.n / g.cols);
  const col = Math.max(0, Math.min(g.cols - 1, Math.round((slotX(f, g) + dx) / (g.cellW + GRID_GAP))));
  const row = Math.max(0, Math.min(rows - 1, Math.round((slotY(f, g) + dy) / (g.cellH + GRID_ROW_GAP))));
  return Math.min(g.n - 1, row * g.cols + col);
}

// ── Картинки только около видимой части ──
// Ярлыки строятся все (с ≡ и перетаскиванием), а картинка — только у тех, что видно
// или скоро будет видно (полтора экрана выше и ниже). Иначе при «Больше ×2» iPhone держит
// в памяти большие картинки всех песен сразу и подвисает.
type NearStore = { range: [number, number]; subs: Set<() => void> };
const NearCtx = createContext<{ store: NearStore; row: number } | null>(null);
const subNear = (st: NearStore) => (f: () => void) => { st.subs.add(f); return () => { st.subs.delete(f); }; };
/** Рисовать ли картинку ярлыка (вне сетки — всегда да). Перерисовка — только когда ответ меняется. */
export function useNear() {
  const c = useContext(NearCtx);
  const sub = useMemo(() => (c ? subNear(c.store) : () => () => {}), [c]);
  return useSyncExternalStore(sub, () => !c || (c.row >= c.store.range[0] && c.row <= c.store.range[1]));
}

type Props<T> = {
  cols: number;
  items: T[];
  keyOf: (item: T) => string;
  renderCell: (item: T, handle?: ReactNode) => ReactNode;
  onReorder?: (ids: string[]) => void; // нет — ярлыки не переставляются (без «≡»)
};

type Shared = {
  from: SharedValue<number>; to: SharedValue<number>;
  dx: SharedValue<number>; dy: SharedValue<number>;
  extra: SharedValue<number>;
  onStart: () => void; onFinger: (y: number, tx?: number, ty?: number) => void; onEnd: () => void;
};

const EDGE = 90;
const SPEED = 14;

export function ReorderGrid<T>({ cols, items, keyOf, renderCell, onReorder }: Props<T>) {
  const { cellW, cellH } = useGrid(cols);
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dx = useSharedValue(0);
  const dy = useSharedValue(0);
  const extra = useSharedValue(0);
  const ids = items.map(keyOf);
  const sig = ids.join('|');
  const g: G = { cellW, cellH, n: ids.length, cols };
  const tX = useRef(0);
  const tY = useRef(0);

  useLayoutEffect(() => {
    from.value = -1; to.value = -1; dx.value = 0; dy.value = 0; extra.value = 0;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig]);

  const drop = (f: number, t: number) => {
    const next = [...ids];
    const [moved] = next.splice(f, 1);
    next.splice(t, 0, moved);
    onReorder?.(next);
  };

  // ── Автопрокрутка у края — как в ReorderList ──
  const sc = useReorderScroll();
  const lockPager = usePagerLock();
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
        dy.value = tY.current + ex;
        to.value = targetIndex(from.value, dx.value, dy.value, g);
      }
    }
    raf.current = requestAnimationFrame(tick);
  };
  const onStart = () => {
    lockPager(true);
    startOff.current = sc ? sc.getOffset() : 0;
    extra.value = 0; tX.current = 0; tY.current = 0;
    if (sc && raf.current == null) raf.current = requestAnimationFrame(tick);
  };
  const onFinger = (y: number, tx?: number, ty?: number) => {
    finger.current = y;
    if (tx !== undefined) tX.current = tx;
    if (ty !== undefined) tY.current = ty;
  };
  const onEnd = () => {
    lockPager(false);
    if (raf.current != null) cancelAnimationFrame(raf.current);
    raf.current = null;
  };
  const sh: Shared = { from, to, dx, dy, extra, onStart, onFinger, onEnd };

  // Какие ряды близко к видимой части
  const near = useRef<NearStore>({ range: [0, 6], subs: new Set() }).current;
  const gridY = useRef(0);
  const offRef = useRef(sc ? sc.getOffset() : 0);
  const { height: winH } = useWindowDimensions();
  const rowH = cellH + GRID_ROW_GAP;
  const updateNear = (off: number) => {
    offRef.current = off;
    const vh = (sc && sc.getViewH()) || winH;
    const top = off - gridY.current;
    const a = Math.max(0, Math.floor((top - vh * 1.5) / rowH));
    const b = Math.ceil((top + vh * 2.5) / rowH);
    if (a === near.range[0] && b === near.range[1]) return;
    near.range = [a, b];
    near.subs.forEach((f) => f());
  };
  useEffect(() => {
    updateNear(offRef.current);
    if (!sc) return;
    return sc.onPos(updateNear);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sc, rowH]);

  return (
    <View
      onLayout={(e) => { gridY.current = e.nativeEvent.layout.y; updateNear(offRef.current); }}
      style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: GRID_GAP, rowGap: GRID_ROW_GAP, paddingHorizontal: GRID_PAD, paddingTop: 12, paddingBottom: 6 }}
    >
      {items.map((item, i) => (
        <Cell key={ids[i]} index={i} g={g} sh={sh} onDrop={drop} movable={!!onReorder} near={near}>
          {(handle) => renderCell(item, handle)}
        </Cell>
      ))}
    </View>
  );
}

const lift = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

function Cell({ index, g, sh, onDrop, movable, near, children }: {
  index: number; g: G; sh: Shared; onDrop: (f: number, t: number) => void; movable: boolean; near: NearStore;
  children: (handle?: ReactNode) => ReactNode;
}) {
  const { from, to, dx, dy, extra, onStart, onFinger, onEnd } = sh;

  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin((e) => {
      from.value = index; to.value = index; dx.value = 0; dy.value = 0; extra.value = 0;
      scheduleOnRN(lift);
      scheduleOnRN(onStart);
      scheduleOnRN(onFinger, e.absoluteY, 0, 0);
    })
    .onUpdate((e) => {
      dx.value = e.translationX;
      dy.value = e.translationY + extra.value;
      to.value = targetIndex(index, dx.value, dy.value, g);
      scheduleOnRN(onFinger, e.absoluteY, e.translationX, e.translationY);
    })
    .onFinalize(() => {
      scheduleOnRN(onEnd);
      const f = from.value, t = to.value;
      if (f >= 0 && f !== t) {
        // Ярлык сразу доезжает в свою новую клетку (остальные уже сдвинуты),
        // а список перестраивается следом — без подвисания на месте броска
        dx.value = withTiming(slotX(t, g) - slotX(f, g), { duration: 120 });
        dy.value = withTiming(slotY(t, g) - slotY(f, g), { duration: 120 });
        scheduleOnRN(onDrop, f, t);
      } else {
        // Отпустили на старом месте — плавно возвращаем
        dx.value = withTiming(0, { duration: 120 });
        dy.value = withTiming(0, { duration: 120 }, () => { from.value = -1; to.value = -1; });
      }
    });

  const style = useAnimatedStyle(() => {
    const f = from.value, t = to.value;
    if (f < 0) return { transform: [{ translateX: 0 }, { translateY: 0 }], zIndex: 0, opacity: 1 };
    if (index === f) return { transform: [{ translateX: dx.value }, { translateY: dy.value }], zIndex: 10, opacity: 0.92 };
    // Ярлыки между старым и новым местом сдвигаются на соседнюю клетку
    let j = index;
    if (f < t && index > f && index <= t) j = index - 1;
    else if (f > t && index < f && index >= t) j = index + 1;
    const sx = slotX(j, g) - slotX(index, g);
    const sy = slotY(j, g) - slotY(index, g);
    return {
      transform: [{ translateX: withTiming(sx, { duration: 150 }) }, { translateY: withTiming(sy, { duration: 150 }) }],
      zIndex: 0, opacity: 1,
    };
  });

  const handle = movable ? (
    <GestureDetector gesture={pan}>
      <View hitSlop={8} style={dotStyle(g.cols)}>
        <Ionicons name="reorder-three" size={g.cols === 1 ? 26 : 22} color="#fff" />
      </View>
    </GestureDetector>
  ) : undefined;

  const row = Math.floor(index / g.cols);
  const nearVal = useMemo(() => ({ store: near, row }), [near, row]);
  return (
    <Animated.View style={[{ width: g.cellW, height: g.cellH }, style]}>
      <NearCtx.Provider value={nearVal}>{children(handle)}</NearCtx.Provider>
    </Animated.View>
  );
}
