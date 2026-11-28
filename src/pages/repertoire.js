// Экран «Весь репертуар»

import { state } from '../state.js';
import { $, toast } from '../utils/dom.js';
import { songCard, emptyState } from '../components/cards.js';
import { copyText } from '../services/clipboard.js';

export const matchesQuery = (s, q) =>
  !q || s.title.toLowerCase().includes(q) || (s.artist || '').toLowerCase().includes(q);

export function renderRepertoire() {
  const q = $('repSrch').value.toLowerCase().trim();
  const list = state.songs.filter((s) => matchesQuery(s, q));
  $('repList').innerHTML = list.length ? list.map(songCard).join('') : emptyState('🎵', 'Нет песен');
}

export function copyRepertoire() {
  if (!state.songs.length) { toast('Нет песен'); return; }
  copyText('Весь репертуар\n' + state.songs.map((s, i) => `${i + 1}. ${s.title}`).join('\n'));
}
