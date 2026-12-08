// @ts-nocheck — копия библиотеки react-native-reorderable-list 0.18.3 (MIT), типы под старые версии RN/RNGH
import {useEffect} from 'react';

import {SharedValue, useSharedValue} from 'react-native-reanimated';

export const usePropAsSharedValue = <T>(value: T): SharedValue<T> => {
  const sv = useSharedValue(value);

  useEffect(() => {
    sv.value = value;
  }, [sv, value]);

  return sv;
};
