// Обёртка над localStorage: не падает, если данных нет или память переполнена

import { toast } from './dom.js';

export function load(key, fallback) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value instanceof Set ? [...value] : value));
    return true;
  } catch {
    // Чаще всего — закончилось место (~5 МБ) из-за больших картинок
    toast('⚠️ Не хватает памяти — попробуйте фото поменьше');
    return false;
  }
}

export function remove(key) {
  try { localStorage.removeItem(key); } catch {}
}
