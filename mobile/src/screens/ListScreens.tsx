// Экраны со списками: «Плейлисты», «Весь репертуар», песни одного плейлиста

import { useEffect, useId, useState } from 'react';
import { isSwiping } from '../nav/swipe';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Song } from '../types';
import {
  getPlaylist, looseSongs, playlistSongs, reorderPlaylists, reorderSongs, reportShownSize, songPlaylist, useAppState, useSize,
} from '../store/store';
import { getNav, goBack, openPlaylist, openSong } from '../nav/nav';
import { openSheet } from '../sheets/sheets';
import { AddButton, Empty, Header, IconBtn, SearchBar, SectionLabel } from '../ui/common';
import { MarqueeScreenCtx, PlaylistRow, SongRow } from '../ui/Rows';
import { ReorderList } from '../ui/ReorderList';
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

/** Список песен с перетаскиванием. Общий для репертуара, плейлиста и «без плейлиста». */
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

function SongList({ songs, reorderKey, size }: { songs: Song[]; reorderKey: string | null | false; size: number }) {
  const s = useAppState();
  const row = (song: Song, handle?: React.ReactNode) => (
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
  // «Размер → Больше / Больше ×2»: ярлыки по два / по одному в ряд
  if (size) return (
    <ReorderGrid
      cols={size === 2 ? 1 : 2}
      items={songs}
      keyOf={(x) => x.id}
      renderCell={(x, handle) => row(x, handle)}
      onReorder={reorderKey === false ? undefined : (ids) => reorderSongs(ids, reorderKey)}
    />
  );
  if (reorderKey === false) return <View>{songs.map((x) => <View key={x.id}>{row(x)}</View>)}</View>;
  return (
    <ReorderList
      items={songs}
      keyOf={(x) => x.id}
      renderRow={(x, handle) => row(x, handle)}
      onReorder={(ids) => reorderSongs(ids, reorderKey)}
    />
  );
}

// ── Плейлисты ──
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

  return (
    <MarqueeScreenCtx.Provider value="pl">
    <View style={styles.root}>
      <Header title="Плейлисты" right={<AddButton onPress={() => openSheet({ kind: 'addChoice' })} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <ReorderScrollView topTab="pl" bottomInset={tabInset} contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length ? (
          (() => {
            const cell = (pl: (typeof list)[number], handle?: React.ReactNode) => (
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
            // «Размер → Больше / Больше ×2»: ярлыки по два / по одному в ряд
            return size
              ? <ReorderGrid cols={size === 2 ? 1 : 2} items={list} keyOf={(p) => p.id} onReorder={reorderPlaylists} renderCell={cell} />
              : <ReorderList items={list} keyOf={(p) => p.id} onReorder={reorderPlaylists} renderRow={cell} />;
          })()
        ) : <Empty icon="📋" text="Нет плейлистов" />}

        {loose.length ? (
          <>
            <SectionLabel style={styles.section}>Песни без плейлиста</SectionLabel>
            <SongList songs={loose} reorderKey={false} size={size} />
          </>
        ) : null}
      </ReorderScrollView>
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
  const tabInset = useTabInset();
  const pad = useBottomPad(70);
  const query = q.toLowerCase().trim();
  const list = s.songs.filter((x) => matches(x, query));

  return (
    <MarqueeScreenCtx.Provider value="rep">
    <View style={styles.root}>
      <Header title="Весь репертуар" right={<IconBtn name="copy-outline" onPress={copyRepertoire} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <ReorderScrollView topTab="rep" bottomInset={tabInset} contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length ? <SongList songs={list} reorderKey={null} size={size} /> : <Empty icon="🎵" text="Нет песен" />}
      </ReorderScrollView>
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
  const tabInset = useTabInset();
  const pad = useBottomPad(70);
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
      <ReorderScrollView bottomInset={tabInset} contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length ? <SongList songs={list} reorderKey={pl?.id ?? null} size={size} /> : <Empty icon="🎵" text="Нет песен. Нажмите Add!" />}
      </ReorderScrollView>
    </View>
    </MarqueeScreenCtx.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  section: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
});
