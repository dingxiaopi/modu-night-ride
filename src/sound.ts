// All sound is synthesised: engine, siren, horn, footsteps, tyres, river, ships and the Custom House bells.

export interface SoundState {
  /** Speed of the vehicle being driven, or null on foot. */
  drive: { v: number; type: 'bike' | 'electric' | 'petrol'; skid: boolean } | null;
  walk: number;          // walking speed in m/s
  siren: number;         // 0..1
  river: number;         // 0..1, closeness to the water
  rain: number;          // 0..1
  bells: number;         // 0..1, closeness to the Custom House
}

// Westminster quarters in E major, the tune of the Custom House clock when it was built.
const N = { g: 415.3, f: 369.99, e: 329.63, b: 246.94 };
const Q1 = [N.g, N.f, N.e, N.b], Q2 = [N.e, N.g, N.f, N.b], Q3 = [N.e, N.f, N.g, N.e], Q4 = [N.g, N.e, N.f, N.b], Q5 = [N.b, N.f, N.g, N.e];
const QUARTERS = [[Q2, Q3, Q4, Q5], [Q1], [Q2, Q3], [Q4, Q5, Q1]]; // by quarter: hour, 15, 30, 45

export function createSound() {
  const ac = new AudioContext(), out = ac.createGain(), squash = ac.createDynamicsCompressor();
  out.connect(squash).connect(ac.destination);
  let muted = false, stride = 0, bells = 0, river = 0, rung = Math.floor(Date.now() / 900000), nextShip = 25, clock = 0;

  // four seconds of looping noise feeds everything that hisses, rumbles or thumps
  const noise = ac.createBuffer(1, ac.sampleRate * 4, ac.sampleRate), data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const hiss = (type: BiquadFilterType, freq: number, q = 0.7) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = 0;
    s.connect(f).connect(g).connect(out); s.start(0, Math.random() * 4);
    return { f, g: g.gain };
  };
  const tone = (type: OscillatorType, cut: number) => {
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain();
    o.type = type; f.frequency.value = cut; g.gain.value = 0; o.connect(f).connect(g).connect(out); o.start();
    return { o: o.frequency, g: g.gain };
  };
  const engine = tone('sawtooth', 420), siren = tone('triangle', 6000);
  const city = hiss('lowpass', 170), wind = hiss('bandpass', 700, 0.5), lapping = hiss('bandpass', 480, 0.9), tyres = hiss('bandpass', 1500, 2.5), patter = hiss('highpass', 2400, 0.4), drum = hiss('bandpass', 620, 0.6);

  /** One decaying partial. */
  const ping = (freq: number, at: number, gain: number, decay: number, type: OscillatorType = 'sine') => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(gain, at + 0.008); g.gain.exponentialRampToValueAtTime(1e-4, at + decay);
    o.connect(g).connect(out); o.start(at); o.stop(at + decay);
  };
  const thump = (freq: number, gain: number, decay: number) => {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), t = ac.currentTime;
    s.buffer = noise; f.frequency.value = freq; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(1e-4, t + decay);
    s.connect(f).connect(g).connect(out); s.start(t, Math.random() * 3); s.stop(t + decay);
  };
  const blast = (freqs: number[], cut: number, gain: number, len: number, type: OscillatorType = 'sawtooth') => {
    const t = ac.currentTime, f = ac.createBiquadFilter(), g = ac.createGain();
    f.frequency.value = cut; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + len * 0.8); g.gain.linearRampToValueAtTime(0, t + len);
    f.connect(g).connect(out);
    for (const q of freqs) { const o = ac.createOscillator(); o.type = type; o.frequency.value = q; o.connect(f); o.start(t); o.stop(t + len); }
  };
  const bell = (freq: number, at: number, gain: number) => { for (const [k, g, d] of [[0.5, 0.5, 5], [1, 1, 4], [1.19, 0.45, 2.6], [1.5, 0.25, 2], [2, 0.5, 1.8], [2.74, 0.2, 0.9]]) ping(freq * k, at, gain * g, d); };
  /** Rings the given quarter (0 = the hour, followed by its strokes). */
  function chime(quarter: number, hour: number) {
    const loud = 0.16 * bells;
    if (loud < 0.004) return;
    let t = ac.currentTime + 0.1;
    for (const phrase of QUARTERS[quarter]) { phrase.forEach((f, i) => bell(f, t + i * 0.75, loud)); t += 3.8; }
    if (quarter === 0) for (let i = 0; i < (hour % 12 || 12); i++) bell(N.e / 2, t + 0.8 + i * 2.2, loud * 1.5);
  }

  return {
    chime,
    horn(bike: boolean) { if (bike) blast([1180, 1490], 2600, 0.05, 0.28, 'square'); else blast([392, 494], 1500, 0.09, 0.45); },
    /** Two strokes of a tram's bell; `near` 0..1. */
    ding(near: number) { const t = ac.currentTime; for (const d of [0, 0.34]) for (const [k, g, len] of [[1, 1, 1.3], [2.76, 0.45, 0.7], [5.4, 0.2, 0.3]]) ping(1320 * k, t + d, 0.09 * near * g, len); },
    crash(force: number) { const k = Math.min(1, force / 18); thump(240 + 500 * k, 0.25 + 0.6 * k, 0.25 + 0.35 * k); if (k > 0.35) thump(3800, 0.16 * k, 0.5); },
    pickup() { const t = ac.currentTime; ping(784, t, 0.09, 0.35); ping(1175, t + 0.11, 0.09, 0.5); },
    cash() { const t = ac.currentTime; [1047, 1319, 1568, 2093].forEach((f, i) => ping(f, t + i * 0.085, 0.085, 0.55)); },
    late() { const t = ac.currentTime; ping(392, t, 0.1, 0.4, 'triangle'); ping(294, t + 0.2, 0.1, 0.7, 'triangle'); },
    mute() { muted = !muted; out.gain.setTargetAtTime(muted ? 0 : 1, ac.currentTime, 0.05); return muted; },
    pause(off: boolean) { void (off ? ac.suspend() : ac.resume()); },
    update(s: SoundState, dt: number) {
      const t = ac.currentTime, set = (p: AudioParam, v: number, tc = 0.1) => p.setTargetAtTime(v, t, tc), d = s.drive, v = Math.abs(d?.v ?? 0);
      clock += dt; bells = s.bells; river = s.river;
      set(engine.o, d?.type === 'bike' ? 160 + v * 16 : d?.type === 'electric' ? 95 + v * 13 : 42 + (v % 13) * 7 + v * 1.5, 0.06);
      set(engine.g, !d ? 0 : d.type === 'bike' ? 0.015 : d.type === 'electric' ? 0.012 + v * 0.0006 : 0.07);
      set(siren.o, 760 + Math.sin(clock * 5) * 260, 0.03);
      set(siren.g, 0.05 * s.siren);
      set(city.g, 0.11, 0.5);
      set(wind.g, Math.min(0.09, v * v * 0.00012), 0.2);
      set(lapping.g, river * (0.018 + 0.016 * Math.sin(clock * 0.9) * Math.sin(clock * 0.37 + 1)), 0.3);
      set(patter.g, 0.034 * s.rain, 0.6); set(drum.g, 0.05 * s.rain, 0.6);
      set(tyres.g, d?.skid ? Math.min(0.14, v * 0.008) : 0, 0.05);
      if (s.walk > 0.3) { stride += (s.walk * dt) / (s.walk > 4 ? 1.35 : 0.78); if (stride >= 1) { stride %= 1; thump(520 + Math.random() * 260, s.walk > 4 ? 0.1 : 0.055, 0.07); } } else stride = 0.7;
      if ((nextShip -= dt) < 0) { nextShip = 60 + Math.random() * 70; if (river > 0.15) blast([98, 123.5], 420, 0.05 + 0.07 * river, 2.6); }
      const quarter = Math.floor(Date.now() / 900000);
      if (quarter !== rung) { rung = quarter; const now = new Date(); chime(Math.floor(now.getMinutes() / 15), now.getHours()); }
    },
  };
}
