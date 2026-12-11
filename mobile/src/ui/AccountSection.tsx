// «Настройки → Аккаунт»: вход, статус синхронизации, выход

import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { hasUnsynced, signIn, signOut, signUp, syncNow, useCloud } from '../services/cloud';
import { SectionLabel } from './common';
import { C, themed, useTheme } from './theme';

const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function AccountSection() {
  const theme = useTheme();
  const cloud = useCloud();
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

  const askSignOut = () => {
    const warn = hasUnsynced() ? '\n\nЕсть правки, которые ещё не ушли в облако — без интернета они пропадут.' : '';
    Alert.alert('Выйти из аккаунта?', `Песни останутся в облаке, а с этого устройства уберутся. Войдёте снова — всё вернётся.${warn}`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Выйти', style: 'destructive', onPress: () => { signOut(); } },
    ]);
  };

  if (cloud.email) {
    const line =
      cloud.state === 'syncing' ? 'Синхронизирую…'
      : cloud.state === 'offline' ? 'Нет интернета — отправлю, когда появится'
      : cloud.state === 'error' ? `Ошибка: ${cloud.error || 'не удалось'}`
      : cloud.lastSync ? `Всё сохранено в облаке · ${time(cloud.lastSync)}`
      : 'Подключено';
    return (
      <View>
        <SectionLabel style={styles.label}>Аккаунт</SectionLabel>
        <View style={[styles.card, { backgroundColor: theme.bg3 }]}>
          <Text style={styles.email} numberOfLines={1}>{cloud.email}</Text>
          <View style={styles.statusRow}>
            {cloud.state === 'syncing' ? <ActivityIndicator size="small" color={C.text2} style={{ marginRight: 6, transform: [{ scale: 0.75 }] }} /> : null}
            <Text style={[styles.small, cloud.state === 'error' && { color: C.red }]}>{line}</Text>
          </View>
        </View>
        {cloud.state === 'error' || cloud.state === 'offline' ? (
          <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={() => { syncNow(); }}>
            <Text style={[styles.btnTxt, { color: C.accent }]}>↻ Повторить</Text>
          </Pressable>
        ) : null}
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={askSignOut}>
          <Text style={[styles.btnTxt, { color: C.red }]}>Выйти из аккаунта</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <View>
      <SectionLabel style={styles.label}>Аккаунт</SectionLabel>
      <Text style={[styles.small, { marginBottom: 10, marginTop: 0 }]}>
        Войдите — песни, плейлисты и настройки будут храниться в облаке: не потеряются и откроются на компьютере и планшете.
      </Text>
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
      {err ? <Text style={[styles.small, { color: C.red, marginBottom: 8 }]}>{err}</Text> : null}
      <View style={styles.row}>
        <Pressable style={[styles.btn, styles.half, { backgroundColor: C.accent }]} onPress={() => go('in')} disabled={!!busy}>
          {busy === 'in' ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnTxt, styles.center, { color: '#fff', fontWeight: '600' }]}>Войти</Text>}
        </Pressable>
        <Pressable style={[styles.btn, styles.half, { backgroundColor: theme.bg3 }]} onPress={() => go('up')} disabled={!!busy}>
          {busy === 'up' ? <ActivityIndicator color={C.text} /> : <Text style={[styles.btnTxt, styles.center, { color: C.accent }]}>Создать аккаунт</Text>}
        </Pressable>
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  label: { marginBottom: 12 },
  card: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  email: { color: C.text, fontSize: 16, fontWeight: '600' },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  small: { color: C.text3, fontSize: 13, marginTop: 4 },
  input: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10, color: C.text, fontSize: 16 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  half: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  btn: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  btnTxt: { fontSize: 15 },
  center: { textAlign: 'center' },
}));
