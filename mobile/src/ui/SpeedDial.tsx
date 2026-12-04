// Бегунок скорости суфлёра — как колёсико наклона в «Фото» на iPhone.
// Шкала с делениями едет под неподвижной меткой по центру; каждое деление —
// лёгкий щелчок (haptics). Чем дальше от нуля, тем быстрее едет текст.
// Можно махнуть: шкала докатится по инерции и встанет точно на деление.
// Запуск и остановка — отдельной кнопкой ▶/■ (PlayButton).

import { memo, useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Animated, { type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';

import { usePagerLock } from '../nav/swipe';
import { C, themed } from './theme';
import { alpha } from './scheme';

export const DIAL_MAX = 30; // делений; скорость суфлёра = значение / 3 (до 10, как раньше)
export const DIAL_MIN = 1;
const SP = 10;              // расстояние между делениями, px
const TICK_H = 14, TICK_ON_H = 22;

type Props = {
  initial: number;                 // с какого деления начать
  onChange: (v: number) => void;   // каждое новое деление (пока тянешь)
  onCommit: (v: number) => void;   // шкала встала — запомнить
};

export const SpeedDial = memo(function SpeedDial({ initial, onChange, onCommit }: Props) {
  const lockPager = usePagerLock();
  const init = Math.max(DIAL_MIN, Math.min(DIAL_MAX, Math.round(initial)));
  const val = useSharedValue(init);      // положение шкалы (дробное, пока тянешь)
  const [shown, setShown] = useState(init); // число над меткой
  const [w, setW] = useState(0);
  const cur = useRef(init);              // текущее значение (дробное)
  const step = useRef(init);             // последнее деление — для щелчка
  const touch = useRef({ x: 0, v: 0, lastX: 0, lastT: 0, vel: 0 });
  const raf = useRef(0);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onCommitRef = useRef(onCommit);
  onCommitRef.current = onCommit;

  const stopInertia = () => { if (raf.current) cancelAnimationFrame(raf.current); raf.current = 0; };
  useEffect(() => stopInertia, []);

  // Поставить шкалу; на каждом новом делении — щелчок и новое значение
  const setVal = (v: number) => {
    const c = Math.max(DIAL_MIN, Math.min(DIAL_MAX, v));
    cur.current = c;
    val.value = c;
    const s = Math.round(c);
    if (s !== step.current) {
      step.current = s;
      Haptics.selectionAsync().catch(() => {});
      setShown(s);
      onChangeRef.current(s);
    }
    return c;
  };
  // Встать точно на ближайшее деление
  const snap = () => {
    const s = Math.round(cur.current);
    setVal(s);
    val.value = withTiming(s, { duration: 120 });
    onCommitRef.current(s);
  };

  const onStart = (e: GestureResponderEvent) => {
    lockPager(true); // пока палец на бегунке — свайп «назад» не срабатывает
    stopInertia();
    const x = e.nativeEvent.pageX;
    touch.current = { x, v: cur.current, lastX: x, lastT: e.nativeEvent.timestamp, vel: 0 };
  };
  const onMove = (e: GestureResponderEvent) => {
    const t = touch.current;
    const x = e.nativeEvent.pageX, ts = e.nativeEvent.timestamp;
    const dt = ts - t.lastT;
    if (dt > 0) t.vel = t.vel * 0.3 + ((x - t.lastX) / dt) * 0.7; // px/мс, сглаженная
    t.lastX = x; t.lastT = ts;
    setVal(t.v + (t.x - x) / SP); // палец влево — шкала влево — значение растёт
  };
  const onEnd = (e: GestureResponderEvent) => {
    const t = touch.current;
    // Палец остановился перед отпусканием — без инерции
    let vel = e.nativeEvent.timestamp - t.lastT > 80 ? 0 : -t.vel / SP; // делений/мс
    if (Math.abs(vel) < 0.005) { snap(); return; }
    let last = 0;
    const frame = (now: number) => {
      const dt = last ? Math.min(now - last, 40) : 16;
      last = now;
      const c = setVal(cur.current + vel * dt);
      vel *= Math.pow(0.994, dt); // плавное торможение
      if (Math.abs(vel) < 0.003 || c <= DIAL_MIN || c >= DIAL_MAX) { raf.current = 0; snap(); return; }
      raf.current = requestAnimationFrame(frame);
    };
    raf.current = requestAnimationFrame(frame);
  };

  const stripStyle = useAnimatedStyle(() => ({ transform: [{ translateX: w / 2 - val.value * SP }] }));

  return (
    <View
      style={styles.root}
      onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}
      onTouchStart={onStart}
      onTouchMove={onMove}
      onTouchEnd={onEnd}
      onTouchCancel={onEnd}
    >
      <View style={styles.numBox} pointerEvents="none">
        <Text style={styles.num}>{shown}</Text>
      </View>
      <View style={styles.track} pointerEvents="none">
        {w ? (
          <Animated.View style={[styles.strip, stripStyle]}>
            {Array.from({ length: DIAL_MAX + 1 }, (_, i) => <Tick key={i} i={i} val={val} half={w / 2} />)}
          </Animated.View>
        ) : null}
        {/* Неподвижная метка по центру */}
        <View style={[styles.marker, { left: w / 2 - 1 }]} />
      </View>
    </View>
  );
});

/** Деление: между нулём и меткой — белое и высокое, остальные — серые, у краёв гаснут. */
function Tick({ i, val, half }: { i: number; val: SharedValue<number>; half: number }) {
  const st = useAnimatedStyle(() => {
    const d = Math.abs((i - val.value) * SP);              // от центра, px
    const lit = i > 0 && i <= val.value + 0.5;
    const fade = Math.max(0, 1 - Math.pow(d / half, 3));   // гаснут к краям
    return {
      height: lit ? TICK_ON_H : TICK_H,
      opacity: (lit ? 1 : i % 5 === 0 ? 0.75 : 0.45) * fade,
    };
  });
  return (
    <View style={[styles.slot, { left: i * SP - SP / 2 }]}>
      {i === 0 ? <View style={styles.zeroDot} /> : null}
      <Animated.View style={[styles.tick, st]} />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, alignSelf: 'stretch', justifyContent: 'center', paddingTop: 4 },
  numBox: { alignSelf: 'center', paddingHorizontal: 10 },
  num: { color: C.accent, fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  track: { height: TICK_ON_H + 8, marginTop: 2, overflow: 'hidden' },
  strip: { position: 'absolute', left: 0, top: 0, bottom: 0, width: (DIAL_MAX + 1) * SP },
  slot: { position: 'absolute', top: 0, bottom: 0, width: SP, alignItems: 'center', justifyContent: 'flex-end' },
  tick: { width: 2, borderRadius: 1, backgroundColor: C.text },
  zeroDot: { position: 'absolute', top: 0, width: 5, height: 5, borderRadius: 2.5, backgroundColor: alpha(C.text, 0.4) },
  marker: { position: 'absolute', bottom: 0, width: 2, height: TICK_ON_H + 4, borderRadius: 1, backgroundColor: C.accent },
}));
