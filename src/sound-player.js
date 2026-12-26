import { createSoundscape } from './soundscape.js';
import { createWaterDistance, createBells } from './sound-logic.js';

export function createSoundPlayer({ water, storage, onChange } = {}) {
  let context = null, soundscape = null, failed = false;
  let enabled = true, waterDistance = Infinity, waterTimer = 0;
  let distance = null, bells = null;
  const state = {
    rain: 0, water: Infinity, bell: null, voice: null,
    foot: 0, run: 0, hum: 0, height: 0, found: 0
  };
  const capture = { capture: true };

  try {
    distance = createWaterDistance(water);
    bells = createBells([
      { x: 134, z: 160, pitch: 196 },
      { x: 559, z: 806, pitch: 147 }
    ], Math.random);
  } catch {
    failed = true;
    enabled = false;
  }

  try {
    if (storage && storage.getItem('limerick-sound') === 'off') enabled = false;
  } catch {}

  function visible() {
    try {
      return typeof document === 'undefined' ||
        (!document.hidden && document.visibilityState !== 'hidden');
    } catch { return false; }
  }
  function handlePromise(result) {
    try { Promise.resolve(result).catch(() => {}); } catch {}
  }
  function changed() {
    if (typeof onChange === 'function') onChange();
  }
  function resume() {
    if (!context) return;
    try { handlePromise(context.resume()); } catch { stop(); }
  }
  function suspend() {
    if (!context) return;
    try { handlePromise(context.suspend()); } catch { stop(); }
  }
  function stop() {
    if (failed) return;
    failed = true;
    enabled = false;
    if (soundscape) {
      try { soundscape.setVolume(0); } catch {}
    }
    suspend();
    changed();
  }
  function start() {
    if (failed) return;
    try {
      if (!context) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        context = new Audio();
        soundscape = createSoundscape(context);
        soundscape.setVolume(enabled ? 1 : 0);
      }
      if (context.state !== 'running' && visible()) resume();
    } catch { stop(); }
  }
  function toggle() {
    if (failed) return enabled;
    enabled = !enabled;
    try {
      if (storage) storage.setItem('limerick-sound', enabled ? 'on' : 'off');
    } catch {}
    if (soundscape) {
      try { soundscape.setVolume(enabled ? 1 : 0); } catch { stop(); }
    }
    if (!failed) changed();
    return enabled;
  }
  function onVisibility() {
    if (!context || failed) return;
    if (visible()) resume(); else suspend();
  }
  function update(dt, sound, rain) {
    if (!soundscape || failed || !context || context.state !== 'running') return;
    try {
      const step = Number.isFinite(dt) ? Math.max(0, dt) : 0;
      waterTimer += step;
      if (waterTimer >= 0.2) {
        waterTimer = 0;
        waterDistance = distance(sound.x, sound.z);
      }
      state.rain = rain;
      state.water = sound.playing ? waterDistance : Infinity;
      state.bell = sound.playing ? bells.update(step, sound.x, sound.z) : null;
      state.voice = sound.voice;
      state.foot = sound.foot;
      state.run = sound.run;
      state.hum = sound.hum;
      state.height = sound.height;
      state.found = sound.found;
      soundscape.update(state);
    } catch { stop(); }
  }

  try {
    window.addEventListener('keydown', start, capture);
    window.addEventListener('pointerdown', start, capture);
  } catch {}
  try { document.addEventListener('visibilitychange', onVisibility); } catch {}

  return { start, toggle, get on() { return enabled; }, update };
}
