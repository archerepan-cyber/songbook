// Кнопка суфлёра ▶/■ — плавающая, как кнопка меню Expo Go (те же цвета и вид).
// Тап — пуск/стоп. Потянул — едет за пальцем; отпустил (или бросил) — как у
// Expo Go, по инерции и с пружинкой прилипает к ближайшему краю экрана.
// Подержал 0,4 с (щелчок) и ведёшь палец от кнопки — растёт, к кнопке — уменьшается.
// Место и размер запоминаются.

import { memo, useEffect, useRef, useState } from 'react';
import { type GestureResponderEvent, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';

import { getState, setPrefs } from '../store/store';
import { usePagerLock } from '../nav/swipe';

export const PLAY_MIN = 52;   // как кнопка Expo Go
export const PLAY_MAX = 184;  // самый большой размер
const HOLD_MS = 400;
const MOVE_SLOP = 6;
const EDGE = 6;       // зазор до края экрана, когда кнопка прилипла
const THROW = 0.08;     // сколько секунд «пролетает» брошенная кнопка (дальность броска)
const MAX_V = 1600;     // предел скорости броска, px/с
// Пружина без раскачки: быстро доезжает и мягко встаёт, за край не вылетает
const SPRING = { damping: 34, stiffness: 290, mass: 1, overshootClamping: true };

// Цвета кнопки Expo Go (сняты со скриншота)
const RING = '#34526f';
const FILL = '#6aaaee';

type Props = {
  playing: boolean;
  onToggle: () => void;
  bottomGap: number; // высота нижней панели — по умолчанию кнопка стоит над ней
};

export const PlayButton = memo(function PlayButton({ playing, onToggle, bottomGap }: Props) {
  const lockPager = usePagerLock();
  const saved = getState().prefs.playBtn;
  const [box, setBox] = useState({ w: 0, h: 0 });
  const cx = useSharedValue(0), cy = useSharedValue(0), size = useSharedValue(saved?.size ?? PLAY_MIN);
  const pressed = useSharedValue(1);
  const [iconSize, setIconSize] = useState(Math.round((saved?.size ?? PLAY_MIN) * 0.4));
  const layer = useRef<React.ComponentRef<typeof View>>(null);
  const offs = useRef({ dx: 0, dy: 0 }); // где слой кнопки на экране (page → слой)

  const clampPos = (x: number, y: number, s: number, w = box.w, h = box.h) => ({
    x: Math.max(s / 2 + 4, Math.min(w - s / 2 - 4, x)),
    y: Math.max(s / 2 + 4, Math.min(h - s / 2 - 4, y)),
  });

  // Куда прилипнуть: к ближайшему краю по горизонтали, по вертикали — в пределах экрана
  const edgeX = (x: number, s: number, w = box.w) => (x < w / 2 ? EDGE + s / 2 : w - EDGE - s / 2);

  // Поставить на запомненное место (или справа внизу над панелью)
  const onLayout = (e: LayoutChangeEvent) => {
    const { width: w, height: h } = e.nativeEvent.layout;
    setBox({ w, h });
    const s = size.value;
    const x = saved ? saved.x * w : w - 16 - s / 2;
    const y = saved ? saved.y * h : h - bottomGap - 24 - s / 2;
    const p = clampPos(edgeX(x, s, w), y, s, w, h);
    cx.value = p.x; cy.value = p.y;
    layer.current?.measureInWindow((x, y) => { offs.current = { dx: x, dy: y }; });
  };

  const t = useRef({ x0: 0, y0: 0, cx0: 0, cy0: 0, s0: 0, d0: 0, mode: 'tap' as 'tap' | 'move' | 'size', lt: 0, pts: [] as { x: number; y: number; t: number }[] });
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearHold = () => { if (hold.current) clearTimeout(hold.current); hold.current = null; };
  useEffect(() => clearHold, []);
  const dist = (x: number, y: number) => Math.hypot(x - cx.value, y - cy.value);

  const onStart = (e: GestureResponderEvent) => {
    lockPager(true); // пока палец на кнопке — свайп «назад» не срабатывает
    const { pageX, pageY } = e.nativeEvent;
    const lx = pageX - offs.current.dx, ly = pageY - offs.current.dy;
    // Поймал на лету — останавливается под пальцем
    cancelAnimation(cx); cancelAnimation(cy);
    t.current = { x0: pageX, y0: pageY, cx0: cx.value, cy0: cy.value, s0: size.value, d0: dist(lx, ly), mode: 'tap', lt: e.nativeEvent.timestamp, pts: [{ x: pageX, y: pageY, t: e.nativeEvent.timestamp }] };
    pressed.value = withTiming(0.92, { duration: 90 });
    clearHold();
    hold.current = setTimeout(() => {
      if (t.current.mode !== 'tap') return;
      t.current.mode = 'size';
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
      pressed.value = withSpring(1.06);
    }, HOLD_MS);
  };
  const onMove = (e: GestureResponderEvent) => {
    const c = t.current;
    const { pageX, pageY, timestamp } = e.nativeEvent;
    const dx = pageX - c.x0, dy = pageY - c.y0;
    // Последние точки пальца — по ним скорость броска
    c.lt = timestamp;
    c.pts.push({ x: pageX, y: pageY, t: timestamp });
    while (c.pts.length > 2 && timestamp - c.pts[0].t > 70) c.pts.shift();
    if (c.mode === 'tap') {
      if (Math.hypot(dx, dy) < MOVE_SLOP) return;
      c.mode = 'move';
      clearHold();
      pressed.value = withTiming(1, { duration: 120 });
    }
    if (c.mode === 'move') {
      cx.value = Math.max(size.value / 2, Math.min(box.w - size.value / 2, c.cx0 + dx));
      cy.value = Math.max(size.value / 2, Math.min(box.h - size.value / 2, c.cy0 + dy));
    } else {
      // Размер: дальше от центра — больше
      const lx = pageX - offs.current.dx, ly = pageY - offs.current.dy;
      const s = Math.max(PLAY_MIN, Math.min(PLAY_MAX, Math.min(box.w, box.h) - 8, c.s0 + 2 * (dist(lx, ly) - c.d0)));
      size.value = s;
      const p = clampPos(cx.value, cy.value, s);
      cx.value = p.x; cy.value = p.y;
      const ic = Math.round(s * 0.4);
      if (ic !== iconSize) setIconSize(ic);
    }
  };

  // Отпустил: чуть пролетает по инерции и плавно прилипает к ближайшему краю (vx, vy — px/с)
  const settle = (vx: number, vy: number) => {
    if (!box.w || !box.h) return;
    const s = size.value;
    const px = cx.value + vx * THROW, py = cy.value + vy * THROW;
    const p = clampPos(edgeX(px, s), py, s);
    cx.value = withSpring(p.x, { ...SPRING, velocity: vx });
    cy.value = withSpring(p.y, { ...SPRING, velocity: vy });
    // Запомнить — когда уже доехала (сохранение перерисовывает приложение, не мешаем полёту)
    const { w, h } = box;
    setTimeout(() => setPrefs({ playBtn: { x: p.x / w, y: p.y / h, size: s } }), 450);
  };
  const onEnd = (e: GestureResponderEvent) => {
    clearHold();
    pressed.value = withSpring(1);
    const c = t.current, m = c.mode;
    c.mode = 'tap';
    if (m === 'move') {
      // Скорость за последние ~70 мс (px/с); палец замер перед отпусканием — без броска
      let vx = 0, vy = 0;
      const a = c.pts[0], b = c.pts[c.pts.length - 1];
      if (e.nativeEvent.timestamp - c.lt < 80 && b.t - a.t > 8) {
        vx = ((b.x - a.x) / (b.t - a.t)) * 1000;
        vy = ((b.y - a.y) / (b.t - a.t)) * 1000;
        const k = Math.min(1, MAX_V / (Math.hypot(vx, vy) || 1));
        vx *= k; vy *= k;
      }
      settle(vx, vy);
    } else if (m === 'size') settle(0, 0);
    else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      onToggle();
    }
    layer.current?.measureInWindow((x, y) => { offs.current = { dx: x, dy: y }; });
  };
  const onCancel = () => {
    clearHold();
    pressed.value = withSpring(1);
    if (t.current.mode !== 'tap') settle(0, 0);
    t.current.mode = 'tap';
  };

  const btnStyle = useAnimatedStyle(() => ({
    left: cx.value - size.value / 2,
    top: cy.value - size.value / 2,
    width: size.value,
    height: size.value,
    borderRadius: size.value / 2,
    borderWidth: Math.max(3, size.value * 0.075),
    transform: [{ scale: pressed.value }],
  }));

  return (
    <View ref={layer} style={StyleSheet.absoluteFill} pointerEvents="box-none" onLayout={onLayout}>
      {box.w ? (
        <Animated.View
          style={[styles.btn, btnStyle]}
          onTouchStart={onStart}
          onTouchMove={onMove}
          onTouchEnd={onEnd}
          onTouchCancel={onCancel}
        >
          <Ionicons
            name={playing ? 'stop' : 'play'}
            size={iconSize}
            color="#fff"
            style={playing ? null : { marginLeft: iconSize * 0.12 }} // треугольник — на глаз по центру
          />
        </Animated.View>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  btn: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: FILL,
    borderColor: RING,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },
});
