// Колесо цветов сердечка: держишь сердечко — вокруг него выезжают кружочки,
// ведёшь пальцем вправо-влево — колесо крутится, отпустил — сердечко
// становится цветом нижнего (выбранного) кружочка.
// Касания ловим обычными onTouch* на самом сердечке (как ползунки и щипок),
// без жестов-перехватчиков; листание экранов на это время выключено.

import { useRef, useState } from 'react';
import { StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { usePagerLock } from '../nav/swipe';

export const WHITE = '#FFFFFF';
export const FAV_COLORS = [
  '#F5ECC2', // 1 Sulpher Yellow
  '#F3A257', // 2 Golden Yellow
  '#B09F36', // 3 Citrine
  '#E31F26', // 4 Spectrum Red
  '#8FA071', // 5 Rainette Green
  '#00978D', // 6 Benzol Green
  '#642D5E', // 7 Violet Red
  '#80719E', // 8 Dull Blue Violet
  '#F15A30', // 9 Peach Red
  WHITE,     // 10 обычный белый
];

const N = FAV_COLORS.length;
const STEP = 360 / N;     // градусов между кружочками
const PX_PER_STEP = 34;   // столько точек провести пальцем, чтобы сдвинуть на один цвет
const R = 92;             // радиус колеса
const HOLD_MS = 300;      // удержание до появления колеса
const DOT = 30, DOT_SEL = 42;

const idxOf = (rot: number) => ((Math.round(rot / STEP) % N) + N) % N;

type Wheel = { cx: number; cy: number; rot: number };

export function useFavWheel({ color, enabled, onTap, onPick }: {
  color?: string;                 // текущий цвет сердечка ('' / undefined — белый)
  enabled: boolean;
  onTap: () => void;
  onPick: (color: string) => void;
}) {
  const lock = usePagerLock();
  const heartRef = useRef<React.ComponentRef<typeof View>>(null);
  const layerRef = useRef<React.ComponentRef<typeof View>>(null);
  const [wheel, setWheel] = useState<Wheel | null>(null);
  const t = useRef({
    timer: null as ReturnType<typeof setTimeout> | null,
    x0: 0, y0: 0, x: 0, moved: false, open: false, xStart: 0, rot0: 0, idx: 0,
    cx: 0, cy: 0, touching: false,
  }).current;

  const measure = () => {
    layerRef.current?.measureInWindow((lx, ly) => {
      heartRef.current?.measureInWindow((hx, hy, hw, hh) => {
        t.cx = hx - lx + hw / 2;
        t.cy = hy - ly + hh / 2;
      });
    });
  };

  const open = () => {
    t.timer = null;
    t.open = true;
    t.xStart = t.x;
    const start = Math.max(0, FAV_COLORS.indexOf((color || WHITE).toUpperCase()));
    t.rot0 = start * STEP;
    t.idx = start;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setWheel({ cx: t.cx, cy: t.cy, rot: t.rot0 });
  };

  const finish = (pick: boolean) => {
    if (t.timer) { clearTimeout(t.timer); t.timer = null; }
    const wasOpen = t.open;
    t.open = false;
    t.touching = false;
    if (wasOpen) {
      setWheel(null);
      if (pick) onPick(FAV_COLORS[t.idx]);
    } else if (pick && !t.moved) onTap();
  };

  const heartProps = {
    ref: heartRef,
    onTouchStart: (e: GestureResponderEvent) => {
      if (!enabled || e.nativeEvent.touches.length > 1) return;
      lock(true);
      t.touching = true;
      t.x0 = t.x = e.nativeEvent.pageX;
      t.y0 = e.nativeEvent.pageY;
      t.moved = false;
      t.open = false;
      measure();
      t.timer = setTimeout(open, HOLD_MS);
    },
    onTouchMove: (e: GestureResponderEvent) => {
      if (!t.touching) return;
      const { pageX, pageY } = e.nativeEvent;
      t.x = pageX;
      if (!t.open) {
        if (Math.hypot(pageX - t.x0, pageY - t.y0) > 10) {
          t.moved = true;
          if (t.timer) { clearTimeout(t.timer); t.timer = null; }
        }
        return;
      }
      const rot = t.rot0 + ((pageX - t.xStart) * STEP) / PX_PER_STEP;
      const idx = idxOf(rot);
      if (idx !== t.idx) {
        t.idx = idx;
        Haptics.selectionAsync().catch(() => {});
      }
      setWheel({ cx: t.cx, cy: t.cy, rot });
    },
    onTouchEnd: () => { if (t.touching) finish(true); },
    onTouchCancel: () => { if (t.touching) finish(false); },
  };

  /** Слой с колесом — последним ребёнком корня экрана. */
  const layer = (
    <View ref={layerRef} pointerEvents="none" style={styles.layer} collapsable={false}>
      {wheel ? (
        <Animated.View entering={FadeIn.duration(120)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
          {FAV_COLORS.map((c, i) => {
            const a = ((90 + i * STEP - wheel.rot) * Math.PI) / 180; // 90° — низ колеса, там выбранный
            const sel = i === idxOf(wheel.rot);
            const d = sel ? DOT_SEL : DOT;
            return (
              <View
                key={c}
                style={[styles.dot, {
                  left: wheel.cx + R * Math.cos(a) - d / 2,
                  top: wheel.cy + R * Math.sin(a) - d / 2,
                  width: d, height: d, borderRadius: d / 2,
                  backgroundColor: c,
                  borderWidth: sel ? 3 : 1,
                  borderColor: sel ? WHITE : 'rgba(0,0,0,0.35)',
                }]}
              />
            );
          })}
        </Animated.View>
      ) : null}
    </View>
  );

  return {
    heartProps,
    layer,
    /** Цвет, который сейчас под пальцем (пока колесо открыто). */
    preview: wheel ? FAV_COLORS[idxOf(wheel.rot)] : null,
    /** Палец сейчас на сердечке — панели аккордов не прятаться. */
    isTouching: () => t.touching,
  };
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, elevation: 50 },
  dot: {
    position: 'absolute',
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 4, shadowOffset: { width: 0, height: 1 },
  },
});
