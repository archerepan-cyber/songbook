// «Поиск песен»: история, найденная песня, добавление в плейлист, загрузка списком

import { useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { guard, SwipeScrollView } from '../nav/swipe';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

import type { FoundSong } from '../types';
import { addSong, clearHistory, pushHistory, removeHistory, useAppState } from '../store/store';
import { openPreview, openSong } from '../nav/nav';
import { openSheet } from '../sheets/sheets';
import { findCover, findLyrics } from '../services/api';
import { Header, PlaylistCover, SearchBar } from '../ui/common';
import { C, TAB_H, useTheme, themed } from '../ui/theme';
import { toast } from '../ui/Toast';
import { openWeb } from '../ui/WebSearch';

type Status = { kind: 'idle' } | { kind: 'loading'; q: string } | { kind: 'notFound' } | { kind: 'error'; msg: string };

export function SearchScreen() {
  const app = useAppState();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<FoundSong | null>(null);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  /** Поиск как в интернете: Google внутри приложения. «Забрать в песню» —
   *  открывается «Добавить песню» с найденным, там выбирается плейлист. */
  const run = (query = q) => {
    const text = query.trim();
    if (!text) return;
    pushHistory(text);
    setFound(null);
    setStatus({ kind: 'idle' });
    openWeb({
      query: text,
      onTake: (t) => {
        setQ('');
        setTimeout(() => openSheet({ kind: 'songForm', draft: { title: t.title, artist: t.artist, key: t.key, lyrics: t.lyrics, plId: '' } }), 400);
      },
    });
  };

  /** Старый быстрый поиск (LRCLIB): только текст, без аккордов. */
  const quick = async (query = q) => {
    const text = query.trim();
    if (!text) return;
    setQ(text);
    pushHistory(text);
    setFound(null);
    setStatus({ kind: 'loading', q: text });
    try {
      const hit = await findLyrics(text);
      if (!hit) { setStatus({ kind: 'notFound' }); return; }
      const cover = await findCover(hit.artist, hit.title);
      setFound({ ...hit, cover });
      setStatus({ kind: 'idle' });
    } catch (e) {
      setStatus({ kind: 'error', msg: e instanceof Error && e.message !== 'Network request failed' ? e.message : 'Нет связи с сервисом' });
    }
  };

  /** Сохранить найденную песню. Обложку специально не берём — будет обложка плейлиста (как на сайте). */
  const add = (playlistId: string) => {
    if (!found) return;
    const song = addSong({ title: found.title, artist: found.artist, lyrics: found.lyrics }, playlistId);
    setFound(null);
    setQ('');
    setStatus({ kind: 'idle' });
    toast('Добавлено: ' + song.title, 'center', () => openSong(song.id));
  };

  /** Закрыть найденную песню, ничего не добавляя, — назад к поиску и истории. */
  const cancelFound = () => { setFound(null); setQ(''); setStatus({ kind: 'idle' }); };

  const showHistory = !q.trim() && !found && status.kind !== 'loading' && app.history.length > 0;

  return (
    <View style={styles.root}>
      <Header title="Поиск песен">
        <View style={styles.bar}>
          <SearchBar
            value={q}
            onChangeText={setQ}
            placeholder="Строчка, название, исполнитель"
            onSubmit={() => run()}
            style={{ flex: 1 }}
          />
          <Pressable style={styles.go} onPress={() => run()}><Ionicons name="search" size={18} color="#fff" /></Pressable>
          <Pressable style={[styles.go, { backgroundColor: theme.bg3 }]} onPress={() => openSheet({ kind: 'batch' })}>
            <Ionicons name="list" size={20} color={C.text2} />
          </Pressable>
        </View>
      </Header>

      <SwipeScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep, paddingBottom: insets.bottom + TAB_H + 16 }} keyboardShouldPersistTaps="handled">
        {showHistory ? (
          <View style={{ marginBottom: 12 }}>
            <View style={styles.histHead}>
              <Text style={styles.histTitle}>История поиска</Text>
              {app.history.length > 3 ? <Pressable onPress={guard(clearHistory)}><Text style={styles.histClear}>🗑 Очистить всё</Text></Pressable> : null}
            </View>
            {app.history.map((h) => (
              <Pressable key={h} style={styles.histItem} onPress={guard(() => run(h))}>
                <Text style={styles.histText} numberOfLines={1}>{h}</Text>
                <Pressable hitSlop={10} onPress={guard(() => removeHistory(h))}><Text style={styles.histDel}>✕</Text></Pressable>
              </Pressable>
            ))}
          </View>
        ) : null}

        {q.trim() && !found && status.kind !== 'loading' ? (
          <Pressable onPress={guard(() => quick())} style={styles.quick}>
            <Text style={styles.quickTxt}>Быстрый поиск: только текст, без аккордов</Text>
          </Pressable>
        ) : null}

        {status.kind === 'loading' ? (
          <View style={styles.center}><ActivityIndicator color={C.text3} /><Text style={styles.ildr}>Ищем «{status.q}»...</Text></View>
        ) : null}
        {status.kind === 'notFound' ? <Text style={styles.ildr}>😔 Текст не найден.{'\n'}<Text style={{ fontSize: 13 }}>Попробуйте уточнить запрос</Text></Text> : null}
        {status.kind === 'error' ? <Text style={styles.ildr}>⚠️ {status.msg}</Text> : null}

        {found ? (
          <View style={[styles.card, { backgroundColor: theme.hasImage ? 'rgba(20,20,20,0.85)' : theme.bg2 }]}>
            <View style={styles.cardHead}>
              {found.cover ? <Image source={{ uri: found.cover }} style={styles.cardCover} /> : null}
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{found.title}</Text>
                <Text style={styles.cardArtist}>{found.artist}</Text>
              </View>
            </View>
            {/* Текст листается сам по себе; нажатие (без прокрутки) открывает песню.
                Нажимаемая часть — внутри прокрутки, а не вокруг неё: иначе
                нажатие забирало палец и текст не проматывался. */}
            <SwipeScrollView style={styles.cardLyrics} nestedScrollEnabled directionalLockEnabled>
              <Pressable onPress={guard(() => openPreview(found))}>
                <Text style={styles.cardLyricsTxt}>{found.lyrics}</Text>
              </Pressable>
            </SwipeScrollView>
            <Pressable onPress={guard(() => openPreview(found))}>
              <Text style={styles.previewHint}>Нажмите на текст, чтобы открыть целиком</Text>
            </Pressable>
            <View style={styles.cardActions}>
              <Pressable onPress={guard(() => openSheet({ kind: 'playlistForm', onCreated: (pl) => add(pl.id) }))}>
                <Text style={styles.createPl}>＋ Создать плейлист</Text>
              </Pressable>
              <Text style={styles.addLbl}>ДОБАВИТЬ В ПЛЕЙЛИСТ</Text>
              {app.playlists.map((pl) => (
                <Pressable key={pl.id} style={({ pressed }) => [styles.plBtn, { backgroundColor: pressed ? theme.bg4 : theme.bg3 }]} onPress={guard(() => add(pl.id))}>
                  <PlaylistCover pl={pl} size={28} radius={6} />
                  <Text style={styles.plBtnTxt} numberOfLines={1}>{pl.name}</Text>
                </Pressable>
              ))}
              <Pressable onPress={guard(() => add(''))}><Text style={styles.noPl}>Добавить без плейлиста</Text></Pressable>
              <Pressable style={[styles.cancelBtn, { backgroundColor: theme.bg3 }]} onPress={guard(cancelFound)}>
                <Text style={styles.cancelTxt}>Отмена</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
      </SwipeScrollView>
    </View>
  );
}

const styles = themed(() => StyleSheet.create({
  root: { flex: 1 },
  bar: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  go: { backgroundColor: C.accent, borderRadius: 12, width: 44, height: 40, alignItems: 'center', justifyContent: 'center' },
  center: { alignItems: 'center', paddingTop: 30, gap: 10 },
  quick: { paddingVertical: 12 },
  quickTxt: { color: C.text3, fontSize: 13, textDecorationLine: 'underline' },
  ildr: { color: C.text3, fontSize: 15, textAlign: 'center', paddingVertical: 30 },

  histHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  histTitle: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  histClear: { color: C.text3, fontSize: 13 },
  histItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  histText: { flex: 1, color: C.text2, fontSize: 15 },
  histDel: { color: C.text3, fontSize: 16, paddingHorizontal: 4 },

  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, borderColor: C.sep, overflow: 'hidden', marginBottom: 12 },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, paddingBottom: 12 },
  cardCover: { width: 56, height: 56, borderRadius: 8 },
  cardTitle: { color: C.text, fontSize: 18, fontWeight: '700' },
  cardArtist: { color: C.text3, fontSize: 14, marginTop: 2 },
  cardLyrics: { maxHeight: 200, paddingHorizontal: 16 },
  cardLyricsTxt: { color: C.text2, fontSize: 14, lineHeight: 24 },
  previewHint: { color: C.text3, fontSize: 12, paddingHorizontal: 16, paddingVertical: 8 },
  cardActions: { padding: 16, paddingTop: 12, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.sep },
  createPl: { color: C.accent, fontSize: 14, fontWeight: '600', paddingVertical: 6 },
  addLbl: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, marginTop: 4 },
  plBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  plBtnTxt: { color: C.text, fontSize: 14, fontWeight: '500', flex: 1 },
  cancelBtn: { marginTop: 4, padding: 14, borderRadius: 12, alignItems: 'center' },
  cancelTxt: { color: C.text2, fontSize: 15, fontWeight: '600' },
  noPl: { color: C.text3, fontSize: 13, textDecorationLine: 'underline', paddingVertical: 8 },
}));
