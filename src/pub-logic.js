// The Curragower: where it stands, what the tab holds and what the session plays.
// Nothing here needs a browser, so the tests can run it.

// The pub is the building OpenStreetMap calls The Curragower, at the corner of
// Clancy's Strand and Reidy Park. It stands end-on to the river.
// Local x runs along the front, local z points out of the door towards the river.
export const PUB = { x: -157.6, z: 122.45, angle: 2.1512 };
export const PUB_SKIP = [597489937];
export const FRONT = 7.3, DEPTH = 20.2;
export const DOOR = { x: 0, z: 1.3 };
export const DOOR_RANGE = 2.4;
export const HEAR_RANGE = 55;

export function toWorld(lx, lz, origin = PUB) {
  const cos = Math.cos(origin.angle), sin = Math.sin(origin.angle);
  return { x: origin.x + lx * cos + lz * sin, z: origin.z - lx * sin + lz * cos };
}

function ring(x0, x1, z0, z1) {
  return {
    p: [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([x, z]) => {
      const point = toWorld(x, z);
      return [point.x, point.z];
    })
  };
}

// The fenced terrace, on the side away from the lane; the door is beside it.
export const PUB_SOLIDS = [ring(-3.65, -1.3, 0.35, 3.1)];

export function doorPoint() {
  return toWorld(DOOR.x, DOOR.z);
}

// Where the alien stands again after its pint, and the way it faces: the river.
export function leavePoint() {
  const point = toWorld(DOOR.x, DOOR.z + 0.6);
  return { x: point.x, z: point.z, yaw: PUB.angle + Math.PI };
}

export function doorDistance(x, z) {
  const door = doorPoint();
  return Math.hypot(x - door.x, z - door.z);
}

export function nearDoor(x, z) {
  return doorDistance(x, z) <= DOOR_RANGE;
}

// 0 out of earshot, 1 at the door.
export function earshot(x, z) {
  const distance = doorDistance(x, z);
  if (!Number.isFinite(distance) || distance >= HEAR_RANGE) return 0;
  const near = 1 - Math.max(0, distance - DOOR_RANGE) / (HEAR_RANGE - DOOR_RANGE);
  return near * near;
}

// ---------------------------------------------------------------- the session

const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// A small part of ABC notation: letters, octave marks, lengths, rests and bars.
// Returns notes as { midi, at, length }, counted in eighth notes.
export function parseBars(text, sharps = '') {
  const notes = [];
  let at = 0, i = 0;
  while (i < text.length) {
    const char = text[i];
    const upper = char.toUpperCase();
    if (char !== 'z' && !(upper in LETTERS)) {
      if (char !== '|' && char !== ' ' && char !== '\n') throw new Error(`Unknown tune sign "${char}".`);
      i++;
      continue;
    }
    i++;
    let midi = null;
    if (char !== 'z') {
      midi = 60 + LETTERS[upper] + (char === upper ? 0 : 12) + (sharps.includes(upper) ? 1 : 0);
      for (; text[i] === "'" || text[i] === ','; i++) midi += text[i] === "'" ? 12 : -12;
    }
    let digits = '';
    for (; i < text.length && text[i] >= '0' && text[i] <= '9'; i++) digits += text[i];
    const length = digits === '' ? 1 : Number(digits);
    if (midi !== null) notes.push({ midi, at, length });
    at += length;
  }
  return { notes, length: at };
}

// All three are traditional dance tunes, long out of copyright.
export const TUNES = [
  {
    name: 'The Kesh Jig', beat: 3, eighth: 0.168, sharps: 'F', root: 43,
    parts: [
      'G3 GAB|A3 ABd|edd gdd|edB dBA|G3 GAB|A3 ABd|edd gdB|AGF G3',
      'B3 dBd|ege dBG|B3 dBG|ABA AGA|B3 dBd|ege dBd|gfg aga|bgf g3'
    ],
    rounds: 2
  },
  {
    name: 'The Irish Washerwoman', beat: 3, eighth: 0.162, sharps: 'F', root: 43,
    parts: [
      'BGG DGG|BGB dcB|cAA EAA|cAc edc|BGG DGG|BGB dcB|cBc Adc|BGG G3',
      'bgg dgg|bgb bag|aff dff|afa agf|egg dgg|cgg B2B|cBc Adc|BGG G3'
    ],
    rounds: 2
  },
  {
    name: 'Drowsy Maggie', beat: 4, eighth: 0.142, sharps: 'FC', root: 40,
    parts: [
      'E2BE dEBE|E2BE AFDF|E2BE dEBE|BABc dAFD|E2BE dEBE|E2BE AFDF|E2BE dEBE|BABc dAFD',
      'd2fd c2ec|defg afge|d2fd c2ec|BABc dAFA|d2fd c2ec|defg afge|afge fdec|BABc dAFD'
    ],
    rounds: 3
  }
];

// One tune written out in full: every part twice (the reel is already doubled), every round.
export function arrange(tune) {
  const notes = [];
  let at = 0;
  for (let round = 0; round < tune.rounds; round++) {
    for (const part of tune.parts) {
      const parsed = parseBars(part, tune.sharps);
      const repeats = tune.beat === 3 ? 2 : 1;
      for (let repeat = 0; repeat < repeats; repeat++) {
        for (const note of parsed.notes) notes.push({ midi: note.midi, at: at + note.at, length: note.length });
        at += parsed.length;
      }
    }
  }
  return { name: tune.name, beat: tune.beat, eighth: tune.eighth, root: tune.root, notes, length: at };
}

export function frequency(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// ---------------------------------------------------------------- the tab

export const SIPS = 6;
export const MENU = [
  { name: 'seafood chowder with brown bread', bites: 4, bowl: true,
    served: 'Chowder, and mind the bowl, it\u2019s hot. The bread is the mammy\u2019s recipe.' },
  { name: 'fish and chips', bites: 5, bowl: false,
    served: 'Fish and chips. The fish was in the Shannon estuary this morning, giving out.' },
  { name: 'bacon and cabbage', bites: 5, bowl: false,
    served: 'Bacon and cabbage. If you leave the cabbage I\u2019ll know, and so will your mother.' }
];

const POURED = [
  'One pint of stout. Let it settle. No, don\u2019t poke it.',
  'There you are now. That one is on the house, we\u2019ve never had a customer from that far out.',
  'Another? Fair play. You\u2019ve hollow legs, and I can see both of them.',
  'Same again. I\u2019ll put it on the tab under \u201csmall grey fella\u201d.'
];
const SIPPED = [
  'Black on the bottom, white on top. It defies my instruments.',
  'It leaves a moustache. I have never had a moustache. I am keeping it.',
  'The foam is structural. Remarkable engineering.',
  'I detect roasted barley and local gossip.',
  'My species does not burp. This will be a first.',
  'Fuel gauge rising. Navigation gauge falling.'
];
const EATEN = [
  'Solid fuel. Far better than the ice on the ship.',
  'I am told to leave room. Room for what? There is more?',
  'Recording this for the home planet. They will not believe the butter.',
  'The humans call this \u201cgrand\u201d. It is grand.',
  'Warm all the way down. Both stomachs agree.'
];

export function createTab() {
  let level = 0, pints = 0, bites = 0, dish = null, dishes = 0;
  let sipLine = 0, biteLine = 0;

  return {
    get level() { return level; },
    get pints() { return pints; },
    get dish() { return dish; },
    get bites() { return bites; },
    get dishes() { return dishes; },

    // P: a full glass if the last one is empty, otherwise a sip.
    pint() {
      if (level === 0) {
        level = SIPS;
        const line = POURED[Math.min(pints, POURED.length - 1)];
        pints++;
        return { kind: 'poured', who: 'barman', text: line };
      }
      level--;
      const text = level === 0
        ? 'Empty. The glass is defective. Requesting a replacement.'
        : SIPPED[sipLine++ % SIPPED.length];
      return { kind: 'sip', who: 'alien', text };
    },

    // O: the next dish if the plate is clean, otherwise a bite.
    food() {
      if (bites === 0) {
        dish = MENU[dishes % MENU.length];
        dishes++;
        bites = dish.bites;
        return { kind: 'served', who: 'barman', text: dish.served };
      }
      bites--;
      const text = bites === 0
        ? `Plate clean. The ${dish.name} has been fully analysed.`
        : EATEN[biteLine++ % EATEN.length];
      return { kind: 'bite', who: 'alien', text };
    },

    status() {
      const glass = level === 0
        ? (pints === 0 ? 'No pint yet' : 'Glass empty')
        : `Pint ${'\u25ae'.repeat(level)}${'\u25af'.repeat(SIPS - level)}`;
      const plate = bites === 0
        ? (dishes === 0 ? 'nothing to eat yet' : 'plate clean')
        : `${dish.name}, ${bites} ${dish.bowl ? 'spoonful' : 'bite'}${bites === 1 ? '' : 's'} left`;
      return `${glass} \u00b7 ${plate}`;
    }
  };
}

// Hands out the pub lines in a shuffled order and starts again when they run out.
export function createPubTalk(lines, random = Math.random) {
  let remaining = [], last = null;
  return {
    next() {
      if (lines.length === 0) return null;
      if (remaining.length === 0) {
        remaining = lines.slice();
        for (let i = remaining.length - 1; i > 0; i--) {
          const j = Math.min(i, Math.floor(random() * (i + 1)));
          [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
        }
        if (remaining.length > 1 && remaining[remaining.length - 1] === last) remaining.reverse();
      }
      last = remaining.pop();
      return last;
    }
  };
}

export function lineSeconds(text) {
  return Math.max(3, Math.min(8, 1.5 + 0.06 * text.length));
}

// ---------------------------------------------------------------- back and forth

// A chat is a few turns. In each, the regular asks, the alien picks an answer,
// and the regular has something to say about that answer.
export function createChats(chats, random = Math.random) {
  let remaining = [], chat = null, turn = 0, stage = 'idle', last = null;

  function current() {
    return chat === null ? null : chat.turns[turn];
  }

  return {
    get stage() { return stage; },
    get ask() { return stage === 'idle' ? null : current().ask; },
    get options() { return stage === 'ask' ? current().options.map(option => option.say) : []; },

    // Begins the next chat and returns its first question.
    start() {
      if (chats.length === 0) return null;
      if (remaining.length === 0) {
        remaining = chats.slice();
        for (let i = remaining.length - 1; i > 0; i--) {
          const j = Math.min(i, Math.floor(random() * (i + 1)));
          [remaining[i], remaining[j]] = [remaining[j], remaining[i]];
        }
        if (remaining.length > 1 && remaining[remaining.length - 1] === last) remaining.reverse();
      }
      chat = last = remaining.pop();
      turn = 0;
      stage = 'ask';
      return current().ask;
    },

    // The alien answers; returns what it says and what comes back.
    choose(index) {
      if (stage !== 'ask') return null;
      const option = current().options[index];
      if (!option) return null;
      stage = 'reply';
      return { say: option.say, reply: option.reply };
    },

    // After the reply: the next question, or null when the chat is over.
    next() {
      if (stage !== 'reply') return null;
      if (turn + 1 < chat.turns.length) {
        turn++;
        stage = 'ask';
        return current().ask;
      }
      chat = null;
      stage = 'idle';
      return null;
    },

    drop() {
      chat = null;
      stage = 'idle';
    }
  };
}

// ---------------------------------------------------------------- the song

// "The Wild Rover", a traditional song. Lengths here are quarter notes, three to the bar,
// and every line starts on the last beat of a bar.
const VERSE_A = 'D|G2G|G2E|D2G|B2B|BAB|c3|c2';
const VERSE_B = 'c|B2A|G2G|E2D|G2A|B2A|G3|G2';
const CHORUS = [
  { text: 'And it\u2019s no, nay, never \u2014', tune: 'D|d3|B3|c2B|A3|z3|z2', claps: [11, 12, 13, 14] },
  { text: 'No, nay, never, no more,', tune: 'G|B2B|BAB|c3|c2' },
  { text: 'Will I play the wild rover,', tune: 'c|B2A|G2G|E2D' },
  { text: 'No never, no more!', tune: 'G2A|B2A|G3|G2' }
];

function verse(lines) {
  return lines.map((text, index) => ({ text, tune: index % 2 === 0 ? VERSE_A : VERSE_B }));
}

export const SONG = {
  name: 'The Wild Rover',
  quarter: 0.35,
  sections: [
    { crowd: false, lines: verse([
      'I\u2019ve been a wild rover for many\u2019s the year,',
      'And I spent all my money on whiskey and beer.',
      'But now I\u2019m returning with gold in great store,',
      'And I never will play the wild rover no more.'
    ]) },
    { crowd: true, lines: CHORUS },
    { crowd: false, lines: verse([
      'I\u2019ll go home to my parents, confess what I\u2019ve done,',
      'And I\u2019ll ask them to pardon their prodigal son.',
      'And when they\u2019ve caressed me as oft times before,',
      'I never will play the wild rover no more.'
    ]) },
    { crowd: true, lines: CHORUS }
  ]
};

// The whole song laid out in time: notes, lyric cues, claps and the chord of every bar.
export function arrangeSong(song = SONG) {
  const notes = [], cues = [], claps = [], chords = [];
  let at = 0;
  for (const section of song.sections) {
    for (const line of section.lines) {
      const parsed = parseBars(line.tune, 'F');
      cues.push({ at, text: line.text, crowd: section.crowd });
      for (const note of parsed.notes) {
        notes.push({ midi: note.midi, at: at + note.at, length: note.length, crowd: section.crowd });
      }
      for (const clap of line.claps || []) claps.push(at + clap);
      at += parsed.length;
    }
  }
  // Bars begin one beat in, after the pick-up. C and E ask for C, A asks for D, the rest for G.
  let chord = 'G';
  for (let bar = 1; bar < at; bar += 3) {
    const sounding = notes.find(note => note.at <= bar && bar < note.at + note.length);
    if (sounding) {
      const pitch = sounding.midi % 12;
      chord = pitch === 0 || pitch === 4 ? 'C' : pitch === 9 ? 'D' : 'G';
    }
    chords.push({ at: bar, chord });
  }
  return { name: song.name, quarter: song.quarter, notes, cues, claps, chords, length: at };
}
