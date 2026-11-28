// Список, который можно переставлять, потянув за «≡» справа.
// Все строки одной высоты — так позицию считать просто: сдвиг / высота строки.

import { useLayoutEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';

type Props<T> = {
  items: T[];
  keyOf: (item: T) => string;
  rowHeight: number;
  renderRow: (item: T, handle: ReactNode) => ReactNode;
  onReorder: (ids: string[]) => void;
};

export function ReorderList<T>({ items, keyOf, rowHeight, renderRow, onReorder }: Props<T>) {
  const from = useSharedValue(-1);
  const to = useSharedValue(-1);
  const dy = useSharedValue(0);
  const ids = items.map(keyOf);
  const sig = ids.join('|');

  // После перестановки React отрисует новый порядок — тогда и убираем сдвиги
  useLayoutEffect(() => { from.value = -1; to.value = -1; dy.value = 0; }, [sig, from, to, dy]);

  const drop = (f: number, t: number) => {
    const next = [...ids];
    const [moved] = next.splice(f, 1);
    next.splice(t, 0, moved);
    onReorder(next);
  };

  return (
    <View>
      {items.map((item, i) => (
        <Row key={ids[i]} index={i} count={items.length} h={rowHeight} from={from} to={to} dy={dy} onDrop={drop}>
          {(handle) => renderRow(item, handle)}
        </Row>
      ))}
    </View>
  );
}

const lift = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

function Row({ index, count, h, from, to, dy, onDrop, children }: {
  index: number; count: number; h: number;
  from: SharedValue<number>; to: SharedValue<number>; dy: SharedValue<number>;
  onDrop: (f: number, t: number) => void;
  children: (handle: ReactNode) => ReactNode;
}) {
  const pan = Gesture.Pan()
    .minDistance(0)
    .onBegin(() => {
      from.value = index; to.value = index; dy.value = 0;
      scheduleOnRN(lift);
    })
    .onUpdate((e) => {
      dy.value = e.translationY;
      to.value = Math.max(0, Math.min(count - 1, index + Math.round(e.translationY / h)));
    })
    .onFinalize(() => {
      const f = from.value, t = to.value;
      if (f >= 0 && f !== t) scheduleOnRN(onDrop, f, t);
      else { from.value = -1; to.value = -1; dy.value = 0; }
    });

  const style = useAnimatedStyle(() => {
    const f = from.value, t = to.value;
    if (f < 0) return { transform: [{ translateY: 0 }], zIndex: 0, opacity: 1 };
    if (index === f) return { transform: [{ translateY: dy.value }], zIndex: 10, opacity: 0.92 };
    let shift = 0;
    if (f < t && index > f && index <= t) shift = -h;
    else if (f > t && index < f && index >= t) shift = h;
    return { transform: [{ translateY: withTiming(shift, { duration: 150 }) }], zIndex: 0, opacity: 1 };
  });

  const handle = (
    <GestureDetector gesture={pan}>
      <View hitSlop={10} style={{ paddingLeft: 8, paddingVertical: 8 }}>
        <Ionicons name="reorder-three" size={24} color={C.text3} />
      </View>
    </GestureDetector>
  );

  return <Animated.View style={[{ height: h }, style]}>{children(handle)}</Animated.View>;
}
