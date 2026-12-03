// Колесо цветов сердечка: держишь сердечко — вокруг него выезжают кружочки,
// ведёшь пальцем вправо-влево — колесо крутится, отпустил — сердечко
// становится цветом нижнего (выбранного) кружочка. После отпускания колесо
// ждёт ещё секунду: можно коснуться и крутить дальше или тапнуть по кружочку.
// Касания ловим обычными onTouch* на самом сердечке (как ползунки и щипок),
// без жестов-перехватчиков; листание экранов на это время выключено.

import { useEffect, useRef, useState } from 'react';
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

const GRACE_MS = 1000;    // столько колесо ждёт после отпускания пальца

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
  const pickRef = useRef(onPick);
  pickRef.current = onPick;
  const t = useRef({
    holdTimer: null as ReturnType<typeof setTimeout> | null,
    graceTimer: null as ReturnType<typeof setTimeout> | null,
    x0: 0, y0: 0, x: 0, moved: false,
    open: false,       // колесо на экране
    down: false,       // палец сейчас касается (сердечка или колеса)
    fromHeart: false,  // касание началось на сердечке
    xStart: 0, rot0: 0, rot: 0, idx: 0,
    cx: 0, cy: 0, lx: 0, ly: 0,
  }).current;

  const clearTimers = () => {
    if (t.holdTimer) { clearTimeout(t.holdTimer); t.holdTimer = null; }
    if (t.graceTimer) { clearTimeout(t.graceTimer); t.graceTimer = null; }
  };
  useEffect(() => clearTimers, []);

  const measure = () => {
    layerRef.current?.measureInWindow((lx, ly) => {
      t.lx = lx; t.ly = ly;
      heartRef.current?.measureInWindow((hx, hy, hw, hh) => {
        t.cx = hx - lx + hw / 2;
        t.cy = hy - ly + hh / 2;
      });
    });
  };

  const show = (rot: number) => { t.rot = rot; setWheel({ cx: t.cx, cy: t.cy, rot }); };

  const open = () => {
    t.holdTimer = null;
    t.open = true;
    t.xStart = t.x;
    const start = Math.max(0, FAV_COLORS.indexOf((color || WHITE).toUpperCase()));
    t.rot0 = start * STEP;
    t.idx = start;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    show(t.rot0);
  };

  const close = () => {
    clearTimers();
    t.open = false;
    t.down = false;
    setWheel(null);
  };

  /** Палец отпущен: цвет применяем, колесо ждёт секунду — можно коснуться и крутить дальше. */
  const release = () => {
    t.down = false;
    pickRef.current(FAV_COLORS[t.idx]);
    show(t.idx * STEP + Math.round((t.rot - t.idx * STEP) / 360) * 360); // доводим до ровного положения
    t.graceTimer = setTimeout(close, GRACE_MS);
  };

  const rotate = (pageX: number) => {
    const rot = t.rot0 + ((pageX - t.xStart) * STEP) / PX_PER_STEP;
    const idx = idxOf(rot);
    if (idx !== t.idx) {
      t.idx = idx;
      Haptics.selectionAsync().catch(() => {});
    }
    show(rot);
  };

  const heartProps = {
    ref: heartRef,
    onTouchStart: (e: GestureResponderEvent) => {
      if (!enabled || t.open || e.nativeEvent.touches.length > 1) return;
      lock(true);
      t.down = true;
      t.fromHeart = true;
      t.x0 = t.x = e.nativeEvent.pageX;
      t.y0 = e.nativeEvent.pageY;
      t.moved = false;
      measure();
      t.holdTimer = setTimeout(open, HOLD_MS);
    },
    onTouchMove: (e: GestureResponderEvent) => {
      if (!t.down || !t.fromHeart) return;
      const { pageX, pageY } = e.nativeEvent;
      t.x = pageX;
      if (!t.open) {
        if (Math.hypot(pageX - t.x0, pageY - t.y0) > 10) {
          t.moved = true;
          if (t.holdTimer) { clearTimeout(t.holdTimer); t.holdTimer = null; }
        }
        return;
      }
      rotate(pageX);
    },
    onTouchEnd: () => {
      if (!t.down || !t.fromHeart) return;
      if (t.holdTimer) { clearTimeout(t.holdTimer); t.holdTimer = null; }
      if (t.open) release();
      else { t.down = false; if (!t.moved) onTap(); }
    },
    onTouchCancel: () => {
      if (!t.down || !t.fromHeart) return;
      if (t.open) release(); else { clearTimers(); t.down = false; }
    },
  };

  /** Касание колеса в ту секунду, пока оно ждёт: повёл — крутится, тап по кружочку — выбрал. */
  const layerProps = {
    onTouchStart: (e: GestureResponderEvent) => {
      if (!t.open || t.down) return;
      if (t.graceTimer) { clearTimeout(t.graceTimer); t.graceTimer = null; }
      lock(true);
      t.down = true;
      t.fromHeart = false;
      t.x0 = t.xStart = e.nativeEvent.pageX;
      t.y0 = e.nativeEvent.pageY;
      t.rot0 = t.rot;
      t.moved = false;
    },
    onTouchMove: (e: GestureResponderEvent) => {
      if (!t.down || t.fromHeart) return;
      const { pageX, pageY } = e.nativeEvent;
      if (!t.moved && Math.hypot(pageX - t.x0, pageY - t.y0) > 8) t.moved = true;
      if (t.moved) rotate(pageX);
    },
    onTouchEnd: (e: GestureResponderEvent) => {
      if (!t.down || t.fromHeart) return;
      if (t.moved) { release(); return; }
      // Тап: по кружочку — выбрать его цвет, мимо — оставить нижний
      const x = e.nativeEvent.pageX - t.lx, y = e.nativeEvent.pageY - t.ly;
      let best = -1, bestD = DOT_SEL / 2 + 8;
      FAV_COLORS.forEach((_, i) => {
        const a = ((90 + i * STEP - t.rot) * Math.PI) / 180;
        const d = Math.hypot(t.cx + R * Math.cos(a) - x, t.cy + R * Math.sin(a) - y);
        if (d < bestD) { bestD = d; best = i; }
      });
      if (best >= 0) {
        t.idx = best;
        Haptics.selectionAsync().catch(() => {});
      }
      pickRef.current(FAV_COLORS[t.idx]);
      close();
    },
    onTouchCancel: () => {
      if (!t.down || t.fromHeart) return;
      release();
    },
  };

  /** Слой с колесом — последним ребёнком корня экрана. Пока колесо видно, он ловит касания. */
  const layer = (
    <View ref={layerRef} pointerEvents={wheel ? 'auto' : 'none'} style={styles.layer} collapsable={false} {...layerProps}>
      {wheel ? (
        <Animated.View pointerEvents="none" entering={FadeIn.duration(120)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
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
    /** Цвет, который сейчас внизу колеса (пока оно открыто). */
    preview: wheel ? FAV_COLORS[idxOf(wheel.rot)] : null,
    /** Палец сейчас на сердечке — панели аккордов не прятаться. */
    isTouching: () => t.down,
  };
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, zIndex: 50, elevation: 50 },
  dot: {
    position: 'absolute',
    shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 4, shadowOffset: { width: 0, height: 1 },
  },
});
