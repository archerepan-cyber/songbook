// Какая шторка сейчас открыта. Открыть из любого места: openSheet({ kind: 'songForm' })

import { useSyncExternalStore } from 'react';
import type { FoundSong, Playlist } from '../types';
import type { RoleKey } from '../ui/scheme';

export type SheetState =
  | { kind: 'none' }
  | { kind: 'addChoice' }
  | { kind: 'songForm'; playlistId?: string; draft?: SongDraft }
  | { kind: 'playlistForm'; editId?: string; onCreated?: (pl: Playlist) => void }
  | { kind: 'songActions'; songId: string }
  | { kind: 'batch' }
  | { kind: 'colorRole'; role: RoleKey };

/** Заполненные поля «Добавить песню» — после встроенного поиска форма открывается с ними. */
export type SongDraft = { title: string; artist: string; key: string; lyrics: string; plId: string };

let sheet: SheetState = { kind: 'none' };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export const useSheet = () => useSyncExternalStore(subscribe, () => sheet);
export function openSheet(s: SheetState) { sheet = s; listeners.forEach((l) => l()); }
export const closeSheet = () => openSheet({ kind: 'none' });

/** Если нужно закрыть одну шторку и открыть другую — с паузой, иначе iOS не успевает. */
export function switchSheet(s: SheetState) {
  closeSheet();
  setTimeout(() => openSheet(s), 350);
}

export type { FoundSong };
