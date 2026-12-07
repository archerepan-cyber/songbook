// Прокручиваемая область, которая умеет сама ехать вверх/вниз,
// когда строку тащат за «≡» к краю экрана. Замена обычному ScrollView
// на экранах со списками. Всё сделано обычными средствами, без анимаций.

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps } from 'react-native';
import { SwipeScrollView } from '../nav/swipe';
import { onScrollTop, type Tab } from '../nav/nav';

export type ReorderScrollCtx = {
  /** Сколько сейчас прокручено */
  getOffset: () => number;
  /** Прокрутить на delta пикселей (в пределах списка). Возвращает новое смещение. */
  scrollBy: (delta: number) => number;
  /** Верх и низ видимой части списка на экране (низ — над панелью вкладок) */
  getEdges: () => { top: number; bottom: number };
  /** Позвать fn, когда прокрутка остановилась (бегущие строки проверяют, видно ли их). */
  onSettle: (fn: () => void) => () => void;
  /** Позвать fn(смещение) на каждый сдвиг прокрутки (сетка решает, у каких ярлыков рисовать картинки). */
  onPos: (fn: (off: number) => void) => () => void;
  /** Высота видимой части списка */
  getViewH: () => number;
};

const Ctx = createContext<ReorderScrollCtx | null>(null);
export const useReorderScroll = () => useContext(Ctx);

export function ReorderScrollView({ bottomInset = 0, topTab, children, onScroll, ...rest }: ScrollViewProps & {
  bottomInset?: number; children: ReactNode;
  /** Вкладка этого списка: повторное нажатие её значка внизу — прокрутка в начало */
  topTab?: Tab;
}) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    if (!topTab) return;
    return onScrollTop((t) => { if (t === topTab) scroll.current?.scrollTo({ y: 0, animated: true }); });
  }, [topTab]);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const off = useRef(0);
  const contentH = useRef(0);
  const view = useRef({ top: 0, h: 0 });
  const inset = useRef(bottomInset);
  inset.current = bottomInset;

  const settleSubs = useRef(new Set<() => void>()).current;
  const posSubs = useRef(new Set<(off: number) => void>()).current;
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settleSoon = () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => settleSubs.forEach((f) => f()), 150);
  };

  const ctx = useMemo<ReorderScrollCtx>(() => ({
    getOffset: () => off.current,
    scrollBy: (delta) => {
      const max = Math.max(0, contentH.current - view.current.h);
      const next = Math.min(max, Math.max(0, off.current + delta));
      if (next !== off.current) {
        off.current = next;
        scroll.current?.scrollTo({ y: next, animated: false });
      }
      return off.current;
    },
    getEdges: () => ({ top: view.current.top, bottom: view.current.top + view.current.h - inset.current }),
    onSettle: (fn) => { settleSubs.add(fn); return () => { settleSubs.delete(fn); }; },
    onPos: (fn) => { posSubs.add(fn); return () => { posSubs.delete(fn); }; },
    getViewH: () => view.current.h,
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), []);

  const remeasure = () => {
    box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      if (h > 0) view.current = { top: y, h };
      posSubs.forEach((f) => f(off.current));
      settleSoon();
    });
  };

  return (
    <Ctx.Provider value={ctx}>
      <View ref={box} style={{ flex: 1 }} onLayout={remeasure} collapsable={false}>
        <SwipeScrollView
          ref={scroll}
          scrollEventThrottle={16}
          onScroll={(e) => { off.current = e.nativeEvent.contentOffset.y; posSubs.forEach((f) => f(off.current)); settleSoon(); onScroll?.(e); }}
          onContentSizeChange={(_, h) => { contentH.current = h; settleSoon(); }}
          {...rest}
        >
          {children}
        </SwipeScrollView>
      </View>
    </Ctx.Provider>
  );
}
