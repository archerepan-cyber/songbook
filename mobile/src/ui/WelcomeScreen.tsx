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
    <View style={[StyleSheet.absoluteFill, { backgroundColor: NAVY }]}>
      {BG_STYLE === 'vinyl' ? <VinylBackground /> : BG_STYLE === 'cover' ? <CoverBackground /> : BG_STYLE === 'lava' ? <LavaBackground /> : BG_STYLE === 'eq' ? <EqualizerBackground /> : <StageBackground />}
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

// Какой фон у экрана входа: 'vinyl' — пластинка, 'cover' — размытое лого, 'lava' — лава-лампа,
// 'eq' — эквалайзер, 'stage' — плакат с прожектором
const BG_STYLE = 'vinyl' as 'vinyl' | 'cover' | 'lava' | 'eq' | 'stage';

// ── Фон «винил»: большая пластинка с нашим лого на наклейке медленно крутится, выглядывая из-за края ──
function VinylBackground() {
  const { width: W, height: H } = useWindowDimensions();
  const D = Math.min(Math.max(W * 0.95, H * 0.75), H * 1.05);  // на широком экране не больше высоты
  const spin = useLoop(9000);              // один оборот за 9 секунд — спокойно, не мельтешит
  const cx = W - D * 0.22;                 // центр пластинки — у правого нижнего угла
  const cy = H - D * 0.2;
  const G = D * 1.5;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* мягкий свет вокруг пластинки, как от лампы над проигрывателем */}
      <Image source={require('../../assets/spot.png')} style={{ position: 'absolute', width: G, height: G, left: cx - G / 2, top: cy - G / 2, tintColor: '#3b3fc4', opacity: 0.5 }} />
      <Animated.Image
        source={require('../../assets/vinyl.png')}
        style={{
          position: 'absolute', width: D, height: D, left: cx - D / 2, top: cy - D / 2,
          transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }],
        }}
      />
      {/* блик стоит на месте, а пластинка крутится под ним — так и выглядит настоящий винил */}
      <Image source={require('../../assets/vinyl-sheen.png')} style={{ position: 'absolute', width: D, height: D, left: cx - D / 2, top: cy - D / 2 }} />
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,6,20,0.45)' }]} />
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

// ── Фон «лава-лампа»: большие мягкие пятна синего и оранжевого медленно плавают и перетекают ──
const BLOBS: { color?: string; size: number; dur: [number, number]; x: number[]; y: number[]; op: number }[] = [
  { size: 1.0, dur: [19000, 26000], x: [-0.35, 0.25, 0.05, -0.2], y: [-0.25, 0.05, 0.3, -0.05], op: 0.75 },               // оранжевое
  { color: '#3b3fc4', size: 1.15, dur: [23000, 17000], x: [0.4, -0.1, 0.2, 0.55], y: [0.45, 0.2, -0.15, 0.3], op: 0.85 }, // синее
  { color: '#7a2fb0', size: 0.8, dur: [27000, 21000], x: [0.1, 0.5, -0.25, 0.0], y: [0.7, 0.4, 0.55, 0.85], op: 0.5 },    // фиолетовое
  { color: '#ff8a3d', size: 0.55, dur: [15000, 29000], x: [0.6, 0.15, 0.45, 0.7], y: [-0.1, 0.25, 0.5, 0.15], op: 0.45 },  // светло-оранжевое
];

function Blob({ b, W, H }: { b: (typeof BLOBS)[number]; W: number; H: number }) {
  const D = Math.max(W, H) * b.size;
  const tx = useLoop(b.dur[0]);
  const ty = useLoop(b.dur[1]);
  const pts = (arr: number[], len: number) => [...arr, arr[0]].map((k) => k * len);
  const inR = [0, 0.25, 0.5, 0.75, 1];
  return (
    <Animated.Image
      source={require('../../assets/spot.png')}
      style={{
        position: 'absolute', left: 0, top: 0, width: D, height: D, opacity: b.op,
        ...(b.color ? { tintColor: b.color } : {}),
        transform: [
          { translateX: tx.interpolate({ inputRange: inR, outputRange: pts(b.x, W).map((x) => x - D / 2 + W / 2) }) },
          { translateY: ty.interpolate({ inputRange: inR, outputRange: pts(b.y, H).map((y) => y - D / 2 + H * 0.15) }) },
          { scale: tx.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.2, 1] }) },
        ],
      }}
    />
  );
}

function LavaBackground() {
  const { width: W, height: H } = useWindowDimensions();
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {BLOBS.map((b, i) => <Blob key={i} b={b} W={W} H={H} />)}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(6,6,22,0.35)' }]} />
    </View>
  );
}

// ── Фон-эквалайзер: внизу прыгают полоски, будто играет музыка; сверху мягкое синее свечение ──
function EqBar({ i, n, maxH }: { i: number; n: number; maxH: number }) {
  const v = useRef(new Animated.Value(0.2)).current;
  useEffect(() => {
    // У каждой полоски свой «ритм»: случайные высоты и скорость
    const steps = Array.from({ length: 6 }, () => {
      const centre = 1 - Math.abs(i / (n - 1) - 0.5) * 1.1;          // в середине выше
      return Animated.timing(v, {
        toValue: 0.12 + Math.random() * 0.88 * centre,
        duration: 260 + Math.random() * 420,
        easing: Easing.inOut(Easing.quad),
        useNativeDriver: native,
      });
    });
    const a = Animated.loop(Animated.sequence(steps));
    a.start();
    return () => a.stop();
  }, [v, i, n]);
  const t = i / Math.max(1, n - 1);
  // цвет плавно от оранжевого (слева) к синему (справа)
  const mixc = (a: number, b: number) => Math.round(a + (b - a) * t);
  const color = `rgb(${mixc(232, 59)},${mixc(100, 63)},${mixc(44, 196)})`;
  return (
    <Animated.View
      style={{
        flex: 1, height: maxH, marginHorizontal: 2, borderTopLeftRadius: 4, borderTopRightRadius: 4,
        backgroundColor: color, opacity: 0.55, transformOrigin: 'bottom',
        transform: [{ scaleY: v }],
      }}
    />
  );
}

function EqualizerBackground() {
  const { width: W, height: H } = useWindowDimensions();
  const n = Math.max(16, Math.min(48, Math.round(W / 22)));
  const maxH = H * 0.32;
  const D = Math.max(W, H) * 1.1;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Image source={require('../../assets/spot.png')} style={{ position: 'absolute', width: D, height: D, left: W / 2 - D / 2, top: -D * 0.55, tintColor: '#3b3fc4', opacity: 0.45 }} />
      <Image source={require('../../assets/spot.png')} style={{ position: 'absolute', width: D, height: D * 0.6, left: W / 2 - D / 2, top: H - D * 0.32, opacity: 0.3 }} />
      <View style={[styles.eqRow, { height: maxH }]}>
        {Array.from({ length: n }, (_, i) => <EqBar key={i} i={i} n={n} maxH={maxH} />)}
      </View>
      {/* затемнение поверх полосок — кнопки и текст читаются */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(5,5,20,0.3)' }]} />
    </View>
  );
}

// ── Фон в стиле плаката: тёмно-синий, крупное зерно, по нему гуляет оранжевый «прожектор» ──
const NAVY = BG_STYLE === 'stage' ? '#0e1036' : '#0a0a1c';

function StageBackground() {
  const { width: W, height: H } = useWindowDimensions();
  const D = Math.max(W, H) * 1.1;              // размер пятна света
  const x = useLoop(17000);
  const y = useLoop(23000);
  const p = useLoop(6000);                     // свет чуть «дышит»
  const path = (v: Animated.Value, from: number, to: number) =>
    v.interpolate({ inputRange: [0, 0.25, 0.5, 0.75, 1], outputRange: [from, to, (from + to) / 2, from * 0.6 + to * 0.4, from] });
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.Image
        source={require('../../assets/spot.png')}
        style={{
          position: 'absolute', width: D, height: D, left: 0, top: 0,
          opacity: p.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.45, 0.7, 0.45] }),
          transform: [
            { translateX: path(x, -D * 0.55, W - D * 0.45) },
            { translateY: path(y, H * 0.35 - D / 2, -D * 0.25) },
          ],
        }}
      />
      {/* второй, синий и слабее — чтобы фон не был плоским */}
      <Animated.Image
        source={require('../../assets/spot.png')}
        style={{
          position: 'absolute', width: D, height: D, left: 0, top: 0, tintColor: '#3b3fc4',
          opacity: 0.35,
          transform: [
            { translateX: path(y, W - D * 0.4, -D * 0.6) },
            { translateY: path(x, H - D * 0.45, H * 0.4 - D / 2) },
          ],
        }}
      />
      <Image source={require('../../assets/grain.png')} resizeMode="cover" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: 0.9 }]} />
      {/* лёгкое затемнение — текст и кнопки читаются при любом положении света */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(8,8,30,0.25)' }]} />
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
  eqRow: { position: 'absolute', left: 6, right: 6, bottom: 0, flexDirection: 'row', alignItems: 'flex-end' },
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
