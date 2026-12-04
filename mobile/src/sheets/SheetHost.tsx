// Все нижние шторки приложения в одном месте

import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import {
  addPlaylist, addSong, deleteSong, getPlaylist, getSong, isFavPlaylist, moveSongToPlaylist,
  updatePlaylist, useAppState,
} from '../store/store';
import { openSong } from '../nav/nav';
import { findLyrics } from '../services/api';
import { autoFormatLyrics } from '../utils/lyrics';
import { pickedImageUri } from '../utils/pickedImage';
import { Buttons, Field, Input, PlaylistCover, Sheet } from '../ui/common';
import { C, useTheme, themed } from '../ui/theme';
import { toast } from '../ui/Toast';
import { closeSheet, switchSheet, useSheet } from './sheets';
import { pendingEdit } from '../screens/SongScreen';
import { confirmDeleteSong } from '../ui/actions';
import { ColorRoleSheet } from './ColorRoleSheet';


/** Уведомление после закрытия шторки: пока шторка уезжает (~0,35 с), она
 *  закрывает уведомление, и оно казалось короче остальных. Ждём, потом показываем. */
const toastAfterClose = (msg: string) => setTimeout(() => toast(msg, 'center'), 350);

export function SheetHost() {
  const sheet = useSheet();
  return (
    <>
      <AddChoiceSheet visible={sheet.kind === 'addChoice'} />
      <SongFormSheet visible={sheet.kind === 'songForm'} playlistId={sheet.kind === 'songForm' ? sheet.playlistId : undefined} />
      <PlaylistFormSheet
        visible={sheet.kind === 'playlistForm'}
        editId={sheet.kind === 'playlistForm' ? sheet.editId : undefined}
        onCreated={sheet.kind === 'playlistForm' ? sheet.onCreated : undefined}
      />
      <SongActionsSheet visible={sheet.kind === 'songActions'} songId={sheet.kind === 'songActions' ? sheet.songId : ''} />
      <BatchSheet visible={sheet.kind === 'batch'} />
      <ColorRoleSheet visible={sheet.kind === 'colorRole'} role={sheet.kind === 'colorRole' ? sheet.role : null} />
    </>
  );
}

// ── «Что добавить?» ──
function AddChoiceSheet({ visible }: { visible: boolean }) {
  const t = useTheme();
  return (
    <Sheet visible={visible} onClose={closeSheet} scroll={false}>
      <Text style={styles.choiceTitle}>Что добавить?</Text>
      <Choice icon="📋" bg="#1c3a5e" text="Новый плейлист" onPress={() => switchSheet({ kind: 'playlistForm' })} />
      <Choice icon="🎵" bg="#1a3a1a" text="Новую песню" onPress={() => switchSheet({ kind: 'songForm' })} />
      <View style={styles.cancelWrap}>
        <Pressable style={[styles.cancel, { backgroundColor: t.bg3 }]} onPress={closeSheet}><Text style={styles.cancelTxt}>Отмена</Text></Pressable>
      </View>
    </Sheet>
  );
}

function Choice({ icon, bg, text, onPress }: { icon: string; bg: string; text: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.choice, pressed && styles.pressed]} onPress={onPress}>
      <View style={[styles.choiceIcon, { backgroundColor: bg }]}><Text style={{ fontSize: 18 }}>{icon}</Text></View>
      <Text style={styles.choiceTxt}>{text}</Text>
    </Pressable>
  );
}

// ── Новая песня ──
function SongFormSheet({ visible, playlistId }: { visible: boolean; playlistId?: string }) {
  const app = useAppState();
  const t = useTheme();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [key, setKey] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [plId, setPlId] = useState('');

  useEffect(() => {
    if (visible) { setTitle(''); setArtist(''); setKey(''); setLyrics(''); setPlId(playlistId || ''); }
  }, [visible, playlistId]);

  const save = () => {
    const name = title.trim();
    if (!name) { toast('Введите название!'); return; }
    // Обложка не сохраняется — песня показывает обложку плейлиста
    addSong({ title: name, artist: artist.trim() || 'Неизвестен', key: key.trim(), lyrics: autoFormatLyrics(lyrics) }, plId);
    closeSheet();
    toastAfterClose('Добавлено: ' + name);
  };

  return (
    <Sheet visible={visible} onClose={closeSheet} title="Добавить песню">
      <Field label="Название *"><Input value={title} onChangeText={setTitle} placeholder="Название песни" autoFocus /></Field>
      <Field label="Исполнитель"><Input value={artist} onChangeText={setArtist} placeholder="Исполнитель" /></Field>
      <Field label="Тональность / Аккорды"><Input value={key} onChangeText={setKey} placeholder="Am, G, F#m... или Am-G-Em-C" autoCapitalize="none" autoCorrect={false} /></Field>
      {!playlistId ? (
        <Field label="Плейлист">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
            <Chip active={!plId} label="Без плейлиста" onPress={() => setPlId('')} bg={t.bg3} />
            {app.playlists.map((p) => <Chip key={p.id} active={plId === p.id} label={p.name} onPress={() => setPlId(p.id)} bg={t.bg3} />)}
          </ScrollView>
        </Field>
      ) : null}
      <Field label="Текст"><Input value={lyrics} onChangeText={setLyrics} placeholder={'[Куплет]\nAm    G\nТекст строки...'} multiline /></Field>
      <Buttons onCancel={closeSheet} onSave={save} />
    </Sheet>
  );
}

function Chip({ active, label, onPress, bg }: { active: boolean; label: string; onPress: () => void; bg: string }) {
  return (
    <Pressable onPress={onPress} style={[styles.chip, { backgroundColor: active ? C.accent : bg }]}>
      <Text style={[styles.chipTxt, active && { color: C.onAccent }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

// ── Новый плейлист / правка плейлиста ──
function PlaylistFormSheet({ visible, editId, onCreated }: {
  visible: boolean; editId?: string; onCreated?: (pl: ReturnType<typeof addPlaylist>) => void;
}) {
  const t = useTheme();
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [img, setImg] = useState('');

  useEffect(() => {
    if (!visible) return;
    const pl = getPlaylist(editId);
    setName(pl?.name || ''); setDesc(pl?.desc || ''); setImg(pl?.img || '');
  }, [visible, editId]);

  const pick = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 0.4, base64: true });
    if (res.canceled || !res.assets?.[0]) return;
    const uri = await pickedImageUri(res.assets[0]);
    if (uri) setImg(uri);
  };

  const save = () => {
    const n = name.trim();
    if (!n) { toast('Введите название!'); return; }
    if (editId) {
      updatePlaylist(editId, { name: n, desc: desc.trim(), img });
      closeSheet();
      toast('Плейлист обновлён');
    } else {
      const pl = addPlaylist({ name: n, desc: desc.trim(), img });
      closeSheet();
      toast('Плейлист создан: ' + n);
      onCreated?.(pl);
    }
  };

  return (
    <Sheet visible={visible} onClose={closeSheet} title={editId ? 'Редактировать плейлист' : 'Новый плейлист'}>
      <Field label="Название *"><Input value={name} onChangeText={setName} placeholder="Рок, Бар, Концертные..." autoFocus={!editId} /></Field>
      <Field label="Описание"><Input value={desc} onChangeText={setDesc} placeholder="Краткое описание..." /></Field>
      <Field label="Обложка (фото)">
        {img ? <Image source={{ uri: img }} style={styles.imgPreview} /> : null}
        <Pressable style={[styles.imgBtn, { backgroundColor: t.bg3 }]} onPress={pick}>
          <Text style={styles.imgBtnTxt}>📷 Выбрать фото из галереи</Text>
        </Pressable>
      </Field>
      <Buttons onCancel={closeSheet} onSave={save} />
    </Sheet>
  );
}

// ── Меню песни (долгое нажатие) ──
function SongActionsSheet({ visible, songId }: { visible: boolean; songId: string }) {
  const app = useAppState();
  const song = app.songs.find((s) => s.id === songId);

  const edit = () => {
    closeSheet();
    pendingEdit.songId = songId;
    setTimeout(() => openSong(songId), 300);
  };
  const remove = () => { closeSheet(); setTimeout(() => confirmDeleteSong(songId), 350); };
  const assign = (plId: string) => {
    const s = getSong(songId); const pl = getPlaylist(plId);
    if (!s || !pl) return;
    moveSongToPlaylist(songId, plId);
    closeSheet();
    toast(`«${s.title}» → ${pl.name}`);
  };

  return (
    <Sheet visible={visible} onClose={closeSheet} title={song?.title || 'Песня'}>
      <View style={styles.actRow}>
        <Pressable style={[styles.act, { backgroundColor: C.bg3 }]} onPress={edit}><Text style={styles.actTxt}>✎ Редактировать</Text></Pressable>
        <Pressable style={[styles.act, { backgroundColor: 'rgba(255,59,48,0.15)' }]} onPress={remove}><Text style={[styles.actTxt, { color: '#ff3b30' }]}>🗑 Удалить</Text></Pressable>
      </View>
      <Text style={styles.actLabel}>Перенести в плейлист</Text>
      {app.playlists.map((pl) => {
        const current = !!song && (isFavPlaylist(pl) ? app.favs.includes(song.id) : song.playlistId === pl.id);
        return (
          <Pressable key={pl.id} style={({ pressed }) => [styles.assign, pressed && styles.pressed]} onPress={() => assign(pl.id)}>
            <PlaylistCover pl={pl} size={40} radius={8} />
            <Text style={[styles.assignTxt, current && { color: C.accent }]} numberOfLines={1}>{pl.name}{current ? ' ✓' : ''}</Text>
          </Pressable>
        );
      })}
      <View style={styles.cancelWrap}>
        <Pressable style={[styles.cancel, { backgroundColor: C.bg3 }]} onPress={closeSheet}><Text style={styles.cancelTxt}>Отмена</Text></Pressable>
      </View>
    </Sheet>
  );
}

// ── Загрузить список песен ──
function BatchSheet({ visible }: { visible: boolean }) {
  const app = useAppState();
  const t = useTheme();
  const [text, setText] = useState('');
  const [plId, setPlId] = useState('');
  const [phase, setPhase] = useState<'idle' | 'running' | 'done'>('idle');
  const [progress, setProgress] = useState({ i: 0, n: 0, line: '' });
  const [result, setResult] = useState<{ added: number; total: number; notFound: string[] } | null>(null);
  const running = useRef(false);
  const added = useRef<string[]>([]);

  useEffect(() => {
    if (visible) { setText(''); setPlId(''); setPhase('idle'); setResult(null); added.current = []; }
  }, [visible]);

  const parse = (line: string) => {
    const i = line.indexOf(' - ');
    return i > 0 ? { artist: line.slice(0, i).trim(), title: line.slice(i + 3).trim() } : { artist: '', title: line };
  };

  const start = async () => {
    const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return;
    running.current = true;
    added.current = [];
    setPhase('running');
    const notFound: string[] = [];
    for (let i = 0; i < lines.length; i++) {
      if (!running.current) return;
      setProgress({ i: i + 1, n: lines.length, line: lines[i] });
      const { artist, title } = parse(lines[i]);
      try {
        const hit = await findLyrics(artist ? `${artist} ${title}` : title);
        if (!running.current) return;
        if (hit) added.current.push(addSong({ title: hit.title || title, artist: hit.artist || artist, lyrics: hit.lyrics }, plId).id);
        else notFound.push(lines[i]);
      } catch { notFound.push(lines[i]); }
      await new Promise((r) => setTimeout(r, 300)); // не перегружаем сервис
    }
    running.current = false;
    setResult({ added: added.current.length, total: lines.length, notFound });
    setPhase('done');
  };

  /** «Отмена» — и во время поиска, и после — убирает найденные песни. */
  const cancel = () => {
    const had = added.current.length > 0;
    running.current = false;
    added.current.forEach(deleteSong);
    added.current = [];
    if (had) toastAfterClose('Песни не добавлены');
    closeSheet();
  };
  /** «Закрыть» после поиска — песни остаются. */
  const keep = () => {
    const n = added.current.length;
    added.current = [];
    if (n) {
      const pl = getPlaylist(plId);
      toastAfterClose(`Добавлено ${n} песен` + (pl ? ` в «${pl.name}»` : ''));
    }
    closeSheet();
  };

  return (
    <Sheet visible={visible} onClose={phase === 'done' ? keep : cancel} title="Загрузить список песен">
      <Text style={styles.hint}>Формат: Исполнитель - Название (каждая с новой строки)</Text>
      <Field label="Список">
        <Input value={text} onChangeText={setText} multiline placeholder={'Исполнитель - Название\nИсполнитель 2 - Название 2'} editable={phase === 'idle'} autoCorrect={false} />
      </Field>
      <Field label="Добавить в плейлист">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8 }}>
          <Chip active={!plId} label="Без плейлиста" onPress={() => setPlId('')} bg={t.bg3} />
          {app.playlists.map((p) => <Chip key={p.id} active={plId === p.id} label={p.name} onPress={() => setPlId(p.id)} bg={t.bg3} />)}
        </ScrollView>
      </Field>
      {phase !== 'idle' ? (
        <View style={styles.progressWrap}>
          <Text style={styles.hint}>{phase === 'done' ? 'Готово!' : `Ищу ${progress.i}/${progress.n}: ${progress.line}`}</Text>
          <View style={[styles.progress, { backgroundColor: t.bg3 }]}>
            <View style={[styles.progressBar, { width: `${phase === 'done' ? 100 : (progress.i / Math.max(1, progress.n)) * 100}%` }]} />
          </View>
        </View>
      ) : null}
      {result ? (
        <Text style={styles.result}>
          ✅ Добавлено: {result.added} из {result.total}
          {result.notFound.length ? `\n❌ Не найдено: ${result.notFound.join(', ')}` : ''}
        </Text>
      ) : null}
      {phase === 'done'
        ? <Buttons onCancel={cancel} onSave={keep} saveLabel="Закрыть" />
        : <Buttons onCancel={cancel} onSave={start} saveLabel={phase === 'running' ? 'Ищу…' : 'Найти и добавить'} disabled={phase === 'running'} />}
    </Sheet>
  );
}

const styles = themed(() => StyleSheet.create({
  pressed: { backgroundColor: 'rgba(255,255,255,0.06)' },
  choiceTitle: { color: C.text3, fontSize: 13, textAlign: 'center', paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: C.sep },
  choiceIcon: { width: 36, height: 36, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  choiceTxt: { color: C.text, fontSize: 17, fontWeight: '500' },
  cancelWrap: { paddingHorizontal: 20, paddingTop: 14 },
  cancel: { padding: 14, borderRadius: 14, alignItems: 'center' },
  cancelTxt: { color: C.text2, fontSize: 16, fontWeight: '600' },

  chip: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, maxWidth: 220 },
  chipTxt: { color: C.text2, fontSize: 14, fontWeight: '500' },

  imgPreview: { width: 80, height: 80, borderRadius: 12, marginBottom: 10 },
  imgBtn: { borderRadius: 12, padding: 12, alignItems: 'center' },
  imgBtnTxt: { color: C.accent, fontSize: 15 },

  actRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingBottom: 12 },
  act: { flex: 1, borderRadius: 12, padding: 12, alignItems: 'center' },
  actTxt: { color: C.text, fontSize: 15 },
  actLabel: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', paddingHorizontal: 20, paddingVertical: 8 },
  assign: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 10 },
  assignTxt: { color: C.text, fontSize: 16, flex: 1 },

  hint: { color: C.text3, fontSize: 13, paddingHorizontal: 20, marginBottom: 10 },
  progressWrap: { paddingBottom: 8 },
  progress: { height: 6, borderRadius: 4, marginHorizontal: 20, overflow: 'hidden' },
  progressBar: { height: '100%', backgroundColor: C.accent, borderRadius: 4 },
  result: { color: C.text2, fontSize: 13, paddingHorizontal: 20, paddingBottom: 8, lineHeight: 20 },
}));
