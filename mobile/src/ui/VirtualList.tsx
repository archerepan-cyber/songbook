// Список «Меньше»: на экране и рядом с ним нарисованы только видимые строки,
// остальные появляются по мере прокрутки. Поэтому 300 песен грузят iPhone
// почти так же, как 30. Перетаскивание за «≡» — готовая библиотека
// react-native-reorderable-list (она же сама прокручивает список у края).

import { useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { FlatList, Pressable, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture } from 'react-native-gesture-handler';
import { useAnimatedScrollHandler, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import ReorderableList, { useReorderableDrag, type ReorderableListProps } from '../vendor/reorderable-list';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { C } from './theme';
import { ReorderScrollProvider, useScrollCtx } from './ReorderScroll';
import { usePagerLock } from '../nav/swipe';
import type { Tab } from '../nav/nav';

const lift = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

/** «≡» справа у строки. Нажал — строка поднялась и едет за пальцем. */
export function DragHandle() {
  const drag = useReorderableDrag();
  const lockPager = usePagerLock(); // пока тащат строку, экраны не листаются (снимается сам при отпускании)
  return (
    <Pressable
      hitSlop={10}
      style={{ paddingLeft: 8, paddingVertical: 8 }}
      onPressIn={() => { lockPager(true); lift(); drag(); }}
    >
      <Ionicons name="reorder-three" size={24} color={C.text3} />
    </Pressable>
  );
}

type Props<T> = {
  data: T[];
  keyOf: (item: T) => string;
  /** handle — «≡», если эту строку можно тащить */
  renderItem: (item: T, handle: ReactNode | undefined, index: number) => ReactElement;
  /** Нет — перетаскивания нет совсем */
  onReorder?: (from: number, to: number) => void;
  /** Какие строки можно тащить (по умолчанию все) */
  canDrag?: (item: T) => boolean;
  bottomInset: number;
  topTab?: Tab;
  contentContainerStyle?: StyleProp<ViewStyle>;
  ListEmptyComponent?: ReactElement;
};

export function VirtualList<T>({
  data, keyOf, renderItem, onReorder, canDrag, bottomInset, topTab, contentContainerStyle, ListEmptyComponent,
}: Props<T>) {
  const list = useRef<FlatList<T>>(null);
  const { ctx, box, remeasure, onOffset, onContentH } = useScrollCtx(
    bottomInset,
    (y) => list.current?.scrollToOffset({ offset: y, animated: false }),
    topTab,
    () => list.current?.scrollToOffset({ offset: 0, animated: true }),
  );

  // Смещение прокрутки нужно бегущим строкам и GIF (они живут в обычном JavaScript)
  // Сообщаем не на каждый кадр, а при сдвиге от 16 px — меньше работы при быстрой прокрутке
  const lastSent = useSharedValue(-1000);
  const scrollHandler = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      if (Math.abs(y - lastSent.value) < 16) return;
      lastSent.value = y;
      scheduleOnRN(onOffset, y);
    },
    onMomentumEnd: (e) => { lastSent.value = e.contentOffset.y; scheduleOnRN(onOffset, e.contentOffset.y); },
    onEndDrag: (e) => { lastSent.value = e.contentOffset.y; scheduleOnRN(onOffset, e.contentOffset.y); },
  });

  // Палец, опущенный на строку, — это прокрутка, а не перетаскивание.
  // Перетаскивание включается, только если строку уже подняли за «≡».
  // Иначе жест библиотеки мешал бы листать вкладки вбок.
  const dragging = useSharedValue(false);
  const down = useSharedValue({ x: 0, y: 0, t: 0 });
  const pan = useMemo(() => Gesture.Pan()
    .manualActivation(true)
    .onTouchesDown((e) => {
      const p = e.allTouches[0];
      if (p) down.value = { x: p.absoluteX, y: p.absoluteY, t: Date.now() };
    })
    .onTouchesMove((e, m) => {
      if (dragging.value) { m.activate(); return; }
      const p = e.allTouches[0];
      if (!p) return;
      const moved = Math.abs(p.absoluteX - down.value.x) > 12 || Math.abs(p.absoluteY - down.value.y) > 12;
      // Строку поднимают чуть позже касания — первые 150 мс ждём
      if (moved && Date.now() - down.value.t > 150) m.fail();
    }),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  []);

  const draggable = !!onReorder;
  // Пока песню держат, список не убирает далёкие строки (иначе пропадала бы и та, что под пальцем).
  // Отпустили — снова рисуются только строки около экрана.
  const [holding, setHolding] = useState(false);

  return (
    <ReorderScrollProvider value={ctx}>
      <View ref={box} style={{ flex: 1 }} onLayout={remeasure} collapsable={false}>
        <ReorderableList
          ref={list}
          data={data}
          keyExtractor={keyOf}
          renderItem={({ item, index }) => renderItem(
            item,
            draggable && (!canDrag || canDrag(item)) ? <DragHandle /> : undefined,
            index,
          )}
          onReorder={({ from, to }) => { if (from !== to) onReorder?.(from, to); }}
          dragEnabled={draggable}
          // Тип: библиотека ждёт жест под именем из gesture-handler 2, по сути тот же Gesture.Pan()
          panGesture={pan as unknown as NonNullable<ReorderableListProps<T>['panGesture']>}
          onDragStart={() => { 'worklet'; dragging.value = true; scheduleOnRN(setHolding, true); }}
          onDragEnd={() => { 'worklet'; dragging.value = false; scheduleOnRN(setHolding, false); }}
          onScroll={scrollHandler}
          onContentSizeChange={(_w, h) => onContentH(h)}
          autoscrollThreshold={0.15}
          autoscrollThresholdOffset={{ end: bottomInset }}
          contentContainerStyle={contentContainerStyle}
          ListEmptyComponent={ListEmptyComponent}
          keyboardShouldPersistTaps="handled"
          // Сколько рисовать про запас: экран сверху и два снизу
          initialNumToRender={12}
          maxToRenderPerBatch={10}
          windowSize={holding ? 999 : 5}
          // Строки над экраном поменялись (перенесли песню сверху вниз) — видимые остаются на месте
          maintainVisibleContentPosition={{ minIndexForVisible: 0 }}
        />
      </View>
    </ReorderScrollProvider>
  );
}
