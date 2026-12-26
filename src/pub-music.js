import { TUNES, arrange, arrangeSong, frequency } from './pub-logic.js';

// A trad session made in the browser: tin whistle, fiddle, bodhrán and a low drone.
// No sound files. Outside the pub the music comes muffled through the door.

const AHEAD = 0.35;
const GAP = 3.2;
const JIG_LILT = [0, 0.06, -0.02];
// Vowels, as the three strongest resonances of a singing mouth.
const VOWELS = [[730, 1090, 2440], [570, 840, 2410], [530, 1840, 2480], [300, 2200, 2900]];
const CHORDS = { G: [43, 59, 62, 67], C: [48, 60, 64, 67], D: [50, 57, 62, 66] };

export function createPubMusic() {
  const Context = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;
  const set = TUNES.map(arrange);
  const song = arrangeSong();
  let singing = false, songStart = 0, songNote = 0, songClap = 0, songChord = 0;
  let context = null, master = null, muffle = null, band = null, crowd = null, noise = null;
  let tuneIndex = 0, noteIndex = 0, drumAt = 0, tuneStart = 0, playing = false;
  let level = 0, inside = false;
  let title = null, beatPhase = 0;

  function makeNoise() {
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function start() {
    if (context !== null || Context === null) return;
    try {
      context = new Context();
    } catch {
      context = null;
      return;
    }
    master = context.createGain();
    master.gain.value = 0;
    muffle = context.createBiquadFilter();
    muffle.type = 'lowpass';
    muffle.frequency.value = 500;
    band = context.createGain();
    band.gain.value = 0.9;
    band.connect(muffle);
    muffle.connect(master);
    master.connect(context.destination);
    noise = makeNoise();

    // The murmur of the room: slow, low noise, heard only inside.
    crowd = context.createGain();
    crowd.gain.value = 0;
    const murmur = context.createBufferSource();
    murmur.buffer = noise;
    murmur.loop = true;
    const low = context.createBiquadFilter();
    low.type = 'bandpass';
    low.frequency.value = 320;
    low.Q.value = 0.6;
    const swell = context.createOscillator();
    const swellDepth = context.createGain();
    swell.frequency.value = 0.23;
    swellDepth.gain.value = 0.25;
    const body = context.createGain();
    body.gain.value = 0.6;
    swell.connect(swellDepth);
    swellDepth.connect(body.gain);
    murmur.connect(low);
    low.connect(body);
    body.connect(crowd);
    crowd.connect(master);
    murmur.start();
    swell.start();
  }

  function whistle(midi, at, seconds) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = 'sine';
    const pitch = frequency(midi + 12);
    // A quick cut from above stands in for the player's ornaments.
    tone.frequency.setValueAtTime(pitch * 1.06, at);
    tone.frequency.exponentialRampToValueAtTime(pitch, at + 0.025);
    const vibrato = context.createOscillator();
    const depth = context.createGain();
    vibrato.frequency.value = 5.5;
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(pitch * 0.006, at + Math.min(seconds, 0.3));
    vibrato.connect(depth);
    depth.connect(tone.frequency);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.16, at + 0.018);
    gain.gain.setValueAtTime(0.14, at + Math.max(0.02, seconds - 0.03));
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    tone.connect(gain);
    gain.connect(band);
    tone.start(at);
    vibrato.start(at);
    tone.stop(at + seconds + 0.02);
    vibrato.stop(at + seconds + 0.02);
  }

  function fiddle(midi, at, seconds) {
    const tone = context.createOscillator();
    const filter = context.createBiquadFilter();
    const gain = context.createGain();
    tone.type = 'sawtooth';
    tone.frequency.value = frequency(midi);
    tone.detune.value = 6;
    filter.type = 'lowpass';
    filter.frequency.value = 2400;
    filter.Q.value = 1.2;
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(0.085, at + 0.03);
    gain.gain.setValueAtTime(0.075, at + Math.max(0.035, seconds - 0.03));
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    tone.connect(filter);
    filter.connect(gain);
    gain.connect(band);
    tone.start(at);
    tone.stop(at + seconds + 0.02);
  }

  function drum(at, strength) {
    const skin = context.createOscillator();
    const gain = context.createGain();
    skin.type = 'sine';
    skin.frequency.setValueAtTime(strength > 0.7 ? 105 : 150, at);
    skin.frequency.exponentialRampToValueAtTime(strength > 0.7 ? 62 : 95, at + 0.11);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.linearRampToValueAtTime(0.34 * strength, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + 0.16);
    skin.connect(gain);
    gain.connect(band);
    skin.start(at);
    skin.stop(at + 0.2);

    const tap = context.createBufferSource();
    const tapFilter = context.createBiquadFilter();
    const tapGain = context.createGain();
    tap.buffer = noise;
    tapFilter.type = 'bandpass';
    tapFilter.frequency.value = 900;
    tapGain.gain.setValueAtTime(0.07 * strength, at);
    tapGain.gain.exponentialRampToValueAtTime(0.0005, at + 0.04);
    tap.connect(tapFilter);
    tapFilter.connect(tapGain);
    tapGain.connect(band);
    tap.start(at, Math.random());
    tap.stop(at + 0.06);
  }

  function drone(midi, at, seconds) {
    for (const [offset, volume] of [[0, 0.07], [7, 0.04]]) {
      const tone = context.createOscillator();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      tone.type = 'triangle';
      tone.frequency.value = frequency(midi + offset);
      filter.type = 'lowpass';
      filter.frequency.value = 700;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(volume, at + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0005, at + seconds);
      tone.connect(filter);
      filter.connect(gain);
      gain.connect(band);
      tone.start(at);
      tone.stop(at + seconds + 0.02);
    }
  }

  // One sung note: a buzzing throat shaped by a mouth.
  function voice(midi, at, seconds, volume, detune, vowel) {
    const throat = context.createOscillator();
    const gain = context.createGain();
    throat.type = 'sawtooth';
    const pitch = frequency(midi);
    throat.frequency.setValueAtTime(pitch * 0.97, at);
    throat.frequency.exponentialRampToValueAtTime(pitch, at + 0.06);
    throat.detune.value = detune;
    const vibrato = context.createOscillator();
    const depth = context.createGain();
    vibrato.frequency.value = 5 + Math.random();
    depth.gain.setValueAtTime(0, at);
    depth.gain.linearRampToValueAtTime(pitch * 0.012, at + Math.min(seconds, 0.45));
    vibrato.connect(depth);
    depth.connect(throat.frequency);
    VOWELS[vowel].forEach((centre, index) => {
      const mouth = context.createBiquadFilter();
      const part = context.createGain();
      mouth.type = 'bandpass';
      mouth.frequency.value = centre;
      mouth.Q.value = 7;
      part.gain.value = [1, 0.55, 0.22][index];
      throat.connect(mouth);
      mouth.connect(part);
      part.connect(gain);
    });
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.05);
    gain.gain.setValueAtTime(volume * 0.9, at + Math.max(0.06, seconds - 0.07));
    gain.gain.linearRampToValueAtTime(0, at + seconds);
    gain.connect(band);
    throat.start(at);
    vibrato.start(at);
    throat.stop(at + seconds + 0.02);
    vibrato.stop(at + seconds + 0.02);
  }

  function clap(at) {
    for (let i = 0; i < 3; i++) {
      const hands = context.createBufferSource();
      const filter = context.createBiquadFilter();
      const gain = context.createGain();
      const when = at + i * 0.012 + Math.random() * 0.012;
      hands.buffer = noise;
      filter.type = 'bandpass';
      filter.frequency.value = 1100 + Math.random() * 700;
      filter.Q.value = 1.2;
      gain.gain.setValueAtTime(0.3, when);
      gain.gain.exponentialRampToValueAtTime(0.0005, when + 0.09);
      hands.connect(filter);
      filter.connect(gain);
      gain.connect(band);
      hands.start(when, Math.random());
      hands.stop(when + 0.12);
    }
  }

  function strum(midi, at, volume) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = 'triangle';
    tone.frequency.value = frequency(midi);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(volume, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0005, at + 0.5);
    tone.connect(gain);
    gain.connect(band);
    tone.start(at);
    tone.stop(at + 0.55);
  }

  function scheduleSong() {
    const horizon = context.currentTime + AHEAD;
    const quarter = song.quarter;
    while (songNote < song.notes.length && songStart + song.notes[songNote].at * quarter < horizon) {
      const note = song.notes[songNote];
      const at = songStart + note.at * quarter;
      const seconds = note.length * quarter * 0.96;
      const vowel = (songNote * 7 + note.midi) % VOWELS.length;
      voice(note.midi - 12, at, seconds, 0.3, 0, vowel);
      if (note.crowd) {
        // The whole room comes in, none of them quite together.
        voice(note.midi - 12, at + 0.02, seconds, 0.16, -14, vowel);
        voice(note.midi - 12, at + 0.035, seconds, 0.14, 17, vowel);
        voice(note.midi, at + 0.015, seconds, 0.13, 9, vowel);
        voice(note.midi, at + 0.04, seconds, 0.1, -11, vowel);
      }
      songNote++;
    }
    while (songClap < song.claps.length && songStart + song.claps[songClap] * quarter < horizon) {
      clap(songStart + song.claps[songClap++] * quarter);
    }
    while (songChord < song.chords.length && songStart + song.chords[songChord].at * quarter < horizon) {
      const bar = song.chords[songChord++];
      const at = songStart + bar.at * quarter;
      const chord = CHORDS[bar.chord];
      strum(chord[0], at, 0.2);
      for (const beat of [1, 2]) for (const midi of chord.slice(1)) strum(midi, at + beat * quarter, 0.055);
    }
    if (context.currentTime > songStart + song.length * quarter + 0.3) {
      singing = false;
      clap(context.currentTime + 0.05);
      clap(context.currentTime + 0.21);
      clap(context.currentTime + 0.33);
      // Back to the tunes once the cheering dies down.
      tuneStart = context.currentTime + GAP;
      playing = false;
    }
  }

  // A regular gives a song; the session stops for it.
  function sing() {
    if (context === null || context.state !== 'running' || level === 0 || singing) return false;
    singing = true;
    playing = false;
    title = null;
    tuneIndex = (tuneIndex + 1) % set.length;
    songStart = context.currentTime + 1.6;
    songNote = songClap = songChord = 0;
    return true;
  }

  function songBeat() {
    return (context.currentTime - songStart) / song.quarter;
  }

  function cue() {
    if (!singing || context === null) return null;
    const beat = songBeat();
    let found = null;
    for (const line of song.cues) {
      if (line.at <= beat + 0.4) found = line;
      else break;
    }
    return found;
  }

  function timeOf(tune, eighths) {
    const whole = Math.floor(eighths);
    const lilt = tune.beat === 3 ? JIG_LILT[whole % 3] : 0;
    return tuneStart + (eighths + lilt) * tune.eighth;
  }

  function schedule() {
    const horizon = context.currentTime + AHEAD;
    for (;;) {
      const tune = set[tuneIndex];
      if (!playing) {
        if (tuneStart > horizon) return;
        playing = true;
        noteIndex = 0;
        drumAt = 0;
        title = tune.name;
      }
      while (noteIndex < tune.notes.length && timeOf(tune, tune.notes[noteIndex].at) < horizon) {
        const note = tune.notes[noteIndex++];
        const at = timeOf(tune, note.at);
        const seconds = note.length * tune.eighth * 0.94;
        whistle(note.midi, at, seconds);
        fiddle(note.midi, at, seconds);
      }
      while (drumAt < tune.length && timeOf(tune, drumAt) < horizon) {
        const inBeat = drumAt % tune.beat, inBar = drumAt % (tune.beat * 2);
        const strength = inBar === 0 ? 1 : inBeat === 0 ? 0.8 : tune.beat === 4 && inBeat === 2 ? 0.55 : 0.4;
        drum(timeOf(tune, drumAt), strength);
        if (inBar === 0) drone(tune.root, timeOf(tune, drumAt), tune.eighth * tune.beat * 2);
        drumAt++;
      }
      if (noteIndex < tune.notes.length || drumAt < tune.length) return;
      // The tune is out. A breath, a sup, and into the next one.
      tuneStart += tune.length * tune.eighth + GAP;
      tuneIndex = (tuneIndex + 1) % set.length;
      playing = false;
    }
  }

  // `amount` is 0 for silence and 1 for the full room; `isInside` opens the door.
  function update(amount, isInside) {
    const wanted = Number.isFinite(amount) ? Math.max(0, Math.min(1, amount)) : 0;
    if (wanted > 0 && context === null) start();
    if (context === null) return;
    if (wanted > 0 && context.state === 'suspended') context.resume().catch(() => {});
    if (context.state !== 'running') return;

    if (wanted > 0 && level === 0) {
      // Pick the session up at the top of a tune.
      tuneStart = context.currentTime + 0.25;
      playing = false;
    }
    if (wanted !== level || isInside !== inside) {
      const now = context.currentTime;
      master.gain.setTargetAtTime(isInside ? 0.55 : 0.3 * wanted, now, 0.25);
      muffle.frequency.setTargetAtTime(isInside ? 9000 : 380 + 500 * wanted, now, 0.25);
      crowd.gain.setTargetAtTime(isInside ? 0.11 : 0, now, 0.4);
      level = wanted;
      inside = isInside;
    }
    if (level > 0 && singing) {
      scheduleSong();
      beatPhase = Math.max(0, (songBeat() - 1) / 3);
    } else if (level > 0) {
      schedule();
      const tune = set[tuneIndex];
      beatPhase = playing ? Math.max(0, (context.currentTime - tuneStart) / (tune.eighth * tune.beat)) : 0;
    } else if (singing) {
      // Nobody left to hear it.
      singing = false;
    }
  }

  return {
    update,
    // Lets a key press or click wake the sound, as browsers demand.
    unlock() {
      if (context !== null && context.state === 'suspended') context.resume().catch(() => {});
    },
    sing,
    get title() { return level > 0 && playing && !singing ? title : null; },
    get singing() { return singing; },
    get song() { return song.name; },
    // The line being sung now, with `crowd` set when everybody is in.
    get lyric() { return cue(); },
    // True for a moment around each clap of the chorus.
    get clapping() {
      if (!singing || context === null) return false;
      const beat = songBeat();
      return song.claps.some(at => beat > at - 0.6 && beat < at + 0.6);
    },
    // Counts beats, for tapping feet.
    get beat() { return beatPhase; },
    get available() { return Context !== null; }
  };
}
