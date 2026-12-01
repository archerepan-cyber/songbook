// Общий свайп между экранами и прокрутка работают ОДНОВРЕМЕННО.
// Все прокручиваемые области — <SwipeScrollView> (прокрутка из библиотеки жестов,
// объявленная одновременной со свайпом). Обычный ScrollView забирал палец себе.

import { createContext, forwardRef, useContext, useMemo } from 'react';
import type { ScrollView as RNScrollView, ScrollViewProps } from 'react-native';
import { Gesture, ScrollView, type PanGesture } from 'react-native-gesture-handler';

export const SwipeCtx = createContext<PanGesture | null>(null);

export const SwipeScrollView = forwardRef<React.ComponentRef<typeof RNScrollView>, ScrollViewProps>(
  function SwipeScrollView(props, ref) {
    const root = useContext(SwipeCtx);
    return <ScrollView ref={ref} {...props} simultaneousWith={root ?? undefined} />;
  },
);

/** Для ползунков и прочего, что двигают пальцем вбок: такое движение не листает экраны. */
export function useNoSwipe() {
  return useMemo(() => Gesture.Native().shouldActivateOnStart(true).disallowInterruption(true), []);
}

// ── Пока листаешь экран, нажатия на строки не срабатывают ──
// Строка едет вместе с пальцем, и без этой проверки отпускание пальца
// считалось бы нажатием на песню.
let swiping = false;
let swipeEndedAt = 0;
export function markSwipe(on: boolean) {
  swiping = on;
  if (!on) swipeEndedAt = Date.now();
}
export const swipeBlocksPress = () => swiping || Date.now() - swipeEndedAt < 300;

/** Обернуть onPress: во время свайпа (и сразу после) — ничего не делать. */
export function guard<A extends unknown[]>(fn: (...a: A) => void) {
  return (...a: A) => { if (!swipeBlocksPress()) fn(...a); };
}
