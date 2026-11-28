// Суфлёр: плавная автопрокрутка текста песни

import { $ } from '../utils/dom.js';

const PLAY_ICON = '<polygon points="5,3 19,12 5,21"/>';
const STOP_ICON = '<rect x="3" y="3" width="18" height="18" rx="2"/>';

let running = false;
let speed = 3;     // 1…10
let raf = 0, last = 0, acc = 0;

function setUi(on) {
  $('scPlayIcon').innerHTML = on ? STOP_ICON : PLAY_ICON;
  $('scPlayLbl').textContent = on ? 'Стоп' : 'Суфлёр';
  $('scbtn').classList.toggle('playing', on);
}

// Скорость как раньше: (speed × 0.08) px за каждые 30 мс, после 6 — × 0.10.
// Считаем по реальному времени кадра, поэтому прокрутка плавнее, чем на setInterval.
function frame(t) {
  if (!running) return;
  const dt = last ? Math.min(t - last, 100) : 16;
  last = t;
  acc += speed * (speed > 6 ? 0.10 : 0.08) * (dt / 30);
  const area = $('lscroll');
  if (acc >= 1) {
    const px = Math.floor(acc);
    area.scrollTop += px;
    acc -= px;
  }
  if (area.scrollTop >= area.scrollHeight - area.clientHeight - 1) { stopTeleprompter(); return; }
  raf = requestAnimationFrame(frame);
}

export function startTeleprompter() {
  running = true; last = 0; acc = 0;
  setUi(true);
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(frame);
}

export function stopTeleprompter() {
  running = false;
  cancelAnimationFrame(raf);
  setUi(false);
}

export const toggleTeleprompter = () => (running ? stopTeleprompter() : startTeleprompter());

export function changeSpeed(delta) {
  speed = Math.max(1, Math.min(10, speed + delta));
  $('scn').textContent = speed;
}
