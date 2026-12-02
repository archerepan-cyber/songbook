import type { ImagePickerAsset } from 'expo-image-picker';

/** GIF ли выбранная картинка (по типу или по имени файла). */
function isGif(a: ImagePickerAsset): boolean {
  if (a.mimeType?.toLowerCase() === 'image/gif') return true;
  return /\.gif$/i.test(a.fileName || '') || /\.gif(\?|$)/i.test(a.uri || '');
}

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
 * Поле base64 у пикера — всегда JPEG (у GIF остаётся только первый кадр),
 * поэтому GIF берём из самого файла, как сайт: анимация сохраняется.
 */
export async function pickedImageUri(a: ImagePickerAsset): Promise<string | null> {
  if (isGif(a)) {
    try {
      const b64 = await fileBase64(a.uri);
      if (b64) return `data:image/gif;base64,${b64}`;
    } catch {}
  }
  return a.base64 ? `data:image/jpeg;base64,${a.base64}` : null;
}
