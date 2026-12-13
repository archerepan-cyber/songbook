// «Настройки → Аккаунт»: вход, статус синхронизации, выход, удаление аккаунта

import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { deleteAccount, hasUnsynced, signOut, syncNow, useCloud } from '../services/cloud';
import { SectionLabel } from './common';
import { LoginForm } from './LoginForm';
import { C, themed, useTheme } from './theme';

const time = (t: number) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function AccountSection() {
  const theme = useTheme();
  const cloud = useCloud();

  const askSignOut = () => {
    const warn = hasUnsynced() ? '\n\nЕсть правки, которые ещё не ушли в облако — без интернета они пропадут.' : '';
    Alert.alert('Выйти из аккаунта?', `Песни останутся в облаке, а с этого устройства уберутся. Войдёте снова — всё вернётся.${warn}`, [
      { text: 'Отмена', style: 'cancel' },
      { text: 'Выйти', style: 'destructive', onPress: () => { signOut(); } },
    ]);
  };

  const askDelete = () => {
    Alert.alert('Удалить аккаунт навсегда?', 'Удалятся аккаунт, все песни и плейлисты в облаке и группы, которые вы создали. Вернуть их будет нельзя.', [
      { text: 'Отмена', style: 'cancel' },
      {
        text: 'Удалить', style: 'destructive',
        onPress: () => { deleteAccount().catch((e) => Alert.alert('Не получилось', e instanceof Error ? e.message : String(e))); },
      },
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
        <Pressable style={styles.del} onPress={askDelete}>
          <Text style={styles.delTxt}>Удалить аккаунт</Text>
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
      <LoginForm />
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  label: { marginBottom: 12 },
  card: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  email: { color: C.text, fontSize: 16, fontWeight: '600' },
  statusRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  small: { color: C.text3, fontSize: 13, marginTop: 4 },
  btn: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10 },
  btnTxt: { fontSize: 15 },
  del: { alignSelf: 'center', paddingVertical: 8, paddingHorizontal: 16, marginBottom: 18 },
  delTxt: { color: C.text3, fontSize: 13 },
}));
