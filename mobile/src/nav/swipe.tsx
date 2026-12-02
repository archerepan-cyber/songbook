// Свайп между экранами — точно как на сайте (songbook-1pfn.vercel.app):
// провёл пальцем вбок больше чем на 50 точек и отпустил — текущий экран
// за 0,2 с растворяется, и открывается соседний. Экран за пальцем не едет.
// Жест только «подсматривает» за касаниями (как на сайте слушатель на
// document), поэтому никакие прокрутки, кнопки и ползунки он не перехватывает.

import { createContext, forwardRef, useContext, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps, type StyleProp, type ViewStyle } from 'react-native';

/** Обычная вертикальная прокрутка (имя оставлено, чтобы не трогать экраны). */
export const SwipeScrollView = forwardRef<React.ComponentRef<typeof ScrollView>, ScrollViewProps>(
  function SwipeScrollView(props, ref) {
    return <ScrollView ref={ref} {...props} />;
  },
);

// ── «Это касание не свайп» (ползунок, перетаскивание строки, щипок) ──
// Сбрасывается само в начале следующего касания.
export const PagerLockCtx = createContext<(on: boolean) => void>(() => {});
export const usePagerLock = () => useContext(PagerLockCtx);

/** Обёртка для ползунков: касание, начатое на них, экраны не листает. */
export function NoSwipe({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const lock = usePagerLock();
  return (
    <View style={style} onTouchStart={() => lock(true)}>
      {children}
    </View>
  );
}

// ── Открыта правка текста песни — свайп выключен (как на сайте) ──
let editing = false;
export const setSwipeEditing = (on: boolean) => { editing = on; };
export const isSwipeEditing = () => editing;

// ── Пока листаешь экран, нажатия на строки не срабатывают ──
let swiping = false;
let swipeEndedAt = 0;
const swipeStartSubs = new Set<() => void>();
/** Позвать fn, когда палец пошёл вбок (начался свайп экрана). Возвращает отписку. */
export function onSwipeStart(fn: () => void) { swipeStartSubs.add(fn); return () => { swipeStartSubs.delete(fn); }; }
export function markSwipe(on: boolean) {
  if (swiping === on) return;
  swiping = on;
  if (on) swipeStartSubs.forEach((f) => f());
  else swipeEndedAt = Date.now();
}
let pressBlockedUntil = 0;
/** После удержания строки отпускание пальца не должно открыть песню. */
export const suppressPress = (ms = 400) => { pressBlockedUntil = Date.now() + ms; };
export const swipeBlocksPress = () => swiping || Date.now() - swipeEndedAt < 300 || Date.now() < pressBlockedUntil;

/** Обернуть onPress: во время свайпа (и сразу после) — ничего не делать. */
export function guard<A extends unknown[]>(fn: (...a: A) => void) {
  return (...a: A) => { if (!swipeBlocksPress()) fn(...a); };
}
