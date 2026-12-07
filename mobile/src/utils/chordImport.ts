// «Забрать в песню»: разбор страницы с аккордами, которую открыл пользователь
// во встроенном поиске. Скрипт PAGE_GRAB_JS собирает со страницы текст,
// parsePage превращает его в название, исполнителя, аккорды и текст.

import { isChordLine, CHORD_TOKEN_RE } from './lyrics';

/** Что прислала страница (см. PAGE_GRAB_JS). */
export type PageGrab = {
  url: string;
  docTitle: string;
  h1: string;
  og: string;
  text: string;
  source: 'selection' | 'amdm' | 'ug' | 'pre' | 'body';
  title: string;
  artist: string;
};

export type Taken = {
  title: string;
  artist: string;
  key: string;       // «Am - G - Em - C» — в поле «Тональность / Аккорды»
  lyrics: string;    // текст вместе со строками аккордов над словами
  /** Название и исполнитель взяты из разметки сайта, а не угаданы по заголовку. */
  sure: boolean;
};

/** Выполняется внутри страницы. Порядок: выделенный пальцем текст → известные сайты
 *  (amdm.ru, Ultimate Guitar) → самый длинный <pre> → весь текст страницы. */
export const PAGE_GRAB_JS = `(function(){
  function txt(el){ return el ? String(el.innerText || el.textContent || '') : ''; }
  var out = { url: location.href, docTitle: document.title || '', h1: txt(document.querySelector('h1')).trim(),
    og: ((document.querySelector('meta[property="og:title"]') || {}).content) || '', text: '', source: '', title: '', artist: '' };
  try {
    var sel = String(window.getSelection ? window.getSelection() : '');
    if (sel.trim().length > 20) { out.text = sel; out.source = 'selection'; }
    if (!out.text) {
      var a = document.querySelector('[itemprop="chordsBlock"]');
      if (a) {
        out.text = txt(a); out.source = 'amdm';
        var n = document.querySelector('h1 [itemprop="name"]'), b = document.querySelector('h1 [itemprop="byArtist"]');
        if (n) out.title = txt(n).trim(); if (b) out.artist = txt(b).trim();
      }
    }
    if (!out.text) {
      var s = document.querySelector('.js-store');
      if (s) {
        try {
          var d = JSON.parse(s.getAttribute('data-content'));
          var pd = d && d.store && d.store.page && d.store.page.data;
          var c = pd && pd.tab_view && pd.tab_view.wiki_tab && pd.tab_view.wiki_tab.content;
          if (c) {
            out.text = String(c).replace(/\\[\\/?(ch|tab)\\]/g, ''); out.source = 'ug';
            if (pd.tab) { out.title = pd.tab.song_name || ''; out.artist = pd.tab.artist_name || ''; }
          }
        } catch (e) {}
      }
    }
    if (!out.text) {
      var best = '', ps = document.querySelectorAll('pre');
      for (var i = 0; i < ps.length; i++) { var t = txt(ps[i]); if (t.length > best.length) best = t; }
      if (best.trim().length > 40) { out.text = best; out.source = 'pre'; }
    }
    if (!out.text) { out.text = txt(document.body).slice(0, 40000); out.source = 'body'; }
  } catch (e) {}
  window.ReactNativeWebView.postMessage(JSON.stringify(out));
})(); true;`;

/** Страница результатов поиска — с неё забирать нечего. */
export function isSearchPage(url: string): boolean {
  return /^https?:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+|yandex\.[a-z.]+|ya\.ru|bing\.com|duckduckgo\.com)\/(search|yandsearch|\?|$)/i.test(url || '');
}

const LABEL_LINE = /^\[?\s*(куплет\s*\d*|verse\s*\d*|припев|chorus|бридж|bridge|проигрыш|вступление|интро|аутро|кода|intro|outro|pre-?chorus|solo|соло|instrumental|interlude)\s*\d*\s*\]?\s*:?\s*$/i;

function clean(raw: string): string[] {
  return raw
    .replace(/\r\n?/g, '\n')
    .replace(/[   ]/g, ' ')
    .replace(/\t/g, '    ')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''));
}

/** На странице без <pre> берём кусок от первой до последней строки аккордов (+ пара строк слов после). */
function cutSongFromBody(lines: string[]): string[] {
  const idx: number[] = [];
  lines.forEach((l, i) => { if (l.trim() && isChordLine(l)) idx.push(i); });
  if (idx.length < 3) return [];
  let from = idx[0];
  // Подпись части прямо перед первой строкой аккордов («Вступление:», «[Куплет 1]»)
  if (from > 0 && LABEL_LINE.test(lines[from - 1].trim())) from--;
  let to = idx[idx.length - 1];
  for (let k = 0, j = to + 1; j < lines.length && k < 2; j++) { if (lines[j].trim()) { to = j; k++; } else break; }
  return lines.slice(from, to + 1);
}

/** Аккорды по порядку появления, без повторов: «Am - G - Em - C». */
export function chordsSummary(lines: string[]): string {
  const seen: string[] = [];
  for (const l of lines) {
    if (!isChordLine(l)) continue;
    for (const w of l.trim().split(/\s+/)) {
      const c = w.replace(/^[(|[]+|[)|\],.]+$/g, '');
      if (CHORD_TOKEN_RE.test(c) && !seen.includes(c)) seen.push(c);
    }
  }
  return seen.slice(0, 16).join(' - ');
}

// \b в JS не видит русских букв — границы слова описаны явно
const L = 'A-Za-zА-Яа-яЁё';
const JUNK_WORDS = new RegExp(`(^|[^${L}])(аккорды|аккорд|chords?|tabs?|табы|текст\\s+песни|текст|слова|lyrics|для\\s+гитары|на\\s+гитаре|разбор|ukulele|official|ver\\.?\\s*\\d*)(?=[^${L}]|$)`, 'gi');
const stripJunk = (s: string) => s.replace(JUNK_WORDS, '$1 ').replace(/\(\s*\)|\[\s*\]/g, ' ');

/** Название и исполнитель из заголовка страницы («Кино - Группа крови, аккорды», «Song Chords by Artist»). */
function guessFromHeading(g: PageGrab): { title: string; artist: string } {
  const heads = [g.h1, g.og, g.docTitle].map((h) => (h || '').trim()).filter(Boolean);
  for (const h0 of heads) {
    let h = h0.split(/\s+[|@]\s+/)[0];                    // «… | Сайт», «… @ Ultimate-Guitar.Com»
    const by = h.match(/^(.*?)\s+(?:chords|tab|tabs|ukulele chords)?\s*by\s+(.+)$/i);
    if (by) return { title: tidy(by[1]), artist: tidy(by[2]) };
    h = stripJunk(h);
    const parts = h.split(/\s+[-–—]\s+/).map(tidy).filter(Boolean);
    if (parts.length >= 2) return { artist: parts[0], title: parts[1] };
  }
  return { title: '', artist: '' };
}

function tidy(s: string): string {
  const t = stripJunk(s).replace(/[«»"“”]/g, '').replace(/\s{2,}/g, ' ').trim().replace(/[\s,:;(-]+$/, '');
  // «WONDERWALL» → «Wonderwall»
  return t.length > 3 && t === t.toUpperCase() && /[A-ZА-ЯЁ]/.test(t) ? t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : t;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** null — на странице не нашлось ничего похожего на песню. */
export function parsePage(g: PageGrab): Taken | null {
  let lines = clean(g.text || '');
  if (g.source === 'body') lines = cutSongFromBody(lines);

  // Подписи частей — в скобки, как понимает экран песни: «Припев:» → [Припев]
  lines = lines.flatMap((l) => {
    const t = l.trim();
    // «Вступление: Am C Dm G» → [Вступление] и строка аккордов
    const m = t.match(/^([^:]{2,20}):\s*(.+)$/);
    if (m && LABEL_LINE.test(m[1] + ':') && isChordLine(m[2])) return [`[${cap(m[1].trim())}]`, m[2]];
    if (!LABEL_LINE.test(t)) return [l];
    const name = t.replace(/[[\]:]/g, '').trim();
    return [`[${cap(name)}]`];
  });

  // Пустые строки по краям и тройные переносы
  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\s*\n+|\n+\s*$/g, '');
  const words = text.split('\n').filter((l) => l.trim() && !isChordLine(l) && !/^\[.+\]$/.test(l.trim()));
  if (words.length < 2) return null;

  const fromSite = !!(g.title && (g.source === 'amdm' || g.source === 'ug'));
  const guess = fromSite ? { title: g.title, artist: g.artist } : guessFromHeading(g);
  return {
    title: guess.title.trim(),
    artist: guess.artist.trim(),
    key: chordsSummary(text.split('\n')),
    lyrics: text,
    sure: fromSite,
  };
}

/** Найденное — в поля формы. Название и исполнителя, которые уже вписаны, не трогаем,
 *  если сайт их не отдал явно (заголовок страницы бывает с мусором). */
export function mergeTaken<T extends { title: string; artist: string; key: string; lyrics: string }>(d: T, t: Taken): T {
  const noArtist = !d.artist.trim() || d.artist === 'Неизвестен';
  return {
    ...d,
    title: t.title && (t.sure || !d.title.trim()) ? t.title : d.title,
    artist: t.artist && (t.sure || noArtist) ? t.artist : d.artist,
    key: t.key || d.key,
    lyrics: t.lyrics,
  };
}
