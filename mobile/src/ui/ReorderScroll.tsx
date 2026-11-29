// Прокручиваемая область, которая умеет сама ехать вверх/вниз,
// когда строку тащат за «≡» к краю экрана. Замена обычному ScrollView
// на экранах со списками. Всё сделано обычными средствами, без анимаций.

import { createContext, useContext, useMemo, useRef, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { useScrollWithSwipe } from '../nav/swipe';

export type ReorderScrollCtx = {
  /** Сколько сейчас прокручено */
  getOffset: () => number;
  /** Прокрутить на delta пикселей (в пределах списка). Возвращает новое смещение. */
  scrollBy: (delta: number) => number;
  /** Верх и низ видимой части списка на экране (низ — над панелью вкладок) */
  getEdges: () => { top: number; bottom: number };
};

const Ctx = createContext<ReorderScrollCtx | null>(null);
export const useReorderScroll = () => useContext(Ctx);

export function ReorderScrollView({ bottomInset = 0, children, onScroll, ...rest }: ScrollViewProps & {
  bottomInset?: number; children: ReactNode;
}) {
  const swipeScroll = useScrollWithSwipe();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const off = useRef(0);
  const contentH = useRef(0);
  const view = useRef({ top: 0, h: 0 });
  const inset = useRef(bottomInset);
  inset.current = bottomInset;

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
  }), []);

  const remeasure = () => {
    box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      if (h > 0) view.current = { top: y, h };
    });
  };

  return (
    <Ctx.Provider value={ctx}>
      <View ref={box} style={{ flex: 1 }} onLayout={remeasure} collapsable={false}>
        <GestureDetector gesture={swipeScroll}>
        <ScrollView
          ref={scroll}
          scrollEventThrottle={16}
          onScroll={(e) => { off.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }}
          onContentSizeChange={(_, h) => { contentH.current = h; }}
          {...rest}
        >
          {children}
        </ScrollView>
        </GestureDetector>
      </View>
    </Ctx.Provider>
  );
}
