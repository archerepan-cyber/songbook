// Встроенный поиск в интернете: обычный Google внутри приложения + кнопка
// «Забрать в песню». Открыть откуда угодно: openWeb({ query, onTake }).
// Очередь (после «Загрузить список песен»): openWebQueue(ids) — по очереди
// ищет каждую песню и заполняет её аккордами и текстом.

import { type ComponentType, type Ref, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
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
type Slot = { key: number; qi: number; uri: string; home: string }; // home — выдача Google этого окна

/** Сайты с аккордами — из результатов Google сразу открывается первый такой (и в очереди, и в обычном поиске). */
const CHORD_SITES = 'amdm\\.ru|rusakk\\.ru|ackordofmine|mychords\\.net|ultimate-guitar\\.com|akkordbard|5lad\\.ru|pesnipodgitaru|guitarprofy|akkords\\.pro|gitaraclub|e-chords\\.com|chords-songs|holychords|akkordam\\.ru|muzland';
const grabJs = (tag: string) => PAGE_GRAB_JS.replace('var out = {', `var out = { tag: '${tag}',`);

/** Начало каждой страницы окна (injectedJavaScriptBeforeContentLoaded). На выдаче Google —
 *  один раз на запрос сразу открыть первый сайт с аккордами: ссылки ищутся, пока страница
 *  ещё грузится, — так быстрее. Выдача, на которую вернулись, сообщает «дорисовалась». */
const earlyJs = (slotKey: number) => String.raw`(function(){ try {
  var isG = /(^|\.)google\.[a-z.]+$/i.test(location.hostname) && location.pathname === '/search';
  if (!isG) return;
  var post = function(tag){ var n = 0; (function p(){ if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify({ tag: tag + ':${slotKey}' })); else if (n++ < 50) setTimeout(p, 50); })(); };
  var q = ''; try { q = new URLSearchParams(location.search).get('q') || ''; } catch (e) {}
  var key = 'sbauto:' + q;
  var done = false; try { done = !!sessionStorage.getItem(key); } catch (e) {}
  if (done) {
    // вернулись на выдачу — сказать, когда она нарисована
    var ready = function(){ setTimeout(function(){ post('gready'); post('nopick'); }, 120); };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready); else ready();
    return;
  }
  var SITES = /${CHORD_SITES}/i;
  var bad = /(google\.|gstatic|youtube\.|youtu\.be|webcache|translate\.goog|yandex\.|vk\.com)/i;
  var tries = 0;
  var pickIt = function(){
    var loading = document.readyState === 'loading';
    // Google прячет адрес сайта за своей ссылкой (/goto?url=…, /url?q=…) — сайт узнаём по
    // подписи под заголовком («https://amdm.ru › akkordi…»), а переходим по ссылке Google
    var links = [].slice.call(document.querySelectorAll('a[href]')).map(function(a){
      var h = a.href, site = '';
      try {
        var u = new URL(h);
        if (/google\./.test(u.hostname)) {
          var real = u.searchParams.get('q') || u.searchParams.get('url') || '';
          if (/^https?:/.test(real)) { h = real; site = real; }
        } else site = h;
      } catch (e) {}
      var head = !!(a.querySelector('h3') || a.querySelector('[role="heading"]'));
      if (!site) {
        var c = a.querySelector('cite');
        var m = String((c && (c.innerText || c.textContent)) || a.innerText || a.textContent || '').match(/https?:\/\/[^\s›\/]+/);
        if (m) site = m[0];
      }
      return { h: h, site: site, head: head };
    }).filter(function(x){ return x.site && /^https?:/.test(x.h) && !bad.test(x.site); });
    var pick = '';
    for (var i = 0; i < links.length && !pick; i++) if (links[i].head && SITES.test(links[i].site)) pick = links[i].h;
    if (!loading) {
      // страница целиком — можно и не «главный» результат, и просто первый
      for (var k = 0; k < links.length && !pick; k++) if (SITES.test(links[k].site)) pick = links[k].h;
      if (!pick) for (var j = 0; j < links.length && !pick; j++) if (links[j].head) pick = links[j].h;
    }
    if (pick) { try { sessionStorage.setItem(key, '1'); } catch (e) {} location.href = pick; return; }
    if (++tries < 80) { setTimeout(pickIt, 100); return; }
    post('nopick');
  };
  pickIt();
} catch (e) {} })(); true;`;

/** Конец каждой страницы окна (injectedJavaScript): страница сайта показана (убрать заставку)
 *  и проверка, есть ли на ней что забрать (кнопка загорается). */
const lateJs = (slotKey: number) => String.raw`(function(){ try {
  if (/(^|\.)(google|yandex|ya|bing|duckduckgo)\.[a-z.]+$/i.test(location.hostname)) return;
  window.ReactNativeWebView.postMessage(JSON.stringify({ tag: 'shown:${slotKey}' }));
  var probe = function(){ try { ${grabJs(`probe:${slotKey}`)} } catch (e) {} };
  setTimeout(probe, 400);
  setTimeout(probe, 2000);
} catch (e) {} })(); true;`;

// Временный журнал для отладки: строки «[web] …» видны в окне Expo на Маке
const t0 = Date.now();
const wlog = (...a: unknown[]) => console.log('[web]', ((Date.now() - t0) / 1000).toFixed(2), ...a);
const short = (u: string) => (u || '').replace(/^https?:\/\//, '').slice(0, 45);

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
  const [slots, setSlots] = useState<Slot[]>([{ key: 0, qi: -1, uri: 'about:blank', home: '' }, { key: 0, qi: -1, uri: 'about:blank', home: '' }]);
  // Пока из выдачи Google открывается сайт — вместо Google экран «Открываю страницу с аккордами…»
  const [hunt, setHunt] = useState<Record<number, boolean>>({});
  const [backing, setBacking] = useState(false); // свайп с сайта: идём в выдачу Google
  const setHuntKey = (key: number, on: boolean) => { wlog('hunt', key, on); setHunt((m) => (!!m[key] === on ? m : { ...m, [key]: on })); };
  const startHunt = (key: number) => { setHuntKey(key, true); setTimeout(() => setHuntKey(key, false), 7000); };
  // Свой список страниц окна: где выдача Google, где сайты (чтобы ‹ с сайта вела в Google)
  const stacks = useRef<Record<number, string[]>>({});
  const [act, setAct] = useState(0);
  const navs = useRef<Nav[]>([NO_NAV, NO_NAV]);
  const [nav, setNav] = useState<Nav>(NO_NAV);
  const [okKeys, setOkKeys] = useState<Record<number, boolean>>({}); // на странице есть песня

  // ── Свайп вправо — обратно в приложение, как у плейлиста и песни (BackPager в App.tsx):
  //    лента из двух страниц, слева пустая (сквозь неё видно приложение), справа браузер ──
  const { width: W } = useWindowDimensions();
  const pager = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const swiping = useRef(false);
  const left = useRef(false);
  useEffect(() => { if (r) left.current = false; }, [r]);
  const returning = useRef(false);
  const startOffset = useMemo(() => ({ x: W, y: 0 }), [W]);
  const [returningUi, setReturningUi] = useState(false);
  const finishReturn = () => {
    wlog('finishReturn', returning.current);
    if (!returning.current) return;
    returning.current = false;
    pager.current?.scrollTo({ x: W, animated: false });
    setTimeout(() => setReturningUi(false), 50);
  };
  const pagerEnd = (pos: number) => {
    wlog('pagerEnd', Math.round(pos), 'swiping', swiping.current, 'url', short(navs.current[act].url));
    if (!swiping.current) return;
    swiping.current = false;
    if (pos >= W / 2 || left.current) return;
    if (onSite(navs.current[act].url) && slots[act].home) {
      // На сайте свайп — как ‹: под сайтом заставка «К выдаче Google». Браузер остаётся
      // сдвинутым (видна заставка), пока выдача Google не дорисуется, и только потом
      // встаёт на место — сайт больше не показывается ни на миг.
      returning.current = true;
      setReturningUi(true);
      back();
      setTimeout(finishReturn, 4000); // выдача не ответила — всё равно вернуть браузер
      return;
    }
    left.current = true;
    close();
  };

  const say = (m: string, ms = 2600) => {
    clearTimeout(msgTimer.current);
    setMsg(m);
    msgTimer.current = setTimeout(() => setMsg(''), ms);
  };

  const slotFor = (list: string[], i: number): Slot => {
    const key = ++keySeq.current;
    if (i >= list.length) return { key, qi: -1, uri: 'about:blank', home: '' };
    const u = searchUrl(qQuery(list[i]));
    startHunt(key);
    return { key, qi: i, uri: u, home: u };
  };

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
    const key = ++keySeq.current;
    const u = q.trim() ? searchUrl(q) : 'https://www.google.com/';
    if (q.trim()) startHunt(key);
    setSlots([{ key, qi: -1, uri: u, home: u }, { key: 0, qi: -1, uri: 'about:blank', home: '' }]);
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

  const onSite = (url: string) => !!url && !url.startsWith('about:') && !isSearchPage(url);
  /** ‹ — с сайта назад (до выдачи Google), с выдачи Google — обратно в приложение. */
  const back = () => {
    wlog('back', short(nav.url), 'stack', (stacks.current[slots[act].key] || []).map(short));
    const sl = slots[act];
    if (!onSite(nav.url) || !sl.home) { close(); return; }
    const st = stacks.current[sl.key] || [];
    const prev = st.length >= 2 ? st[st.length - 2] : '';
    if (prev && !isSearchPage(prev) && nav.back) { webs[act].current?.goBack(); return; }   // на прошлую страницу сайта
    // на выдачу Google (прямо, не через переходник Google — он бы снова открыл сайт)
    webs[act].current?.injectJavaScript(`location.href = ${JSON.stringify(sl.home)}; true;`);
  };

  const go = (text = input) => {
    if (!text.trim()) return;
    const u = toUrl(text);
    const isQ = isSearchPage(u);
    if (isQ) startHunt(slots[act].key);
    setSlots((ss) => ss.map((s, i) => (i === act ? { ...s, uri: u + (u === s.uri ? '#' : ''), home: isQ ? u : s.home } : s)));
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
      const ns = slotFor(order, i + 1);
      setSlots((ss) => ss.map((s, k) => (k === old ? ns : s)));
      navs.current[old] = NO_NAV;
    } else {
      const ns = slotFor(order, i);
      setSlots((ss) => ss.map((s, k) => (k === act ? ns : s)));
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
    wlog('msg', g.tag);
    if (g.tag && /^(nopick|shown):/.test(g.tag)) { setHuntKey(Number(g.tag.split(':')[1]), false); return; }
    if (g.tag && g.tag.startsWith('gready:')) {
      // выдача Google, на которую вернулись свайпом, нарисована — браузер на место
      if (Number(g.tag.slice(7)) === slots[act].key) finishReturn();
      return;
    }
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

  if (!r) return null;
  const qn = order.length;
  const queueSong = r.queue && !done ? getSong(order[qi]) : undefined;
  const pageOk = !!okKeys[slots[act].key] && !isSearchPage(nav.url);
  const round2 = !!r.queue && order !== r.queue;

  return (
    // Не Modal: WebView внутри Modal на новой архитектуре молча роняет приложение.
    // Слой поверх всего приложения (над вкладками), выезжает снизу.
    <View style={styles.layer}>
    <ScrollView
      ref={pager}
      horizontal
      pagingEnabled
      bounces={false}
      directionalLockEnabled
      showsHorizontalScrollIndicator={false}
      contentOffset={startOffset}
      onLayout={() => { if (!swiping.current && !returning.current) pager.current?.scrollTo({ x: W, animated: false }); }}
      onScrollBeginDrag={() => { wlog('swipe begin'); swiping.current = true; }}
      onScrollEndDrag={(e) => { const pos = e.nativeEvent.contentOffset.x; if (Math.abs(pos - Math.round(pos / W) * W) < 0.5) pagerEnd(pos); }}
      onMomentumScrollEnd={(e) => pagerEnd(e.nativeEvent.contentOffset.x)}
      keyboardShouldPersistTaps="handled"
      style={StyleSheet.absoluteFill}
      contentContainerStyle={{ flexGrow: 1 }}
    >
      {/* Слева под браузером: на сайте — «выдача Google» (свайп ведёт туда), в Google — приложение */}
      {(onSite(nav.url) && slots[act].home) || returningUi ? (
        <View style={[styles.under, { width: W, backgroundColor: theme.bg2, paddingTop: insets.top }]} pointerEvents="none">
          <Ionicons name="logo-google" size={30} color={C.text3} />
          <Text style={styles.underTxt}>К выдаче Google</Text>
        </View>
      ) : <View style={{ width: W }} pointerEvents="none" />}
      <View style={[styles.root, { width: W, backgroundColor: theme.bg2, paddingTop: insets.top }]}>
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
                injectedJavaScriptBeforeContentLoaded={earlyJs(s.key)}
                injectedJavaScript={lateJs(s.key)}
                onNavigationStateChange={(st: WebViewNavigation) => {
                  wlog('nav', k, k === act ? 'act' : 'bg', st.loading ? 'loading' : 'done', 'back', st.canGoBack, short(st.url));
                  const n = { url: st.url, back: st.canGoBack, fwd: st.canGoForward, loading: st.loading };
                  if (navs.current[k].url !== st.url) setOkKeys((m) => (m[s.key] ? { ...m, [s.key]: false } : m));
                  if (!st.loading && st.url) {
                    const stk = stacks.current[s.key] || (stacks.current[s.key] = []);
                    if (isSearchPage(st.url)) stacks.current[s.key] = [st.url];
                    else if (onSite(st.url) && !/\.google\./.test(st.url.split('/')[2] || '') && stk[stk.length - 1] !== st.url) stk.push(st.url);
                    if (onSite(st.url) && !/\.google\./.test(st.url.split('/')[2] || '')) setHuntKey(s.key, false);
                  }
                  navs.current[k] = n;
                  if (k === act) setNav(n);
                  // выдача Google дорисовалась (а не только начала грузиться) — заставку убрать
                  if (k === act && !st.loading && isSearchPage(st.url)) setBacking(false);
                }}
              />
            </View>
          ) : null)) : null}
          {hunt[slots[act].key] || backing ? (
            <View style={[styles.hunt, { backgroundColor: theme.bg2 }]}>
              <ActivityIndicator color={C.text3} />
              <Text style={styles.huntTxt}>{backing ? 'Открываю выдачу Google…' : 'Открываю страницу с аккордами…'}</Text>
            </View>
          ) : null}
          {nav.loading && !hunt[slots[act].key] && !backing ? <View style={styles.spin}><ActivityIndicator color={C.text3} /></View> : null}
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
      </View>
    </ScrollView>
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
  hunt: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 4, alignItems: 'center', justifyContent: 'center', gap: 12 },
  under: { alignItems: 'center', justifyContent: 'center', gap: 10 },
  underTxt: { color: C.text3, fontSize: 15 },
  huntTxt: { color: C.text3, fontSize: 15 },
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
