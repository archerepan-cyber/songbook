// Прокручиваемая область, которая умеет сама ехать вверх/вниз,
// когда строку тащат за «≡» к краю экрана. Замена обычному ScrollView
// на экранах со списками. Всё сделано обычными средствами, без анимаций.

import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { ScrollView, View, type ScrollViewProps } from 'react-native';
import { SwipeScrollView } from '../nav/swipe';

export type ReorderScrollCtx = {
  /** Сколько сейчас прокручено */
  getOffset: () => number;
  /** Прокрутить на delta пикселей (в пределах списка). Возвращает новое смещение. */
  scrollBy: (delta: number) => number;
  /** Верх и низ видимой части списка на экране (низ — над панелью вкладок) */
  getEdges: () => { top: number; bottom: number };
  /** Пока тащат строку, список сам пальцем не прокручивается (как на сайте). */
  setScrollEnabled: (on: boolean) => void;
  /** Перемерить, где список на экране (в начале перетаскивания). */
  measure: () => void;
};

const Ctx = createContext<ReorderScrollCtx | null>(null);
export const useReorderScroll = () => useContext(Ctx);

export function ReorderScrollView({ bottomInset = 0, children, onScroll, ...rest }: ScrollViewProps & {
  bottomInset?: number; children: ReactNode;
}) {
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const off = useRef(0);
  const contentH = useRef(0);
  const view = useRef({ top: 0, h: 0 });
  const [scrollOn, setScrollOn] = useState(true);
  // Пока тащат строку, список двигаем только мы: запоздалые события
  // прокрутки со старым положением не должны сбивать счёт (строка дёргалась).
  const driving = useRef(false);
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
    setScrollEnabled: (on) => { driving.current = !on; setScrollOn(on); },
    measure: () => remeasureRef.current(),
  }), []);

  const remeasureRef = useRef(() => {});
  const remeasure = () => {
    box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      if (h > 0) view.current = { top: y, h };
    });
  };

  remeasureRef.current = remeasure;

  return (
    <Ctx.Provider value={ctx}>
      <View ref={box} style={{ flex: 1 }} onLayout={remeasure} collapsable={false}>
        <SwipeScrollView
          ref={scroll}
          scrollEnabled={scrollOn}
          scrollEventThrottle={16}
          onScroll={(e) => { if (!driving.current) off.current = e.nativeEvent.contentOffset.y; onScroll?.(e); }}
          onContentSizeChange={(_, h) => { contentH.current = h; }}
          {...rest}
        >
          {children}
        </SwipeScrollView>
      </View>
    </Ctx.Provider>
  );
}
