// Форма входа: почта, пароль, «Войти» / «Создать аккаунт».
// Одна и та же на экране приветствия и в «Настройках».

import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { signIn, signUp } from '../services/cloud';
import { C, themed, useTheme } from './theme';

export function LoginForm() {
  const theme = useTheme();
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [busy, setBusy] = useState<'in' | 'up' | null>(null);
  const [err, setErr] = useState('');

  const go = async (kind: 'in' | 'up') => {
    if (!email.includes('@')) { setErr('Введите почту'); return; }
    if (pass.length < 6) { setErr('Пароль — от 6 символов'); return; }
    setErr('');
    setBusy(kind);
    try {
      await (kind === 'in' ? signIn(email, pass) : signUp(email, pass));
      setPass('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Не получилось');
    } finally {
      setBusy(null);
    }
  };

  return (
    <View>
      <TextInput
        style={[styles.input, { backgroundColor: theme.bg3 }]}
        placeholder="Почта" placeholderTextColor={C.text3}
        value={email} onChangeText={setEmail}
        autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
        textContentType="emailAddress" autoComplete="email"
      />
      <TextInput
        style={[styles.input, { backgroundColor: theme.bg3 }]}
        placeholder="Пароль (от 6 символов)" placeholderTextColor={C.text3}
        value={pass} onChangeText={setPass}
        secureTextEntry autoCapitalize="none" autoCorrect={false}
        textContentType="password" autoComplete="password"
        onSubmitEditing={() => go('in')}
      />
      {err ? <Text style={styles.err}>{err}</Text> : null}
      <View style={styles.row}>
        <Pressable style={[styles.btn, { backgroundColor: C.accent }]} onPress={() => go('in')} disabled={!!busy}>
          {busy === 'in' ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnTxt, { color: '#fff', fontWeight: '600' }]}>Войти</Text>}
        </Pressable>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={() => go('up')} disabled={!!busy}>
          {busy === 'up' ? <ActivityIndicator color={C.text} /> : <Text style={[styles.btnTxt, { color: C.accent }]}>Создать аккаунт</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  input: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10, color: C.text, fontSize: 16 },
  err: { color: C.red, fontSize: 13, marginBottom: 8, marginTop: 2 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 14, paddingHorizontal: 12 },
  btnTxt: { fontSize: 15, textAlign: 'center' },
}));
