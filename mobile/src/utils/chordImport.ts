// «Забрать в песню»: разбор страницы, которую пользователь открыл во встроенном поиске.
// PAGE_GRAB_JS находит на странице блок с песней (там, где собраны аккорды),
// parsePage делает из него: аккорды — отдельно (поле «Тональность / Аккорды»),
// текст — чистый, в формате приложения.

import { CHORD_TOKEN_RE, isChordLine } from './lyrics';

/** Невидимая метка, которой на странице временно заменяются аккорды. */
export const MARK = '⁣';

/** Что прислала страница (см. PAGE_GRAB_JS). */
export type PageGrab = {
  url: string;
  docTitle: string;
  h1: string;
  og: string;
  text: string;
  chords: string[];   // аккорды, найденные как отдельные элементы страницы, по порядку
  source: 'selection' | 'ug' | 'chords' | 'pre' | 'body';
  title: string;
  artist: string;
};

export type Taken = {
  title: string;
  artist: string;
  key: string;       // «Am - G - Em - C» — в поле «Тональность / Аккорды»
  lyrics: string;    // текст; строки аккордов над словами остаются (видны в режиме «с аккордами»)
  /** Название и исполнитель точные (из каталога Apple или из разметки сайта). */
  sure: boolean;
};

// Регулярка аккорда для страницы — та же, что CHORD_TOKEN_RE в lyrics.ts
const RE_SRC = CHORD_TOKEN_RE.source.replace(/\\/g, '\\\\');

/** Выполняется внутри страницы. Порядок: выделенный пальцем текст → Ultimate Guitar →
 *  блок, где собраны аккорды-элементы (самый «тесный», где ≥70% всех аккордов) →
 *  самый длинный <pre> → весь текст страницы. */
export const PAGE_GRAB_JS = `(function(){
  var RE = new RegExp('${RE_SRC}');
  var MARK = '\\u2063';
  function txt(el){ return el ? String(el.innerText || el.textContent || '') : ''; }
  var out = { url: location.href, docTitle: document.title || '', h1: txt(document.querySelector('h1')).trim(),
    og: ((document.querySelector('meta[property="og:title"]') || {}).content) || '', text: '', chords: [], source: '', title: '', artist: '' };
  try {
    var sel = String(window.getSelection ? window.getSelection() : '');
    if (sel.trim().length > 20) { out.text = sel; out.source = 'selection'; }

    if (!out.text) {
      var s = document.querySelector('.js-store');
      if (s) {
        try {
          var d = JSON.parse(s.getAttribute('data-content'));
          var pd = d && d.store && d.store.page && d.store.page.data;
          var c = pd && pd.tab_view && pd.tab_view.wiki_tab && pd.tab_view.wiki_tab.content;
          if (c) {
            out.text = String(c).replace(/\\[\\/?tab\\]/g, '').replace(/\\[ch\\]([^\\[]*)\\[\\/ch\\]/g, function(m, x){ out.chords.push(x); return MARK; });
            out.source = 'ug';
            if (pd.tab) { out.title = pd.tab.song_name || ''; out.artist = pd.tab.artist_name || ''; }
          }
        } catch (e) {}
      }
    }

    if (!out.text) {
      var all = document.body.getElementsByTagName('*'), cand = [];
      for (var i = 0; i < all.length; i++) {
        var e = all[i];
        if (e.children.length || /^(SCRIPT|STYLE|OPTION|TITLE)$/.test(e.tagName)) continue;
        var t = (e.textContent || '').trim();
        if (t && t.length <= 12 && RE.test(t)) cand.push(e);
      }
      if (cand.length >= 4) {
        var counts = new Map();
        cand.forEach(function(el){ for (var p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) counts.set(p, (counts.get(p) || 0) + 1); });
        var need = Math.ceil(cand.length * 0.7), best = null, bestDepth = -1;
        counts.forEach(function(n, p){
          if (n < need) return;
          var dpt = 0; for (var q = p; q; q = q.parentElement) dpt++;
          if (dpt > bestDepth) { bestDepth = dpt; best = p; }
        });
        if (best) {
          var mine = cand.filter(function(el){ return best.contains(el); });
          var saved = mine.map(function(el){ return el.textContent; });
          out.chords = saved.map(function(x){ return x.trim(); });
          mine.forEach(function(el){ el.textContent = MARK; });
          var hidden = [];
          best.querySelectorAll('script,style,noscript,button,select,svg,iframe,nav,form,[aria-hidden="true"]').forEach(function(x){ hidden.push([x, x.style.display]); x.style.display = 'none'; });
          out.text = txt(best); out.source = 'chords';
          mine.forEach(function(el, k){ el.textContent = saved[k]; });
          hidden.forEach(function(h){ h[0].style.display = h[1]; });
        }
      }
    }

    if (!out.text) {
      var bestPre = '', ps = document.querySelectorAll('pre');
      for (var j = 0; j < ps.length; j++) { var tp = txt(ps[j]); if (tp.length > bestPre.length) bestPre = tp; }
      if (bestPre.trim().length > 40) { out.text = bestPre; out.source = 'pre'; }
    }
    if (!out.text) { out.text = txt(document.body).slice(0, 40000); out.source = 'body'; }
  } catch (e) {}
  window.ReactNativeWebView.postMessage(JSON.stringify(out));
})(); true;`;

/** Страница результатов поиска — с неё забирать нечего. */
export function isSearchPage(url: string): boolean {
  return /^https?:\/\/([a-z0-9-]+\.)*(google\.[a-z.]+|yandex\.[a-z.]+|ya\.ru|bing\.com|duckduckgo\.com)\/(search|yandsearch|\?|$)/i.test(url || '');
}

const LABEL_WORDS = 'куплет|verse|припев|chorus|бридж|bridge|проигрыш|вступление|интро|аутро|кода|концовка|intro|outro|pre-?chorus|пред-?припев|solo|соло|instrumental|interlude|refrain';
const LABEL_LINE = new RegExp(`^\\[?\\s*(${LABEL_WORDS})\\s*\\d*\\s*\\]?\\s*:?\\s*(x\\s*\\d+|\\d+\\s*р(аза)?)?\\s*$`, 'i');
const LABEL_HEAD = new RegExp(`^\\[?\\s*((?:${LABEL_WORDS})\\s*\\d*)\\s*\\]?\\s*:\\s*(.*)$`, 'i');

/** Строка-мусор со страницы: «Показать аккорды», «Тональность», разделители. */
const JUNK_LINE = /^(показать|скрыть|транспон|тональност|аппликатур|автопрокрутк|печать|распечат|поделиться|скачать|аккорды(\s+(для|к|песни))?\s*:?\s*$|комментари|добавить|смотреть|видео|разбор|capo|каподастр|tuning|строй|бой|перебор|ритм|strumming)/i;

/** Служебные строки сайта. Сильные слова — убираем строку всегда (если она короткая);
 *  слабые (бывают и в песнях: «на бешеной скорости») — только в служебном виде:
 *  с цифрами, двоеточием или из 1–3 слов («Скорость: 2», «Скорость прокрутки»). */
const JUNK_STRONG = /(прокрут|автоскрол|autoscroll|шрифт|font\s*size|транспонир|transpose|аппликатур|диаграмм|в\s+избранное|подписаться|распечатать)/i;
const JUNK_WEAK = /(скорост|speed|тональност|размер|просмотр|рейтинг)/i;
const isServiceLine = (t: string) =>
  t.length <= 60 && (JUNK_STRONG.test(t) || (JUNK_WEAK.test(t) && (/[\d:]/.test(t) || t.split(/\s+/).length <= 3)));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const pushChord = (list: string[], c: string) => {
  const x = c.replace(/^[(|[]+|[)|\],.]+$/g, '');
  if (CHORD_TOKEN_RE.test(x) && !list.includes(x)) list.push(x);
};

export type Parsed = { key: string; lyrics: string; chordCount: number };

/** Строка аккордов из пар (колонка, аккорд): каждый аккорд на своём месте, между ними хотя бы пробел. */
function chordRow(items: { col: number; name: string }[]): string {
  let s = '';
  for (const { col, name } of items) {
    if (s.length < col) s += ' '.repeat(col - s.length);
    else if (s.length) s += ' ';
    s += name;
  }
  return s;
}

/** null — на странице не нашлось ничего похожего на песню.
 *  В тексте остаются строки аккордов над словами (как на сайте) — на экране песни их
 *  видно в режиме «Текст с аккордами»; в режиме «без аккордов» они скрыты. */
export function parsePage(g: PageGrab): Parsed | null {
  const chords: string[] = [];
  const seq = (g.chords || []).map((c) => c.trim());   // аккорды-элементы по порядку (вместо меток)
  let si = 0;
  seq.forEach((c) => pushChord(chords, c));

  let raw = (g.text || '').replace(/\r\n?/g, '\n').replace(/[   ]/g, ' ').replace(/\t/g, '    ');
  // Весь текст страницы: только кусок от первой до последней строки аккордов (+ хвост слов)
  if (g.source === 'body') raw = cutAroundChords(raw.split('\n')).join('\n');

  const out: string[] = [];
  const pushLabel = (name: string, rest: string) => {
    out.push(`[${cap(name.trim().replace(/\s+/g, ' '))}]`);
    if (rest.trim()) { rest.trim().split(/\s+/).forEach((w) => pushChord(chords, w)); out.push(rest.trim()); }
  };

  for (const line0 of raw.split('\n')) {
    let line = line0.replace(/\s+$/, '');
    let above = '';   // строка аккордов, собранная из меток/скобок этой строки
    if (line.includes(MARK)) {
      // Метки — места аккордов. Строка только из аккордов — аккорды на своих колонках
      // (с учётом длины предыдущих); аккорды посреди слов — строка аккордов над словами.
      const inText: { col: number; name: string }[] = [];
      let plain = '';
      let full = '';   // строка, как на сайте (метки снова заменены аккордами)
      for (const ch of line) {
        if (ch === MARK) {
          const name = seq[si++] || '';
          inText.push({ col: plain.length, name });
          full += name;
        } else { plain += ch; full += ch; }
      }
      const words = plain.replace(/[\s|\-–—.,:()x×\d}{]/g, '');
      if (!words) {
        // только аккорды (и «}x2», «|») — как на сайте, аккорды на своих местах
        if (full.trim()) out.push(full.replace(/\s+$/, ''));
        continue;
      }
      const head = full.trim().match(LABEL_HEAD);
      if (head && head[2] && isChordLine(head[2].replace(/[}{|]/g, ' '))) {
        // «Вступление: Am D F }x2 F» — подпись части и её аккорды
        pushLabel(head[1], head[2]);
        continue;
      }
      above = chordRow(inText.filter((x) => x.name));
      line = plain.replace(/\s+$/, '');
    }
    const t = line.trim();
    if (!t) { out.push(''); continue; }
    // «Вступление: Am C Dm G» / «Припев:» / «[Куплет 2]»
    const head = t.match(LABEL_HEAD);
    if (head && (!head[2] || isChordLine(head[2]))) { pushLabel(head[1], head[2] || ''); continue; }
    if (LABEL_LINE.test(t)) { out.push(`[${cap(t.replace(/[[\]:]/g, '').trim())}]`); continue; }
    if (isChordLine(t)) { t.split(/\s+/).forEach((w) => pushChord(chords, w)); out.push(line); continue; }
    if (JUNK_LINE.test(t) || /^[\d\s.,:;|/\\\-–—_=+*#()]+$/.test(t)) continue;
    if (isServiceLine(t)) continue;
    // Аккорды прямо в строке: «[Am]Тёплое [C]место» — в строку аккордов над словами
    let lyric = line;
    if (/\[[A-H][^\]\s]{0,10}\]/.test(line)) {
      const items: { col: number; name: string }[] = [];
      let plain = '';
      line.replace(/\[([A-H][^\]\s]{0,10})\]|([\s\S])/g, (m, c: string | undefined, ch: string | undefined) => {
        if (c && CHORD_TOKEN_RE.test(c)) { pushChord(chords, c); items.push({ col: plain.length, name: c }); } else plain += c ? m : ch;
        return m;
      });
      if (items.length) { above = chordRow(items); lyric = plain; }
    }
    if (above.trim()) out.push(above);
    out.push(lyric.replace(/\s+$/, ''));
  }

  // Отступы: строка аккордов и строка слов под ней сдвигаются вместе — слова с начала строки
  for (let i = 0; i < out.length; i++) {
    const l = out[i];
    if (!l.trim() || /^\[.+\]$/.test(l)) { out[i] = l.trim(); continue; }
    if (isChordLine(l)) {
      const nx = out[i + 1];
      if (nx && nx.trim() && !isChordLine(nx) && !/^\[.+\]$/.test(nx.trim())) {
        const ind = Math.min(nx.length - nx.trimStart().length, l.length - l.trimStart().length);
        out[i] = l.slice(ind);
        out[i + 1] = nx.slice(ind).replace(/^\s+/, '');
        i++;
      } else out[i] = l.trim();
      continue;
    }
    out[i] = l.trim().replace(/\s{2,}/g, ' ');
  }

  // Подписи, под которыми ничего нет (ни слов, ни аккордов) — убираем
  const lines: string[] = [];
  for (let i = 0; i < out.length; i++) {
    const l = out[i];
    if (/^\[.+\]$/.test(l)) {
      let j = i + 1;
      while (j < out.length && !out[j]) j++;
      if (j >= out.length || /^\[.+\]$/.test(out[j])) continue;
    }
    lines.push(l);
  }

  const text = lines.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n+|\n+$/g, '');
  const words = lines.filter((l) => l && !/^\[.+\]$/.test(l) && !isChordLine(l));
  if (words.length < 2) return null;
  return { key: chords.slice(0, 16).join(' - '), lyrics: text, chordCount: chords.length };
}

/** На странице без блока с аккордами берём кусок от первой до последней строки аккордов. */
function cutAroundChords(lines: string[]): string[] {
  const idx: number[] = [];
  lines.forEach((l, i) => { if (l.trim() && isChordLine(l)) idx.push(i); });
  if (idx.length < 3) return [];
  let from = idx[0];
  if (from > 0 && LABEL_LINE.test(lines[from - 1].trim())) from--;
  let to = idx[idx.length - 1];
  for (let k = 0, j = to + 1; j < lines.length && k < 2; j++) { if (lines[j].trim()) { to = j; k++; } else break; }
  return lines.slice(from, to + 1);
}

// \b в JS не видит русских букв — границы слова описаны явно
const L = 'A-Za-zА-Яа-яЁё';
const JUNK_WORDS = new RegExp(`(^|[^${L}])(аккорды|аккорд|chords?|tabs?|табы|текст\\s+песни|текст|слова|lyrics|для\\s+гитары|на\\s+гитаре|разбор|ukulele|official|ver\\.?\\s*\\d*)(?=[^${L}]|$)`, 'gi');
const stripJunk = (s: string) => s.replace(JUNK_WORDS, '$1 ').replace(/\(\s*\)|\[\s*\]/g, ' ');

function tidy(s: string): string {
  const t = stripJunk(s).replace(/[«»"“”]/g, '').replace(/\s{2,}/g, ' ').trim().replace(/[\s,:;(-]+$/, '');
  return t.length > 3 && t === t.toUpperCase() && /[A-ZА-ЯЁ]/.test(t) ? t.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase()) : t;
}

/** Название и исполнитель по сайту или заголовку страницы («Кино - Группа крови, аккорды»,
 *  «Song Chords by Artist»). hint — что спросить у каталога Apple. */
export function guessFromHeading(g: PageGrab): { title: string; artist: string; hint: string; fromSite: boolean } {
  if (g.title) return { title: g.title, artist: g.artist, hint: `${g.artist} ${g.title}`.trim(), fromSite: true };
  const heads = [g.h1, g.og, g.docTitle].map((h) => (h || '').trim()).filter(Boolean);
  for (const h0 of heads) {
    const h = h0.split(/\s+[|@]\s+/)[0];               // «… | Сайт», «… @ Ultimate-Guitar.Com»
    const by = h.match(/^(.*?)\s+(?:chords|tab|tabs|ukulele chords)?\s*by\s+(.+)$/i);
    if (by) return { title: tidy(by[1]), artist: tidy(by[2]), hint: tidy(`${by[2]} ${by[1]}`), fromSite: false };
    const parts = stripJunk(h).split(/\s+[-–—]\s+/).map(tidy).filter(Boolean);
    if (parts.length >= 2) return { artist: parts[0], title: parts[1], hint: `${parts[0]} ${parts[1]}`, fromSite: false };
  }
  return { title: '', artist: '', hint: tidy((heads[0] || '').split(/\s+[|@]\s+/)[0]), fromSite: false };
}

/** Найденное — в поля формы. Если название и исполнитель точные — ставим их; иначе
 *  только в пустые поля (заголовок страницы бывает с мусором). */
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
