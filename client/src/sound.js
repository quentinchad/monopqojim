// Bruitages du jeu, synthétisés avec la Web Audio API (aucun fichier son à charger).
// Réglages par joueur (activé / volume) mémorisés dans le navigateur.
import { useEffect, useState } from 'react';

const read = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } };

let enabled = read('mq_sound', '1') === '1';
let volume = Math.max(0, Math.min(1, +read('mq_volume', '0.7') || 0.7));
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn({ enabled, volume }));

let ctx = null;
let master = null;
let noiseBuf = null;

function audio() {
  if (!enabled) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = volume;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

// les navigateurs n'autorisent le son qu'après une interaction de l'utilisateur
if (typeof window !== 'undefined') {
  const unlock = () => { if (enabled) audio(); };
  window.addEventListener('pointerdown', unlock, { capture: true });
  window.addEventListener('keydown', unlock, { capture: true });
}

export function setSoundEnabled(on) {
  enabled = !!on;
  write('mq_sound', enabled ? '1' : '0');
  if (ctx) {
    if (enabled) ctx.resume().catch(() => {});
    else ctx.suspend().catch(() => {});
  }
  if (enabled) audio();
  notify();
}

export function setSoundVolume(v) {
  volume = Math.max(0, Math.min(1, +v));
  write('mq_volume', String(volume));
  if (master) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
  notify();
}

export function useSoundSettings() {
  const [s, setS] = useState({ enabled, volume });
  useEffect(() => { listeners.add(setS); return () => listeners.delete(setS); }, []);
  return s;
}

// ---------- primitives ----------
// Toutes acceptent `at` (décalage en secondes) et `out` (bus de sortie, sinon le volume général).

function env(g, t, vol, attack, dur) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, vol), t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(attack + 0.01, dur));
}

function tone({ f, f2, dur = 0.2, type = 'sine', vol = 0.2, at = 0, attack = 0.005, lp, out }) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const o = a.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  const g = a.createGain();
  env(g, t, vol, attack, dur);
  let node = o;
  if (lp) { const fl = a.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
  node.connect(g).connect(out || master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise({ dur = 0.2, vol = 0.2, at = 0, attack = 0.005, type = 'bandpass', f = 1000, f2, q = 1, out }) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const s = a.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = true;
  const fl = a.createBiquadFilter();
  fl.type = type;
  fl.frequency.setValueAtTime(f, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
  fl.Q.value = q;
  const g = a.createGain();
  env(g, t, vol, attack, dur);
  s.connect(fl).connect(g).connect(out || master);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
}

const notes = (list, { step = 0.09, type = 'triangle', vol = 0.16, dur = 0.25, at = 0, out } = {}) =>
  list.forEach((f, i) => f && tone({ f, type, vol, dur, at: at + i * step, out }));

// Bus pour un son long (cinématique) : peut être coupé net quand on passe la scène
function bus() {
  const a = audio();
  if (!a) return { out: null, stop() {} };
  const g = a.createGain();
  g.connect(master);
  return {
    out: g,
    stop() {
      g.gain.setTargetAtTime(0, a.currentTime, 0.08);
      setTimeout(() => g.disconnect(), 600);
    },
  };
}

// Son continu dont on automatise filtre et volume (vent, réacteur…)
function drone({ at = 0, dur, vol, points, type = 'bandpass', q = 1, out, osc }) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + at;
  const src = osc ? a.createOscillator() : a.createBufferSource();
  if (osc) { src.type = osc; } else { src.buffer = noiseBuf; src.loop = true; }
  const fl = a.createBiquadFilter();
  fl.type = type;
  fl.Q.value = q;
  const g = a.createGain();
  // points : [temps relatif, fréquence, volume relatif]
  points.forEach(([pt, f, v], i) => {
    const param = osc ? src.frequency : fl.frequency;
    const gv = Math.max(0.0001, vol * v);
    if (i === 0) { param.setValueAtTime(f, t + pt); g.gain.setValueAtTime(gv, t + pt); }
    else { param.linearRampToValueAtTime(f, t + pt); g.gain.linearRampToValueAtTime(gv, t + pt); }
  });
  if (osc) fl.frequency.value = 900;
  src.connect(fl).connect(g).connect(out || master);
  src.start(t);
  src.stop(t + dur + 0.1);
}

// ---------- bruitages ----------
let lastStep = 0;

export const sfx = {
  dice() {
    for (let i = 0; i < 9; i++) {
      const at = i * 0.065 + Math.random() * 0.03;
      noise({ at, dur: 0.035, vol: 0.35, f: 2500 + Math.random() * 2500, q: 4 });
      tone({ at, f: 1600 + Math.random() * 1200, dur: 0.03, type: 'triangle', vol: 0.05 });
    }
    for (const at of [0.66, 0.72]) {
      noise({ at, dur: 0.05, vol: 0.5, f: 1800, q: 3 });
      tone({ at, f: 900, f2: 600, dur: 0.06, type: 'triangle', vol: 0.12 });
    }
  },
  step() {
    const now = performance.now();
    if (now - lastStep < 60) return;
    lastStep = now;
    tone({ f: 480 + Math.random() * 120, f2: 300, dur: 0.06, vol: 0.09, type: 'triangle' });
    noise({ dur: 0.03, vol: 0.06, type: 'highpass', f: 3000 });
  },
  coin() { tone({ f: 988, dur: 0.08, type: 'square', vol: 0.06, lp: 4000 }); tone({ f: 1319, dur: 0.35, type: 'square', vol: 0.06, at: 0.07, lp: 4000 }); },
  pay() { tone({ f: 523, f2: 392, dur: 0.12, type: 'triangle', vol: 0.14 }); tone({ f: 392, f2: 262, dur: 0.18, type: 'triangle', vol: 0.12, at: 0.1 }); },
  buy() {
    noise({ dur: 0.05, vol: 0.25, f: 3500, q: 2 });
    tone({ f: 1568, dur: 0.5, vol: 0.1, at: 0.05 });
    tone({ f: 2093, dur: 0.6, vol: 0.08, at: 0.12 });
  },
  card() {
    noise({ dur: 0.28, vol: 0.22, type: 'bandpass', f: 900, f2: 6000, q: 0.8, attack: 0.04 });
    tone({ f: 660, dur: 0.2, vol: 0.06, at: 0.15 });
    tone({ f: 990, dur: 0.35, vol: 0.06, at: 0.24 });
  },
  yourTurn() { tone({ f: 784, dur: 0.5, vol: 0.14 }); tone({ f: 1175, dur: 0.8, vol: 0.12, at: 0.13 }); },
  build() {
    for (const at of [0, 0.17]) {
      noise({ at, dur: 0.06, vol: 0.45, type: 'lowpass', f: 700 });
      tone({ at, f: 190, f2: 90, dur: 0.09, vol: 0.3 });
    }
    tone({ f: 1046, dur: 0.3, vol: 0.06, at: 0.32 });
  },
  sell() { tone({ f: 330, f2: 220, dur: 0.15, type: 'triangle', vol: 0.12 }); sfx.coin(); },
  bid() { tone({ f: 1400, dur: 0.06, type: 'square', vol: 0.05, lp: 3000 }); },
  gavel() {
    for (const at of [0, 0.2, 0.4]) {
      noise({ at, dur: 0.05, vol: 0.45, f: 900, q: 2 });
      tone({ at, f: 320, f2: 200, dur: 0.08, type: 'triangle', vol: 0.22 });
    }
  },
  chime() { tone({ f: 660, dur: 0.35, vol: 0.14 }); tone({ f: 880, dur: 0.5, vol: 0.14, at: 0.14 }); },
  tradeDone() { notes([523, 659, 784, 1047], { step: 0.08, vol: 0.13 }); },
  refuse() { tone({ f: 196, f2: 140, dur: 0.35, type: 'sawtooth', vol: 0.1, lp: 700 }); },
  swap() {
    noise({ dur: 0.35, vol: 0.25, f: 400, f2: 3000, q: 1.5, attack: 0.1 });
    noise({ at: 0.35, dur: 0.35, vol: 0.25, f: 3000, f2: 400, q: 1.5, attack: 0.1 });
  },
  traffic() {
    tone({ f: 73, dur: 1.4, type: 'sawtooth', vol: 0.12, lp: 300, attack: 0.2 });
    tone({ f: 77.8, dur: 1.4, type: 'sawtooth', vol: 0.12, lp: 300, attack: 0.2 });
    for (const at of [0.1, 0.5, 0.9]) tone({ at, f: 110, f2: 55, dur: 0.18, vol: 0.25 });
  },
  pot() { for (let i = 0; i < 10; i++) tone({ at: i * 0.06 + Math.random() * 0.03, f: 1300 + Math.random() * 1300, dur: 0.18, type: 'square', vol: 0.035, lp: 5000 }); },
  goulag() {
    for (const at of [0, 0.14, 0.3]) {
      for (const m of [1, 2.76, 5.4]) tone({ at, f: 420 * m, dur: 0.25, vol: 0.05 });
      noise({ at, dur: 0.08, vol: 0.18, type: 'highpass', f: 4000 });
    }
    tone({ at: 0.45, f: 98, dur: 1, type: 'sawtooth', vol: 0.12, lp: 400 });
  },
  fightStart() { for (const at of [0, 0.35, 0.7]) tone({ at, f: 90, f2: 45, dur: 0.3, vol: 0.4 }); },
  goulagWin() { notes([392, 523, 659, 784, null, 659, 784], { step: 0.11, vol: 0.14, dur: 0.3 }); },
  bankrupt() {
    [392, 370, 349, 294].forEach((f, i) => tone({ at: i * 0.38, f, f2: i === 3 ? 262 : f * 0.97, dur: i === 3 ? 0.9 : 0.34, type: 'sawtooth', vol: 0.12, lp: 900 }));
  },
  win() {
    notes([523, 659, 784, 1047], { step: 0.12, vol: 0.14, dur: 0.3 });
    for (const f of [523, 659, 784, 1047]) tone({ at: 0.55, f, dur: 1.4, type: 'triangle', vol: 0.08 });
    sfx.pot();
  },
  disconnect() { tone({ f: 600, f2: 300, dur: 0.25, vol: 0.1 }); },
  reconnect() { tone({ f: 300, f2: 600, dur: 0.25, vol: 0.1 }); },
  error() { tone({ f: 220, dur: 0.12, type: 'square', vol: 0.05, lp: 1200 }); },

  // ---------- casino ----------
  lever() {
    for (let i = 0; i < 6; i++) noise({ at: i * 0.045, dur: 0.02, vol: 0.25, f: 2200, q: 5 });
    tone({ at: 0.28, f: 220, f2: 110, dur: 0.25, type: 'triangle', vol: 0.15 });
  },
  reels(stops) {
    let t = 0.15;
    while (t < stops[stops.length - 1]) {
      const left = stops.filter((s) => s > t).length;
      tone({ at: t, f: 1800 + left * 200, dur: 0.02, type: 'square', vol: 0.025 + left * 0.008, lp: 5000 });
      t += 0.055 + (t > stops[0] ? 0.01 : 0);
    }
    stops.forEach((at) => {
      tone({ at, f: 160, f2: 70, dur: 0.12, vol: 0.35 });
      noise({ at, dur: 0.05, vol: 0.3, type: 'lowpass', f: 900 });
    });
  },
  slotWin() { notes([784, 988, 1175, 1568], { step: 0.07, type: 'square', vol: 0.06, dur: 0.18 }); sfx.pot(); },
  jackpot() {
    notes([523, 659, 784, 1047, 784, 1047, 1319, 1568, 2093], { step: 0.08, type: 'square', vol: 0.06, dur: 0.2 });
    for (let k = 0; k < 4; k++) tone({ at: 0.8 + k * 0.25, f: 2093, dur: 0.4, vol: 0.06 });
    for (let i = 0; i < 25; i++) tone({ at: 0.6 + i * 0.07, f: 1200 + Math.random() * 1600, dur: 0.15, type: 'square', vol: 0.03, lp: 5000 });
  },
  slotLose() { [392, 370, 349, 330].forEach((f, i) => tone({ at: i * 0.26, f, f2: f * 0.96, dur: i === 3 ? 0.7 : 0.24, type: 'sawtooth', vol: 0.09, lp: 800 })); },

  // ---------- duel du goulag ----------
  shot() { tone({ f: 1100, f2: 160, dur: 0.09, type: 'square', vol: 0.05, lp: 3500 }); noise({ dur: 0.04, vol: 0.12, type: 'highpass', f: 2500 }); },
  hit() { noise({ dur: 0.09, vol: 0.4, type: 'lowpass', f: 900 }); tone({ f: 220, f2: 80, dur: 0.12, vol: 0.25 }); },
  dash() { noise({ dur: 0.18, vol: 0.2, f: 600, f2: 3000, q: 1.2, attack: 0.03 }); },
  beep(go = false) { tone({ f: go ? 1320 : 880, dur: go ? 0.4 : 0.12, type: 'square', vol: 0.06, lp: 3000 }); },
  // podium : roulement de tambour, arrivée sur une marche, foule en liesse
  drumroll(dur = 1.2) {
    for (let t = 0; t < dur; t += 0.045) noise({ at: t, dur: 0.05, vol: 0.12 + (t / dur) * 0.25, type: 'bandpass', f: 220, q: 1.2 });
  },
  land() { tone({ f: 140, f2: 60, dur: 0.25, vol: 0.4 }); noise({ dur: 0.12, vol: 0.25, type: 'lowpass', f: 700 }); },
  cheer() {
    noise({ dur: 3.2, vol: 0.22, type: 'bandpass', f: 1400, f2: 900, q: 0.5, attack: 0.4 });
    for (let i = 0; i < 18; i++) noise({ at: Math.random() * 2.5, dur: 0.06, vol: 0.12, type: 'highpass', f: 3500 }); // applaudissements
  },
  // ---------- duel à mort du goulag ----------
  shotgun() {
    noise({ dur: 0.35, vol: 0.9, type: 'lowpass', f: 2600, f2: 200 });
    tone({ f: 90, f2: 40, dur: 0.3, vol: 0.6 });
    noise({ at: 0.02, dur: 0.12, vol: 0.4, type: 'highpass', f: 3000 });
  },
  swish() { noise({ dur: 0.16, vol: 0.35, type: 'bandpass', f: 900, f2: 3800, q: 2, attack: 0.04 }); },
  slash() {
    // lame dans la chair : déchirure humide puis impact sourd
    noise({ dur: 0.18, vol: 0.6, type: 'bandpass', f: 700, f2: 250, q: 1.4 });
    noise({ at: 0.03, dur: 0.25, vol: 0.4, type: 'lowpass', f: 500 });
    tone({ at: 0.02, f: 120, f2: 55, dur: 0.18, vol: 0.45 });
  },
  gore() {
    for (let i = 0; i < 6; i++) noise({ at: i * 0.05, dur: 0.12, vol: 0.5, type: 'lowpass', f: 400 + Math.random() * 300 });
    tone({ f: 70, f2: 30, dur: 0.6, vol: 0.7 });
  },
  scream() {
    // cri bref : voix rauque qui retombe
    tone({ f: 520, f2: 260, dur: 0.7, type: 'sawtooth', vol: 0.12, lp: 1800, attack: 0.03 });
    tone({ f: 780, f2: 380, dur: 0.6, type: 'sawtooth', vol: 0.06, lp: 2400, attack: 0.03 });
    noise({ dur: 0.6, vol: 0.12, type: 'bandpass', f: 1200, f2: 600, q: 3, attack: 0.03 });
  },
  ricochet() { tone({ f: 2400, f2: 900, dur: 0.18, type: 'triangle', vol: 0.05 }); },
  cock() {
    noise({ dur: 0.05, vol: 0.4, type: 'bandpass', f: 1800, q: 4 });
    noise({ at: 0.14, dur: 0.06, vol: 0.45, type: 'bandpass', f: 1300, q: 4 });
  },
  heartbeat() {
    tone({ f: 60, f2: 38, dur: 0.14, vol: 0.5 });
    tone({ at: 0.16, f: 52, f2: 34, dur: 0.12, vol: 0.35 });
  },
  gong() { for (const m of [1, 2.4, 3.9, 5.2]) tone({ f: 130 * m, dur: 2.2 / m + 0.4, vol: 0.12 / m, attack: 0.01 }); },
};

// ---------- cinématiques (renvoient un bus à couper si on passe la scène) ----------
export function hijackSound() {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  tone({ out, f: 110, dur: 1.2, type: 'sawtooth', vol: 0.1, lp: 500, attack: 0.1 });
  // réacteurs : roulage, décollage puis vol
  drone({ out, dur: 6.8, vol: 0.5, type: 'bandpass', q: 0.8, points: [[0, 300, 0.05], [1.4, 400, 0.3], [3.0, 1400, 0.9], [5.5, 1000, 1], [6.6, 1600, 1.2], [6.7, 1600, 0]] });
  drone({ out, osc: 'sawtooth', dur: 6.7, vol: 0.05, points: [[0, 70, 0.2], [1.4, 90, 0.6], [3, 160, 1], [6.6, 210, 1.2], [6.65, 210, 0]] });
  // explosion
  noise({ out, at: 6.6, dur: 2.4, vol: 1, type: 'lowpass', f: 4000, f2: 120, attack: 0.01 });
  tone({ out, at: 6.6, f: 70, f2: 28, dur: 1.6, vol: 0.7 });
  for (let i = 0; i < 14; i++) noise({ out, at: 6.9 + Math.random() * 1.5, dur: 0.04, vol: 0.15, f: 2000 + Math.random() * 3000, q: 3 });
  return b;
}

export function bustedSound() {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  // sirène deux tons
  const a = audio();
  const t = a.currentTime;
  const o = a.createOscillator();
  o.type = 'sawtooth';
  for (let k = 0; k * 0.38 < 4.7; k++) o.frequency.setValueAtTime(k % 2 ? 960 : 720, t + k * 0.38);
  const fl = a.createBiquadFilter();
  fl.type = 'lowpass';
  fl.frequency.value = 1800;
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(0.06, t + 0.3);
  g.gain.setValueAtTime(0.06, t + 4.4);
  g.gain.linearRampToValueAtTime(0.0001, t + 4.9);
  o.connect(fl).connect(g).connect(out);
  o.start(t);
  o.stop(t + 5);
  // course : pas précipités
  for (let s = 1.1; s < 4.25; s += 0.15) noise({ out, at: s, dur: 0.04, vol: 0.18, type: 'lowpass', f: 500 });
  // voiture qui freine
  noise({ out, at: 3.7, dur: 0.5, vol: 0.25, f: 2500, f2: 1800, q: 6, attack: 0.05 });
  // plaquage
  noise({ out, at: 4.3, dur: 0.25, vol: 0.9, type: 'lowpass', f: 600 });
  tone({ out, at: 4.3, f: 120, f2: 40, dur: 0.3, vol: 0.6 });
  // « BUSTED »
  noise({ out, at: 4.5, dur: 0.4, vol: 0.3, f: 300, f2: 4000, q: 0.7, attack: 0.35 });
  for (const f of [110, 131, 165, 220]) tone({ out, at: 4.9, f, dur: 2.2, type: 'sawtooth', vol: 0.09, lp: 900, attack: 0.01 });
  tone({ out, at: 4.9, f: 55, dur: 1.5, vol: 0.4 });
  return b;
}

// Goulag : vent glacial, nappe grave, pas lourds de l'escorte, cœur qui s'emballe, porte d'acier qui claque
export function goulagSound({ walk = [1.4, 9.0], guards = 5.2, door = 10.2, duration = 12.2 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  drone({ out, dur: duration, vol: 0.25, type: 'bandpass', q: 0.7, points: [[0, 300, 0], [1, 450, 1], [4, 300, 0.7], [7, 500, 1], [duration - 0.3, 350, 0.8], [duration, 350, 0]] });
  for (const f of [41.2, 61.7]) {
    drone({ out, osc: 'sawtooth', dur: door + 0.3, vol: 0.05, type: 'lowpass', points: [[0, f, 0], [1.5, f, 0.5], [guards, f, 0.8], [door - 0.2, f, 1], [door + 0.2, f, 0]] });
  }
  // pas lourds, un peu désynchronisés
  for (let t = walk[0]; t < walk[1]; t += 0.45) {
    for (const d of [0, 0.07, 0.13]) noise({ out, at: t + d, dur: 0.07, vol: 0.2, type: 'lowpass', f: 380 });
  }
  // battements de cœur qui accélèrent devant les gardes
  let t = guards;
  let gap = 0.8;
  while (t < door) {
    tone({ out, at: t, f: 58, f2: 38, dur: 0.14, vol: 0.45 });
    tone({ out, at: t + 0.16, f: 52, f2: 36, dur: 0.12, vol: 0.32 });
    t += gap;
    gap = Math.max(0.42, gap * 0.9);
  }
  // porte d'acier : grincement puis claquement qui résonne
  noise({ out, at: door - 0.1, dur: 0.6, vol: 0.12, type: 'bandpass', f: 900, f2: 1400, q: 8, attack: 0.1 });
  noise({ out, at: door + 0.5, dur: 1.6, vol: 0.9, type: 'lowpass', f: 1200, f2: 80 });
  tone({ out, at: door + 0.5, f: 70, f2: 35, dur: 1.4, vol: 0.7 });
  for (const m of [1, 2.7, 4.1]) tone({ out, at: door + 0.5, f: 110 * m, dur: 1.2, vol: 0.06 / m });
  return b;
}

// Régime de Vichy : crépitement du projecteur, sifflet du train, rumeur, flashs, petite fanfare pour la photo
export function vichySound({ shake = 2.7, pose = 6.4, photo = 7.4, duration = 9.5 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  // projecteur de cinéma et foule sur le quai
  for (let t = 0; t < duration; t += 0.08) noise({ out, at: t, dur: 0.03, vol: 0.05 + Math.random() * 0.03, type: 'highpass', f: 2500 });
  drone({ out, dur: duration, vol: 0.12, type: 'bandpass', q: 0.5, points: [[0, 700, 0], [0.6, 700, 0.6], [duration - 0.4, 650, 0.6], [duration, 650, 0]] });
  // sifflet de la locomotive, puis halètement de la vapeur
  for (const f of [740, 932]) tone({ out, at: 0.3, f, dur: 1.1, type: 'square', vol: 0.025, lp: 1800, attack: 0.05 });
  for (let t = 1.5; t < duration; t += 0.55) noise({ out, at: t, dur: 0.3, vol: 0.06, type: 'bandpass', f: 600, f2: 300, q: 0.8, attack: 0.05 });
  // pas sur le quai
  for (let t = 0.2; t < shake - 0.3; t += 0.42) noise({ out, at: t, dur: 0.05, vol: 0.14, type: 'lowpass', f: 700 });
  // flashs au magnésium
  for (const at of [3.1, 3.8, 4.5, 5.1, photo]) {
    noise({ out, at, dur: 0.05, vol: 0.25, type: 'highpass', f: 3000 });
    noise({ out, at: at + 0.04, dur: 0.25, vol: 0.06, type: 'bandpass', f: 1200 });
  }
  // applaudissements polis pendant la poignée de main
  for (let i = 0; i < 26; i++) noise({ out, at: shake + Math.random() * (pose - shake), dur: 0.05, vol: 0.08, type: 'highpass', f: 3200 });
  // fanfare de cuivres pour la photo officielle
  [[523, 0], [659, 0.18], [784, 0.36], [1047, 0.6]].forEach(([f, d]) => tone({ out, at: photo + 0.1 + d, f, dur: d === 0.6 ? 0.9 : 0.2, type: 'sawtooth', vol: 0.05, lp: 2200 }));
  return b;
}

// Simple visite à la prison : bourdonnement de néon, porte de cellule, pas, mélodie sournoise et billets froissés
export function jailVisitSound({ burst = 2.6, cell = 4.0, look = 5.4, steal = 7.3, gloat = 9.1, leave = 10.9, close = 12.1, duration = 13.3 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  drone({ out, osc: 'sawtooth', dur: duration, vol: 0.025, type: 'lowpass', points: [[0, 100, 0], [0.5, 100, 1], [duration - 0.4, 100, 1], [duration, 100, 0]] });
  drone({ out, dur: duration, vol: 0.08, type: 'bandpass', q: 0.8, points: [[0, 400, 0], [1, 400, 0.6], [duration - 0.4, 350, 0.6], [duration, 350, 0]] });
  // la porte de la prison : un coup sourd, puis elle s'ouvre à la volée et claque contre le mur
  tone({ out, at: burst - 0.68, f: 80, f2: 45, dur: 0.25, vol: 0.5 });
  noise({ out, at: burst - 0.68, dur: 0.15, vol: 0.35, type: 'lowpass', f: 700 });
  noise({ out, at: burst, dur: 0.9, vol: 1, type: 'lowpass', f: 2600, f2: 150 });
  tone({ out, at: burst, f: 95, f2: 38, dur: 0.7, vol: 0.7 });
  for (const m of [1, 2.76, 5.4]) tone({ out, at: burst + 0.13, f: 160 * m, dur: 1.6, vol: 0.08 / m }); // l'acier résonne
  noise({ out, at: burst + 0.35, dur: 0.2, vol: 0.3, type: 'lowpass', f: 1400 }); // rebond
  // la porte de la cellule coulisse d'un coup sec, puis se referme
  const slam = (at, vol) => {
    noise({ out, at, dur: 0.22, vol: 0.15, type: 'bandpass', f: 900, f2: 1600, q: 5 });
    noise({ out, at: at + 0.22, dur: 0.35, vol, type: 'lowpass', f: 1800, f2: 200 });
    for (const m of [1, 2.76]) tone({ out, at: at + 0.22, f: 200 * m, dur: 0.9, vol: 0.06 / m });
  };
  slam(cell, 0.6);
  slam(close, 0.45);
  // pas sur le béton : bottes lourdes, pas pressés
  for (const [a0, z] of [[burst + 0.45, look], [leave, duration - 0.3]]) for (let t = a0; t < z; t += 0.3) noise({ out, at: t, dur: 0.06, vol: 0.22, type: 'lowpass', f: 550 });
  // mélodie de cambrioleur, sur la pointe des pieds
  const sneak = [196, null, 233, null, 262, 247, 233, null, 196, null, 175, 185, 196];
  sneak.forEach((f, i) => { if (f) tone({ out, at: look + i * 0.17, f, dur: 0.12, type: 'triangle', vol: 0.1, lp: 1600 }); });
  // les billets qu'on froisse puis qu'on agite
  for (let i = 0; i < 6; i++) noise({ out, at: steal + 0.5 + i * 0.12 + Math.random() * 0.05, dur: 0.08, vol: 0.14, type: 'highpass', f: 3000 });
  tone({ out, at: steal + 1.6, f: 988, dur: 0.08, type: 'square', vol: 0.05, lp: 4000 });
  tone({ out, at: steal + 1.67, f: 1319, dur: 0.35, type: 'square', vol: 0.05, lp: 4000 });
  for (let i = 0; i < 8; i++) noise({ out, at: gloat + 0.3 + i * 0.18, dur: 0.06, vol: 0.12, type: 'highpass', f: 3500 });
  // ricanement grave
  [0, 0.16, 0.32, 0.48].forEach((d, i) => tone({ out, at: gloat + 0.2 + d, f: 150 - i * 8, f2: 120 - i * 8, dur: 0.12, type: 'sawtooth', vol: 0.06, lp: 900 }));
  return b;
}

// Avant le duel : rumeur de la foule et crépitement des flashs au face-à-face, puis grosses caisses pendant les entrées
export function duelIntroSound({ from = 0, walkA = 6.5, walkB = 9.75, duration = 13 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  const rest = Math.max(0.5, duration - from);
  const at = (t) => t - from;
  // foule : nappe de bruit qui gronde, plus fort aux entrées
  drone({ out, dur: rest, vol: 0.2, type: 'bandpass', q: 0.4, points: [[0, 900, 0.3], [Math.max(0.1, at(walkA)), 1100, 0.7], [Math.max(0.2, at(walkB)), 1200, 0.9], [rest - 0.3, 1000, 0.8], [rest, 1000, 0]] });
  for (const f of [49, 73.4]) drone({ out, osc: 'sawtooth', dur: rest, vol: 0.05, type: 'lowpass', points: [[0, f, 0.3], [rest - 0.4, f, 1], [rest, f, 0]] });
  // flashs des photographes
  for (let t = 0.3; t < walkA; t += 0.12 + Math.random() * 0.35) {
    if (t < from) continue;
    noise({ out, at: at(t), dur: 0.03, vol: 0.18, type: 'highpass', f: 4000 });
    tone({ out, at: at(t) + 0.02, f: 3200, f2: 1800, dur: 0.05, type: 'triangle', vol: 0.02 });
  }
  // coup sourd quand ils se collent front contre front
  if (from < 4.8) { tone({ out, at: at(4.8), f: 70, f2: 35, dur: 1, vol: 0.6 }); noise({ out, at: at(4.8), dur: 0.5, vol: 0.4, type: 'lowpass', f: 500 }); }
  // tambours de guerre pendant les entrées
  for (const start of [walkA, walkB]) {
    for (let t = start; t < start + 3.2; t += 0.4) {
      if (t < from) continue;
      tone({ out, at: at(t), f: 75, f2: 42, dur: 0.22, vol: 0.5 });
      noise({ out, at: at(t), dur: 0.08, vol: 0.2, type: 'lowpass', f: 400 });
      if (Math.round((t - start) / 0.4) % 4 === 3) noise({ out, at: at(t) + 0.2, dur: 0.12, vol: 0.18, type: 'bandpass', f: 1800 });
    }
    if (start >= from) for (let i = 0; i < 14; i++) noise({ out, at: at(start) + Math.random() * 2.5, dur: 0.06, vol: 0.1, type: 'highpass', f: 3500 });
  }
  return b;
}

// « Say my name » : vent du désert, tension qui monte, coup sourd sur le titre
export function sayMyNameSound({ title = 15.2, duration = 18 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  drone({ out, dur: duration, vol: 0.22, type: 'bandpass', q: 0.6, points: [[0, 500, 0], [1.5, 700, 1], [4, 450, 0.7], [7, 800, 1], [10, 500, 0.6], [13, 700, 0.8], [duration - 0.5, 600, 0.6], [duration, 600, 0]] });
  // nappe grave qui enfle jusqu'au titre
  for (const f of [55, 82.4]) {
    drone({ out, osc: 'sine', dur: title + 0.2, vol: 0.12, type: 'lowpass', points: [[0, f, 0], [3.4, f, 0.3], [9, f, 0.6], [title - 0.1, f, 1], [title + 0.1, f, 0]] });
  }
  // battements de cœur avant « Heisenberg »
  for (const at of [9.3, 9.55, 10.0, 10.25]) tone({ out, at, f: 60, f2: 40, dur: 0.15, vol: 0.5 });
  tone({ out, at: 10.3, f: 98, dur: 1.6, type: 'sawtooth', vol: 0.06, lp: 400, attack: 0.05 });
  // montée puis impact du titre, accord de guitare sèche
  noise({ out, at: title - 0.9, dur: 0.9, vol: 0.25, type: 'highpass', f: 2000, f2: 8000, attack: 0.85 });
  tone({ out, at: title, f: 65, f2: 30, dur: 2.2, vol: 0.8 });
  noise({ out, at: title, dur: 1.4, vol: 0.5, type: 'lowpass', f: 2000, f2: 100 });
  [82.4, 123.5, 164.8, 196, 246.9].forEach((f, i) => tone({ out, at: title + 0.25 + i * 0.03, f, dur: 2.6, type: 'sawtooth', vol: 0.05, lp: 1400 }));
  return b;
}

// Son associé à une annonce (bannière d'évènement)
// Crise des subprimes : orage, cloche de la bourse, krach, puis trombone triste et sanglots
export function subprimeSound({ crash = 3.4, cry = 5.6, duration = 10.5, strikes = [1.2, 3.4, 6.3, 8.4] } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  // pluie battante tout du long
  drone({ out, dur: duration, vol: 0.16, type: 'highpass', q: 0.4, points: [[0, 3000, 0], [0.8, 3000, 0.9], [duration - 0.5, 3000, 0.9], [duration, 3000, 0]] });
  // cloche d'ouverture de la bourse, et le brouhaha de la salle des marchés
  for (let k = 0; k < 4; k++) tone({ out, at: 0.1 + k * 0.22, f: 1568, dur: 0.2, type: 'triangle', vol: 0.06 });
  for (let i = 0; i < 30; i++) noise({ out, at: Math.random() * crash, dur: 0.12, vol: 0.04, type: 'bandpass', f: 500 + Math.random() * 900, q: 3 });
  // le graphique s'effondre : sifflement qui plonge, puis impact
  tone({ out, at: crash - 1.1, f: 1400, f2: 90, dur: 1.15, type: 'sawtooth', vol: 0.06, lp: 2500 });
  tone({ out, at: crash, f: 70, f2: 30, dur: 1.2, vol: 0.7 });
  noise({ out, at: crash, dur: 1.4, vol: 0.6, type: 'lowpass', f: 1800, f2: 120 });
  // éclairs : craquement sec, puis le tonnerre qui roule
  for (const at of strikes) {
    noise({ out, at, dur: 0.12, vol: 0.5, type: 'highpass', f: 2500 });
    noise({ out, at: at + 0.15, dur: 2.2, vol: 0.55, type: 'lowpass', f: 400, f2: 60, attack: 0.08 });
    tone({ out, at: at + 0.1, f: 55, f2: 32, dur: 1.8, vol: 0.35, attack: 0.05 });
  }
  // trombone triste : « wouah wouah wouah wouaaah »
  [[311, 0], [294, 0.55], [277, 1.1], [262, 1.65]].forEach(([f, d], k) => {
    tone({ out, at: cry + d, f, f2: k === 3 ? f * 0.94 : f * 0.97, dur: k === 3 ? 1.4 : 0.48, type: 'sawtooth', vol: 0.09, lp: 900, attack: 0.04 });
  });
  // sanglots étouffés
  for (let i = 0; i < 9; i++) {
    const at = cry + 0.3 + i * 0.5 + Math.random() * 0.2;
    tone({ out, at, f: 420 + Math.random() * 120, f2: 300, dur: 0.18, type: 'triangle', vol: 0.05, lp: 1500 });
  }
  return b;
}

// Kamikaze : bips du détonateur de plus en plus rapides, cri, puis l'explosion qui souffle tout
export function kamikazeSound({ boom = 4.2, duration = 8.5 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  drone({ out, dur: boom, vol: 0.06, type: 'bandpass', q: 0.7, points: [[0, 200, 0], [0.5, 200, 0.5], [boom - 0.3, 600, 1], [boom, 600, 0]] });
  for (let t = 0.4, gap = 0.55; t < boom - 0.05; t += gap, gap = Math.max(0.07, gap * 0.82)) {
    tone({ out, at: t, f: 1760, dur: 0.06, type: 'square', vol: 0.05, lp: 4000 });
  }
  // « BANZAÏ ! »
  tone({ out, at: boom - 1.1, f: 260, f2: 420, dur: 0.9, type: 'sawtooth', vol: 0.07, lp: 1400, attack: 0.04 });
  // l'explosion : souffle, grondement grave, débris qui retombent
  noise({ out, at: boom, dur: 2.6, vol: 1, type: 'lowpass', f: 3500, f2: 90 });
  tone({ out, at: boom, f: 60, f2: 24, dur: 2.2, vol: 0.9 });
  tone({ out, at: boom + 0.05, f: 120, f2: 40, dur: 1.2, vol: 0.4, type: 'triangle' });
  for (let i = 0; i < 14; i++) noise({ out, at: boom + 0.8 + Math.random() * 2.5, dur: 0.06, vol: 0.12, type: 'bandpass', f: 1500 + Math.random() * 2500, q: 4 });
  // sifflement dans les oreilles
  tone({ out, at: boom + 0.3, f: 3800, dur: Math.max(0.5, duration - boom - 0.8), vol: 0.012, attack: 0.3 });
  return b;
}

// Chauves : clochette du salon, sifflotement, alerte, course-poursuite comique, bagarre et tiroir-caisse
export function baldChaseSound({ out: tOut = 1.6, catchAt = 6.2, after = 7.8, duration = 10.5 } = {}) {
  const b = bus();
  const out = b.out;
  if (!out) return b;
  // promenade : il sifflote
  [[784, 0], [988, 0.25], [1175, 0.5], [988, 0.75], [880, 1.0]].forEach(([f, d]) => tone({ out, at: d, f, dur: 0.2, vol: 0.05, attack: 0.03 }));
  // la porte du salon et sa clochette
  for (let k = 0; k < 3; k++) tone({ out, at: tOut - 0.1 + k * 0.07, f: 2637, dur: 0.25, type: 'triangle', vol: 0.06 });
  noise({ out, at: tOut - 0.1, dur: 0.12, vol: 0.25, type: 'lowpass', f: 900 });
  // l'alerte « ! »
  tone({ out, at: tOut + 0.05, f: 880, f2: 1320, dur: 0.18, type: 'square', vol: 0.06, lp: 3000 });
  // musique de poursuite : basse qui galope et petite mélodie
  const bass = [110, 110, 165, 110, 147, 110, 165, 196];
  for (let t = tOut + 0.3, i = 0; t < catchAt; t += 0.16, i++) {
    tone({ out, at: t, f: bass[i % bass.length], dur: 0.12, type: 'square', vol: 0.05, lp: 700 });
    if (i % 2 === 0) noise({ out, at: t, dur: 0.03, vol: 0.12, type: 'lowpass', f: 600 }); // pas de course
  }
  [[659, 0], [784, 0.32], [880, 0.64], [784, 0.96], [659, 1.28], [587, 1.6], [659, 1.92], [523, 2.24]].forEach(([f, d]) => {
    tone({ out, at: tOut + 0.5 + d, f, dur: 0.24, type: 'square', vol: 0.03, lp: 2500 });
  });
  // la mêlée : coups, cris, bruits de bagarre de dessin animé
  for (let i = 0; i < 16; i++) {
    const at = catchAt + i * ((after - catchAt) / 16) + Math.random() * 0.05;
    noise({ out, at, dur: 0.07, vol: 0.3, type: 'lowpass', f: 500 + Math.random() * 600 });
    if (i % 3 === 0) tone({ out, at, f: 300 + Math.random() * 300, f2: 120, dur: 0.12, type: 'triangle', vol: 0.08 });
  }
  // tiroir-caisse : « ka-ching ! »
  noise({ out, at: after + 0.1, dur: 0.08, vol: 0.2, type: 'bandpass', f: 2000, q: 2 });
  for (const f of [2093, 2637]) tone({ out, at: after + 0.2, f, dur: 0.6, type: 'triangle', vol: 0.07 });
  // petite note triste pour la victime
  tone({ out, at: after + 1.2, f: 392, f2: 294, dur: 1.2, type: 'sawtooth', vol: 0.05, lp: 900, attack: 0.05 });
  return b;
}

export function eventSound(type) {
  const fn = {
    card: sfx.card, traffic: sfx.traffic, pot: sfx.pot, swap: sfx.swap, goulag: sfx.goulag,
    fight: sfx.fightStart, goulagWin: sfx.goulagWin, bankrupt: sfx.bankrupt, win: sfx.win,
    trade: sfx.tradeDone, disconnect: sfx.disconnect, reconnect: sfx.reconnect, jail: sfx.refuse,
    vichyEnd: sfx.chime, crisisEnd: sfx.chime, stockOn: sfx.chime, stockGain: sfx.pot,
    pause: () => tone({ f: 523, f2: 330, dur: 0.35, type: 'triangle', vol: 0.12 }), resume: sfx.chime,
  }[type];
  fn?.();
}
