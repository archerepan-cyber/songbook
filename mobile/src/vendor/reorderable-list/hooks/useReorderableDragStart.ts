// @ts-nocheck — копия библиотеки react-native-reorderable-list 0.18.3 (MIT), типы под старые версии RN/RNGH
import {useAnimatedReaction} from 'react-native-reanimated';

import {useContext} from './useContext';
import {ReorderableCellContext} from '../contexts';

export const useReorderableDragStart = (onStart: (index: number) => void) => {
  const {draggedIndex, index} = useContext(ReorderableCellContext);

  useAnimatedReaction(
    () => draggedIndex.value === index,
    newValue => {
      if (newValue && onStart) {
        onStart(index);
      }
    },
    [onStart],
  );
};
