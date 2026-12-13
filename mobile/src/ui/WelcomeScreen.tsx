// Экран приветствия при первом запуске: войти, создать аккаунт или продолжить без него.
// Появляется, пока человек не вошёл и не нажал «Продолжить без аккаунта»
// (и снова — после выхода из аккаунта).

import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { skipWelcome, useCloud } from '../services/cloud';
import { LoginForm } from './LoginForm';
import { C, themed, useTheme } from './theme';

export function WelcomeHost() {
  const cloud = useCloud();
  if (!cloud.ready || cloud.email || cloud.welcomeSkipped) return null;
  return <WelcomeScreen />;
}

function WelcomeScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: theme.bg }]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 24 }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.inner}>
            <Image source={require('../../assets/logo.jpg')} style={styles.logo} />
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

const styles = themed(() => StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24 },
  inner: { width: '100%', maxWidth: 420, alignSelf: 'center' },
  logo: { width: 104, height: 104, borderRadius: 52, alignSelf: 'center', marginBottom: 14 },
  title: { color: C.text, fontSize: 30, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  sub: { color: C.text2, fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 24 },
  skip: { alignSelf: 'center', paddingVertical: 10, paddingHorizontal: 12, marginTop: 4 },
  skipTxt: { color: C.text3, fontSize: 15, textDecorationLine: 'underline' },
  note: { color: C.text3, fontSize: 12, textAlign: 'center', marginTop: 6, lineHeight: 17 },
}));
