// Своя обрезка обложки: квадратная рамка, фото двигается пальцем и увеличивается щипком.
// Вместо рамки iOS (allowsEditing): с ней галерея открывается старым медленным окном.

import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { C, themed } from './theme';

export type CropRect = { originX: number; originY: number; width: number; height: number };
/** initial — рамка, с которой открыть (доли исходника), чтобы поправить прежнюю обрезку. */
export type CropSrc = { uri: string; width: number; height: number; initial?: { x: number; y: number; w: number; h: number } };

const MAX_ZOOM = 5;

export function CropModal({ src, onDone, onCancel }: {
  src: CropSrc | null; onDone: (r: CropRect) => void; onCancel: () => void;
}) {
  const { width: winW, height: winH } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const S = Math.min(winW - 32, winH - insets.top - insets.bottom - 200); // сторона рамки
  const w = src?.width || 1, h = src?.height || 1;
  const base = S / Math.min(w, h);       // при zoom 1 фото ровно закрывает рамку по короткой стороне

  const zoom = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const z0 = useSharedValue(1);
  const x0 = useSharedValue(0);
  const y0 = useSharedValue(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!src) return;
    setDone(false);
    const ini = src.initial;
    if (ini && ini.w > 0) {
      // Прежняя рамка: сторона side px исходника → увеличение k = S / side
      const side = ini.w * w;
      const k = S / side;
      const z = Math.min(MAX_ZOOM, Math.max(1, k / base));
      const kk = base * z;
      zoom.value = z;
      tx.value = w * kk / 2 - S / 2 - ini.x * w * kk;
      ty.value = h * kk / 2 - S / 2 - ini.y * h * kk;
    } else { zoom.value = 1; tx.value = 0; ty.value = 0; }
  }, [src, zoom, tx, ty]); // eslint-disable-line react-hooks/exhaustive-deps

  // Фото не должно открывать пустоту внутри рамки
  const clamp = (v: number, z: number, side: number) => {
    'worklet';
    const lim = Math.max(0, (side * base * z - S) / 2);
    return Math.min(lim, Math.max(-lim, v));
  };

  const pan = Gesture.Pan()
    .averageTouches(true)
    .onStart(() => { x0.value = tx.value; y0.value = ty.value; })
    .onUpdate((e) => {
      tx.value = clamp(x0.value + e.translationX, zoom.value, w);
      ty.value = clamp(y0.value + e.translationY, zoom.value, h);
    });
  const pinch = Gesture.Pinch()
    .onStart(() => { z0.value = zoom.value; })
    .onUpdate((e) => {
      const z = Math.min(MAX_ZOOM, Math.max(1, z0.value * e.scale));
      zoom.value = z;
      tx.value = clamp(tx.value, z, w);
      ty.value = clamp(ty.value, z, h);
    })
    .onEnd(() => {
      tx.value = withTiming(clamp(tx.value, zoom.value, w), { duration: 120 });
      ty.value = withTiming(clamp(ty.value, zoom.value, h), { duration: 120 });
    });
  const both = Gesture.Simultaneous(pan, pinch);

  const imgStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: zoom.value }],
  }));

  /** Рамка в пикселях исходного фото. */
  const finish = () => {
    if (done) return;
    setDone(true);
    const k = base * zoom.value;
    const side = Math.min(w, h, S / k);
    let ox = (w * k / 2 - S / 2 - tx.value) / k;
    let oy = (h * k / 2 - S / 2 - ty.value) / k;
    ox = Math.max(0, Math.min(w - side, ox));
    oy = Math.max(0, Math.min(h - side, oy));
    onDone({ originX: Math.round(ox), originY: Math.round(oy), width: Math.floor(side), height: Math.floor(side) });
  };

  return (
    <Modal visible={!!src} animationType="fade" onRequestClose={onCancel} presentationStyle="overFullScreen" transparent>
      <GestureHandlerRootView style={styles.root}>
        <Text style={[styles.title, { marginTop: insets.top + 16 }]}>Двигайте и увеличивайте фото</Text>
        <GestureDetector gesture={both}>
          <View style={styles.stage} collapsable={false}>
            <View style={{ width: S, height: S, overflow: 'visible', alignItems: 'center', justifyContent: 'center' }}>
              {src ? (
                <Animated.View style={[{ width: w * base, height: h * base }, imgStyle]}>
                  <Image source={{ uri: src.uri }} style={{ width: w * base, height: h * base }} />
                </Animated.View>
              ) : null}
              {/* Рамка; снаружи — затемнение */}
              <View pointerEvents="none" style={[styles.frame, { width: S, height: S }]} />
            </View>
          </View>
        </GestureDetector>
        <View style={[styles.bar, { paddingBottom: insets.bottom + 14 }]}>
          <Pressable style={[styles.btn, { backgroundColor: 'rgba(255,255,255,0.12)' }]} onPress={onCancel}>
            <Text style={styles.btnTxt}>Отмена</Text>
          </Pressable>
          <Pressable style={[styles.btn, { backgroundColor: C.accent }]} onPress={finish}>
            <Text style={[styles.btnTxt, { color: C.onAccent }]}>Готово</Text>
          </Pressable>
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  title: { color: 'rgba(255,255,255,0.7)', fontSize: 14, textAlign: 'center' },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  frame: { position: 'absolute', borderWidth: 2, borderColor: '#fff', borderRadius: 14, boxShadow: '0 0 0 2000px rgba(0,0,0,0.55)' },
  bar: { flexDirection: 'row', gap: 12, paddingHorizontal: 20, paddingTop: 14 },
  btn: { flex: 1, height: 50, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  btnTxt: { color: '#fff', fontSize: 16, fontWeight: '600' },
}));
