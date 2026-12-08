// Встроенный поиск в интернете: обычный Google внутри приложения + кнопка
// «Забрать в песню». Открыть откуда угодно: openWeb({ query, onTake }).
// Очередь (после «Загрузить список песен»): openWebQueue(ids) — по очереди
// ищет каждую песню и заполняет её аккордами и текстом.

import { type ComponentType, type Ref, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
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

type Nav = { url: string; back: boolean; fwd: boolean; loading: boolean };
const NO_NAV: Nav = { url: '', back: false, fwd: false, loading: false };
/** Окно браузера. В очереди их два: в одном песня, которую смотришь, во втором тихо
 *  грузится следующая — после «Забрать и дальше» она появляется сразу. */
type Slot = { key: number; qi: number; uri: string };

/** Сайты с аккордами — из результатов Google сразу открывается первый такой (и в очереди, и в обычном поиске). */
const CHORD_SITES = 'amdm\\.ru|mychords\\.net|ultimate-guitar\\.com|akkordbard|5lad\\.ru|pesnipodgitaru|guitarprofy|akkords\\.pro|gitaraclub|e-chords\\.com|chords-songs|holychords|akkordam\\.ru|muzland';
const grabJs = (tag: string) => PAGE_GRAB_JS.replace('var out = {', `var out = { tag: '${tag}',`);

/** Выполняется на каждой странице окна (injectedJavaScript): на выдаче Google — один раз на запрос
 *  сразу открыть первый сайт с аккордами; на странице песни — проверить, есть ли что забрать. */
const pageJs = (probeTag: string) => String.raw`(function(){ try {
  var isG = /(^|\.)google\.[a-z.]+$/i.test(location.hostname) && location.pathname === '/search';
  if (isG) {
    var q = ''; try { q = new URLSearchParams(location.search).get('q') || ''; } catch (e) {}
    var key = 'sbauto:' + q;
    var done = false; try { done = !!sessionStorage.getItem(key); } catch (e) {}
    if (done) return;
    var SITES = /${CHORD_SITES}/i;
    var bad = /(google\.|gstatic|youtube\.|youtu\.be|webcache|translate\.goog|yandex\.|vk\.com)/i;
    var tries = 0;
    var pickIt = function(){
      var links = [].slice.call(document.querySelectorAll('a[href]')).map(function(a){
        var h = a.href;
        try { var u = new URL(h); if (/google\./.test(u.hostname) && u.pathname === '/url') h = u.searchParams.get('q') || u.searchParams.get('url') || ''; } catch (e) {}
        return { h: h, head: !!(a.querySelector('h3') || a.querySelector('[role="heading"]')) };
      }).filter(function(x){ return /^https?:/.test(x.h) && !bad.test(x.h); });
      var pick = '';
      for (var i = 0; i < links.length && !pick; i++) if (SITES.test(links[i].h)) pick = links[i].h;
      if (!pick) for (var j = 0; j < links.length && !pick; j++) if (links[j].head) pick = links[j].h;
      if (pick) { try { sessionStorage.setItem(key, '1'); } catch (e) {} location.href = pick; return; }
      if (++tries < 6) setTimeout(pickIt, 400);
    };
    pickIt();
    return;
  }
  if (/(^|\.)(google|yandex|ya|bing|duckduckgo)\.[a-z.]+$/i.test(location.hostname)) return;
  var probe = function(){ try { ${grabJs(probeTag)} } catch (e) {} };
  setTimeout(probe, 400);
  setTimeout(probe, 2000);
} catch (e) {} })(); true;`;

export function WebSearchHost() {
  const r = useReq();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const web0 = useRef<WebViewHandle>(null);
  const web1 = useRef<WebViewHandle>(null);
  const webs = [web0, web1];
  const [input, setInput] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  // WebView создаём не сразу, а когда слой уже на экране
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!r) { setReady(false); return; }
    const id = setTimeout(() => setReady(true), 250);
    return () => clearTimeout(id);
  }, [r]);
  const filled = useRef(0);
  const msgTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // ── очередь ──
  const [order, setOrder] = useState<string[]>([]);   // песни этого круга
  const [qi, setQi] = useState(0);                     // номер песни в круге
  const skipped = useRef<string[]>([]);                // пропущенные — в конце можно пройти ещё раз
  const [done, setDone] = useState(false);             // круг закончен, есть пропущенные

  // ── два окна ──
  const keySeq = useRef(0);
  const [slots, setSlots] = useState<Slot[]>([{ key: 0, qi: -1, uri: 'about:blank' }, { key: 0, qi: -1, uri: 'about:blank' }]);
  const [act, setAct] = useState(0);
  const navs = useRef<Nav[]>([NO_NAV, NO_NAV]);
  const [nav, setNav] = useState<Nav>(NO_NAV);
  const [okKeys, setOkKeys] = useState<Record<number, boolean>>({}); // на странице есть песня

  // ── Свайп от левого края вправо — обратно в приложение ──
  const { width: winW } = useWindowDimensions();
  const tx = useSharedValue(0);
  useEffect(() => { if (r) tx.value = 0; }, [r, tx]);
  const layerStyle = useAnimatedStyle(() => ({ transform: [{ translateX: tx.value }] }));

  const say = (m: string, ms = 2600) => {
    clearTimeout(msgTimer.current);
    setMsg(m);
    msgTimer.current = setTimeout(() => setMsg(''), ms);
  };

  const slotFor = (list: string[], i: number): Slot =>
    i < list.length ? { key: ++keySeq.current, qi: i, uri: searchUrl(qQuery(list[i])) } : { key: ++keySeq.current, qi: -1, uri: 'about:blank' };

  /** Начать круг очереди с песни 0 (во втором окне сразу грузится песня 1). */
  const startRound = (list: string[]) => {
    setOrder(list);
    setQi(0);
    setDone(false);
    setSlots([slotFor(list, 0), slotFor(list, 1)]);
    setAct(0);
    navs.current = [NO_NAV, NO_NAV];
    setNav(NO_NAV);
    setInput(qQuery(list[0]));
  };

  // Открыли — сразу поиск по запросу (или по первой песне очереди)
  useEffect(() => {
    if (!r) return;
    Keyboard.dismiss();
    filled.current = 0;
    skipped.current = [];
    setOkKeys({});
    setMsg('');
    setBusy(false);
    if (r.queue) { startRound(r.queue); return; }
    setOrder([]);
    setDone(false);
    const q = r.query;
    setInput(q);
    setSlots([{ key: ++keySeq.current, qi: -1, uri: q.trim() ? searchUrl(q) : 'https://www.google.com/' }, { key: 0, qi: -1, uri: 'about:blank' }]);
    setAct(0);
    navs.current = [NO_NAV, NO_NAV];
    setNav(NO_NAV);
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  /** ‹ — назад по сайтам; с выдачи Google (или если дальше некуда) — обратно в приложение. */
  const back = () => {
    if (nav.back && !isSearchPage(nav.url)) webs[act].current?.goBack();
    else close();
  };

  const go = (text = input) => {
    if (!text.trim()) return;
    const u = toUrl(text);
    setSlots((ss) => ss.map((s, i) => (i === act ? { ...s, uri: u + (u === s.uri ? '#' : '') } : s)));
  };

  /** Следующая песня очереди (skip — пропущена, вернёмся к ней в конце). */
  const next = (skip: boolean) => {
    if (!r?.queue) return;
    if (skip && order[qi]) skipped.current.push(order[qi]);
    const i = qi + 1;
    if (i >= order.length) {
      if (skipped.current.length) { setDone(true); return; }
      close();
      return;
    }
    const other = 1 - act;
    setQi(i);
    setInput(qQuery(order[i]));
    if (slots[other].qi === i) {
      // следующая уже загружена во втором окне — показываем его, а это окно готовит песню после неё
      setAct(other);
      setNav(navs.current[other]);
      const old = act;
      setSlots((ss) => ss.map((s, k) => (k === old ? slotFor(order, i + 1) : s)));
      navs.current[old] = NO_NAV;
    } else {
      setSlots((ss) => ss.map((s, k) => (k === act ? slotFor(order, i) : s)));
      navs.current[act] = NO_NAV;
      setNav(NO_NAV);
    }
  };

  const againSkipped = () => {
    const list = skipped.current;
    skipped.current = [];
    startRound(list);
  };

  const take = () => {
    if (busy) return;
    if (isSearchPage(nav.url) || nav.url === 'about:blank' || !nav.url) {
      say('Сначала откройте страницу с песней из результатов поиска');
      return;
    }
    setBusy(true);
    webs[act].current?.injectJavaScript(grabJs('take'));
    setTimeout(() => setBusy(false), 9000); // страница не ответила — кнопка снова работает
  };

  const onMessage = async (e: WebViewMessageEvent) => {
    let g: PageGrab & { tag?: string };
    try { g = JSON.parse(e.nativeEvent.data); } catch { setBusy(false); return; }
    if (g.tag && g.tag.startsWith('probe:')) {
      const key = Number(g.tag.slice(6));
      const ok = !!parsePage(g);
      setOkKeys((m) => (m[key] === ok ? m : { ...m, [key]: ok }));
      return;
    }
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
      const id = order[qi];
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
      say('✓ Заполнено', 1000);
      setTimeout(() => next(false), 500);
      return;
    }
    const onTake = r?.onTake;
    setReq(null);
    onTake?.(t);
  };

  const makePan = () => Gesture.Pan()
    .activeOffsetX(12)
    .failOffsetY([-20, 20])
    .onUpdate((e) => { tx.value = Math.max(0, e.translationX); })
    .onEnd((e) => {
      if (tx.value > winW * 0.3 || e.velocityX > 800) {
        tx.value = withTiming(winW, { duration: 180 }, (fin) => { if (fin) scheduleOnRN(close); });
      } else {
        tx.value = withSpring(0, { damping: 20, stiffness: 260 });
      }
    });

  if (!r) return null;
  const qn = order.length;
  const queueSong = r.queue && !done ? getSong(order[qi]) : undefined;
  const pageOk = !!okKeys[slots[act].key] && !isSearchPage(nav.url);
  const round2 = !!r.queue && order !== r.queue;

  return (
    // Не Modal: WebView внутри Modal на новой архитектуре молча роняет приложение.
    // Слой поверх всего приложения (над вкладками), выезжает снизу.
    <Animated.View style={[styles.layer, layerStyle]}>
      <View style={[styles.root, { backgroundColor: theme.bg2, paddingTop: insets.top }]}>
        <GestureDetector gesture={makePan()}>
        <View style={styles.top}>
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
        </GestureDetector>

        {queueSong ? (
          <View style={styles.queue}>
            <Text style={styles.queueTxt} numberOfLines={1}>
              <Text style={{ color: C.text3 }}>{round2 ? 'Пропущенные: ' : 'Песня '}{qi + 1} из {qn}  </Text>{queueSong.title}
            </Text>
            <Pressable hitSlop={8} onPress={() => next(true)}><Text style={styles.skip}>Пропустить</Text></Pressable>
          </View>
        ) : null}

        <View style={{ flex: 1 }}>
          {ready ? slots.map((s, k) => (s.uri !== 'about:blank' ? (
            <View key={s.key} style={[StyleSheet.absoluteFill, k === act ? styles.slotOn : styles.slotOff]} pointerEvents={k === act ? 'auto' : 'none'}>
              <WebView
                ref={webs[k]}
                source={{ uri: s.uri }}
                onMessage={onMessage}
                injectedJavaScript={pageJs(`probe:${s.key}`)}
                onNavigationStateChange={(st: WebViewNavigation) => {
                  const n = { url: st.url, back: st.canGoBack, fwd: st.canGoForward, loading: st.loading };
                  if (navs.current[k].url !== st.url) setOkKeys((m) => (m[s.key] ? { ...m, [s.key]: false } : m));
                  navs.current[k] = n;
                  if (k === act) setNav(n);
                }}
              />
            </View>
          ) : null)) : null}
          {/* полоска у левого края: потянул вправо — браузер уезжает, обратно в приложение */}
          <GestureDetector gesture={makePan()}>
            <View style={styles.edge} />
          </GestureDetector>
          {nav.loading ? <View style={styles.spin}><ActivityIndicator color={C.text3} /></View> : null}
          {msg ? <View style={styles.msgWrap} pointerEvents="none"><Text style={styles.msg}>{msg}</Text></View> : null}
          {done ? (
            <View style={[styles.doneWrap, { backgroundColor: theme.bg2 }]}>
              <Text style={styles.doneTitle}>Готово</Text>
              <Text style={styles.doneTxt}>Заполнено песен: {filled.current}{'\n'}Пропущено: {skipped.current.length}</Text>
              <Pressable style={styles.doneBtn} onPress={againSkipped}>
                <Text style={styles.doneBtnTxt}>Пройти пропущенные ({skipped.current.length})</Text>
              </Pressable>
              <Pressable style={[styles.doneBtn2, { backgroundColor: theme.bg3 }]} onPress={close}>
                <Text style={styles.doneBtn2Txt}>Закрыть</Text>
              </Pressable>
            </View>
          ) : null}
        </View>

        <GestureDetector gesture={makePan()}>
        <View style={[styles.bottom, { paddingBottom: Math.max(insets.bottom, 10) }]}>
          {/* ‹ — назад по сайтам, а с первой страницы — обратно в приложение */}
          <Pressable hitSlop={8} onPress={back} style={styles.icon}>
            <Ionicons name="chevron-back" size={28} color="#fff" />
          </Pressable>
          <Pressable hitSlop={8} disabled={!nav.fwd} onPress={() => webs[act].current?.goForward()} style={styles.icon}>
            <Ionicons name="chevron-forward" size={26} color={nav.fwd ? C.text : C.text3} />
          </Pressable>
          {!done ? (
            <Pressable
              onPress={take}
              style={({ pressed }) => [styles.takeBtn, !pageOk && { backgroundColor: theme.bg3 }, (pressed || busy) && { opacity: 0.7 }]}
            >
              {busy
                ? <ActivityIndicator color={pageOk ? C.onAccent : C.text} />
                : <Text style={[styles.takeTxt, !pageOk && { color: C.text2 }]}>{r.queue ? 'Забрать и дальше' : 'Забрать в песню'}</Text>}
            </Pressable>
          ) : <View style={{ flex: 1 }} />}
        </View>
        </GestureDetector>
      </View>
    </Animated.View>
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
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 28, zIndex: 3 },
  slotOn: { opacity: 1, zIndex: 1 },
  slotOff: { opacity: 0, zIndex: 0 },
  doneWrap: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 5, padding: 24, justifyContent: 'center', gap: 12 },
  doneTitle: { color: C.text, fontSize: 22, fontWeight: '700', textAlign: 'center' },
  doneTxt: { color: C.text2, fontSize: 16, textAlign: 'center', lineHeight: 24, marginBottom: 8 },
  doneBtn: { padding: 15, borderRadius: 14, backgroundColor: C.accent, alignItems: 'center' },
  doneBtnTxt: { color: C.onAccent, fontSize: 16, fontWeight: '700' },
  doneBtn2: { padding: 15, borderRadius: 14, alignItems: 'center' },
  doneBtn2Txt: { color: C.text2, fontSize: 16, fontWeight: '600' },
  spin: { position: 'absolute', top: 10, alignSelf: 'center' },
  msgWrap: { position: 'absolute', left: 24, right: 24, bottom: 18, alignItems: 'center' },
  msg: { backgroundColor: 'rgba(20,20,20,0.92)', color: '#fff', fontSize: 15, textAlign: 'center', paddingHorizontal: 16, paddingVertical: 11, borderRadius: 14, overflow: 'hidden' },
  bottom: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  takeBtn: { flex: 1, marginLeft: 8, height: 46, borderRadius: 14, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  takeTxt: { color: C.onAccent, fontSize: 16, fontWeight: '700' },
  findBtn: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 20, paddingVertical: 10, marginBottom: 6 },
  findTxt: { color: C.accent, fontSize: 15, fontWeight: '600' },
}));
