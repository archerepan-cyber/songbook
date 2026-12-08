// @ts-nocheck — копия библиотеки react-native-reorderable-list 0.18.3 (MIT), типы под старые версии RN/RNGH
import {useContext} from './useContext';
import {ReorderableCellContext} from '../contexts';

export const useReorderableDrag = () => {
  const {dragHandler} = useContext(ReorderableCellContext);
  return dragHandler;
};
