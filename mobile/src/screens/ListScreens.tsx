// Экраны со списками: «Плейлисты», «Весь репертуар», песни одного плейлиста

import { useEffect, useId, useState, type ReactNode } from 'react';
import { isSwiping } from '../nav/swipe';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Playlist, Song } from '../types';
import {
  getPlaylist, looseSongs, playlistSongs, reorderPlaylists, reorderSongs, reportShownSize, songPlaylist, useAppState, useSize,
} from '../store/store';
import { getNav, goBack, openPlaylist, openSong } from '../nav/nav';
import { openSheet } from '../sheets/sheets';
import { AddButton, Empty, Header, IconBtn, SearchBar, SectionLabel } from '../ui/common';
import { MarqueeScreenCtx, PlaylistRow, SongRow } from '../ui/Rows';
import { VirtualList } from '../ui/VirtualList';
import { ReorderGrid } from '../ui/ReorderGrid';
import { ReorderScrollView } from '../ui/ReorderScroll';
import { confirmDeletePlaylist, confirmDeleteSong, confirmUnfav, copyPlaylist, copyRepertoire } from '../ui/actions';
import { TAB_H, useTheme } from '../ui/theme';
import { FAV_ID } from '../data/defaults';

const matches = (s: Song, q: string) =>
  !q || s.title.toLowerCase().includes(q) || (s.artist || '').toLowerCase().includes(q);

function useBottomPad(extra = 20) {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_H + extra;
}

/** Высота панели вкладок снизу (она закрывает край списка). */
function useTabInset() {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_H;
}

/**
 * Размер ярлыков для одного экрана. После переключения в «Настройках» все экраны
 * перестраиваются сразу, пока человек ещё на «Настройках» (иначе, перейдя на вкладку,
 * он видел, как размер меняется у него на глазах). Если в этот миг листают вкладки —
 * ждут конца листания: перестройка во время листания подвешивала ленту вкладок.
 */
function useAppliedSize(delay: number) {
  const want = useSize();
  const [size, setSize] = useState(want);
  // Сообщаем «Настройкам», какой размер уже показан (кружок загрузки у переключателя)
  const id = useId();
  useEffect(() => { reportShownSize(id, size); }, [id, size]);
  useEffect(() => () => reportShownSize(id, null), [id]);
  useEffect(() => {
    if (want === size) return;
    let t: ReturnType<typeof setTimeout>;
    const tryApply = () => {
      if (isSwiping()) { t = setTimeout(tryApply, 250); return; }
      setSize(want);
    };
    t = setTimeout(tryApply, delay);
    return () => clearTimeout(t);
  }, [want, size, delay]);
  return size;
}

/** Переставить элемент from на место to — новый порядок id. */
function moved(ids: string[], from: number, to: number) {
  const next = [...ids];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** Строка песни. Общая для репертуара, плейлиста и «без плейлиста». */
function useSongRow(reorderKey: string | null | false, size: number) {
  const s = useAppState();
  return (song: Song, handle?: ReactNode) => (
    <SongRow
      song={song}
      pl={songPlaylist(s, song)}
      fav={s.favs.includes(song.id)}
      favColor={s.favColors[song.id]}
      onPress={() => openSong(song.id)}
      onLongPress={() => openSheet({ kind: 'songActions', songId: song.id })}
      onDelete={() => (reorderKey === FAV_ID ? confirmUnfav(song.id) : confirmDeleteSong(song.id))}
      handle={handle}
      size={size}
    />
  );
}

/** «Размер → Больше / Больше ×2»: ярлыки по два / по одному в ряд (внутри ReorderScrollView) */
function SongGrid({ songs, reorderKey, size }: { songs: Song[]; reorderKey: string | null | false; size: number }) {
  const row = useSongRow(reorderKey, size);
  return (
    <ReorderGrid
      cols={size === 2 ? 1 : 2}
      items={songs}
      keyOf={(x) => x.id}
      renderCell={(x, handle) => row(x, handle)}
      onReorder={reorderKey === false ? undefined : (ids) => reorderSongs(ids, reorderKey)}
    />
  );
}

/** Экран со списком песен: «Меньше» — только видимые строки, «Больше» — сетка. */
function SongsBody({ songs, reorderKey, size, topTab, empty }: {
  songs: Song[]; reorderKey: string | null; size: number; topTab?: 'rep'; empty: ReactNode;
}) {
  const tabInset = useTabInset();
  const pad = useBottomPad(70);
  const row = useSongRow(reorderKey, size);
  if (size) return (
    <ReorderScrollView topTab={topTab} bottomInset={tabInset} contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
      {songs.length ? <SongGrid songs={songs} reorderKey={reorderKey} size={size} /> : empty}
    </ReorderScrollView>
  );
  return (
    <VirtualList
      data={songs}
      keyOf={(x) => x.id}
      renderItem={(x, handle) => row(x, handle)}
      onReorder={(from, to) => reorderSongs(moved(songs.map((x) => x.id), from, to), reorderKey)}
      bottomInset={tabInset}
      topTab={topTab}
      contentContainerStyle={{ paddingBottom: pad }}
      ListEmptyComponent={<>{empty}</>}
    />
  );
}

// ── Плейлисты ──
type PlItem = { k: 'pl'; pl: Playlist } | { k: 'none' } | { k: 'label' } | { k: 'song'; song: Song };
const plKey = (x: PlItem) => (x.k === 'pl' ? 'p' + x.pl.id : x.k === 'song' ? 's' + x.song.id : x.k);

export function PlaylistsScreen() {
  useTheme(); // перерисовать при смене палитры (экран обёрнут в memo)
  const s = useAppState();
  const size = useAppliedSize(0);
  const [q, setQ] = useState('');
  const tabInset = useTabInset();
  const pad = useBottomPad();
  const query = q.toLowerCase().trim();
  const list = query
    ? s.playlists.filter((p) => p.name.toLowerCase().includes(query) || (p.desc || '').toLowerCase().includes(query))
    : s.playlists;
  const loose = looseSongs(s);
  const songRow = useSongRow(false, size);

  const cell = (pl: Playlist, handle?: ReactNode) => (
    <PlaylistRow
      pl={pl}
      count={playlistSongs(s, pl).length}
      onPress={() => openPlaylist(pl.id)}
      onLongPress={() => openSheet({ kind: 'playlistForm', editId: pl.id })}
      onCopy={() => copyPlaylist(pl.id)}
      onDelete={() => confirmDeletePlaylist(pl.id)}
      handle={handle}
      size={size}
    />
  );
  const header = (
    <Header title="Плейлисты" right={<AddButton onPress={() => openSheet({ kind: 'addChoice' })} />}>
      <SearchBar value={q} onChangeText={setQ} />
    </Header>
  );

  // «Размер → Больше / Больше ×2»: ярлыки по два / по одному в ряд
  if (size) return (
    <MarqueeScreenCtx.Provider value="pl">
    <View style={styles.root}>
      {header}
      <ReorderScrollView topTab="pl" bottomInset={tabInset} contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length
          ? <ReorderGrid cols={size === 2 ? 1 : 2} items={list} keyOf={(p) => p.id} onReorder={reorderPlaylists} renderCell={cell} />
          : <Empty icon="📋" text="Нет плейлистов" />}
        {loose.length ? (
          <>
            <SectionLabel style={styles.section}>Песни без плейлиста</SectionLabel>
            <SongGrid songs={loose} reorderKey={false} size={size} />
          </>
        ) : null}
      </ReorderScrollView>
    </View>
    </MarqueeScreenCtx.Provider>
  );

  // «Меньше»: плейлисты и песни без плейлиста — один общий список, рисуются только видимые строки.
  // Тащить можно только плейлисты.
  const items: PlItem[] = [
    ...(list.length ? list.map((pl) => ({ k: 'pl' as const, pl })) : [{ k: 'none' as const }]),
    ...(loose.length ? [{ k: 'label' as const }, ...loose.map((song) => ({ k: 'song' as const, song }))] : []),
  ];
  return (
    <MarqueeScreenCtx.Provider value="pl">
    <View style={styles.root}>
      {header}
      <VirtualList
        data={items}
        keyOf={plKey}
        canDrag={(x) => x.k === 'pl'}
        renderItem={(x, handle) =>
          x.k === 'pl' ? cell(x.pl, handle)
          : x.k === 'song' ? songRow(x.song)
          : x.k === 'label' ? <SectionLabel style={styles.section}>Песни без плейлиста</SectionLabel>
          : <Empty icon="📋" text="Нет плейлистов" />}
        // Плейлист, брошенный среди песен, встаёт последним плейлистом
        onReorder={(from, to) => {
          if (from >= list.length) return;
          reorderPlaylists(moved(list.map((p) => p.id), from, Math.min(to, list.length - 1)));
        }}
        bottomInset={tabInset}
        topTab="pl"
        contentContainerStyle={{ paddingBottom: pad }}
      />
    </View>
    </MarqueeScreenCtx.Provider>
  );
}

// ── Весь репертуар ──
export function RepertoireScreen() {
  useTheme(); // перерисовать при смене палитры (экран обёрнут в memo)
  const s = useAppState();
  const size = useAppliedSize(0);
  const [q, setQ] = useState('');
  const query = q.toLowerCase().trim();
  const list = s.songs.filter((x) => matches(x, query));

  return (
    <MarqueeScreenCtx.Provider value="rep">
    <View style={styles.root}>
      <Header title="Весь репертуар" right={<IconBtn name="copy-outline" onPress={copyRepertoire} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <SongsBody songs={list} reorderKey={null} size={size} topTab="rep" empty={<Empty icon="🎵" text="Нет песен" />} />
    </View>
    </MarqueeScreenCtx.Provider>
  );
}

// ── Песни плейлиста ──
export function SongsScreen({ playlistId }: { playlistId: string }) {
  useTheme(); // перерисовать при смене палитры (экран обёрнут в memo)
  const s = useAppState();
  const size = useAppliedSize(0);
  const [q, setQ] = useState('');
  const pl = getPlaylist(playlistId);
  // Плейлист исчез, пока открыт (сняли последнее сердечко в «Избранном») — назад к плейлистам
  useEffect(() => {
    const n = getNav();
    if (!pl && n.screen === 'songs' && n.playlistId === playlistId) goBack();
  }, [pl, playlistId]);
  const query = q.toLowerCase().trim();
  const list = (pl ? playlistSongs(s, pl) : s.songs).filter((x) => matches(x, query));

  return (
    <MarqueeScreenCtx.Provider value="songs">
    <View style={styles.root}>
      <Header title={pl?.name || 'Песни'} right={<AddButton onPress={() => openSheet({ kind: 'songForm', playlistId: pl?.id })} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <SongsBody songs={list} reorderKey={pl?.id ?? null} size={size} empty={<Empty icon="🎵" text="Нет песен. Нажмите Add!" />} />
    </View>
    </MarqueeScreenCtx.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  section: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
});
