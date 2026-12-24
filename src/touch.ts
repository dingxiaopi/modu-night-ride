// Touch controls: a floating stick on the left, buttons on the right, drag elsewhere to look round.

export interface Stick { f: number; s: number }
export const isTouch = matchMedia('(hover: none) and (pointer: coarse)').matches;

/** `press`/`release` take key codes, so the buttons share the keyboard's paths. */
export function touchControls(o: { press(code: string): void; release(code: string): void; look(dx: number, dy: number): void }): Stick {
  const stick: Stick = { f: 0, s: 0 }, root = document.createElement('div'), pad = document.createElement('div'), knob = document.createElement('i');
  root.id = 'touch'; pad.id = 'pad'; pad.append(knob); root.append(pad);
  const R = 56;
  let left = -1, right = -1, ox = 0, oy = 0, lx = 0, ly = 0;
  const rest = () => { left = -1; stick.f = stick.s = 0; pad.style.cssText = ''; knob.style.transform = ''; };
  root.addEventListener('pointerdown', (e) => {
    if (e.target !== root && e.target !== pad && e.target !== knob) return;
    root.setPointerCapture(e.pointerId);
    if (e.clientX < innerWidth * 0.45 && left < 0) {
      left = e.pointerId; ox = e.clientX; oy = e.clientY;
      pad.style.cssText = `left:${ox - R}px;top:${oy - R}px;bottom:auto;opacity:1`;
    } else if (right < 0) { right = e.pointerId; lx = e.clientX; ly = e.clientY; }
  });
  root.addEventListener('pointermove', (e) => {
    if (e.pointerId === left) {
      const dx = e.clientX - ox, dy = e.clientY - oy, d = Math.hypot(dx, dy), k = d > R ? R / d : 1, dead = (v: number) => (Math.abs(v) < 0.14 ? 0 : v);
      stick.s = dead((dx * k) / R); stick.f = dead((-dy * k) / R);
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    } else if (e.pointerId === right) { o.look(e.clientX - lx, e.clientY - ly); lx = e.clientX; ly = e.clientY; }
  });
  const up = (e: PointerEvent) => { if (e.pointerId === left) rest(); if (e.pointerId === right) right = -1; };
  root.addEventListener('pointerup', up); root.addEventListener('pointercancel', up);
  for (const [code, label, cls] of [['Space', '刹车', 'big'], ['KeyE', '上下车', 'big'], ['KeyH', '喇叭', ''], ['KeyU', '改装', ''], ['KeyL', '灯光秀', ''], ['KeyR', '下雨', ''], ['KeyM', '地图', '']]) {
    const b = document.createElement('button');
    b.textContent = label; b.className = cls; b.dataset.code = code;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture(e.pointerId); o.press(code); });
    for (const t of ['pointerup', 'pointercancel'] as const) b.addEventListener(t, () => o.release(code));
    root.append(b);
  }
  addEventListener('blur', rest);
  document.body.classList.add('touching');
  document.body.append(root);
  return stick;
}
