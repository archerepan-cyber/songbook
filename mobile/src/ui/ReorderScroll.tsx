// Прокручиваемая область, которая умеет сама ехать вверх/вниз,
// когда строку тащат за «≡» к краю экрана. Замена обычному ScrollView
// на экранах со списками.

import { createContext, useContext, type ReactNode } from 'react';
import type { ScrollViewProps } from 'react-native';
import { ScrollView as GHScrollView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedRef, useScrollOffset, useSharedValue, type AnimatedRef, type SharedValue,
} from 'react-native-reanimated';

export type ReorderScrollCtx = {
  ref: AnimatedRef<Animated.ScrollView>;
  offset: SharedValue<number>;   // насколько прокручено сейчас
  content: SharedValue<number>;  // полная высота содержимого
  bottomInset: number;           // сколько снизу закрыто панелью вкладок
};

// ScrollView из gesture-handler: когда тянут за ≡, он уступает и сам не едет
const AScroll = Animated.createAnimatedComponent(GHScrollView);

const Ctx = createContext<ReorderScrollCtx | null>(null);
export const useReorderScroll = () => useContext(Ctx);

export function ReorderScrollView({ bottomInset = 0, children, ...rest }: ScrollViewProps & {
  bottomInset?: number; children: ReactNode;
}) {
  const ref = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(ref);
  const content = useSharedValue(0);
  return (
    <Ctx.Provider value={{ ref, offset, content, bottomInset }}>
      <AScroll
        ref={ref as any}
        scrollEventThrottle={16}
        onContentSizeChange={(_, h) => { content.value = h; }}
        {...rest}
      >
        {children}
      </AScroll>
    </Ctx.Provider>
  );
}
