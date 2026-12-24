// Original soundtrack for the trailer, synthesised from scratch: node scripts/film/music.mjs out.wav
import { writeFileSync } from 'node:fs';
const SR = 48000, BAR = 2.4, BEAT = BAR / 4, S16 = BAR / 16, BARS = 25, N = Math.round(SR * BAR * BARS);
const bus = () => [new Float32Array(N), new Float32Array(N)];
const dry = bus(), wet = bus(), duck = bus(); // duck: pads and bass, pushed down by the kick
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
function voice(t, dur, fn, { to = dry, g = 1, pan = 0, send = 0, a = 0.004, r = 0.05 } = {}) {
  const s = Math.round(t * SR), n = Math.round((dur + r) * SR), L = Math.cos((pan + 1) * Math.PI / 4) * g, R = Math.sin((pan + 1) * Math.PI / 4) * g;
  for (let i = Math.max(0, -s); i < n && s + i < N; i++) {
    const x = i / SR, e = Math.min(1, x / a) * (x > dur ? 1 - (x - dur) / r : 1), v = fn(x, i) * e;
    to[0][s + i] += v * L; to[1][s + i] += v * R;
    if (send) { wet[0][s + i] += v * L * send; wet[1][s + i] += v * R * send; }
  }
}
function lowpass(fn, cut, q = 0.8) { let l = 0, b = 0; return (x, i) => { const f = 2 * Math.sin(Math.PI * Math.min(0.22, cut(x) / SR)); for (let k = 0; k < 2; k++) { l += f * b * 0.5; b += f * 0.5 * (fn(x, i) - l - b / q); } return l; }; }
const saw = (f, ph = 0) => { let p = ph; const d = f / SR; return () => { p += d; if (p >= 1) p -= 1; let v = 2 * p - 1; if (p < d) { const u = p / d; v -= u + u - u * u - 1; } else if (p > 1 - d) { const u = (p - 1) / d; v -= u * u + u + u + 1; } return v; }; };
const stack = (f, det) => { const o = det.map((d, i) => saw(f * 2 ** (d / 1200), (i * 0.37) % 1)); return () => o.reduce((s, q) => s + q(), 0) / o.length; };

const kick = (t, g = 0.85) => voice(t, 0.26, (x) => Math.sin(2 * Math.PI * (46 * x + 9 * (1 - Math.exp(-x * 32)) / 2.6)) * Math.exp(-x * 9), { g, a: 0.001 });
const snare = (t, g = 0.36) => { let p = 0; voice(t, 0.2, (x) => { const n = rnd(), h = n - p; p = n; return h * 0.6 * Math.exp(-x * 19) + Math.sin(2 * Math.PI * 185 * x) * Math.exp(-x * 28) * 0.8; }, { g, a: 0.001, send: 0.35 }); };
const hat = (t, g = 0.1, d = 60, pan = 0.2) => { let p = 0, q = 0; voice(t, d < 30 ? 0.2 : 0.06, (x) => { const n = rnd(), h = n - 2 * p + q; q = p; p = n; return h * 0.4 * Math.exp(-x * d); }, { g, pan, a: 0.001 }); };
const bass = (t, m, d, g = 0.34) => { const o = stack(hz(m), [-6, 6]), f = hz(m - 12 < 24 ? m : m - 12); voice(t, d, lowpass((x) => o() * 0.8 + Math.sin(2 * Math.PI * f * x) * 0.7, (x) => 160 + 900 * Math.exp(-x * 11), 1.1), { to: duck, g }); };
const pad = (t, notes, d, g = 0.1, cut = 1100) => notes.forEach((m, i) => { for (const side of [-1, 1]) { const o = stack(hz(m), [-11 * side, 3, 9 * side]); voice(t, d, lowpass(o, (x) => cut * (0.6 + 0.4 * Math.min(1, x / d)), 0.7), { to: duck, g, pan: side * 0.7, a: 0.35, r: 0.5, send: 0.5 }); } });
const pluck = (t, m, g = 0.13, pan = 0, send = 0.6) => { const f = hz(m); voice(t, 0.8, (x) => (Math.sin(2 * Math.PI * f * x + 1.6 * Math.exp(-x * 9) * Math.sin(2 * Math.PI * f * 3 * x)) + 0.3 * Math.sin(4 * Math.PI * f * x) * Math.exp(-x * 8)) * Math.exp(-x * 5.2), { g, pan, a: 0.002, send }); };
const lead = (t, m, d, g = 0.12) => { let ph = 0; const f = hz(m); voice(t, d, lowpass((x) => { ph += (f * (1 + 0.005 * Math.sin(2 * Math.PI * 5.2 * x) * Math.min(1, x * 3))) / SR; const p = ph % 1; return (p < 0.5 ? 1 : -1) * 0.5 + (2 * p - 1) * 0.5; }, (x) => 2300 - 700 * Math.min(1, x), 0.9), { g, send: 0.7, a: 0.015, r: 0.12 }); };
const noise = (t, d, shape, cut, g, send = 0.3) => { for (const pan of [-0.7, 0.7]) voice(t, d, lowpass(() => rnd(), cut, 1), { g, pan, send, a: 0.01, r: 0.1 }); void shape; };
const boom = (t, g = 0.7) => { voice(t, 1.6, (x) => Math.sin(2 * Math.PI * (34 * x + 1.6 * (1 - Math.exp(-x * 9)))) * Math.exp(-x * 2.4), { g, a: 0.002 }); voice(t, 1.4, lowpass(() => rnd(), (x) => 5000 * Math.exp(-x * 3) + 200), { g: g * 0.35, a: 0.002, send: 0.8 }); };
const rise = (t, d, g = 0.16) => { for (const pan of [-0.6, 0.6]) { const f = lowpass(() => rnd(), (x) => 300 + 6500 * (x / d) ** 2, 1.4); voice(t, d, (x, i) => f(x, i) * (x / d) ** 2, { g, pan, send: 0.3, r: 0.02 }); } };
const at = (b, s = 0) => b * BAR + s * S16;

// Am, F, C, G in a pentatonic mood
const CH = [[57, 60, 64, 71], [53, 57, 60, 67], [48, 55, 64, 67], [55, 59, 62, 69]], ROOT = [33, 29, 36, 31];
const ARP = [0, 2, 1, 3, 2, 1, 3, 2];
const TUNE = [[[0, 76, 3], [3, 74, 1], [4, 72, 2], [6, 69, 6], [12, 72, 2], [14, 74, 2]], [[0, 76, 4], [4, 79, 2], [6, 76, 6], [12, 74, 4]], [[0, 72, 3], [3, 74, 1], [4, 76, 4], [8, 79, 4], [12, 81, 4]], [[0, 79, 4], [4, 76, 2], [6, 74, 8]]];
function drums(b, k = 1) { for (let s = 0; s < 16; s += 4) kick(at(b, s), 0.85 * k); snare(at(b, 4), 0.36 * k); snare(at(b, 12), 0.36 * k); for (let s = 0; s < 16; s++) hat(at(b, s), (s % 4 === 2 ? 0.17 : 0.07) * k, s % 4 === 2 ? 26 : 70, s % 2 ? 0.35 : -0.2); }
for (let b = 0; b < BARS; b++) {
  const c = CH[b % 4], r = ROOT[b % 4], chase = b >= 13 && b < 16, calm = b < 4 || b === 11 || b === 12 || b === 18 || b >= 23, big = b >= 19 && b < 22;
  if (chase) {
    const n = [33, 33, 29][b - 13]; pad(at(b), [57, 60, 63 + (b === 15 ? 1 : 0)], BAR - 0.05, 0.07, 1500);
    for (let s = 0; s < 16; s++) bass(at(b, s), n + (s % 8 === 6 ? 12 : s % 8 === 7 ? 10 : 0), S16 * 0.7, 0.36);
    drums(b); if (b === 15) for (let s = 8; s < 16; s++) snare(at(b, s), 0.1 + s * 0.017);
    for (let s = 0; s < 16; s += 3) pluck(at(b, s), 81 - (s % 2) * 5, 0.08, 0.5);
    continue;
  }
  if (b < 24) pad(at(b), c, BAR, calm ? 0.12 : 0.1, b < 2 ? 700 : big ? 2600 : 1300);
  if (b >= 1 && b < 24) for (let s = 0; s < 16; s += b < 4 || b === 18 ? 2 : 1) pluck(at(b, s), c[ARP[(s >> (b < 4 ? 1 : 0)) % 8]] + 12 + (big && s % 8 > 5 ? 12 : 0), b < 4 ? 0.1 : 0.075, s % 2 ? 0.55 : -0.55);
  if (b >= 2 && b < 4) for (let s = 0; s < 16; s += 8) kick(at(b, s), 0.5);
  if (b >= 4 && !calm) { drums(b, b < 6 ? 0.8 : 1); for (const s of [0, 3, 6, 8, 11, 14]) bass(at(b, s), r + (s === 14 ? 12 : 0), S16 * 1.8); }
  if (b === 11 || b === 12 || b === 18) { kick(at(b), 0.7); kick(at(b, 8), 0.5); bass(at(b), r, BAR * 0.9, 0.24); for (let s = 2; s < 16; s += 4) hat(at(b, s), 0.1, 30); }
  if ((b >= 6 && b < 11) || b === 16 || b === 17 || (b >= 19 && b < 23)) for (const [s, m, l] of TUNE[b % 4]) { lead(at(b, s), m, l * S16 * 0.92, big ? 0.13 : 0.1); if (big || b === 16 || b === 17) pluck(at(b, s), m + 12, 0.09, 0.2); }
}
for (const m of [45, 57, 60, 64, 71, 76]) pluck(at(23), m, 0.16, 0, 1);
pad(at(24), [57, 60, 64, 71], BAR * 0.6, 0.1, 900); for (const [s, m] of [[0, 76], [4, 81], [8, 88]]) pluck(at(24, s), m, 0.14, 0, 1);
for (const [b, l] of [[2, 1.2], [4, 1.2], [6, 1.2], [13, 1.2], [16, 0.8], [19, 1.6]]) rise(at(b) - l, l);
for (const b of [2, 6, 13, 16, 19, 22]) boom(at(b), b === 6 ? 0.5 : 0.7);
// ---- effects tied to the picture
{ const w = lowpass(() => rnd(), (x) => 380 + 160 * Math.sin(x * 1.3)); voice(0, 9, (x, i) => w(x, i) * (0.7 + 0.3 * Math.sin(x * 0.9)), { g: 0.16, a: 1.2, r: 1 }); } // river
for (const [t, g] of [[0.7, 0.16]]) { const o = stack(98, [-5, 5]), o2 = stack(147, [-4, 4]); voice(t, 1.7, lowpass(() => o() + o2() * 0.6, () => 520), { g, pan: -0.4, a: 0.2, r: 0.5, send: 0.9 }); } // ship
for (const s of [0, 0.22]) voice(at(5, 4) + s, 0.12, (x) => Math.sin(2 * Math.PI * 1180 * x) * 0.6 + Math.sin(2 * Math.PI * 1475 * x) * 0.4, { g: 0.09, pan: 0.3, send: 0.3 }); // horn
{ let p = 0; voice(at(13), BAR * 3 - 0.3, (x) => { const f = 640 + 380 * (0.5 - 0.5 * Math.cos(2 * Math.PI * x * 0.62)); p += f / SR; return Math.tanh(2 * Math.sin(2 * Math.PI * p)); }, { g: 0.05, pan: -0.35, a: 0.4, r: 0.3, send: 0.6 }); } // siren
const PAID = Number(process.env.PAID ?? 0.4);
for (const [d, m] of [[0, 88], [0.09, 93]]) voice(at(18) + PAID + d, 0.7, (x) => (Math.sin(2 * Math.PI * hz(m) * x) + 0.4 * Math.sin(2 * Math.PI * hz(m) * 2.76 * x) * Math.exp(-x * 9)) * Math.exp(-x * 6), { g: 0.2, a: 0.001, send: 0.6 }); // order paid

// ---- mix: pump, echo, reverb, soft clip
for (let i = 0; i < N; i++) {
  const t = i / SR, b = Math.floor(t / BAR), on = b >= 4 && b < 23 && b !== 11 && b !== 12 && b !== 18, k = on ? 1 - 0.55 * Math.exp(-(t % BEAT) * 9) : 1;
  for (const c of [0, 1]) dry[c][i] += duck[c][i] * k;
}
const D = Math.round(S16 * 3 * SR);
for (let i = D; i < N; i++) { wet[0][i] += wet[1][i - D] * 0.34; wet[1][i] += wet[0][i - D] * 0.34; }
const rev = [0, 1].map((c) => {
  const out = new Float32Array(N);
  for (const d of [1687, 1601, 2053, 2251, 2399, 2731]) { const n = d + c * 37, buf = new Float32Array(n); let lp = 0; for (let i = 0; i < N; i++) { const j = i % n, y = buf[j]; lp += (y - lp) * 0.45; buf[j] = wet[c][i] + lp * 0.86; out[i] += y / 6; } }
  for (const n of [347, 113]) { const buf = new Float32Array(n); for (let i = 0; i < N; i++) { const j = i % n, y = buf[j], x = out[i]; buf[j] = x + y * 0.6; out[i] = y - x * 0.6; } }
  return out;
});
const pcm = Buffer.alloc(44 + N * 4); let peak = 0;
for (let i = 0; i < N; i++) { const t = i / SR, f = Math.min(1, t / 0.3, (BARS * BAR - t) / 1.4); for (const c of [0, 1]) { const v = Math.tanh((dry[c][i] + rev[c][i] * 0.5 + wet[c][i] * 0.12) * 0.85) * f; peak = Math.max(peak, Math.abs(v)); pcm.writeInt16LE(Math.round(v * 32000), 44 + i * 4 + c * 2); } }
pcm.write('RIFF', 0); pcm.writeUInt32LE(36 + N * 4, 4); pcm.write('WAVEfmt ', 8); pcm.writeUInt32LE(16, 16); pcm.writeUInt16LE(1, 20); pcm.writeUInt16LE(2, 22); pcm.writeUInt32LE(SR, 24); pcm.writeUInt32LE(SR * 4, 28); pcm.writeUInt16LE(4, 32); pcm.writeUInt16LE(16, 34); pcm.write('data', 36); pcm.writeUInt32LE(N * 4, 40);
writeFileSync(process.argv[2] ?? 'music.wav', pcm); console.log('peak', peak.toFixed(3), 'seconds', (N / SR).toFixed(2));
