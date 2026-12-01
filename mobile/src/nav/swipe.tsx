// Свайп между экранами сделан обычной горизонтальной лентой с постраничным
// листанием (как рабочие столы iPhone) — см. Pager в App.tsx. Направление
// (вбок — листать, вверх-вниз — прокручивать текст) iPhone определяет сам,
// поэтому внутри можно использовать самые обычные прокрутки.

import { createContext, forwardRef, useContext, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';

/** Обычная вертикальная прокрутка (имя оставлено, чтобы не трогать экраны). */
export const SwipeScrollView = forwardRef<React.ComponentRef<typeof ScrollView>, ScrollViewProps>(
  function SwipeScrollView(props, ref) {
    return <ScrollView ref={ref} {...props} />;
  },
);

// ── Временно запретить листание экранов (пока двигают ползунок или тащат строку) ──
export const PagerLockCtx = createContext<(on: boolean) => void>(() => {});
export const usePagerLock = () => useContext(PagerLockCtx);

/** Обёртка для ползунков: пока палец на них, экраны не листаются. */
export function NoSwipe({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const lock = usePagerLock();
  return (
    <View
      style={style}
      onTouchStart={() => lock(true)}
      onTouchEnd={() => lock(false)}
      onTouchCancel={() => lock(false)}
    >
      {children}
    </View>
  );
}

// ── Пока листаешь экран, нажатия на строки не срабатывают ──
let swiping = false;
let swipeEndedAt = 0;
export function markSwipe(on: boolean) {
  if (swiping === on) return;
  swiping = on;
  if (!on) swipeEndedAt = Date.now();
}
export const swipeBlocksPress = () => swiping || Date.now() - swipeEndedAt < 300;

/** Обернуть onPress: во время свайпа (и сразу после) — ничего не делать. */
export function guard<A extends unknown[]>(fn: (...a: A) => void) {
  return (...a: A) => { if (!swipeBlocksPress()) fn(...a); };
}
