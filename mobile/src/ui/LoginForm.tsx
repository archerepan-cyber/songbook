// Форма входа — одна и та же на экране приветствия и в «Настройках». Три режима:
//  • пароль: почта + пароль → «Войти» / «Создать аккаунт»;
//  • код: почта → письмо с кодом → ввести код (без пароля; новому человеку аккаунт создастся сам);
//  • забыл пароль: почта → письмо с кодом → код + новый пароль.

import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { resetPassword, sendLoginCode, sendResetCode, signIn, signUp, verifyLoginCode } from '../services/cloud';
import { C, themed, useTheme } from './theme';

type Mode = 'password' | 'code' | 'reset';

export function LoginForm() {
  const theme = useTheme();
  const [mode, setMode] = useState<Mode>('password');
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const [note, setNote] = useState('');
  const [show, setShow] = useState(false);

  const switchMode = (m: Mode) => { setMode(m); setErr(''); setNote(''); setCode(''); setCodeSent(false); setPass(''); };

  const run = async (key: string, fn: () => Promise<void>) => {
    setErr(''); setNote('');
    setBusy(key);
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : 'Не получилось'); } finally { setBusy(null); }
  };
  const needEmail = () => { if (!email.includes('@')) { setErr('Введите почту'); return false; } return true; };
  const needPass = () => { if (pass.length < 6) { setErr('Пароль — от 6 символов'); return false; } return true; };
  const needCode = () => { if (code.trim().length < 6) { setErr('Введите код из письма'); return false; } return true; };

  const sendCode = () => {
    if (!needEmail()) return;
    run('send', async () => {
      await (mode === 'reset' ? sendResetCode(email) : sendLoginCode(email));
      setCodeSent(true);
      setNote(`Отправили код на ${email.trim()}. Если письма нет — загляните в «Спам».`);
    });
  };

  // ── поля ──
  const emailInput = (
    <TextInput
      style={[styles.input, { backgroundColor: theme.bg3 }]}
      placeholder="Почта" placeholderTextColor={C.text3}
      value={email} onChangeText={(t) => { setEmail(t); if (codeSent) setCodeSent(false); }}
      autoCapitalize="none" autoCorrect={false} keyboardType="email-address"
      textContentType="emailAddress" autoComplete="email"
    />
  );
  const passInput = (placeholder: string, onSubmit: () => void, isNew = false) => (
    <View style={[styles.passWrap, { backgroundColor: theme.bg3 }]}>
      <TextInput
        style={styles.passInput}
        placeholder={placeholder} placeholderTextColor={C.text3}
        value={pass} onChangeText={setPass}
        secureTextEntry={!show} autoCapitalize="none" autoCorrect={false}
        textContentType={isNew ? 'newPassword' : 'password'} autoComplete={isNew ? 'new-password' : 'password'}
        onSubmitEditing={onSubmit}
      />
      {/* Глазок: показать / скрыть пароль */}
      <Pressable onPress={() => setShow((v) => !v)} hitSlop={10} style={styles.eye} accessibilityLabel={show ? 'Скрыть пароль' : 'Показать пароль'}>
        <Ionicons name={show ? 'eye-off-outline' : 'eye-outline'} size={22} color={C.text3} />
      </Pressable>
    </View>
  );
  const codeInput = (
    <TextInput
      style={[styles.input, styles.code, { backgroundColor: theme.bg3 }]}
      placeholder="Код из письма" placeholderTextColor={C.text3}
      value={code} onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 10))}
      keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code"
      maxLength={10}
    />
  );
  const mainBtn = (key: string, label: string, onPress: () => void) => (
    <Pressable style={[styles.btn, styles.full, { backgroundColor: C.accent }]} onPress={onPress} disabled={!!busy}>
      {busy === key ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnTxt, { color: '#fff', fontWeight: '600' }]}>{label}</Text>}
    </Pressable>
  );
  const link = (label: string, onPress: () => void) => (
    <Pressable onPress={onPress} hitSlop={8} style={styles.link} disabled={!!busy}>
      <Text style={styles.linkTxt}>{label}</Text>
    </Pressable>
  );
  const messages = (
    <>
      {err ? <Text style={styles.err}>{err}</Text> : null}
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </>
  );

  // ── Вход по коду ──
  if (mode === 'code') {
    return (
      <View>
        <Text style={styles.hint}>Без пароля: пришлём на почту код из цифр. Если аккаунта ещё нет — он создастся.</Text>
        {emailInput}
        {codeSent ? codeInput : null}
        {messages}
        {codeSent
          ? mainBtn('verify', 'Войти', () => { if (needCode()) run('verify', () => verifyLoginCode(email, code)); })
          : mainBtn('send', 'Прислать код', sendCode)}
        <View style={styles.links}>
          {codeSent ? link('Прислать ещё раз', sendCode) : null}
          {link('Войти с паролем', () => switchMode('password'))}
        </View>
      </View>
    );
  }

  // ── Забыл пароль ──
  if (mode === 'reset') {
    return (
      <View>
        <Text style={styles.hint}>Пришлём на почту код — с ним можно задать новый пароль.</Text>
        {emailInput}
        {codeSent ? codeInput : null}
        {codeSent ? passInput('Новый пароль (от 6 символов)', () => {}, true) : null}
        {messages}
        {codeSent
          ? mainBtn('reset', 'Сохранить пароль и войти', () => {
              if (needCode() && needPass()) run('reset', () => resetPassword(email, code, pass));
            })
          : mainBtn('send', 'Прислать код', sendCode)}
        <View style={styles.links}>
          {codeSent ? link('Прислать ещё раз', sendCode) : null}
          {link('Назад ко входу', () => switchMode('password'))}
        </View>
      </View>
    );
  }

  // ── Почта и пароль ──
  const go = (kind: 'in' | 'up') => {
    if (!needEmail() || !needPass()) return;
    run(kind, () => (kind === 'in' ? signIn(email, pass) : signUp(email, pass)));
  };
  return (
    <View>
      {emailInput}
      {passInput('Пароль (от 6 символов)', () => go('in'))}
      {messages}
      <View style={styles.row}>
        <Pressable style={[styles.btn, { backgroundColor: C.accent }]} onPress={() => go('in')} disabled={!!busy}>
          {busy === 'in' ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnTxt, { color: '#fff', fontWeight: '600' }]}>Войти</Text>}
        </Pressable>
        <Pressable style={[styles.btn, { backgroundColor: theme.bg3 }]} onPress={() => go('up')} disabled={!!busy}>
          {busy === 'up' ? <ActivityIndicator color={C.text} /> : <Text style={[styles.btnTxt, { color: C.accent }]}>Создать аккаунт</Text>}
        </Pressable>
      </View>
      <View style={styles.links}>
        {link('Войти по коду из письма', () => switchMode('code'))}
        {link('Забыли пароль?', () => switchMode('reset'))}
      </View>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  input: { borderRadius: 14, paddingHorizontal: 16, paddingVertical: 14, marginBottom: 10, color: C.text, fontSize: 16 },
  code: { fontSize: 22, letterSpacing: 6, textAlign: 'center' },
  passWrap: { flexDirection: 'row', alignItems: 'center', borderRadius: 14, marginBottom: 10 },
  passInput: { flex: 1, paddingLeft: 16, paddingVertical: 14, color: C.text, fontSize: 16 },
  eye: { paddingHorizontal: 14, paddingVertical: 10 },
  hint: { color: C.text2, fontSize: 13, lineHeight: 18, marginBottom: 10 },
  err: { color: C.red, fontSize: 13, marginBottom: 8, marginTop: 2 },
  note: { color: C.text2, fontSize: 13, marginBottom: 8, marginTop: 2, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, marginBottom: 6 },
  btn: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48, borderRadius: 14, paddingHorizontal: 12 },
  full: { flex: 0, marginBottom: 6 },
  btnTxt: { fontSize: 15, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 10, marginTop: 4 },
  link: { paddingVertical: 6 },
  linkTxt: { color: C.accent, fontSize: 14 },
}));
