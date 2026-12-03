// Всплывающее сообщение внизу экрана: toast('Сохранено'); по центру: toast('Скопировано', 'center')

import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, TAB_H, themed } from './theme';

type Place = 'bottom' | 'center';
let show: ((msg: string, place: Place) => void) | null = null;
export const toast = (msg: string, place: Place = 'bottom') => show?.(msg, place);

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [msg, setMsg] = useState('');
  const [place, setPlace] = useState<Place>('bottom');
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    show = (m: string, p: Place) => {
      setMsg(m);
      setPlace(p);
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start();
      }, p === 'center' ? 1000 : 2400); // в центре — 1 с, внизу — 2,4 с как на сайте
    };
    return () => { show = null; };
  }, [opacity]);

  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, place === 'center' ? { top: height / 2 - 22 } : { bottom: insets.bottom + TAB_H + 16 }, { opacity, transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      <Text style={styles.text} numberOfLines={2}>{msg}</Text>
    </Animated.View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center', backgroundColor: C.bg4, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 24, maxWidth: '90%', zIndex: 999 },
  text: { color: C.text, fontSize: 14, fontWeight: '500', textAlign: 'center' },
}));
