// Экраны со списками: «Плейлисты», «Весь репертуар», песни одного плейлиста

import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Song } from '../types';
import {
  getPlaylist, looseSongs, playlistSongs, reorderPlaylists, reorderSongs, songPlaylist, useAppState,
} from '../store/store';
import { openPlaylist, openSong, useNav } from '../nav/nav';
import { openSheet } from '../sheets/sheets';
import { AddButton, Empty, Header, IconBtn, SearchBar, SectionLabel } from '../ui/common';
import { PL_ROW_H, PlaylistRow, SONG_ROW_H, SongRow } from '../ui/Rows';
import { ReorderList } from '../ui/ReorderList';
import { confirmDeletePlaylist, confirmDeleteSong, copyPlaylist, copyRepertoire } from '../ui/actions';
import { TAB_H } from '../ui/theme';

const matches = (s: Song, q: string) =>
  !q || s.title.toLowerCase().includes(q) || (s.artist || '').toLowerCase().includes(q);

function useBottomPad(extra = 20) {
  const insets = useSafeAreaInsets();
  return insets.bottom + TAB_H + extra;
}

/** Список песен с перетаскиванием. Общий для репертуара, плейлиста и «без плейлиста». */
function SongList({ songs, reorderKey }: { songs: Song[]; reorderKey: string | null | false }) {
  const s = useAppState();
  const row = (song: Song, handle?: React.ReactNode) => (
    <SongRow
      song={song}
      pl={songPlaylist(s, song)}
      fav={s.favs.includes(song.id)}
      onPress={() => openSong(song.id)}
      onLongPress={() => openSheet({ kind: 'songActions', songId: song.id })}
      onDelete={() => confirmDeleteSong(song.id)}
      handle={handle}
    />
  );
  if (reorderKey === false) return <View>{songs.map((x) => <View key={x.id}>{row(x)}</View>)}</View>;
  return (
    <ReorderList
      items={songs}
      keyOf={(x) => x.id}
      rowHeight={SONG_ROW_H}
      renderRow={(x, handle) => row(x, handle)}
      onReorder={(ids) => reorderSongs(ids, reorderKey)}
    />
  );
}

// ── Плейлисты ──
export function PlaylistsScreen() {
  const s = useAppState();
  const [q, setQ] = useState('');
  const pad = useBottomPad();
  const query = q.toLowerCase().trim();
  const list = query
    ? s.playlists.filter((p) => p.name.toLowerCase().includes(query) || (p.desc || '').toLowerCase().includes(query))
    : s.playlists;
  const loose = looseSongs(s);

  return (
    <View style={styles.root}>
      <Header title="Плейлисты" right={<AddButton onPress={() => openSheet({ kind: 'addChoice' })} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length ? (
          <ReorderList
            items={list}
            keyOf={(p) => p.id}
            rowHeight={PL_ROW_H}
            onReorder={reorderPlaylists}
            renderRow={(pl, handle) => (
              <PlaylistRow
                pl={pl}
                count={playlistSongs(s, pl).length}
                onPress={() => openPlaylist(pl.id)}
                onLongPress={() => openSheet({ kind: 'playlistForm', editId: pl.id })}
                onCopy={() => copyPlaylist(pl.id)}
                onDelete={() => confirmDeletePlaylist(pl.id)}
                handle={handle}
              />
            )}
          />
        ) : <Empty icon="📋" text="Нет плейлистов" />}

        {loose.length ? (
          <>
            <SectionLabel style={styles.section}>Песни без плейлиста</SectionLabel>
            <SongList songs={loose} reorderKey={false} />
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

// ── Весь репертуар ──
export function RepertoireScreen() {
  const s = useAppState();
  const [q, setQ] = useState('');
  const pad = useBottomPad(70);
  const query = q.toLowerCase().trim();
  const list = s.songs.filter((x) => matches(x, query));

  return (
    <View style={styles.root}>
      <Header title="Весь репертуар" right={<IconBtn name="copy-outline" onPress={copyRepertoire} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <ScrollView contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length ? <SongList songs={list} reorderKey={null} /> : <Empty icon="🎵" text="Нет песен" />}
      </ScrollView>
    </View>
  );
}

// ── Песни плейлиста ──
export function SongsScreen() {
  const s = useAppState();
  const nav = useNav();
  const [q, setQ] = useState('');
  const pad = useBottomPad(70);
  const pl = getPlaylist(nav.playlistId);
  const query = q.toLowerCase().trim();
  const list = (pl ? playlistSongs(s, pl) : s.songs).filter((x) => matches(x, query));

  return (
    <View style={styles.root}>
      <Header title={pl?.name || 'Песни'} right={<AddButton onPress={() => openSheet({ kind: 'songForm', playlistId: pl?.id })} />}>
        <SearchBar value={q} onChangeText={setQ} />
      </Header>
      <ScrollView contentContainerStyle={{ paddingBottom: pad }} keyboardShouldPersistTaps="handled">
        {list.length ? <SongList songs={list} reorderKey={pl?.id ?? null} /> : <Empty icon="🎵" text="Нет песен. Нажмите Add!" />}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  section: { paddingHorizontal: 20, paddingTop: 20, paddingBottom: 8 },
});
