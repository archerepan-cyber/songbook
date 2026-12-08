// @ts-nocheck — копия библиотеки react-native-reorderable-list 0.18.3 (MIT), типы под старые версии RN/RNGH
import React from 'react';

import type {SharedValue} from 'react-native-reanimated';

interface ReorderableCellContextData {
  index: number;
  dragHandler: () => void;
  draggedIndex: SharedValue<number>;
  isActive: boolean;
}

export const ReorderableCellContext = React.createContext<
  ReorderableCellContextData | undefined
>(undefined);
