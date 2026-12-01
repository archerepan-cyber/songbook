// Общий свайп между экранами и прокрутка списков работают ОДНОВРЕМЕННО.
// Без этого прокрутка забирала движение пальца себе и свайп с середины экрана
// почти не срабатывал. Каждая прокручиваемая область оборачивается в
// <GestureDetector gesture={useScrollWithSwipe()}>.

import { createContext, useContext, useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';

type PanG = ReturnType<typeof Gesture.Pan>;

export const SwipeCtx = createContext<PanG | null>(null);

export function useScrollWithSwipe() {
  const root = useContext(SwipeCtx);
  return useMemo(() => {
    const g = Gesture.Native();
    return root ? g.simultaneousWithExternalGesture(root) : g;
  }, [root]);
}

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
