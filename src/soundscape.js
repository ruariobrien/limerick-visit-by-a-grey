import { fade, voiceOf, syllables } from './sound-logic.js';

const LOOP = 5, CROSSFADE = 0.25, SILENCE = 0.0001;
const BELL_RATIOS = [0.5, 1, 1.2, 1.5, 2, 2.67];
const BELL_PEAKS = [0.3, 0.45, 0.25, 0.15, 0.2, 0.08];
const BELL_LENGTHS = [7, 5.5, 4, 3, 2.4, 1.2];
const CHIME_FREQUENCIES = [659, 880, 1109], CHIME_OFFSETS = [0, 0.12, 0.24];

function finite(value) { return Number.isFinite(value) ? value : 0; }
function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
}
function envelope(param, start, attack, length, peak) {
  const end = start + length;
  param.setValueAtTime(SILENCE, start);
  param.linearRampToValueAtTime(peak, start + attack);
  param.exponentialRampToValueAtTime(SILENCE, end);
  return end;
}

export function createSoundscape(context, random = Math.random) {
  const master = context.createGain();
  master.gain.value = 0;
  const compressor = context.createDynamicsCompressor();
  compressor.threshold.value = -14;
  compressor.ratio.value = 6;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.2;
  chain(master, compressor, context.destination);

  function gain(value) {
    const node = context.createGain(); node.gain.value = value; return node;
  }
  function filter(type, frequency) {
    const node = context.createBiquadFilter();
    node.type = type; node.frequency.value = frequency; return node;
  }
  function oscillator(type, frequency) {
    const node = context.createOscillator();
    node.type = type; node.frequency.value = frequency; return node;
  }
  function noiseSource(buffer, loop = true) {
    const node = context.createBufferSource(); node.buffer = buffer;
    if (loop) { node.loop = true; node.loopEnd = LOOP; }
    return node;
  }

  const rate = context.sampleRate;
  const loopSamples = Math.floor(rate * LOOP);
  const fadeSamples = Math.floor(rate * CROSSFADE);
  const totalSamples = loopSamples + fadeSamples;
  const whiteBuffer = context.createBuffer(1, totalSamples, rate);
  const brownBuffer = context.createBuffer(1, totalSamples, rate);
  const white = whiteBuffer.getChannelData(0), brown = brownBuffer.getChannelData(0);
  let last = 0;
  for (let i = 0; i < totalSamples; i++) {
    const sample = random() * 2 - 1;
    white[i] = sample;
    last = (last + 0.02 * sample) / 1.02;
    brown[i] = last * 3.5;
  }
  for (let i = 0; i < fadeSamples; i++) {
    const angle = i / fadeSamples * Math.PI / 2;
    const sine = Math.sin(angle), cosine = Math.cos(angle);
    const whiteTail = white[loopSamples + i], brownTail = brown[loopSamples + i];
    white[i] = white[i] * sine + whiteTail * cosine;
    brown[i] = brown[i] * sine + brownTail * cosine;
  }

  const rainGain = gain(0), rainHigh = filter('highpass', 1100), rainLow = filter('lowpass', 6500);
  const rainSource = noiseSource(whiteBuffer);
  chain(rainSource, rainHigh, rainLow, rainGain, master); rainSource.start(0);
  const riverGain = gain(0), riverFilter = filter('lowpass', 520);
  const riverSource = noiseSource(brownBuffer);
  chain(riverSource, riverFilter, riverGain, master); riverSource.start(0);
  const windGain = gain(0.07), windFilter = filter('lowpass', 240);
  const windSource = noiseSource(brownBuffer);
  windSource.playbackRate.value = 0.6;
  chain(windSource, windFilter, windGain, master); windSource.start(0);
  const windLfo = oscillator('sine', 0.11), windDepth = gain(0.03);
  chain(windLfo, windDepth); windDepth.connect(windGain.gain); windLfo.start(0);

  const humFilter = filter('lowpass', 420), humGain = gain(0), tremolo = gain(0.75);
  chain(humFilter, humGain, tremolo, master);
  const humOscillators = [], humFrequencies = [62, 62.7, 124];
  for (let i = 0; i < 3; i++) {
    const source = oscillator(i === 2 ? 'sine' : 'sawtooth', humFrequencies[i]);
    chain(source, gain(0.33), humFilter); source.start(0); humOscillators.push(source);
  }
  const tremoloLfo = oscillator('sine', 6), tremoloDepth = gain(0.25);
  chain(tremoloLfo, tremoloDepth); tremoloDepth.connect(tremolo.gain); tremoloLfo.start(0);

  let lastRain = 0, lastRiver = 0, lastHum = 0, lastPitchScale = 1;
  let currentVoice = null, lastFound = 0, hasFound = false;

  function finish(nodes, sources, ends) {
    let longest = 0;
    for (let i = 1; i < sources.length; i++) if (ends[i] > ends[longest]) longest = i;
    sources[longest].onended = function () {
      for (let i = 0; i < nodes.length; i++) nodes[i].disconnect();
    };
    for (let i = 0; i < sources.length; i++) sources[i].stop(ends[i]);
  }
  function addNoise(now, length, attack, peak, type, frequency, q, nodes, sources, ends) {
    if (!Number.isFinite(peak) || peak <= 0 || !Number.isFinite(frequency)) return;
    const source = noiseSource(whiteBuffer, false), formant = filter(type, frequency), g = gain(0);
    if (q !== undefined) formant.Q.value = q;
    const offset = random() * Math.max(0, whiteBuffer.duration - length);
    chain(source, formant, g, master);
    envelope(g.gain, now, attack, length, peak); source.start(now, offset);
    nodes.push(source, formant, g); sources.push(source); ends.push(now + length);
  }
  function tone(start, type, frequency, endFrequency, pitchEnd, attack, length, peak, nodes, sources, ends) {
    if (!Number.isFinite(frequency) || frequency <= 0 || !Number.isFinite(peak) || peak <= 0 ||
        (endFrequency !== undefined && (!Number.isFinite(endFrequency) || endFrequency <= 0))) return;
    const source = oscillator(type, frequency), g = gain(0);
    source.frequency.setValueAtTime(frequency, start);
    if (endFrequency !== undefined) source.frequency.exponentialRampToValueAtTime(endFrequency, pitchEnd);
    chain(source, g, master);
    const end = envelope(g.gain, start, attack, length, peak); source.start(start);
    nodes.push(source, g); sources.push(source); ends.push(end);
  }

  function footSound(foot, run, rain, now) {
    const nodes = [], sources = [], ends = [];
    addNoise(now, 0.09, 0.004, 0.45 + 0.2 * run, 'bandpass',
      700 + 500 * run + (foot === 2 ? 90 : 0), 0.9, nodes, sources, ends);
    tone(now, 'sine', 95, 55, now + 0.07, 0.004, 0.07, 0.26, nodes, sources, ends);
    if (rain > 0.2) addNoise(now, 0.12, 0.01, 0.09, 'highpass', 2500, undefined, nodes, sources, ends);
    if (sources.length) finish(nodes, sources, ends);
  }
  function bellSound(bell, now) {
    const pitch = finite(bell.pitch), loud = finite(bell.loud);
    if (!(pitch > 0) || !(loud > 0)) return;
    const nodes = [], sources = [], ends = [];
    for (let i = 0; i < BELL_RATIOS.length; i++) {
      tone(now, 'sine', pitch * BELL_RATIOS[i], undefined, 0, 0.006, BELL_LENGTHS[i],
        BELL_PEAKS[i] * loud * 0.28, nodes, sources, ends);
    }
    if (sources.length) finish(nodes, sources, ends);
  }
  function foundSound(now) {
    const nodes = [], sources = [], ends = [];
    for (let i = 0; i < CHIME_FREQUENCIES.length; i++) {
      tone(now + CHIME_OFFSETS[i], 'sine', CHIME_FREQUENCIES[i], undefined, 0,
        0.008, 1.1, 0.12, nodes, sources, ends);
    }
    if (sources.length) finish(nodes, sources, ends);
  }
  function voiceSound(voice, now) {
    const distance = Number.isFinite(voice.distance) ? voice.distance : Infinity;
    const volume = fade(distance, 2, 16);
    const out = gain(volume);
    const list = syllables(voice.text, random), base = voiceOf(voice.id);
    const nodes = [out], sources = [], ends = [];
    for (let i = 0; i < list.length; i++) {
      const syllable = list[i], start = now + syllable.at, length = syllable.length;
      const end = start + length, frequency = base * syllable.pitch;
      if (!Number.isFinite(frequency) || frequency <= 0) continue;
      const firstFrequency = 450 + random() * 350;
      const secondFrequency = 1000 + random() * 900;
      const source = oscillator('sawtooth', frequency), first = filter('bandpass', firstFrequency);
      const second = filter('bandpass', secondFrequency), secondGain = gain(0.5), g = gain(0);
      source.frequency.setValueAtTime(frequency, start);
      source.frequency.exponentialRampToValueAtTime(frequency * 0.93, end);
      first.Q.value = 5; second.Q.value = 7;
      chain(source, first, g); chain(source, second, secondGain, g);
      chain(g, out); envelope(g.gain, start, 0.02, length, 1.5); source.start(start);
      nodes.push(source, first, second, secondGain, g); sources.push(source); ends.push(end);
    }
    out.connect(master);
    if (sources.length) finish(nodes, sources, ends);
    return { id: voice.id, text: voice.text, out, volume };
  }
  function smooth(param, wanted, previous, now) {
    if ((wanted === 0 && previous !== 0) || Math.abs(wanted - previous) > 0.002) {
      param.setTargetAtTime(wanted, now, 0.3); return wanted;
    }
    return previous;
  }

  function update(state) {
    const now = context.currentTime, rain = finite(state.rain);
    const water = Number.isFinite(state.water) ? state.water : Infinity;
    const hum = finite(state.hum), height = finite(state.height), foot = finite(state.foot);
    const run = finite(state.run), found = finite(state.found);
    const wantedRain = finite(rain > 0 ? 0.085 * Math.pow(rain, 0.8) : 0);
    const wantedRiver = finite(0.22 * fade(water, 4, 75)), wantedHum = finite(0.2 * hum);
    lastRain = smooth(rainGain.gain, wantedRain, lastRain, now);
    lastRiver = smooth(riverGain.gain, wantedRiver, lastRiver, now);
    lastHum = smooth(humGain.gain, wantedHum, lastHum, now);
    const pitchScale = finite(1 + height / 50);
    if (Math.abs(pitchScale - lastPitchScale) > 0.002) {
      for (let i = 0; i < 3; i++) {
        humOscillators[i].frequency.setTargetAtTime(finite(humFrequencies[i] * pitchScale), now, 0.1);
      }
      lastPitchScale = pitchScale;
    }
    const bell = state.bell, voice = state.voice;
    if (foot !== 0) footSound(foot, run, rain, now);
    if (bell) bellSound(bell, now);
    if (voice) {
      const distance = Number.isFinite(voice.distance) ? voice.distance : Infinity;
      const wanted = fade(distance, 2, 16);
      if (!currentVoice || voice.id !== currentVoice.id || voice.text !== currentVoice.text) {
        if (currentVoice) {
          currentVoice.out.gain.setTargetAtTime(0, now, 0.03);
          currentVoice = null;
        }
        currentVoice = voiceSound(voice, now);
      } else if ((wanted === 0 && currentVoice.volume !== 0) ||
          Math.abs(wanted - currentVoice.volume) > 0.01) {
        currentVoice.out.gain.setTargetAtTime(wanted, now, 0.05);
        currentVoice.volume = wanted;
      }
    } else if (currentVoice) {
      currentVoice.out.gain.setTargetAtTime(0, now, 0.03);
      currentVoice = null;
    }
    if (hasFound && found > lastFound) foundSound(now);
    lastFound = found; hasFound = true;
  }
  function setVolume(value) {
    value = Math.max(0, Math.min(1, finite(value)));
    master.gain.setTargetAtTime(value * 0.8, context.currentTime, 0.08);
  }
  return { update, setVolume };
}
