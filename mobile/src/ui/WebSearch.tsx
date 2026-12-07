// Встроенный поиск в интернете: обычный Google внутри приложения + кнопка
// «Забрать в песню». Открыть откуда угодно: openWeb({ query, onTake }).
// Очередь (после «Загрузить список песен»): openWebQueue(ids) — по очереди
// ищет каждую песню и заполняет её аккордами и текстом.

import { type ComponentType, type Ref, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import WebViewBase, { type WebViewMessageEvent, type WebViewNavigation } from 'react-native-webview';
import type { IOSWebViewProps } from 'react-native-webview/lib/WebViewTypes';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import { getSong, updateSong } from '../store/store';
import { autoFormatLyrics } from '../utils/lyrics';
import { PAGE_GRAB_JS, guessFromHeading, isSearchPage, parsePage, type PageGrab, type Taken } from '../utils/chordImport';
import { officialName } from '../services/api';
import { C, useTheme, themed } from './theme';
import { toast } from './Toast';

export type { Taken };

// У react-native-webview 14 типы под новый React сходятся в never — описываем, что используем.
type WebViewHandle = { injectJavaScript(js: string): void; goBack(): void; goForward(): void };
const WebView = WebViewBase as unknown as ComponentType<IOSWebViewProps & { ref?: Ref<WebViewHandle> }>;

type Req = {
  query: string;
  onTake?: (t: Taken) => void;
  onClose?: () => void;
  queue?: string[];   // id песен для «Заполнить по очереди»
};

let req: Req | null = null;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const setReq = (r: Req | null) => { req = r; listeners.forEach((l) => l()); };
const useReq = () => useSyncExternalStore(subscribe, () => req);

export const openWeb = (r: Omit<Req, 'queue'>) => setReq(r);
export const openWebQueue = (ids: string[], onClose?: () => void) => { if (ids.length) setReq({ query: '', queue: ids, onClose }); };

/** «Песня аккорды» — чтобы поисковик сразу показывал сайты с аккордами. */
export function songQuery(title: string, artist = ''): string {
  const q = [artist === 'Неизвестен' ? '' : artist, title].map((s) => s.trim()).filter(Boolean).join(' ');
  return q;
}
const withChords = (q: string) => (/аккорд|chord/i.test(q) ? q : `${q} аккорды`.trim());
const searchUrl = (q: string) => `https://www.google.com/search?q=${encodeURIComponent(withChords(q))}`;
const toUrl = (input: string) => {
  const s = input.trim();
  if (/^https?:\/\//i.test(s)) return s;
  if (!/\s/.test(s) && /^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(s)) return 'https://' + s;
  return searchUrl(s);
};

/** Кнопка в «Добавить песню» и «Редактировать песню» (одна на обе версии). */
export function WebFindButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.findBtn, pressed && { opacity: 0.6 }]}>
      <Ionicons name="globe-outline" size={17} color={C.accent} />
      <Text style={styles.findTxt}>Найти аккорды и текст в интернете</Text>
    </Pressable>
  );
}

export function WebSearchHost() {
  const r = useReq();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const web = useRef<WebViewHandle>(null);
  const [uri, setUri] = useState('about:blank');
  const [input, setInput] = useState('');
  const [nav, setNav] = useState({ url: '', back: false, fwd: false, loading: false });
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [qi, setQi] = useState(0);
  // WebView создаём не сразу, а когда слой уже на экране
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!r) { setReady(false); return; }
    const id = setTimeout(() => setReady(true), 250);
    return () => clearTimeout(id);
  }, [r]);           // номер песни в очереди
  const filled = useRef(0);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const say = (m: string, ms = 2600) => {
    clearTimeout(msgTimer.current);
    setMsg(m);
    msgTimer.current = setTimeout(() => setMsg(''), ms);
  };

  const queueSong = r?.queue ? getSong(r.queue[qi]) : undefined;

  // Открыли — сразу поиск по запросу (или по первой песне очереди)
  useEffect(() => {
    if (!r) return;
    Keyboard.dismiss();
    filled.current = 0;
    setQi(0);
    setMsg('');
    setBusy(false);
    const q = r.queue ? qQuery(r.queue[0]) : r.query;
    setInput(q);
    setUri(q.trim() ? searchUrl(q) : 'https://www.google.com/');
  }, [r]);

  const close = () => {
    const cur = r;
    setReq(null);
    if (cur?.queue) {
      const n = filled.current;
      setTimeout(() => toast(n ? `Заполнено песен: ${n} из ${cur.queue!.length}` : 'Песни остались без текста', 'center'), 400);
    }
    cur?.onClose?.();
  };

  const go = (text = input) => { if (text.trim()) setUri(toUrl(text) + (toUrl(text) === uri ? '#' : '')); };

  /** Следующая песня очереди; за последней — закрыть. */
  const next = () => {
    if (!r?.queue) return;
    const i = qi + 1;
    if (i >= r.queue.length) { close(); return; }
    setQi(i);
    const q = qQuery(r.queue[i]);
    setInput(q);
    setUri(searchUrl(q));
  };

  const take = () => {
    if (busy) return;
    if (isSearchPage(nav.url) || nav.url === 'about:blank' || !nav.url) {
      say('Сначала откройте страницу с песней из результатов поиска');
      return;
    }
    setBusy(true);
    web.current?.injectJavaScript(PAGE_GRAB_JS);
    setTimeout(() => setBusy(false), 9000); // страница не ответила — кнопка снова работает
  };

  const onMessage = async (e: WebViewMessageEvent) => {
    let g: PageGrab;
    try { g = JSON.parse(e.nativeEvent.data); } catch { setBusy(false); return; }
    const p = parsePage(g);
    if (!p) {
      setBusy(false);
      say('Не нашёл текст песни на этой странице.\nВыделите текст пальцем и нажмите «Забрать» ещё раз', 4200);
      return;
    }
    // Официальные название и исполнитель — из каталога Apple; не нашлось — как на сайте
    const guess = guessFromHeading(g);
    const off = await officialName(guess.hint);
    setBusy(false);
    if (req !== r) return;   // пока искали — браузер закрыли
    const t: Taken = {
      key: p.key,
      lyrics: p.lyrics,
      title: off?.title || guess.title,
      artist: off?.artist || guess.artist,
      sure: !!off || guess.fromSite,
    };
    if (!p.key) say('Аккордов на странице не нашёл — забрал только текст', 2600);
    if (r?.queue) {
      const id = r.queue[qi];
      const s = getSong(id);
      if (s) {
        const keepArtist = s.artist && s.artist !== 'Неизвестен';
        updateSong(id, {
          key: t.key || s.key,
          lyrics: autoFormatLyrics(t.lyrics),
          ...(t.sure && t.title ? { title: t.title } : {}),
          ...(t.artist && (t.sure || !keepArtist) ? { artist: t.artist } : {}),
        });
        filled.current++;
      }
      say('✓ Заполнено', 1200);
      setTimeout(next, 700);
      return;
    }
    const onTake = r?.onTake;
    setReq(null);
    onTake?.(t);
  };

  if (!r) return null;
  const qn = r.queue?.length || 0;

  return (
    // Не Modal: WebView внутри Modal на новой архитектуре молча роняет приложение.
    // Слой поверх всего приложения (над вкладками), выезжает снизу.
    <View style={styles.layer}>
      <View style={[styles.root, { backgroundColor: theme.bg2, paddingTop: insets.top }]}>
        <View style={styles.top}>
          <Pressable hitSlop={10} onPress={close} style={styles.icon}><Ionicons name="close" size={26} color={C.text} /></Pressable>
          <View style={[styles.field, { backgroundColor: theme.bg3 }]}>
            <Ionicons name="search" size={16} color={C.text3} />
            <TextInput
              style={styles.input}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => go()}
              placeholder="Строчка из песни, название…"
              placeholderTextColor={C.text3}
              returnKeyType="search"
              autoCorrect={false}
              selectTextOnFocus
            />
          </View>
        </View>

        {r.queue && queueSong ? (
          <View style={styles.queue}>
            <Text style={styles.queueTxt} numberOfLines={1}>
              <Text style={{ color: C.text3 }}>{qi + 1} из {qn}  </Text>{queueSong.title}
            </Text>
            <Pressable hitSlop={8} onPress={next}><Text style={styles.skip}>Пропустить</Text></Pressable>
          </View>
        ) : null}

        <View style={{ flex: 1 }}>
          {ready && uri !== 'about:blank' ? (
            <WebView
              ref={web}
              source={{ uri }}
              onMessage={onMessage}
              onNavigationStateChange={(s: WebViewNavigation) => setNav({ url: s.url, back: s.canGoBack, fwd: s.canGoForward, loading: s.loading })}
            />
          ) : null}
          {nav.loading ? <View style={styles.spin}><ActivityIndicator color={C.text3} /></View> : null}
          {msg ? <View style={styles.msgWrap} pointerEvents="none"><Text style={styles.msg}>{msg}</Text></View> : null}
        </View>

        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          <Pressable hitSlop={8} disabled={!nav.back} onPress={() => web.current?.goBack()} style={styles.icon}>
            <Ionicons name="chevron-back" size={26} color={nav.back ? C.text : C.text3} />
          </Pressable>
          <Pressable hitSlop={8} disabled={!nav.fwd} onPress={() => web.current?.goForward()} style={styles.icon}>
            <Ionicons name="chevron-forward" size={26} color={nav.fwd ? C.text : C.text3} />
          </Pressable>
          <Pressable onPress={take} style={({ pressed }) => [styles.takeBtn, (pressed || busy) && { opacity: 0.7 }]}>
            {busy ? <ActivityIndicator color={C.onAccent} /> : <Text style={styles.takeTxt}>{r.queue ? 'Забрать и дальше' : 'Забрать в песню'}</Text>}
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function qQuery(id: string | undefined): string {
  const s = id ? getSong(id) : undefined;
  return s ? songQuery(s.title, s.artist) : '';
}

const styles = themed(() => StyleSheet.create({
  layer: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 50, elevation: 50 },
  root: { flex: 1 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 8 },
  icon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 12, height: 40 },
  input: { flex: 1, color: C.text, fontSize: 16, paddingVertical: 0 },
  queue: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingBottom: 8 },
  queueTxt: { flex: 1, color: C.text, fontSize: 15, fontWeight: '600' },
  skip: { color: C.accent, fontSize: 15, fontWeight: '600' },
  spin: { position: 'absolute', top: 10, alignSelf: 'center' },
  msgWrap: { position: 'absolute', left: 24, right: 24, bottom: 18, alignItems: 'center' },
  msg: { backgroundColor: 'rgba(20,20,20,0.92)', color: '#fff', fontSize: 15, textAlign: 'center', paddingHorizontal: 16, paddingVertical: 11, borderRadius: 14, overflow: 'hidden' },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  takeBtn: { flex: 1, marginLeft: 8, height: 46, borderRadius: 14, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  takeTxt: { color: C.onAccent, fontSize: 16, fontWeight: '700' },
  findBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 10, marginBottom: 6 },
  findTxt: { color: C.accent, fontSize: 15, fontWeight: '600' },
}));
