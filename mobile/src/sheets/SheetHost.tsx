// Все нижние шторки приложения в одном месте

import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Image, Keyboard, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

import {
  addPlaylist, addSong, deleteSong, getPlaylist, getSong, isFavPlaylist, moveSongToPlaylist,
  refreshGifCopies, updatePlaylist, useAppState,
} from '../store/store';
import { openSong } from '../nav/nav';
import { autoFormatLyrics } from '../utils/lyrics';
import { PICK_FAST, isGifAsset, pickedImageUri } from '../utils/pickedImage';
import { CropModal, type CropRect, type CropSrc } from '../ui/CropModal';
import { copiesKey, gifCopies } from '../utils/gifThumb';
import type { ImgCrop } from '../types';
import { Buttons, CoverImage, Field, Input, PlaylistCover, Sheet } from '../ui/common';
import { C, useTheme, themed } from '../ui/theme';
import { toast } from '../ui/Toast';
import { closeSheet, openSheet, switchSheet, useSheet, type SongDraft } from './sheets';
import { openWebQueue } from '../ui/WebSearch';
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
      <SongFormSheet
        visible={sheet.kind === 'songForm'}
        playlistId={sheet.kind === 'songForm' ? sheet.playlistId : undefined}
        draft={sheet.kind === 'songForm' ? sheet.draft : undefined}
      />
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
function SongFormSheet({ visible, playlistId, draft }: { visible: boolean; playlistId?: string; draft?: SongDraft }) {
  const app = useAppState();
  const t = useTheme();
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [key, setKey] = useState('');
  const [lyrics, setLyrics] = useState('');
  const [plId, setPlId] = useState('');

  useEffect(() => {
    if (!visible) return;
    setTitle(draft?.title || ''); setArtist(draft?.artist || ''); setKey(draft?.key || ''); setLyrics(draft?.lyrics || '');
    setPlId(draft ? draft.plId : playlistId || '');
  }, [visible, playlistId, draft]);


  const save = () => {
    const name = title.trim();
    if (!name) { toast('Введите название!'); return; }
    // Обложка не сохраняется — песня показывает обложку плейлиста
    const song = addSong({ title: name, artist: artist.trim() || 'Неизвестен', key: key.trim(), lyrics: autoFormatLyrics(lyrics) }, plId);
    closeSheet();
    // Нажать на уведомление — открыть песню
    setTimeout(() => toast('Добавлено: ' + name, 'center', () => openSong(song.id)), 350);
  };

  return (
    <Sheet visible={visible} onClose={closeSheet} title="Добавить песню">
      <Field label="Название *"><Input value={title} onChangeText={setTitle} placeholder="Название песни" autoFocus={!draft} /></Field>
      <Field label="Исполнитель"><Input value={artist} onChangeText={setArtist} placeholder="Исполнитель" /></Field>
      <Field label="Тональность / Аккорды"><Input value={key} onChangeText={setKey} placeholder="Am, G, F#m... или Am-G-Em-C" autoCapitalize="none" autoCorrect={false} /></Field>
      <Field label="Текст"><Input value={lyrics} onChangeText={setLyrics} placeholder={'[Куплет]\nAm    G\nТекст строки...'} multiline /></Field>
      <Buttons
        onCancel={closeSheet}
        onSave={save}
        above={!playlistId ? (
          // Плейлист — над кнопками: виден и когда печатаешь текст (клавиатура открыта)
          <View style={styles.plRow}>
            <Text style={styles.plLbl}>Плейлист</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingHorizontal: 20 }}>
              <Chip active={!plId} label="Без плейлиста" onPress={() => setPlId('')} bg={t.bg3} />
              {app.playlists.map((p) => <Chip key={p.id} active={plId === p.id} label={p.name} onPress={() => setPlId(p.id)} bg={t.bg3} />)}
            </ScrollView>
          </View>
        ) : null}
      />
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
  const [imgCrop, setImgCrop] = useState<ImgCrop | undefined>(undefined);
  const [imgStill, setImgStill] = useState<string | undefined>(undefined);
  const [imgThumb, setImgThumb] = useState<string | undefined>(undefined);
  const imgRef = useRef('');

  useEffect(() => {
    if (!visible) return;
    const pl = getPlaylist(editId);
    setName(pl?.name || ''); setDesc(pl?.desc || ''); setImg(pl?.img || ''); setImgCrop(pl?.imgCrop); setImgStill(pl?.imgStill); setImgThumb(pl?.imgThumb);
  }, [visible, editId]);

  const [busy, setBusy] = useState(false);
  const [asset, setAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  // Галерея — быстрым окном (без allowsEditing: с ним iOS открывает старое медленное);
  // обрезка — своя рамка CropModal. Фото режется по-настоящему; GIF — нет (пропала бы
  // анимация): запоминаем рамку, и обложка показывает GIF «через окошко».
  const pick = async () => {
    if (busy) return;
    Keyboard.dismiss();
    const res = await ImagePicker.launchImageLibraryAsync(PICK_FAST);
    const a = res.assets?.[0];
    if (res.canceled || !a) return;
    if (!a.width || !a.height) { await finishPick(a); return; }
    setAsset(a);
  };
  // ── Поправить обрезку уже выбранной обложки ──
  // Обрезка хранится рамкой (imgCrop) поверх картинки: у GIF — поверх всего исходника,
  // у фото — поверх уже вырезанного квадрата.
  const [recrop, setRecrop] = useState<CropSrc | null>(null);
  const openRecrop = () => {
    if (!img || busy) return;
    Keyboard.dismiss();
    Image.getSize(img, (width, height) => setRecrop({ uri: img, width, height, initial: imgCrop }), () => {});
  };
  // «Готово» — сразу: меняется только рамка. Копии GIF для песен переделаются в фоне после «Сохранить».
  const applyRecrop = (src: CropSrc, r: CropRect) => {
    const c = { x: r.originX / src.width, y: r.originY / src.height, w: r.width / src.width, h: r.height / src.height };
    const whole = c.w > 0.995 && c.h > 0.995;
    setImgCrop(whole ? undefined : c);
  };
  const finishPick = async (a: ImagePicker.ImagePickerAsset, crop?: CropRect) => {
    setBusy(true);
    try {
      const gif = isGifAsset(a);
      const uri = await pickedImageUri(a, 600, true, gif ? undefined : crop);
      if (!uri) return;
      const c = gif && crop && a.width && a.height
        ? { x: crop.originX / a.width, y: crop.originY / a.height, w: crop.width / a.width, h: crop.height / a.height }
        : undefined;
      setImg(uri);
      setImgCrop(c);
      // Копии GIF для песен — сразу в фоне (обычно готовы раньше, чем нажмёшь «Сохранить»;
      // не успели — доделаются после сохранения). Старые от прежней обложки не нужны.
      setImgStill(undefined);
      setImgThumb(undefined);
      imgRef.current = uri;
      if (gif) gifCopies(uri).then((cp) => {
        if (imgRef.current !== uri || !cp.anim || !cp.still) return;
        setImgThumb(cp.anim); setImgStill(cp.still);
      });
    } finally {
      setBusy(false);
    }
  };

  const save = () => {
    if (busy) return;
    // Копии GIF: если рамка та же, что у готовых копий, — оставляем; иначе переделаются в фоне
    const copies = imgThumb && imgStill ? { imgThumb, imgStill, imgCopiesKey: copiesKey(img) } : { imgThumb: undefined, imgStill: undefined, imgCopiesKey: undefined };
    const n = name.trim();
    if (!n) { toast('Введите название!'); return; }
    if (editId) {
      updatePlaylist(editId, { name: n, desc: desc.trim(), img, imgCrop, ...copies });
      closeSheet();
      toast('Плейлист обновлён');
      setTimeout(refreshGifCopies, 600); // копии обложки-GIF для песен — когда шторка уехала
    } else {
      const pl = addPlaylist({ name: n, desc: desc.trim(), img, imgCrop, ...copies });
      closeSheet();
      toast('Плейлист создан: ' + n);
      setTimeout(refreshGifCopies, 600);
      onCreated?.(pl);
    }
  };

  return (
    <Sheet visible={visible} onClose={closeSheet} title={editId ? 'Редактировать плейлист' : 'Новый плейлист'}>
      <Field label="Название *"><Input value={name} onChangeText={setName} placeholder="Рок, Бар, Концертные..." autoFocus={!editId} /></Field>
      <Field label="Описание"><Input value={desc} onChangeText={setDesc} placeholder="Краткое описание..." /></Field>
      <Field label="Обложка (фото)">
        {img ? (
          // Нажать на обложку — поправить обрезку
          <Pressable onPress={openRecrop} style={({ pressed }) => [styles.imgPreview, pressed && { opacity: 0.7 }]}>
            <CoverImage uri={img} crop={imgCrop} size={80} radius={12} />
            <Text style={styles.recropHint}>✎</Text>
          </Pressable>
        ) : null}
        <Pressable style={[styles.imgBtn, { backgroundColor: t.bg3 }]} onPress={pick}>
          {busy ? <ActivityIndicator color={C.accent} /> : <Text style={styles.imgBtnTxt}>📷 Выбрать фото из галереи</Text>}
        </Pressable>
      </Field>
      <CropModal
        src={asset ? { uri: asset.uri, width: asset.width, height: asset.height } : recrop}
        onCancel={() => { setAsset(null); setRecrop(null); }}
        onDone={(r) => {
          const a = asset;
          if (a) { setAsset(null); finishPick(a, r); return; }
          if (recrop) { setRecrop(null); applyRecrop(recrop, r); }
        }}
      />
      {/* Пока готовятся копии обложки-GIF, сохранять рано — сохранились бы старые */}
      <Buttons onCancel={closeSheet} onSave={save} disabled={busy} saveLabel={busy ? 'Готовлю…' : 'Сохранить'} />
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
// Песни создаются сразу, с названиями и без текста. «Заполнить по очереди» —
// встроенный поиск идёт по ним одна за другой («Забрать и дальше»).
// Вид — как карточка быстрого поиска: «＋ Создать плейлист», «ДОБАВИТЬ В ПЛЕЙЛИСТ»
// (нажал плейлист — песни добавлены туда и сразу открывается поиск аккордов по очереди).

/** Список, набранный до «＋ Создать плейлист»: шторка закрывается ради нового плейлиста
 *  и открывается снова — с тем же списком, и песни сразу идут в новый плейлист. */
let batchPending: { text: string; plId?: string } | null = null;

function BatchSheet({ visible }: { visible: boolean }) {
  const app = useAppState();
  const t = useTheme();
  const [text, setText] = useState('');
  const [plId, setPlId] = useState('');
  const [made, setMade] = useState(0);
  const added = useRef<string[]>([]);

  const parse = (line: string) => {
    const m = line.match(/^(.+?)\s+[-–—]\s+(.+)$/);
    return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: line };
  };
  const linesOf = (src: string) => src.split('\n').map((l) => l.trim()).filter(Boolean);

  const create = (src: string, pid: string) => {
    const lines = linesOf(src);
    if (!lines.length) { toast('Впишите хотя бы одну песню'); return; }
    Keyboard.dismiss();
    // песни добавлены — сразу поиск аккордов по очереди (закрыл браузер — песни остаются без текста)
    const ids = lines.map((l) => addSong({ ...parse(l), lyrics: '' }, pid).id);
    added.current = [];
    closeSheet();
    setTimeout(() => openWebQueue(ids), 350);
  };

  useEffect(() => {
    if (!visible) return;
    const p = batchPending;
    batchPending = null;
    setText(p?.text ?? ''); setPlId(''); setMade(0); added.current = [];
    if (p?.plId) create(p.text, p.plId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const newPlaylist = () => {
    if (!linesOf(text).length) { toast('Впишите хотя бы одну песню'); return; }
    const saved = text;
    batchPending = { text: saved };
    switchSheet({
      kind: 'playlistForm',
      onCreated: (pl) => {
        batchPending = { text: saved, plId: pl.id };
        setTimeout(() => openSheet({ kind: 'batch' }), 400);
      },
    });
  };

  /** «Отмена» — убирает созданные песни. */
  const cancel = () => {
    const had = added.current.length > 0;
    added.current.forEach(deleteSong);
    added.current = [];
    if (had) toastAfterClose('Песни не добавлены');
    closeSheet();
  };
  /** «Закрыть» — песни остаются (без текста; заполнить можно потом в самой песне). */
  const keep = () => {
    const n = added.current.length;
    added.current = [];
    if (n) {
      const pl = getPlaylist(plId);
      toastAfterClose(`Добавлено ${n} песен` + (pl ? ` в «${pl.name}»` : ''));
    }
    closeSheet();
  };
  const fill = () => {
    const ids = added.current;
    added.current = [];
    closeSheet();
    setTimeout(() => openWebQueue(ids), 350);
  };

  return (
    <Sheet visible={visible} onClose={made ? keep : cancel} title="Загрузить список песен">
      <Text style={styles.hint}>Каждая песня с новой строки: «Исполнитель - Название», просто название или строчка из песни</Text>
      <Field label="Список">
        <Input value={text} onChangeText={setText} multiline placeholder={'Исполнитель - Название\nИсполнитель 2 - Название 2'} editable={!made} autoCorrect={false} />
      </Field>
      {made ? (
        <View>
          <Text style={styles.result}>✅ Создано песен: {made}{getPlaylist(plId) ? ` в «${getPlaylist(plId)!.name}»` : ''}. Текста и аккордов пока нет.</Text>
          <Pressable style={({ pressed }) => [styles.fillBtn, pressed && { opacity: 0.7 }]} onPress={fill}>
            <Text style={styles.fillTxt}>🌐 Заполнить по очереди</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.bActions}>
          <Pressable onPress={newPlaylist}>
            <Text style={styles.bCreatePl}>＋ Создать плейлист</Text>
          </Pressable>
          <Text style={styles.bAddLbl}>ДОБАВИТЬ В ПЛЕЙЛИСТ И НАЙТИ АККОРДЫ</Text>
          {app.playlists.map((pl) => (
            <Pressable key={pl.id} style={({ pressed }) => [styles.bPlBtn, { backgroundColor: pressed ? t.bg4 : t.bg3 }]} onPress={() => create(text, pl.id)}>
              <PlaylistCover pl={pl} size={28} radius={6} />
              <Text style={styles.bPlBtnTxt} numberOfLines={1}>{pl.name}</Text>
            </Pressable>
          ))}
          <Pressable onPress={() => create(text, '')}><Text style={styles.bNoPl}>Без плейлиста — и найти аккорды</Text></Pressable>
          <Pressable style={[styles.bCancelBtn, { backgroundColor: t.bg3 }]} onPress={cancel}>
            <Text style={styles.bCancelTxt}>Отмена</Text>
          </Pressable>
        </View>
      )}
      {made ? <Buttons onCancel={cancel} onSave={keep} saveLabel="Закрыть" /> : null}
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

  plRow: { paddingTop: 6, paddingBottom: 2 },
  plLbl: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.5, textTransform: 'uppercase', paddingHorizontal: 20, marginBottom: 6 },
  chip: { borderRadius: 18, paddingHorizontal: 14, paddingVertical: 9, maxWidth: 220 },
  chipTxt: { color: C.text2, fontSize: 14, fontWeight: '500' },

  imgPreview: { width: 80, height: 80, borderRadius: 12, marginBottom: 10 },
  recropHint: { position: 'absolute', right: 4, bottom: 2, color: '#fff', fontSize: 14, textShadowColor: 'rgba(0,0,0,0.8)', textShadowRadius: 3 },
  imgBtn: { borderRadius: 12, padding: 12, alignItems: 'center' },
  imgBtnTxt: { color: C.accent, fontSize: 15 },

  actRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 20, paddingBottom: 12 },
  act: { flex: 1, borderRadius: 12, padding: 12, alignItems: 'center' },
  actTxt: { color: C.text, fontSize: 15 },
  actLabel: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', paddingHorizontal: 20, paddingVertical: 8 },
  assign: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 10 },
  assignTxt: { color: C.text, fontSize: 16, flex: 1 },

  hint: { color: C.text3, fontSize: 13, paddingHorizontal: 20, marginBottom: 10 },
  fillBtn: { marginHorizontal: 20, marginBottom: 6, padding: 14, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center' },
  fillTxt: { color: C.onAccent, fontSize: 16, fontWeight: '700' },
  result: { color: C.text2, fontSize: 13, paddingHorizontal: 20, paddingBottom: 8, lineHeight: 20 },

  // как карточка быстрого поиска (SearchScreen)
  bActions: { paddingHorizontal: 20, paddingTop: 4, gap: 8 },
  bCreatePl: { color: C.accent, fontSize: 14, fontWeight: '600', paddingVertical: 6 },
  bAddLbl: { color: C.text3, fontSize: 12, fontWeight: '600', letterSpacing: 0.6, marginTop: 4 },
  bPlBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 10 },
  bPlBtnTxt: { color: C.text, fontSize: 14, fontWeight: '500', flex: 1 },
  bNoPl: { color: C.text3, fontSize: 13, textDecorationLine: 'underline', paddingVertical: 8 },
  bCancelBtn: { marginTop: 4, padding: 14, borderRadius: 12, alignItems: 'center' },
  bCancelTxt: { color: C.text2, fontSize: 15, fontWeight: '600' },
}));
