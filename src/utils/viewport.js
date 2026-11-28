// На экране песни разрешаем масштаб страницы, на остальных — запрещаем.
// (Авто-зум iOS при фокусе на поле больше не нужно гасить: все поля теперь 16px.)

const BASE = 'width=device-width, initial-scale=1.0, viewport-fit=cover, interactive-widget=resizes-content';

export function setViewport({ zoomable = false } = {}) {
  const meta = document.querySelector('meta[name=viewport]');
  if (meta) meta.setAttribute('content', zoomable ? BASE : `${BASE}, maximum-scale=1.0`);
}
