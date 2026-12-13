// Облако (Supabase): вход в аккаунт и синхронизация песен, плейлистов и настроек.
//
// Как это работает:
// • Приложение по-прежнему держит всё в памяти телефона и работает без интернета.
// • Каждая правка на этом устройстве помечает, что поменялось (песня, плейлист,
//   порядок, настройки), и через пару секунд это уходит в облако.
// • Правки с других устройств приходят сами (живая подписка) и при открытии приложения.
// • Картинки (data:…) в облаке лежат файлами, в базе — только ссылки на них.
//   На телефоне они остаются data:, как раньше: всё видно и без сети.

import { AppState as RNAppState } from 'react-native';
import { useSyncExternalStore } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type RealtimeChannel, type Session } from '@supabase/supabase-js';

import type { AppState, Playlist, Prefs, Song } from '../types';
import { DEFAULT_STATE } from '../data/defaults';
import { applyRemote, getState, onLocalChange, whenLoaded } from '../store/store';

const SUPABASE_URL = 'https://cvttxgqdyzpjpnejegvq.supabase.co';
// Публичный ключ: его можно держать в приложении, данные защищены правилами доступа (RLS)
const SUPABASE_KEY = 'sb_publishable_qlvcu_zApaCihc-E8ANegg_4re9scV5';
const BUCKET = 'images';
const IMG_PREFIX = `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`;
const META_KEY = 'songbook_cloud_v1';

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { storage: AsyncStorage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
});

// ── Состояние облака для экрана «Настройки» ──
export type CloudStatus = {
  ready: boolean;                       // уже проверили, вошёл ли человек
  welcomeSkipped: boolean;              // нажал «Продолжить без аккаунта»
  email: string | null;
  state: 'off' | 'syncing' | 'ok' | 'offline' | 'error';
  lastSync: number | null;
  error?: string;
};
let status: CloudStatus = { ready: false, welcomeSkipped: false, email: null, state: 'off', lastSync: null };
const WELCOME_KEY = 'songbook_welcome_skipped_v2';
const statusSubs = new Set<() => void>();
function setStatus(p: Partial<CloudStatus>) {
  status = { ...status, ...p };
  statusSubs.forEach((f) => f());
}
export const useCloud = () =>
  useSyncExternalStore((l) => { statusSubs.add(l); return () => { statusSubs.delete(l); }; }, () => status);

// ── Что запомнено о синхронизации (в памяти телефона) ──
type SyncMeta = {
  userId: string | null;
  spaceId: string | null;
  lastPull: string | null;              // время последней полученной правки (время сервера)
  dirtySongs: string[];                 // поменялось здесь и ещё не ушло в облако
  dirtyPlaylists: string[];
  dirtyMeta: boolean;                   // порядок, избранное
  dirtyProfile: boolean;                // настройки, история поиска
  img: Record<string, string>;          // отпечаток картинки → ссылка в облаке
};
const EMPTY_META: SyncMeta = {
  userId: null, spaceId: null, lastPull: null,
  dirtySongs: [], dirtyPlaylists: [], dirtyMeta: false, dirtyProfile: false, img: {},
};
let meta: SyncMeta = { ...EMPTY_META };
const dirtySongs = new Map<string, number>();     // id → номер правки (чтобы не потерять правку во время отправки)
const dirtyPlaylists = new Map<string, number>();
let dirtyMetaVer = 0;
let dirtyProfileVer = 0;
let editCounter = 0;

let saveMetaTimer: ReturnType<typeof setTimeout> | null = null;
function saveMeta() {
  meta.dirtySongs = [...dirtySongs.keys()];
  meta.dirtyPlaylists = [...dirtyPlaylists.keys()];
  meta.dirtyMeta = dirtyMetaVer > 0;
  meta.dirtyProfile = dirtyProfileVer > 0;
  if (saveMetaTimer) clearTimeout(saveMetaTimer);
  saveMetaTimer = setTimeout(() => { AsyncStorage.setItem(META_KEY, JSON.stringify(meta)).catch(() => {}); }, 300);
}

// ── Что поменялось на этом устройстве ──
let prev: AppState | null = null;
const orderKey = <T extends { id: string }>(a: T[]) => a.map((x) => x.id).join('\n');

function noteLocalChange() {
  const cur = getState();
  const p = prev;
  prev = cur;
  if (!p || !meta.userId) return;
  let any = false;
  if (cur.songs !== p.songs) {
    const before = new Map(p.songs.map((s) => [s.id, s]));
    for (const s of cur.songs) {
      if (before.get(s.id) !== s) { dirtySongs.set(s.id, ++editCounter); any = true; }
      before.delete(s.id);
    }
    for (const id of before.keys()) { dirtySongs.set(id, ++editCounter); any = true; }
    if (orderKey(cur.songs) !== orderKey(p.songs)) { dirtyMetaVer = ++editCounter; any = true; }
  }
  if (cur.playlists !== p.playlists) {
    const before = new Map(p.playlists.map((x) => [x.id, x]));
    for (const x of cur.playlists) {
      if (before.get(x.id) !== x) { dirtyPlaylists.set(x.id, ++editCounter); any = true; }
      before.delete(x.id);
    }
    for (const id of before.keys()) { dirtyPlaylists.set(id, ++editCounter); any = true; }
    if (orderKey(cur.playlists) !== orderKey(p.playlists)) { dirtyMetaVer = ++editCounter; any = true; }
  }
  if (cur.favs !== p.favs || cur.favColors !== p.favColors) { dirtyMetaVer = ++editCounter; any = true; }
  if (cur.prefs !== p.prefs || cur.history !== p.history) { dirtyProfileVer = ++editCounter; any = true; }
  if (any) { saveMeta(); schedulePush(); }
}

// ── Картинки: data: ⇄ файл в облаке ──
const dataToUrl = new Map<string, string>();
const urlToData = new Map<string, string>();

function fingerprint(s: string) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 + c, 2654435761);
  }
  return `${(h1 >>> 0).toString(36)}${(h2 >>> 0).toString(36)}${s.length.toString(36)}`;
}

async function uploadImage(dataUri: string, folder: string): Promise<string> {
  const known = dataToUrl.get(dataUri);
  if (known) return known;
  const fp = fingerprint(dataUri);
  if (meta.img[fp]) { dataToUrl.set(dataUri, meta.img[fp]); urlToData.set(meta.img[fp], dataUri); return meta.img[fp]; }
  const m = /^data:([^;,]+)(;base64)?,(.*)$/s.exec(dataUri);
  if (!m || !m[2]) return '';
  const type = m[1];
  const ext = type.split('/')[1]?.replace('jpeg', 'jpg') || 'bin';
  const bin = atob(m[3]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const path = `${folder}/${fp}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, bytes.buffer, { contentType: type, upsert: true });
  if (error && !/exists/i.test(error.message)) throw error;
  const url = IMG_PREFIX + path;
  meta.img[fp] = url;
  dataToUrl.set(dataUri, url);
  urlToData.set(url, dataUri);
  saveMeta();
  return url;
}

/** Картинка для облака: data: → ссылка, остальное как есть. */
const up = async (v: string | undefined, folder: string) => (v && v.startsWith('data:') ? uploadImage(v, folder) : v);

/** Картинка из облака: наша ссылка → снова data: (как на телефоне, работает без сети). */
async function down(v: string | undefined): Promise<string | undefined> {
  if (!v || !v.startsWith(IMG_PREFIX)) return v;
  const known = urlToData.get(v);
  if (known) return known;
  try {
    const blob = await (await fetch(v)).blob();
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result || ''));
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
    if (!data.startsWith('data:')) return v;
    urlToData.set(v, data);
    dataToUrl.set(data, v);
    return data;
  } catch {
    return v; // нет сети — пока покажем по ссылке
  }
}

async function songUp(s: Song, folder: string): Promise<Song> {
  return { ...s, cover: (await up(s.cover, folder)) || '' };
}
async function songDown(s: Song): Promise<Song> {
  return { ...s, cover: (await down(s.cover)) || '' };
}
async function playlistUp(p: Playlist, folder: string): Promise<Playlist> {
  const out: Playlist = { ...p, img: (await up(p.img, folder)) || '' };
  if (p.imgStill) out.imgStill = await up(p.imgStill, folder);
  if (p.imgThumb) out.imgThumb = await up(p.imgThumb, folder);
  return out;
}
async function playlistDown(p: Playlist): Promise<Playlist> {
  const out: Playlist = { ...p, img: (await down(p.img)) || '' };
  if (p.imgStill) out.imgStill = await down(p.imgStill);
  if (p.imgThumb) out.imgThumb = await down(p.imgThumb);
  return out;
}
async function prefsUp(p: Prefs, folder: string): Promise<Prefs> {
  return p.bg.type === 'image' ? { ...p, bg: { type: 'image', uri: (await up(p.bg.uri, folder)) || '' } } : p;
}
async function prefsDown(p: Prefs): Promise<Prefs> {
  return p.bg?.type === 'image' ? { ...p, bg: { type: 'image', uri: (await down(p.bg.uri)) || '' } } : p;
}

// ── Отправка в облако ──
let pushTimer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;

function schedulePush(delay = 1500) {
  if (!meta.userId) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => run(), delay);
}

/** Отправка и получение — по очереди, никогда не одновременно. */
function run(pullToo = false): Promise<void> {
  if (running) { again = true; if (pullToo) pullWanted = true; return running; }
  if (pullToo) pullWanted = true;
  running = (async () => {
    try {
      do {
        again = false;
        if (!meta.userId || !meta.spaceId) return;
        setStatus({ state: 'syncing' });
        await push();
        if (pullWanted) { pullWanted = false; await pull(); }
      } while (again);
      setStatus({ state: 'ok', lastSync: Date.now(), error: undefined });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      const offline = /network|fetch|timed? ?out|offline/i.test(msg);
      setStatus({ state: offline ? 'offline' : 'error', error: msg });
      // Попробуем ещё раз чуть позже
      if (pushTimer) clearTimeout(pushTimer);
      pushTimer = setTimeout(() => run(true), offline ? 20000 : 60000);
    } finally {
      running = null;
    }
  })();
  return running;
}
let pullWanted = false;

const CHUNK = 100;
async function push() {
  const space = meta.spaceId!;
  const st = getState();

  if (dirtySongs.size) {
    const batch = [...dirtySongs.entries()];
    const byId = new Map(st.songs.map((s) => [s.id, s]));
    for (let i = 0; i < batch.length; i += CHUNK) {
      const part = batch.slice(i, i + CHUNK);
      const rows = [];
      for (const [id] of part) {
        const s = byId.get(id);
        rows.push(s ? { space_id: space, id, data: await songUp(s, space), deleted: false } : { space_id: space, id, data: {}, deleted: true });
      }
      const { error } = await supabase.from('songs').upsert(rows);
      if (error) throw error;
      for (const [id, ver] of part) if (dirtySongs.get(id) === ver) dirtySongs.delete(id);
      saveMeta();
    }
  }

  if (dirtyPlaylists.size) {
    const batch = [...dirtyPlaylists.entries()];
    const byId = new Map(st.playlists.map((p) => [p.id, p]));
    const rows = [];
    for (const [id] of batch) {
      const p = byId.get(id);
      rows.push(p ? { space_id: space, id, data: await playlistUp(p, space), deleted: false } : { space_id: space, id, data: {}, deleted: true });
    }
    const { error } = await supabase.from('playlists').upsert(rows);
    if (error) throw error;
    for (const [id, ver] of batch) if (dirtyPlaylists.get(id) === ver) dirtyPlaylists.delete(id);
    saveMeta();
  }

  if (dirtyMetaVer) {
    const ver = dirtyMetaVer;
    const { error } = await supabase.from('space_meta').upsert({
      space_id: space,
      song_order: st.songs.map((s) => s.id),
      playlist_order: st.playlists.map((p) => p.id),
      favs: st.favs,
      fav_colors: st.favColors,
    });
    if (error) throw error;
    if (dirtyMetaVer === ver) dirtyMetaVer = 0;
    saveMeta();
  }

  if (dirtyProfileVer) {
    const ver = dirtyProfileVer;
    const { error } = await supabase.from('profiles')
      .update({ prefs: await prefsUp(st.prefs, meta.userId!), history: st.history })
      .eq('id', meta.userId!);
    if (error) throw error;
    if (dirtyProfileVer === ver) dirtyProfileVer = 0;
    saveMeta();
  }
}

// ── Получение из облака ──
type Row<T> = { id: string; data: T; deleted: boolean; updated_at: string };

async function fetchRows<T>(table: 'songs' | 'playlists', since: string | null): Promise<Row<T>[]> {
  const out: Row<T>[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase.from(table).select('id,data,deleted,updated_at').eq('space_id', meta.spaceId!);
    if (since) q = q.gt('updated_at', since);
    const { data, error } = await q.order('updated_at').range(from, from + 999);
    if (error) throw error;
    out.push(...(data as Row<T>[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Ставит элементы в порядок из облака; новых (которых нет в списке) — в начало. */
function applyOrder<T extends { id: string }>(items: T[], order: string[]): T[] {
  const pos = new Map(order.map((id, i) => [id, i]));
  return items
    .map((x, i) => ({ x, k: pos.has(x.id) ? pos.get(x.id)! : -1, i }))
    .sort((a, b) => (a.k - b.k) || (a.i - b.i))
    .map((e) => e.x);
}

let mergeMode = false; // первый вход на этом устройстве: объединяем, а не заменяем

async function pull() {
  // Небольшой запас по времени: правка могла записаться чуть раньше уже полученной
  const since = meta.lastPull ? new Date(new Date(meta.lastPull).getTime() - 5000).toISOString() : null;
  const [songRows, plRows] = await Promise.all([fetchRows<Song>('songs', since), fetchRows<Playlist>('playlists', since)]);
  const metaRes = await supabase.from('space_meta').select('*').eq('space_id', meta.spaceId!).maybeSingle();
  if (metaRes.error) throw metaRes.error;
  const profRes = await supabase.from('profiles').select('prefs,history').eq('id', meta.userId!).maybeSingle();
  if (profRes.error) throw profRes.error;

  let latest = meta.lastPull;
  const st0 = getState();
  let songs = st0.songs;
  let playlists = st0.playlists;
  let changed = false;

  // Песни: правки с этого устройства, ещё не ушедшие в облако, важнее
  if (songRows.length) {
    const map = new Map(songs.map((s) => [s.id, s]));
    for (const r of songRows) {
      if (!latest || r.updated_at > latest) latest = r.updated_at;
      if (dirtySongs.has(r.id)) continue;
      if (r.deleted) { if (map.delete(r.id)) changed = true; continue; }
      const s = await songDown({ ...(r.data as Song), id: r.id });
      const old = map.get(r.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(s)) { map.set(r.id, s); changed = true; }
    }
    if (changed) {
      const kept = songs.filter((s) => map.has(s.id)).map((s) => map.get(s.id)!);
      const known = new Set(kept.map((s) => s.id));
      const added = [...map.values()].filter((s) => !known.has(s.id));
      songs = [...added, ...kept];
    }
  }
  if (plRows.length) {
    const map = new Map(playlists.map((p) => [p.id, p]));
    let plChanged = false;
    for (const r of plRows) {
      if (!latest || r.updated_at > latest) latest = r.updated_at;
      if (dirtyPlaylists.has(r.id)) continue;
      if (r.deleted) { if (map.delete(r.id)) plChanged = true; continue; }
      const p = await playlistDown({ ...(r.data as Playlist), id: r.id });
      const old = map.get(r.id);
      if (!old || JSON.stringify(old) !== JSON.stringify(p)) { map.set(r.id, p); plChanged = true; }
    }
    if (plChanged) {
      changed = true;
      const kept = playlists.filter((p) => map.has(p.id)).map((p) => map.get(p.id)!);
      const known = new Set(kept.map((p) => p.id));
      playlists = [...kept, ...[...map.values()].filter((p) => !known.has(p.id))];
    }
  }

  const next: Partial<AppState> = {};
  const m = metaRes.data as { song_order: string[]; playlist_order: string[]; favs: string[]; fav_colors: Record<string, string> } | null;
  if (m && mergeMode) {
    // Первый вход: избранное объединяем, порядок — этого устройства (новые песни сверху)
    const favs = [...st0.favs, ...m.favs.filter((f) => !st0.favs.includes(f))];
    if (favs.length !== st0.favs.length) next.favs = favs;
    next.favColors = { ...(m.fav_colors || {}), ...st0.favColors };
    dirtyMetaVer = ++editCounter;
  } else if (m && !dirtyMetaVer) {
    songs = applyOrder(songs, m.song_order || []);
    playlists = applyOrder(playlists, m.playlist_order || []);
    if (orderKey(songs) !== orderKey(st0.songs)) changed = true;
    if (orderKey(playlists) !== orderKey(st0.playlists)) changed = true;
    if (JSON.stringify(m.favs || []) !== JSON.stringify(st0.favs)) next.favs = m.favs || [];
    if (JSON.stringify(m.fav_colors || {}) !== JSON.stringify(st0.favColors)) next.favColors = m.fav_colors || {};
  }
  if (changed) { next.songs = songs; next.playlists = playlists; }

  const prof = profRes.data as { prefs: Prefs | null; history: string[] | null } | null;
  if (prof && !dirtyProfileVer) {
    if (prof.prefs) {
      const p = await prefsDown({ ...DEFAULT_STATE.prefs, ...prof.prefs });
      if (JSON.stringify(p) !== JSON.stringify(st0.prefs)) next.prefs = p;
    } else {
      dirtyProfileVer = ++editCounter; // в облаке ещё нет настроек — отправим свои
    }
    if (prof.history && JSON.stringify(prof.history) !== JSON.stringify(st0.history)) next.history = prof.history;
  }

  // Если пока скачивали картинки, здесь что-то поменяли — не затираем: пусть сначала уйдёт
  if (Object.keys(next).length) {
    applyRemote(next);
    prev = getState();
  }
  mergeMode = false;
  meta.lastPull = latest;
  saveMeta();
  if (dirtySongs.size || dirtyPlaylists.size || dirtyMetaVer || dirtyProfileVer) again = true;
}

// ── Живые обновления ──
let channel: RealtimeChannel | null = null;
let pullTimer: ReturnType<typeof setTimeout> | null = null;
function schedulePull(delay = 400) {
  if (pullTimer) clearTimeout(pullTimer);
  pullTimer = setTimeout(() => run(true), delay);
}
function subscribe(spaceId: string) {
  if (channel) supabase.removeChannel(channel);
  const f = `space_id=eq.${spaceId}`;
  channel = supabase.channel(`space-${spaceId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'songs', filter: f }, () => schedulePull())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'playlists', filter: f }, () => schedulePull())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'space_meta', filter: f }, () => schedulePull())
    .subscribe();
}

// ── Вход / выход ──

/** Совпадают ли данные с демо-набором первого запуска (тогда их не жалко заменить). */
function isUntouchedDefaults(st: AppState) {
  return JSON.stringify(st.songs) === JSON.stringify(DEFAULT_STATE.songs)
    && JSON.stringify(st.playlists) === JSON.stringify(DEFAULT_STATE.playlists);
}

async function startForSession(session: Session) {
  const uid = session.user.id;
  setStatus({ email: session.user.email ?? null, state: 'syncing' });
  await supabase.realtime.setAuth(session.access_token);

  const sameUser = meta.userId === uid && meta.spaceId;
  if (!sameUser) {
    const { data, error } = await supabase.from('spaces').select('id').eq('kind', 'personal').eq('owner', uid).maybeSingle();
    if (error || !data) { setStatus({ state: 'error', error: error?.message || 'Не найден личный репертуар' }); return; }
    const st = getState();
    dirtySongs.clear(); dirtyPlaylists.clear();
    meta = { ...EMPTY_META, img: meta.img, userId: uid, spaceId: data.id };
    const { count } = await supabase.from('songs').select('id', { count: 'exact', head: true })
      .eq('space_id', data.id).eq('deleted', false);
    if (!count) {
      // В облаке пусто — отправляем всё, что есть на этом устройстве
      st.songs.forEach((s) => dirtySongs.set(s.id, ++editCounter));
      st.playlists.forEach((p) => dirtyPlaylists.set(p.id, ++editCounter));
      dirtyMetaVer = ++editCounter;
      dirtyProfileVer = ++editCounter;
    } else if (isUntouchedDefaults(st)) {
      // На устройстве только демо — берём всё из облака
      applyRemote({ songs: [], playlists: [], favs: [], favColors: {} });
    } else {
      // И тут, и там есть песни — объединяем, ничего не теряя
      st.songs.forEach((s) => dirtySongs.set(s.id, ++editCounter));
      st.playlists.forEach((p) => dirtyPlaylists.set(p.id, ++editCounter));
      mergeMode = true;
    }
    saveMeta();
  }
  prev = getState();
  subscribe(meta.spaceId!);
  await run(true);
}

let started = false;
/** Запускается один раз после загрузки данных. */
export async function initCloud() {
  if (started) return;
  started = true;
  console.log('[cloud] init');
  await whenLoaded();
  try {
    const raw = await AsyncStorage.getItem(META_KEY);
    if (raw) meta = { ...EMPTY_META, ...JSON.parse(raw) };
  } catch {}
  meta.dirtySongs.forEach((id) => dirtySongs.set(id, ++editCounter));
  meta.dirtyPlaylists.forEach((id) => dirtyPlaylists.set(id, ++editCounter));
  if (meta.dirtyMeta) dirtyMetaVer = ++editCounter;
  if (meta.dirtyProfile) dirtyProfileVer = ++editCounter;
  prev = getState();
  onLocalChange(noteLocalChange);

  try { setStatus({ welcomeSkipped: (await AsyncStorage.getItem(WELCOME_KEY)) === '1' }); } catch {}
  // Проверка «вошёл ли человек» не должна держать экран: ждём её не дольше 3 секунд
  let session: Session | null = null;
  try {
    const res = await Promise.race([
      supabase.auth.getSession(),
      new Promise<null>((r) => setTimeout(() => r(null), 3000)),
    ]);
    if (res === null) console.warn('[cloud] getSession: нет ответа за 3 с');
    else session = res.data.session;
  } catch (e) {
    console.warn('[cloud] getSession', e);
  }
  setStatus({ ready: true });
  console.log('[cloud] ready, session:', !!session, 'skipped:', status.welcomeSkipped);
  if (session) await startForSession(session).catch((e) => console.warn('[cloud] start', e));

  supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'TOKEN_REFRESHED' && session) supabase.realtime.setAuth(session.access_token);
  });
  RNAppState.addEventListener('change', (s) => {
    if (s === 'active') {
      supabase.auth.startAutoRefresh();
      if (meta.userId) run(true);
    } else {
      supabase.auth.stopAutoRefresh();
    }
  });
}

function niceAuthError(msg: string) {
  const wait = /after (\d+) seconds?/i.exec(msg);
  if (wait) return `Подождите ${wait[1]} сек. и попробуйте снова`;
  if (/expired|invalid.*(otp|token)|token.*(expired|invalid)/i.test(msg)) return 'Неверный или устаревший код';
  if (/rate limit/i.test(msg)) return 'Слишком много попыток — попробуйте чуть позже';
  if (/same.*password|different from the old/i.test(msg)) return 'Новый пароль должен отличаться от старого';
  if (/invalid login credentials/i.test(msg)) return 'Неверная почта или пароль';
  if (/already registered|already exists/i.test(msg)) return 'Такой аккаунт уже есть — нажмите «Войти»';
  if (/password should be at least|weak password/i.test(msg)) return 'Пароль слишком короткий (нужно от 6 символов)';
  if (/invalid.*email|email.*invalid/i.test(msg)) return 'Проверьте адрес почты';
  if (/network|fetch/i.test(msg)) return 'Нет интернета';
  return msg;
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(niceAuthError(error.message));
  if (data.session) await startForSession(data.session);
}

export async function signUp(email: string, password: string) {
  const { data, error } = await supabase.auth.signUp({ email: email.trim(), password });
  if (error) throw new Error(niceAuthError(error.message));
  if (!data.session) throw new Error('Аккаунт создан — теперь нажмите «Войти»');
  await startForSession(data.session);
}

/** Вход по коду из письма: шаг 1 — прислать код (новому человеку аккаунт создастся сам). */
export async function sendLoginCode(email: string) {
  const { error } = await supabase.auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw new Error(niceAuthError(error.message));
}
/** Вход по коду из письма: шаг 2 — проверить код. */
export async function verifyLoginCode(email: string, code: string) {
  const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw new Error(niceAuthError(error.message));
  if (data.session) await startForSession(data.session);
}
/** «Забыл пароль»: шаг 1 — прислать код. */
export async function sendResetCode(email: string) {
  const { error } = await supabase.auth.resetPasswordForEmail(email.trim());
  if (error) throw new Error(niceAuthError(error.message));
}
/** «Забыл пароль»: шаг 2 — код + новый пароль; после этого человек сразу вошёл. */
export async function resetPassword(email: string, code: string, newPassword: string) {
  const { data, error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'recovery' });
  if (error) throw new Error(niceAuthError(error.message));
  const upd = await supabase.auth.updateUser({ password: newPassword });
  if (upd.error) throw new Error(niceAuthError(upd.error.message));
  if (data.session) await startForSession(data.session);
}

/** Выход: песни остаются в облаке, с этого устройства убираются. */
export async function signOut() {
  // Сначала дотолкаем несохранённое
  try { await run(); } catch {}
  if (channel) { supabase.removeChannel(channel); channel = null; }
  await supabase.auth.signOut().catch(() => {});
  dirtySongs.clear(); dirtyPlaylists.clear(); dirtyMetaVer = 0; dirtyProfileVer = 0;
  meta = { ...EMPTY_META, img: meta.img };
  saveMeta();
  applyRemote({ songs: DEFAULT_STATE.songs, playlists: DEFAULT_STATE.playlists, favs: [], favColors: {}, history: [] });
  prev = getState();
  setStatus({ email: null, state: 'off', lastSync: null, error: undefined, welcomeSkipped: false });
  AsyncStorage.removeItem(WELCOME_KEY).catch(() => {});
}

/** «Продолжить без аккаунта» на экране приветствия. */
export function skipWelcome() {
  setStatus({ welcomeSkipped: true });
  AsyncStorage.setItem(WELCOME_KEY, '1').catch(() => {});
}

/** Удалить аккаунт навсегда: личный репертуар в облаке и созданные группы удаляются. */
export async function deleteAccount() {
  if (channel) { supabase.removeChannel(channel); channel = null; }
  // Картинки: папка с фоном (id человека) и папка личного репертуара
  for (const folder of [meta.userId, meta.spaceId]) {
    if (!folder) continue;
    try {
      const { data } = await supabase.storage.from(BUCKET).list(folder, { limit: 1000 });
      if (data?.length) await supabase.storage.from(BUCKET).remove(data.map((f) => `${folder}/${f.name}`));
    } catch {}
  }
  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw new Error(/network|fetch/i.test(error.message) ? 'Нет интернета' : error.message);
  meta.userId = null; // отправлять уже некуда
  await signOut();
}

/** Синхронизировать сейчас (кнопка). */
export const syncNow = () => run(true);

/** Есть ли правки, ещё не ушедшие в облако. */
export const hasUnsynced = () => !!(dirtySongs.size || dirtyPlaylists.size || dirtyMetaVer || dirtyProfileVer);
