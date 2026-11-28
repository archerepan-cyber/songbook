// Прокручиваемая область, которая умеет сама ехать вверх/вниз,
// когда строку тащат за «≡» к краю экрана. Замена обычному ScrollView
// на экранах со списками.

import { createContext, useContext, useRef, type ReactNode } from 'react';
import { View, type ScrollViewProps } from 'react-native';
import Animated, {
  useAnimatedProps, useAnimatedRef, useScrollOffset, useSharedValue,
  type AnimatedRef, type SharedValue,
} from 'react-native-reanimated';

export type ReorderScrollCtx = {
  ref: AnimatedRef<Animated.ScrollView>;
  offset: SharedValue<number>;   // насколько прокручено сейчас
  content: SharedValue<number>;  // полная высота содержимого
  viewTop: SharedValue<number>;  // где на экране верх области
  viewH: SharedValue<number>;    // высота видимой области
  locked: SharedValue<boolean>;  // пока тянут за ≡ — пальцем не прокручиваем
  bottomInset: number;           // сколько снизу закрыто панелью вкладок
};

const Ctx = createContext<ReorderScrollCtx | null>(null);
export const useReorderScroll = () => useContext(Ctx);

export function ReorderScrollView({ bottomInset = 0, children, ...rest }: ScrollViewProps & {
  bottomInset?: number; children: ReactNode;
}) {
  const ref = useAnimatedRef<Animated.ScrollView>();
  const offset = useScrollOffset(ref);
  const content = useSharedValue(0);
  const viewTop = useSharedValue(0);
  const viewH = useSharedValue(0);
  const locked = useSharedValue(false);
  const box = useRef<React.ComponentRef<typeof View>>(null);

  const scrollProps = useAnimatedProps(() => ({ scrollEnabled: !locked.value }));

  // Узнаём, где на экране находится область (обычным способом, не во время касания)
  const remeasure = () => {
    box.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      if (h > 0) { viewTop.value = y; viewH.value = h; }
    });
  };

  return (
    <Ctx.Provider value={{ ref, offset, content, viewTop, viewH, locked, bottomInset }}>
      <View ref={box} style={{ flex: 1 }} onLayout={remeasure} collapsable={false}>
        <Animated.ScrollView
          ref={ref}
          scrollEventThrottle={16}
          animatedProps={scrollProps}
          onContentSizeChange={(_, h) => { content.value = h; }}
          {...rest}
        >
          {children}
        </Animated.ScrollView>
      </View>
    </Ctx.Provider>
  );
}
