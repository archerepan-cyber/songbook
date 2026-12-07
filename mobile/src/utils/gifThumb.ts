// Маленькая копия GIF-обложки для строк песен: весь GIF, ~320 px, с той же анимацией.
// Исходный GIF в каждой строке распаковывался целиком — при листании кончалась память и iOS закрывала приложение. Всё на чистом JS (gifuct-js + gifenc).

import { decompressFrame, parseGIF } from 'gifuct-js';
import { GIFEncoder, applyPalette, quantize } from 'gifenc';

const MAX_FRAMES = 60;

/** Отдать ход экрану (анимации, нажатия) между кусками работы. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function bytesToB64(bytes: Uint8Array): string {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + CH)));
  return btoa(s);
}

/** Метка GIF, по которому сделаны копии (Playlist.imgCopiesKey): другой GIF — переделать. */
export const copiesKey = (img: string) => `${img.length}:${img.slice(-48)}`;

/**
 * Маленькая копия всего GIF с анимацией (anim) и неподвижный первый кадр (still), без обрезки:
 * обрезку песни показывают «через окошко» (CoverImage с рамкой) — смена рамки видна сразу.
 * dataUri — data:image/gif;base64,…; side — длинная сторона копии. Не получилось — пустые строки.
 */
export async function gifCopies(dataUri: string, side = 320): Promise<{ anim: string; still: string; w: number; h: number }> {
  let still = '';
  try {
    const i = dataUri.indexOf(',');
    if (i < 0) return { anim: '', still: '', w: 0, h: 0 };
    const gif = parseGIF(b64ToBytes(dataUri.slice(i + 1)).buffer as ArrayBuffer);
    // Кадры распаковываем по одному, с передышками — экран не подвисает
    const raw = gif.frames.filter((f) => 'image' in f && f.image);
    if (!raw.length) return { anim: '', still: '', w: 0, h: 0 };
    const frames = { length: raw.length };
    const W = gif.lsd.width, H = gif.lsd.height;

    const k = Math.min(1, side / Math.max(W, H));
    const OW = Math.max(1, Math.round(W * k)), OH = Math.max(1, Math.round(H * k));

    // Кадры прореживаем, если их слишком много (задержки складываем)
    const step = Math.ceil(frames.length / MAX_FRAMES);

    const canvas = new Uint8ClampedArray(W * H * 4);
    const enc = GIFEncoder();
    let pendingDelay = 0;
    // Индексы пикселей исходника для каждой точки маленькой картинки (ближайший сосед)
    const map = new Int32Array(OW * OH);
    for (let y = 0; y < OH; y++) {
      const sy = Math.min(H - 1, Math.floor(((y + 0.5) * H) / OH));
      for (let x = 0; x < OW; x++) {
        const sx = Math.min(W - 1, Math.floor(((x + 0.5) * W) / OW));
        map[y * OW + x] = (sy * W + sx) * 4;
      }
    }

    for (let f = 0; f < frames.length; f++) {
      await breathe();
      const fr = decompressFrame(raw[f] as never, gif.gct, true);
      const { left, top, width, height } = fr.dims;
      const saved = fr.disposalType === 3 ? canvas.slice() : null;
      // Кадр поверх холста (прозрачные точки кадра холст не трогают)
      const p = fr.patch;
      for (let y = 0; y < height; y++) {
        const ty = top + y;
        if (ty < 0 || ty >= H) continue;
        for (let x = 0; x < width; x++) {
          const tx = left + x;
          if (tx < 0 || tx >= W) continue;
          const si = (y * width + x) * 4;
          if (p[si + 3] === 0) continue;
          const di = (ty * W + tx) * 4;
          canvas[di] = p[si]; canvas[di + 1] = p[si + 1]; canvas[di + 2] = p[si + 2]; canvas[di + 3] = 255;
        }
      }
      pendingDelay += fr.delay || 100;
      if (f % step === 0 || f === frames.length - 1) {
        const rgba = new Uint8Array(OW * OH * 4);
        for (let q = 0; q < OW * OH; q++) {
          const s = map[q];
          const a = canvas[s + 3];
          rgba[q * 4] = a ? canvas[s] : 0;
          rgba[q * 4 + 1] = a ? canvas[s + 1] : 0;
          rgba[q * 4 + 2] = a ? canvas[s + 2] : 0;
          rgba[q * 4 + 3] = 255;
        }
        const palette = quantize(rgba, 256);
        const idx = applyPalette(rgba, palette);
        if (!still) {
          const one = GIFEncoder();
          one.writeFrame(idx, OW, OH, { palette });
          one.finish();
          still = `data:image/gif;base64,${bytesToB64(one.bytes())}`;
        }
        enc.writeFrame(idx, OW, OH, { palette, delay: pendingDelay });
        pendingDelay = 0;
      }
      // Что сделать с кадром после показа
      if (fr.disposalType === 2) {
        for (let y = 0; y < height; y++) {
          const ty = top + y;
          if (ty < 0 || ty >= H) continue;
          for (let x = 0; x < width; x++) {
            const tx = left + x;
            if (tx < 0 || tx >= W) continue;
            canvas[(ty * W + tx) * 4 + 3] = 0;
          }
        }
      } else if (saved) canvas.set(saved);
    }
    enc.finish();
    return { anim: `data:image/gif;base64,${bytesToB64(enc.bytes())}`, still, w: W, h: H };
  } catch {
    return { anim: '', still: '', w: 0, h: 0 };
  }
}
