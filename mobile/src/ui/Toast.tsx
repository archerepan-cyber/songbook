// Всплывающее сообщение внизу экрана: toast('Сохранено')

import { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { C, TAB_H } from './theme';

let show: ((msg: string) => void) | null = null;
export const toast = (msg: string) => show?.(msg);

export function ToastHost() {
  const insets = useSafeAreaInsets();
  const [msg, setMsg] = useState('');
  const opacity = useRef(new Animated.Value(0)).current;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    show = (m: string) => {
      setMsg(m);
      Animated.timing(opacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        Animated.timing(opacity, { toValue: 0, duration: 200, useNativeDriver: true }).start();
      }, 2400);
    };
    return () => { show = null; };
  }, [opacity]);

  return (
    <Animated.View pointerEvents="none" style={[styles.wrap, { bottom: insets.bottom + TAB_H + 16, opacity, transform: [{ translateY: opacity.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
      <Text style={styles.text} numberOfLines={2}>{msg}</Text>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', alignSelf: 'center', backgroundColor: C.bg4, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 24, maxWidth: '90%', zIndex: 999 },
  text: { color: C.text, fontSize: 14, fontWeight: '500', textAlign: 'center' },
});
