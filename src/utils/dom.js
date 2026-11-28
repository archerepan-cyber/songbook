// Мелкие помощники для работы со страницей

export const $ = (id) => document.getElementById(id);

/** Экранирует текст перед вставкой в HTML (включая кавычки — для атрибутов). */
export function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

let toastTimer;
export function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

/** 1 песня, 2 песни, 5 песен, 21 песня… */
export function pluralSongs(n) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} песня`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return `${n} песни`;
  return `${n} песен`;
}

export function openSheet(id) { $(id).classList.add('open'); }
export function closeSheet(id) { $(id).classList.remove('open'); }
export function anySheetOpen() { return !!document.querySelector('.modal-bg.open'); }
