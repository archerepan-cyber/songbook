// Экран приветствия при первом запуске: войти, создать аккаунт или продолжить без него.
// Появляется, пока человек не вошёл и не нажал «Продолжить без аккаунта»
// (и снова — после выхода из аккаунта).

import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { skipWelcome, useCloud } from '../services/cloud';
import { LoginForm } from './LoginForm';
import { C, themed } from './theme';

export function WelcomeHost() {
  const cloud = useCloud();
  if (!cloud.ready || cloud.email || cloud.welcomeSkipped) return null;
  return <WelcomeScreen />;
}

function WelcomeScreen() {
  const insets = useSafeAreaInsets();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: '#0a0a1c' }]}>
      <CoverBackground />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.inner}>
            <AnimatedLogo />
            <Text style={styles.title}>MZC Repertoire</Text>
            <Text style={styles.sub}>
              Войдите, чтобы песни хранились в облаке: не потеряются, откроются на компьютере и планшете. А еще ими можно делиться с группой
            </Text>
            <LoginForm />
            <Pressable onPress={skipWelcome} style={styles.skip} hitSlop={10}>
              <Text style={styles.skipTxt}>Продолжить без аккаунта</Text>
            </Pressable>
            <Text style={styles.note}>Без аккаунта песни хранятся только на этом устройстве. Войти можно позже в «Настройках».</Text>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

// ── Фон «обложка альбома»: та же девушка во весь экран, сильно размытая и затемнённая, медленно наплывает ──
function CoverBackground() {
  const { width: W, height: H } = useWindowDimensions();
  const D = Math.max(W, H) * 1.35;
  const z = useLoop(26000);
  const d = useLoop(34000);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.Image
        source={require('../../assets/logo.jpg')}
        blurRadius={Platform.OS === 'web' ? 40 : 28}
        style={{
          position: 'absolute', width: D, height: D, left: W / 2 - D / 2, top: H / 2 - D / 2,
          transform: [
            { scale: z.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.18, 1] }) },
            { translateX: d.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, W * 0.05, 0, -W * 0.05, 0] }) },
            { translateY: d.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [0, -H * 0.03, 0, H * 0.03, 0] }) },
          ],
        }}
      />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,6,20,0.55)' }]} />
    </View>
  );
}

// ── Ожившее лого: девушка чуть покачивается в такт, от кружка расходятся волны света ──
const LOGO = 104;
const ORANGE = '#e8642c';
const BLUE = '#3b3fc4';
const native = Platform.OS !== 'web';

function useLoop(duration: number, delay = 0) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.delay(delay),
      Animated.timing(v, { toValue: 1, duration, easing: Easing.linear, useNativeDriver: native }),
      Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: native }),
    ]));
    a.start();
    return () => a.stop();
  }, [v, duration, delay]);
  return v;
}

function AnimatedLogo() {
  const sway = useLoop(4200);          // покачивание головой
  const glow = useLoop(3000);          // мягкое свечение за кружком
  const ring1 = useLoop(2600);         // волны «звука»
  const ring2 = useLoop(2600, 1300);
  const wave = (v: Animated.Value) => ({
    opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.55, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 1.75] }) }],
  });
  return (
    <View style={styles.logoBox}>
      <Animated.View style={[styles.glow, {
        opacity: glow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 0.5, 0.25] }),
        transform: [{ scale: glow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1.25, 1.45, 1.25] }) }],
      }]} />
      <Animated.View style={[styles.ring, { borderColor: ORANGE }, wave(ring1)]} />
      <Animated.View style={[styles.ring, { borderColor: BLUE }, wave(ring2)]} />
      <Animated.View style={{
        transform: [
          { rotate: sway.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: ['0deg', '3deg', '0deg', '-3deg', '0deg'] }) },
          { scale: sway.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [1, 1.03, 1, 1.03, 1] }) },
        ],
      }}>
        <Image source={require('../../assets/logo.jpg')} style={styles.logo} />
      </Animated.View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24 },
  inner: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  logoBox: { width: LOGO, height: LOGO, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', marginTop: 20, marginBottom: 30 },
  logo: { width: LOGO, height: LOGO, borderRadius: LOGO / 2 },
  glow: { position: 'absolute', width: LOGO, height: LOGO, borderRadius: LOGO / 2, backgroundColor: BLUE },
  ring: { position: 'absolute', width: LOGO, height: LOGO, borderRadius: LOGO / 2, borderWidth: 2 },
  title: { color: C.text, fontSize: 30, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  sub: { color: C.text2, fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 24 },
  skip: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
  skipTxt: { color: C.text3, fontSize: 15, textDecorationLine: 'underline' },
  note: { color: C.text3, fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 17 },
}));
