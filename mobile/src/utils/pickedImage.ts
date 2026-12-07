import type { ImagePickerAsset } from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

/** GIF ли выбранная картинка (по типу или по имени файла). */
function isGif(a: ImagePickerAsset): boolean {
  if (a.mimeType?.toLowerCase() === 'image/gif') return true;
  return /\.gif$/i.test(a.fileName || '') || /\.gif(\?|$)/i.test(a.uri || '');
}

export const isGifAsset = isGif;

/** Читает файл как base64 (fetch + FileReader — без лишних библиотек). */
async function fileBase64(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
  const i = dataUrl.indexOf(',');
  return i >= 0 ? dataUrl.slice(i + 1) : '';
}

/**
 * Картинка из галереи → data:-адрес для сохранения.
 * Пикер отдаёт файл как есть (без base64 и пережатия — это и было долго на фото 12+ Мп),
 * а здесь он уменьшается до maxSide по длинной стороне и сжимается в JPEG.
 * GIF берём из самого файла, как сайт: анимация сохраняется.
 */
export async function pickedImageUri(
  a: ImagePickerAsset, maxSide = 600, square = false,
  crop?: { originX: number; originY: number; width: number; height: number },
): Promise<string | null> {
  if (isGif(a)) {
    try {
      const b64 = await fileBase64(a.uri);
      if (b64) return `data:image/gif;base64,${b64}`;
    } catch {}
  }
  try {
    const w = a.width || 0, h = a.height || 0;
    const ctx = ImageManipulator.manipulate(a.uri);
    // Обложка — квадрат из середины фото (вместо экрана обрезки iOS, который долго думает)
    if (crop) {
      // Квадрат, выбранный в своей рамке (CropModal)
      ctx.crop(crop);
      if (crop.width > maxSide) ctx.resize({ width: maxSide, height: maxSide });
    } else if (square && w && h && w !== h) {
      const side = Math.min(w, h);
      ctx.crop({ originX: Math.floor((w - side) / 2), originY: Math.floor((h - side) / 2), width: side, height: side });
      if (side > maxSide) ctx.resize({ width: maxSide, height: maxSide });
    } else if (Math.max(w, h) > maxSide) ctx.resize(w >= h ? { width: maxSide } : { height: maxSide });
    const img = await ctx.renderAsync();
    const res = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75, base64: true });
    if (res.base64) return `data:image/jpeg;base64,${res.base64}`;
  } catch {}
  return a.base64 ? `data:image/jpeg;base64,${a.base64}` : null;
}

/** Опции галереи: файл без base64 и без пережатия — открывается и отдаёт фото быстро. */
export const PICK_FAST = { mediaTypes: ['images'] as ['images'], quality: 1 };

/**
 * Неподвижный первый кадр GIF (с рамкой crop, в долях), JPEG ~side px — для песен плейлиста.
 * '' — не получилось (тогда песни покажут сам GIF, как раньше).
 */
export async function gifStill(uri: string, crop?: { x: number; y: number; w: number; h: number }, side = 240): Promise<string> {
  try {
    const first = await ImageManipulator.manipulate(uri).renderAsync();
    const W = first.width, H = first.height;
    const ctx = ImageManipulator.manipulate(uri);
    if (crop && W && H) ctx.crop({ originX: Math.round(crop.x * W), originY: Math.round(crop.y * H), width: Math.round(crop.w * W), height: Math.round(crop.h * H) });
    else if (W && H && W !== H) { const s = Math.min(W, H); ctx.crop({ originX: Math.floor((W - s) / 2), originY: Math.floor((H - s) / 2), width: s, height: s }); }
    ctx.resize({ width: side, height: side });
    const img = await ctx.renderAsync();
    const res = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true });
    return res.base64 ? `data:image/jpeg;base64,${res.base64}` : '';
  } catch {
    return '';
  }
}
