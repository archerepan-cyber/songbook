/** Осветляет hex-цвет на amount единиц по каждому каналу. */
export function lighten(hex, amount) {
  const ch = (i) => Math.min(255, parseInt(hex.slice(i, i + 2), 16) + amount);
  return '#' + [ch(1), ch(3), ch(5)].map((v) => v.toString(16).padStart(2, '0')).join('');
}
