// The songs of The Catapults, the worst band in the land, written down as plain data.
// No sound is made in here. score.js turns a song into notes, and audio.js plays them.
//
// How to read a song:
//   bpm, key, mode       the tempo, and the home key ('major' or 'minor')
//   sections             the parts of the song. Each has a number of bars, a chord for each bar
//                        (Roman numerals, see theory.js; 'IV V' splits a bar in two), and the
//                        patterns that the drums, bass, and pad play. lead and vocal list
//                        [bar, phrase] pairs: which phrase starts on which bar of the section.
//                        lead: ['vocal'] means the lead doubles the singer, an octave up.
//   form                 the order the sections play in. { s: 'chorus', shift: 2 } is the
//                        chorus two semitones up: the key change.
//   loop                 the place in the form to go back to when the song ends
//   vocalOctave          moves the singer up or down an octave from where the key puts them
//   leadOctave           the same, for the lead
//   phrases              melodies (see theory.js for how notes are written). A sung phrase has
//                        a lyric line, with | between the syllables inside a word.
//   followsIntensity     true if the fight's heat brings the layers in and out
//   feature              a layer (or a list) that plays whatever the heat, on the song or on one
//                        section, because that part is the joke. Spoken lines always play.
//
// Steps are sixteenth notes. A bar is 16 steps unless its section says otherwise.

// ---------------------------------------------------------------------------------------------
// Drum patterns. One string per drum, one character per step. A pattern may be several bars long.
//   X loud   x normal   o soft   . nothing
//   hat: O is an open hat.   tom: 1 high, 2 middle, 3 low.

const rep = (text, n) => text.repeat(n);

export const DRUMS = {
  // The anthem. A plain rock beat, with a clap stuck to the snare like gum.
  anthem: {
    kick: 'x.......x.x.....',
    snare: '....X.......X...',
    clap: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
  },
  anthemHalf: {
    kick: 'x.........x.....',
    snare: '........X.......',
    clap: '........x.......',
    hat: 'x.o.x.o.x.o.x.o.',
  },
  // Four bars of orchestra hits while the band finds the stage.
  anthemIntro: {
    kick: 'x...............' + 'x...............' + 'x...............' + 'x.......x.x.x.x.',
    orch: 'X...............' + '................' + 'X...............' + 'X.....X.....X...',
    hat: '................' + '................' + '................' + '........x.x.x.x.',
    snare: '................' + '................' + '................' + '............x.xx',
  },
  // A pre-chorus that gets louder and faster until somebody stops it.
  build: {
    kick: rep('x...x...x...x...', 4),
    snare: '....x.......x...' + '....x.......x...' + '....x...x...x.x.' + 'x.x.x.x.xxxxXXXX',
    clap: rep('....x.......x...', 4),
    hat: rep('x.x.x.x.x.x.x.x.', 4),
  },
  fill: {
    kick: 'x.......x.......',
    snare: '....x...x.xx....',
    tom: '............1233',
    hat: 'x.x.x.x.........',
    clap: '....x...........',
  },
  // DUN. DUN. Drrrrrrr. The bar before the key change.
  liftoff: {
    kick: 'X.....X.........',
    orch: 'X.....X.........',
    snare: '........xxxxXXXX',
    tom: '................',
  },
  // The band, a little embarrassed, finds the start of the song again.
  sheepish: {
    kick: 'x...............' + '................',
    rim: '........x.......' + 'x...............',
    hat: '................' + '........o.o.o.o.',
  },
  // Bubblegum. Four on the floor, a relentless clap, and a cowbell nobody asked for.
  bubble: {
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    clap: '....x.......x.x.',
    hat: 'x.x.x.x.x.x.x.x.',
    cowbell: 'X...x.x.X...x.x.',
  },
  bubbleVerse: {
    kick: 'x.......x.......',
    snare: '....x.......x...',
    clap: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    cowbell: 'x.......x.......',
  },
  // The cowbell, alone, wondering where everyone went.
  cowbellSolo: {
    cowbell: 'x.......x.......' + 'x...x...x.x.xxxx',
    kick: '................' + '............x.x.',
  },
  // Beach pop. A rim click doing its best impression of a holiday.
  tropical: {
    kick: 'x...x...x...x...',
    clap: '....x.......x...',
    rim: '...x..x....x..x.',
    hat: 'o.x.o.x.o.x.o.x.',
  },
  tropicalVerse: {
    kick: 'x.....x...x.....',
    rim: '...x..x....x..x.',
    hat: 'o.o.o.o.o.o.o.o.',
    clap: '............x...',
  },
  // The power ballad, with sleigh bells, because it is snowing.
  ballad: {
    kick: 'x.......x.x.....',
    snare: '....X.......X...',
    clap: '....x.......x...',
    hat: 'x.x.x.x.x.x.x.x.',
    bells: 'X.x.X.x.X.x.X.x.',
  },
  balladVerse: {
    kick: 'x.........x.....',
    rim: '....x.......x...',
    hat: 'o.o.o.o.o.o.o.o.',
    bells: 'x...x...x...x...',
  },
  balladIntro: {
    bells: 'x...x...x...x...',
    kick: 'x...............',
  },
  balladFill: {
    kick: 'x.......x.......',
    snare: '....x...xx......',
    tom: '..........112233',
    bells: 'x.x.x.x.x.x.x.x.',
  },
  // The big fill. It is five beats long, in a bar of four. Everyone waits for the drummer.
  bigfill: {
    snare: 'XxxX................',
    tom: '....1111222233333333',
    kick: 'x...............x.x.',
    bells: 'x.x.x.x.x.x.x.x.x.x.',
  },
  // Eurodance. Open hats on the off-beat, and orchestra hits on anything that stands still.
  euro: {
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    clap: '....x.......x...',
    hat: 'x.O.x.O.x.O.x.O.',
  },
  euroIntro: {
    kick: rep('x...x...x...x...', 8),
    hat: rep('..O...O...O...O.', 4) + rep('x.O.x.O.x.O.x.O.', 4),
    clap: rep('................', 4) + rep('....x.......x...', 4),
    orch: rep('................', 4) + 'X.....X.....X...' + '................' + 'X.....X.....X...' + '........X.X.X.X.',
  },
  euroVerse: {
    kick: 'x...x...x...x...',
    hat: 'x.O.x.O.x.O.x.O.',
    clap: '....x.......x...',
  },
  euroFill: {
    kick: 'x...x...x...x...',
    snare: '....x...x.x.xxxx',
    orch: '............X...',
    hat: 'x.O.x.O.........',
  },
  breakdown: {
    hat: '..x...x...x...x.',
    clap: '....x.......x...',
  },
  euroBuild: {
    kick: rep('x...x...x...x...', 2) + rep('x.x.x.x.x.x.x.x.', 2),
    snare: '....x.......x...' + 'x...x...x...x...' + 'x.x.x.x.x.x.x.x.' + 'xxxxxxxxXXXXXXXX',
    hat: rep('..O...O...O...O.', 4),
  },
  // A royal march. The kick plods, the orchestra hits are the cannons, and the snare tries a flam on
  // every backbeat. Every flam is a little slow. He is doing his best.
  march: {
    kick: rep('X.......x.......', 2),
    snare: '....Xo......Xo..' + '....Xo......Xoxo',
    hat: rep('x.x.x.x.x.x.x.x.', 2),
    orch: 'X...............' + '................',
  },
  marchVerse: {
    kick: 'x.......x.......',
    rim: '....x.......x...',
    snare: '.............o.o',
    hat: 'x...x...x...x...',
  },
  marchFill: {
    kick: 'X.......X.......',
    snare: '....Xo..xoxoxxxx',
    tom: '..........1..2.3',
  },
  // The trumpets come in over a snare roll, so everyone knows to stand up.
  trumpets: {
    kick: rep('X...............', 3) + 'X.......X.X.X.X.',
    snare: rep('o.o.o.o.o.o.o.o.', 3) + 'x.x.x.x.xxxxXXXX',
    orch: rep('X...............', 4),
  },
  // The herald's drum roll. It goes on a bit. Then a tom, nearly in time.
  drumroll: {
    snare: 'oooooooooooooooo' + 'xxxxxxxxXXXXXXX.',
    kick: 'X...............' + '................',
    orch: 'X...............' + '................',
    tom: '................' + '...............3',
  },
  // The drummer tries to start the march again. He gets as far as the flam.
  tryAgain: {
    kick: 'x...............' + 'x.......x.......',
    rim: '....x.......x...' + '................',
    snare: '................' + '....Xo..........',
  },
  // The barnyard stomp. Four on the floor, handclaps from anyone with a hand free, and a cowbell
  // that should have been stopped some time ago.
  stomp: {
    kick: 'x...x...x...x...',
    snare: '....x.......x...',
    clap: '....x..x....x...',
    hat: '..x...x...x...x.',
    cowbell: 'x.xx..x.x.xx..x.',
  },
  stompVerse: {
    kick: 'x.......x.......',
    snare: '....x.......x...',
    clap: '....x.......x..x',
    hat: 'x.x.x.x.x.x.x.x.',
    cowbell: 'x...x...x...x...',
  },
  stompFill: {
    kick: 'x...x...x...x...',
    snare: '....x...x.xxx.xx',
    tom: '..........1.2.33',
    clap: '....x.......x...',
    cowbell: 'x...x...x.x.xxxx',
  },
  // Somebody tried to stop the cowbell.
  cowbellRiot: {
    kick: rep('x...x...x...x...', 2),
    clap: rep('....x.......x...', 2),
    cowbell: 'x.x.x.x.x.x.x.x.' + 'xxxxxxxxXXXXXXXX',
  },
  // Nobody could. It carries on alone, as it was always going to.
  cowbellOn: {
    cowbell: 'x.x.x.x.x.x.x.x.' + 'x.x.x.x.xxxxXXXX',
    kick: '................' + '............x.x.',
  },
  // The bossa nova button. It is the only button anyone ever pressed.
  bossa: {
    kick: rep('x.....x.x.....x.', 2),
    rim: 'x..x..x...x..x..' + '..x..x...x..x...',
    shaker: rep('xoooxoooxoooxooo', 2),
  },
  countIn: {
    rim: 'x...x...x...x...',
  },
  // A victory: a snare roll, and an orchestra hit on every beat that will hold still.
  sting: {
    kick: 'X.......X.......' + 'X.......X.......',
    snare: 'x.x.x.x.x.x.x.x.' + 'xxxxxxxxXXXXXXXX',
    orch: 'X.......X.......' + 'X.......X...X...',
  },
  // The sad trombone gets a ba-dum-tss at the end. It did not ask for one.
  wah: {
    snare: '................' + '................' + 'x...............',
    tom: '................' + '................' + '..3.............',
    crash: '................' + '................' + '....x...........',
    kick: '................' + '................' + '....x...........',
  },
  limp: {
    kick: 'x.......x.......',
    rim: '....x.......x...',
  },
};

// ---------------------------------------------------------------------------------------------
// Bass patterns, one character per step, played on whatever chord is up.
//   1 the root (or the slash note)   3 the third   5 the fifth   7 the seventh   8 the root, up an octave
//   a a note a step below the next chord's root, to lead into it
//   - hold the note   . nothing

export const BASS = {
  whole: '1---------------',
  whole20: '1-------------------',
  half: '1-------5-------',
  root8: '1-1-1-1-1-1-1-1-',
  octave: '1-8-1-8-1-8-1-8-',
  pump: '1-----1-1---5-a-',
  bubble: '1-1-5-1-8-1-5-a-',
  offbeat: '..1-..1-..1-..1-',
  tropical: '1--1--1-1--1--5-',
  ballad: '1-----------5-a-',
  balladChorus: '1-------1---5-8-',
  plod: '1---5---1---5---',            // a march: one foot, then the other, for eleven years
  oompah: '1-..5-..1-..5-..',          // the tuba was busy, so the bass goes oom, and leaves a gap for the pah
  oompahWalk: '1-..5-..1-..5-a-',
  bossa: '1-----5-1-----5-',
  limp: '1-----------5---',
  sheepish: '1-------5-----a-',
};

// ---------------------------------------------------------------------------------------------
// Pad patterns. x plays the chord, a plays one note of it (an arpeggio), - holds, . rests.

export const PADS = {
  hold: 'x---------------',
  hold20: 'x-------------------',
  half: 'x-------x-------',
  eighths: 'x.x.x.x.x.x.x.x.',
  offbeat: '..x-..x-..x-..x-',
  euroStab: 'x-.x-.x-x-.x-.x-',
  pomp: 'x-----x-x-------',
  bossa: 'x-.x-.x-..x-x-..',
  skank: '....x-......x-..',
  arp8: 'a-a-a-a-a-a-a-a-',
  arp16: 'aaaaaaaaaaaaaaaa',
};

// ---------------------------------------------------------------------------------------------
// "Catapult My Heart". The chorus is shared by the title song and the victory lap.

const ANTHEM_CHORUS = {
  c1: { line: 'Ca|ta|pult my heart', notes: "3':3 2':1 1':4 5:4 2':12 r:8" },
  c2: { line: 'O|ver your cas|tle wall', notes: "3':3 2':1 1':4 1':2 7:2 6:12 r:8" },
  c3: { line: 'You took my keep, now take my hand', pickup: 2, notes: "5:2 1' 7 1' 2' 3' 2' 2':16 r:4" },
  c4: { line: "I'll be the moat a|round your land", pickup: 2, notes: "2':2 3' 2' 1' 7 6 5 1':16 r:4" },
  adBaby: { line: '(Bay|-bee)', notes: "2':4 7:4" },
  adYeah: { line: '(Yeah)', notes: "1':6" },
};

const anthemChorus = (extra = []) => ({
  bars: 8, chords: ['I', 'V', 'vi', 'IV'], drums: 'anthem', fill: 'fill', bass: 'octave', pad: 'hold',
  lead: ['vocal'], vocal: [[0, 'c1'], [2, 'c2'], [4, 'c3'], [6, 'c4'], ...extra],
});

const title = {
  id: 'title',
  title: 'Catapult My Heart',
  artist: 'The Catapults',
  blurb: 'Their one hit. They play it twice a show, to be safe.',
  bpm: 116, key: 'A', mode: 'major',
  followsIntensity: false,
  patch: { lead: 'saw', pad: 'saw', bass: 'rubber' },
  mix: { level: 1, reverb: 0.22, echo: 0.16 },
  sections: {
    intro: { bars: 4, chords: ['I', 'V', 'vi', 'IV'], drums: 'anthemIntro', bass: 'whole', pad: 'hold', lead: [[0, 'hook']] },
    verse: {
      bars: 8, chords: ['I', 'V', 'vi', 'IV'], drums: 'anthemHalf', fill: 'fill', bass: 'pump',
      pad: { pattern: 'eighths', patch: 'epiano' }, vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['I', 'V', 'vi', 'IV'], drums: 'anthemHalf', fill: 'fill', bass: 'pump',
      pad: { pattern: 'eighths', patch: 'epiano' }, vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    pre: { bars: 4, chords: ['IV', 'V', 'vi', 'V'], drums: 'build', bass: 'root8', pad: 'hold', vocal: [[0, 'pre1'], [2, 'pre2']] },
    chorus: anthemChorus(),
    chorusX: anthemChorus([[1.5, 'adBaby'], [3.5, 'adYeah']]),
    bridge: {
      bars: 8, chords: ['vi', 'IV', 'I', 'V'], drums: 'anthemHalf', drop: [0, 1], bass: 'half',
      pad: { pattern: 'hold', patch: 'strings' }, vocal: [[0, 'b1'], [2, 'b2'], [4, 'b3'], [6, 'b4']],
    },
    liftoff: { bars: 1, chords: ['V'], drums: 'liftoff', bass: 'whole', pad: 'hold', vocal: [[0, 'whoa']] },
    turnaround: {
      bars: 2, chords: ['IV', 'V'], drums: 'sheepish', crash: false, bass: 'sheepish', pad: 'hold',
      lead: [[0, 'sheepish']], vocal: [[1, 'ahem']],
    },
  },
  // Two key changes: up one for the first last chorus, then up two more for the real last one.
  form: ['intro', 'verse', 'pre', 'chorus', 'verse2', 'pre', 'chorus', 'bridge', 'liftoff',
    { s: 'chorus', shift: 1 }, { s: 'chorusX', shift: 3 }, 'turnaround'],
  loop: 1,
  phrases: {
    hook: "1':2 3' 5' 3' 1':4 5:4 7:2 2' 5' 2' 7:4 5:4 6:2 1' 3' 1' 6:4 3:4 4:2 6 1' 6 5:8",
    sheepish: '6:4 5:4 4:4 3:4 2:8 r:4 7,:4',
    v1: { line: 'I saw you on the bat|tle|ments', notes: '1:2 2 3:4 3:2 2 3 4 2:8 r:8' },
    v2: { line: 'Your hel|met caught the sun', notes: '3:2 3:4 2:2 1:4 6,:2 1:10 r:8' },
    v3: { line: 'I load|ed up a love let|ter', notes: '1:2 2:4 3:2 5:2 4 3 2 2:6 r:10' },
    v4: { line: 'And flung it, just for fun', notes: '3:2 5:4 3:2 1:4 2:2 4:10 r:8' },
    v5: { line: 'You sent a ram to knock, knock, knock', notes: '1:2 2 3 5 3 5 5 5:6 r:12' },
    v6: { line: 'I o|pened up the door', notes: '3:2 3:4 2:2 1:4 6,:2 1:10 r:8' },
    v7: { line: 'Your ar|rows spelled my name in hearts', notes: '1:2 2:4 3:2 5:2 4 3 2 2:6 r:10' },
    v8: { line: 'A|cross the kit|chen floor', notes: '3:2 5:4 3:2 1:4 2:2 4:10 r:8' },
    pre1: { line: 'Rea|dy, aim, I love you', notes: "6:3 6:1 1':4 6:2 5:4 7:10 r:8" },
    pre2: { line: 'And here it comes, my heart', notes: "3:2 5:4 6:2 1':8 7:4 2':12" },
    ...ANTHEM_CHORUS,
    b1: { line: "Ma|ma said don't date a knight", notes: '3:2 3 1:4 6,:2 1 2 1:10 r:8' },
    b2: { line: 'She nev|er men|tioned cat|a|pults', notes: '3:2 3 2 3 5 5 6 5:10 r:8' },
    b3: { line: '(Ooh, bay|-bee)', notes: "3':8 1':4 6:12 r:8" },
    b4: { line: '(Yeah, yeah, yeah)', notes: "5:4 6 1':16 r:8" },
    whoa: { line: '(Whoa)', notes: "2':14 r:2" },
    ahem: { line: '(A|hem.)', spoken: true, notes: '5:2 3:6 r:8' },
  },
};

// ---------------------------------------------------------------------------------------------

const meadow = {
  id: 'meadow',
  title: 'Buttercup, Butter Me Up',
  artist: 'The Catapults',
  blurb: 'Written in a field, about a field. A cow plays on it.',
  bpm: 124, key: 'D', mode: 'major', swing: 0.06,
  followsIntensity: true,
  vocalOctave: -1,
  patch: { lead: 'saw', pad: 'stab', bass: 'rubber' },
  mix: { level: 1, reverb: 0.16, echo: 0.12 },
  sections: {
    intro: { bars: 4, chords: ['I', 'IV', 'V', 'IV'], drums: 'bubble', drop: [0], bass: 'bubble', pad: 'eighths', lead: [[0, 'hook']] },
    verse: {
      bars: 8, chords: ['I', 'vi', 'IV', 'V'], drums: 'bubbleVerse', fill: 'fill', bass: 'bubble', pad: 'eighths',
      vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['I', 'vi', 'IV', 'V'], drums: 'bubbleVerse', fill: 'fill', bass: 'bubble', pad: 'eighths',
      vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    chorus: {
      bars: 8, chords: ['I', 'IV', 'V', 'IV'], drums: 'bubble', fill: 'fill', bass: 'octave',
      pad: { pattern: 'hold', patch: 'saw' }, lead: ['vocal'], vocal: [[0, 'c1'], [2, 'c2'], [4, 'c1'], [6, 'c4']],
    },
    bridge: {
      bars: 8, chords: ['ii', 'V', 'I', 'vi'], drums: 'bubbleVerse', drop: [6], fill: 'fill', bass: 'half', pad: 'hold',
      vocal: [[0, 'b1'], [2, 'b2'], [4, 'b3'], [6, 'b4']],
    },
    turnaround: { bars: 2, chords: ['IV', 'V'], drums: 'cowbellSolo', crash: false, bass: 'sheepish', vocal: [[1.5, 'mooq']], feature: 'cowbell' },
  },
  form: ['intro', 'verse', 'chorus', 'verse2', 'chorus', 'bridge', { s: 'chorus', shift: 1 }, 'turnaround'],
  loop: 1,
  phrases: {
    hook: '1:2 3 5 3 1 3 5 3 1:2 4 6 4 1 4 6 4 2:2 5 7 5 2 5 7 5 1:2 4 6 4 6:4 5:4',
    v1: { line: 'Met you down at the mea|dow fair', notes: '1:2 1 3 3 5 5 6 6:10 r:8' },
    v2: { line: 'Dai|sy chains in your chain mail hair', notes: "6:2 6 4 4 1' 7 6 5:10 r:8" },
    v3: { line: 'You said hey, I said hay', notes: '5:2 6 5:4 5:2 6 5:8 r:12' },
    v4: { line: 'The cow came by and rang all day', notes: "4:2 4 6 6 1' 1' 7 5:10 r:8" },
    v5: { line: 'Pic|nic blan|ket on the bat|tle|field', notes: '1:2 1 3 3 5 5:1 5:1 6:2 6:10 r:8' },
    v6: { line: 'Cu|cum|ber sand|wich on a shield', notes: "6:2 6 4 4 1' 7 6 5:10 r:8" },
    v7: { line: 'You said wow, I said moo', notes: '5:2 6 5:4 5:2 6 5:8 r:12' },
    v8: { line: 'The cow|bell says it loves you too', notes: "4:2 4 6 6 1' 1' 7 5:10 r:8" },
    c1: { line: 'But|ter|cup, but|ter me up', notes: '5:2 6 5:4 3:2 4 5 6:10 r:8' },
    c2: { line: 'Sweet as a siege, and twice as long', notes: "2':2 1' 7 1':4 7:2 6 5 4:8 r:8" },
    c4: { line: 'Na na na, na na na na', notes: "5:2 5 7:4 2':2 1' 7 6:10 r:8" },
    b1: { line: 'Hey, hey, hay bale', notes: '2:4 4 6 5:12 r:8' },
    b2: { line: 'Hey, hey, hay bale', notes: "3:4 5 1' 6:12 r:8" },
    b3: { line: 'Ev|ery|bo|dy, say moo', notes: '2:2 2 4 4 6:4 5:12 r:8' },
    b4: { line: '(Moo.)', notes: '1:12 r:4' },
    mooq: { line: '(Moo?)', notes: "5:4 +1':4" },
  },
};

// ---------------------------------------------------------------------------------------------

const desert = {
  id: 'desert',
  title: 'Sand in My Armor',
  artist: 'The Catapults',
  blurb: 'A beach song, recorded a long way from any beach. The steel drum is nearly in tune.',
  bpm: 100, key: 'F', mode: 'major', swing: 0.05,
  followsIntensity: true,
  patch: { lead: 'steel', pad: 'stab', bass: 'rubber' },
  mix: { level: 1, reverb: 0.2, echo: 0.14 },
  sections: {
    intro: { bars: 4, chords: ['vi', 'IV', 'I', 'V'], drums: 'tropicalVerse', bass: 'tropical', pad: 'skank', lead: [[0, 'hook']] },
    verse: {
      bars: 8, chords: ['vi', 'IV', 'I', 'V'], drums: 'tropicalVerse', fill: 'fill', bass: 'tropical', pad: 'skank',
      vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['vi', 'IV', 'I', 'V'], drums: 'tropicalVerse', fill: 'fill', bass: 'tropical', pad: 'skank',
      vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    chorus: {
      bars: 8, chords: ['vi', 'IV', 'I', 'V'], drums: 'tropical', fill: 'fill', bass: 'tropical',
      pad: { pattern: 'hold', patch: 'saw' }, lead: ['vocal'], vocal: [[0, 'c1'], [2, 'c2'], [4, 'c3'], [6, 'c4']],
    },
    solo: {
      bars: 8, chords: ['vi', 'IV', 'I', 'V'], drums: 'tropical', fill: 'fill', bass: 'tropical', pad: 'skank',
      lead: [[1, 'solo']], vocal: [[0, 'gary']],
    },
    turnaround: { bars: 2, chords: ['IV', 'V'], drums: 'sheepish', crash: false, bass: 'sheepish', pad: 'hold', vocal: [[0, 'sorry']] },
  },
  form: ['intro', 'verse', 'chorus', 'verse2', 'chorus', 'solo', { s: 'chorus', shift: 1 }, 'turnaround'],
  loop: 1,
  phrases: {
    hook: "6:2 6 1' 6 3':4 2':4 4:2 4 6 4 1':4 7:4 5:2 5 1' 5 3':4 2':4 2':2 7 5 7 2':8",
    // Gary's steel drum solo. Two wrong notes, both on purpose, both his.
    solo: "4:2 6 1' 6 !#1':4 1':4 5:3 5:3 5:2 3:4 1:4 2:2 5 7 2' 7:8 3':2 2' 1' 7 6:8 " +
      "4:4 6:4 1':4 !b3':4 3':4 1':12 r:4 5:2 7 2':8",
    v1: { line: 'Hot, hot sand in my me|tal shoes', notes: '3:3 3 1:2 1 6, 1 2 1:8 r:8' },
    v2: { line: 'Ev|ery dune is a dune I lose', notes: '3:3 3 5:2 5 3 5 6 5:8 r:8' },
    v3: { line: "You're my o|a|sis, I think", notes: '1:3 1 3:2 3 2:4 1:2 6,:8 r:8' },
    v4: { line: 'Or a mi|rage. I need a drink', notes: '1:3 1 3:2 5:4 4:2 3 2 7,:6 r:8' },
    v5: { line: 'Twen|ty miles to the near|est tree', notes: '3:3 3 1:2 1 6, 1 2 1:8 r:8' },
    v6: { line: 'Ca|mel sneezed, and it fell on me', notes: '3:3 3 5:2 5 3 5 6 5:8 r:8' },
    v7: { line: "You're my o|a|sis, my love", notes: '1:3 1 3:2 3 2:4 1:2 6,:8 r:8' },
    v8: { line: 'Or a ca|mel wear|ing a glove', notes: '1:3 1 3:2 5:4 4:2 3 2 7,:6 r:8' },
    c1: { line: 'Sand in my ar|mor, sun on my shield', notes: "1':2 1':1 1':1 2':4 1':2 6:4 5:1 5:1 6:8 r:8" },
    c2: { line: 'Pine|ap|ple on the bat|tle|field', notes: "1':2 1':1 1':1 7:2 6 5:4 6:2 7:10 r:8" },
    c3: { line: 'Oh oh, oh oh, a de|sert ro|mance', notes: '3:2 3 2 1 6, 1 2 3 4:8 r:8' },
    c4: { line: "I'd march the long way round for you", notes: '5:2 5 6 5 3 2 1 2:10 r:8' },
    gary: { line: '(Take it, Gar|y.)', spoken: true, notes: '5:2 5 5 3:6 r:4' },
    sorry: { line: '(Sor|ry. Sand in the mic.)', spoken: true, notes: '5:2 3:2 5:2 5:1 5:1 3:4 r:20' },
  },
};

// ---------------------------------------------------------------------------------------------

const snow = {
  id: 'snow',
  title: 'Thaw My Drawbridge',
  artist: 'The Catapults',
  blurb: 'A power ballad. The drummer was asked to stop. He did, eventually.',
  bpm: 72, key: 'Bb', mode: 'major',
  followsIntensity: true,
  feature: 'bells',   // it is snowing, so the sleigh bells never stop
  patch: { lead: 'saw', pad: 'strings', bass: 'sub' },
  mix: { level: 1, reverb: 0.38, echo: 0.22 },
  sections: {
    intro: {
      bars: 4, chords: ['I', 'V/7', 'vi', 'IV'], drums: 'balladIntro', crash: false, bass: 'whole',
      pad: { pattern: 'arp8', patch: 'epiano' }, lead: [[0, 'hook']],
    },
    verse: {
      bars: 8, chords: ['I', 'V/7', 'vi', 'IV', 'I', 'V/7', 'IV', 'V'], drums: 'balladVerse', fill: 'balladFill',
      bass: 'ballad', pad: { pattern: 'arp8', patch: 'epiano' }, vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['I', 'V/7', 'vi', 'IV', 'I', 'V/7', 'IV', 'V'], drums: 'balladVerse', fill: 'balladFill',
      bass: 'ballad', pad: { pattern: 'arp8', patch: 'epiano' }, vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    chorus: {
      bars: 8, chords: ['IV', 'V', 'iii', 'vi', 'IV', 'V', 'I', 'I'], drums: 'ballad', fill: 'balladFill',
      bass: 'balladChorus', pad: 'hold', lead: ['vocal'], vocal: [[0, 'c1'], [2, 'c2'], [4, 'c3'], [6, 'c4']],
    },
    bridge: { bars: 4, chords: ['vi', 'IV', 'I', 'V'], drums: 'balladVerse', drop: [0], bass: 'whole', pad: 'hold', vocal: [[0, 'b1'], [2, 'b2']] },
    bigfill: { bars: 1, steps: 20, chords: ['V'], drums: 'bigfill', crash: false, bass: 'whole20', pad: 'hold20' },
    turnaround: {
      bars: 2, chords: ['IV', 'V'], drums: 'sheepish', crash: false, bass: 'whole',
      pad: { pattern: 'arp8', patch: 'epiano' }, vocal: [[0, 'alot']],
    },
  },
  form: ['intro', 'verse', 'chorus', 'verse2', 'chorus', 'bridge', 'bigfill', { s: 'chorus', shift: 2 }, 'turnaround'],
  loop: 1,
  phrases: {
    hook: "5:4 3':4 2':4 1':4 7:4 2':4 5:8 6:4 1':4 3':4 1':4 4:4 6:4 1':8",
    v1: { line: 'The snow is fall|ing on your tow|er', notes: '5,:2 1 1 2 3 3 2 2:4 7,:6 r:8' },
    v2: { line: "I've been stand|ing here for hours", notes: '3:2 3 3 2 1:4 6,:2 1:10 r:8' },
    v3: { line: 'My toes are lit|tle i|ci|cles', notes: '5,:2 1 1 2 3 5 4 2:10 r:8' },
    v4: { line: 'And still I wait for you', notes: '1:2 1:4 2:2 4:4 3:2 2:10 r:8' },
    v5: { line: 'I brought a sled and twen|ty blan|kets', notes: '5,:2 1 1 2 3 3 2 2:4 7,:6 r:8' },
    v6: { line: 'And a hot wa|ter bot|tle', notes: '3:2 3 3 2 1:4 6,:2 1:10 r:8' },
    v7: { line: 'My nose is stuck to my vi|sor', notes: '5,:2 1 1 2 3 5 4 2:10 r:8' },
    v8: { line: 'But I can wait some more', notes: '1:2 1:4 2:2 4:4 3:2 2:10 r:8' },
    c1: { line: 'So thaw my draw|bridge', notes: "1':2 1':4 7:2 6:4 5:12 r:8" },
    c2: { line: 'O|pen up your fro|zen gate', notes: "7:2 7 1':4 5:2 6 7 1':10 r:8" },
    c3: { line: "I've got a snow|ball and a dream", notes: "6:2 6 6 1' 1' 7 6 2':10 r:8" },
    c4: { line: 'And I can al|ways wait', notes: "5:2 5 6 7 1':4 1':16 r:4" },
    b1: { line: 'My heart is like a snow|man', notes: '3:2 3:4 2:2 1 1 6,:4 1:8 r:8' },
    b2: { line: "It's ve|ry cold, and has a hat", notes: '1:2 2 3 3 5 5 6 7:10 r:8' },
    alot: { line: '(Sor|ry. That was a lot.)', spoken: true, notes: '5:2 3:2 5:2 5:2 5:2 3:6 r:16' },
  },
};

// ---------------------------------------------------------------------------------------------

const volcano = {
  id: 'volcano',
  title: 'The Floor Is Lava (So Dance)',
  artist: 'The Catapults',
  blurb: 'Eurodance, from inside a mountain. Please mind the floor.',
  bpm: 138, key: 'A', mode: 'minor',
  followsIntensity: true,
  patch: { lead: 'saw', pad: 'stab', bass: 'rubber' },
  mix: { level: 1, reverb: 0.18, echo: 0.14 },
  sections: {
    intro: { bars: 8, chords: ['i', 'VI', 'III', 'VII'], drums: 'euroIntro', bass: 'offbeat', pad: 'euroStab', lead: [[4, 'hook']] },
    verse: {
      bars: 8, chords: ['i', 'VI', 'III', 'VII'], drums: 'euroVerse', fill: 'euroFill', bass: 'offbeat', pad: 'offbeat',
      vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['i', 'VI', 'III', 'VII'], drums: 'euroVerse', fill: 'euroFill', bass: 'offbeat', pad: 'offbeat',
      vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    chorus: {
      bars: 8, chords: ['i', 'VI', 'III', 'VII'], drums: 'euro', fill: 'euroFill', bass: 'offbeat', pad: 'euroStab',
      lead: ['vocal'], vocal: [[0, 'c1'], [2, 'c2'], [4, 'c3'], [6, 'c4']],
    },
    // The spoken-word part. Every eurodance song has one. This is ours. We apologize.
    breakdown: {
      bars: 8, chords: ['VI', 'VII', 'i', 'i'], drums: 'breakdown', crash: false, bass: 'whole',
      pad: { pattern: 'hold', patch: 'saw' }, vocal: [[0, 's1'], [2, 's2'], [4, 's3'], [6, 's4']],
    },
    build: { bars: 4, chords: ['VI', 'VII', 'VI', 'VII'], drums: 'euroBuild', bass: 'offbeat', pad: 'arp16', vocal: [[0, 's5'], [2, 's6']] },
    turnaround: { bars: 2, chords: ['VI', 'VII'], drums: 'sheepish', crash: false, bass: 'sheepish', pad: 'hold', vocal: [[0, 'phew']] },
  },
  form: ['intro', 'verse', 'chorus', 'verse2', 'chorus', 'breakdown', 'build',
    { s: 'chorus', shift: 2 }, { s: 'chorus', shift: 2 }, 'turnaround'],
  loop: 1,
  phrases: {
    hook: "1':2 r:1 1':1 5:2 1':2 3':4 2':2 1':2 1':2 r:1 1':1 6:2 1':2 3':4 2':2 1':2 " +
      "7:2 r:1 7:1 5:2 7:2 3':4 2':2 7:2 7:2 r:1 7:1 4:2 7:2 2':4 1':2 7:2",
    v1: { line: 'Ash in my hair, and a spark in my eye', notes: '5:2 5:1 5:1 3:4 1:1 1:1 3:2 3:1 4:1 3:10 r:8' },
    v2: { line: "Rocks in the sky, and I don't know why", notes: '5:2 5:1 5:1 7:4 5:1 5:1 4:2 3:2 2:10 r:8' },
    v3: { line: "Bay|-bee, you're hot, you're a vol|ca|no", notes: "1':2 7 5 3 1:1 1:1 3:2 4 3:10 r:8" },
    v4: { line: 'And I for|got my sun hat. Oh no', notes: '5:2 5 5 7 5 4 3 2 2:8 r:8' },
    v5: { line: 'Steam on the glass, and a beat in the floor', notes: '5:2 5:1 5:1 3:4 1:1 1:1 3:2 3:1 4:1 3:10 r:8' },
    v6: { line: 'Hop on one foot, then hop on one more', notes: '5:2 5:1 5:1 7:4 5:1 5:1 4:2 3:2 2:10 r:8' },
    v7: { line: "Bay|-bee, you're hot, you're a hot cross bun", notes: "1':2 7 5 3 1:1 1:1 3:2 4 3:10 r:8" },
    v8: { line: 'And I have just put my san|dals on', notes: '5:2 5 5 7 5 4 3 2 2:8 r:8' },
    c1: { line: 'The floor is la|va, so dance with me', pickup: 2, notes: "5:2 1':2 7:2 1':4 5:2 5:2 6:4 1':2 6:6 r:8" },
    c2: { line: 'Hot, hot rocks un|der my feet', notes: '5:2 5 7:4 5:2 4 3 2:10 r:8' },
    c3: { line: "The floor is la|va, don't touch the ground", pickup: 2, notes: "5:2 1':2 7:2 1':4 5:2 5:2 6:4 1':2 6:6 r:8" },
    c4: { line: 'Jump, jump, jump, and turn a|round', notes: "3:4 5 7 7:2 1' 2' 7:6 r:8" },
    s1: { line: 'O|kay. Lis|ten.', spoken: true, notes: '1:2 1:6 1:2 7,:6 r:16' },
    s2: { line: 'My love for you is like a vol|ca|no.', spoken: true, notes: '1:2 1 1 1 1 1 1 1 7,:2 6,:6 r:8' },
    s3: { line: 'It is ve|ry hot, and a bit of a haz|ard.', spoken: true, notes: '1:2 1 1 1 1:4 1:1 1:1 1:2 1:1 1:1 1:2 7,:6 r:6' },
    s4: { line: 'Please stand be|hind the yel|low line.', spoken: true, notes: '1:4 1 1:2 1 1 1 1 7,:6 r:8' },
    s5: { line: 'Ev|ery|bo|dy, hands up.', spoken: true, notes: '1:2 1 1 1 1:4 7,:4 r:16' },
    s6: { line: 'Not in the la|va.', spoken: true, notes: '1:4 1:2 1:2 1:4 7,:4 r:16' },
    phew: { line: '(Phew.)', spoken: true, notes: '5:8 r:8' },
  },
};

// ---------------------------------------------------------------------------------------------
// A march, because there is a castle. The band owns one drum, and two trumpets that do not agree.

const castle = {
  id: 'castle',
  title: 'Siege the Day',
  artist: 'The Catapults',
  blurb: 'A royal march. The trumpets never quite agree. The drummer is doing his best.',
  bpm: 104, key: 'Eb', mode: 'major',
  followsIntensity: true,
  feature: 'orch',      // the royal orchestra hits were paid in advance, so they play whatever happens
  vocalOctave: -1,      // a herald's voice: low, and very sure of itself
  leadOctave: -1,
  patch: { lead: 'brass', pad: 'organ', bass: 'sub' },
  mix: { level: 1, reverb: 0.3, echo: 0.08 },
  sections: {
    intro: {
      bars: 4, chords: ['I', 'IV', 'V', 'I'], drums: 'trumpets', crash: false, bass: 'whole',
      pad: { pattern: 'hold', patch: 'strings' }, lead: [[0, 'fanfare']], feature: 'lead',
    },
    verse: {
      bars: 8, chords: ['I', 'IV', 'V', 'I', 'I', 'IV', 'V', 'V'], drums: 'marchVerse', fill: 'marchFill', bass: 'plod',
      pad: 'pomp', vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['I', 'IV', 'V', 'I', 'I', 'IV', 'V', 'V'], drums: 'marchVerse', fill: 'marchFill', bass: 'plod',
      pad: 'pomp', vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    chorus: {
      bars: 8, chords: ['I', 'IV', 'I', 'V', 'I', 'IV', 'V', 'I'], drums: 'march', fill: 'marchFill', bass: 'plod',
      pad: { pattern: 'hold', patch: 'strings' }, lead: ['vocal', [1.5, 'tata']],
      vocal: [[0, 'c1'], [2, 'c2'], [4, 'c3'], [6, 'c4']],
    },
    bridge: {
      bars: 8, chords: ['vi', 'IV', 'vi', 'V'], drums: 'marchVerse', drop: [0, 1], fill: 'marchFill', bass: 'half', pad: 'hold',
      vocal: [[0, 'b1'], [2, 'b2'], [4, 'b3'], [6.5, 'b4']],
    },
    herald: { bars: 2, chords: ['V', 'V'], drums: 'drumroll', crash: false, bass: 'whole', pad: 'hold', vocal: [[0, 'hearYe']] },
    turnaround: { bars: 2, chords: ['IV', 'V'], drums: 'tryAgain', crash: false, bass: 'sheepish', pad: 'pomp', vocal: [[0, 'sameTime']] },
  },
  form: ['intro', 'verse', 'chorus', 'verse2', 'chorus', 'bridge', 'herald', { s: 'chorus', shift: 2 }, 'turnaround'],
  loop: 1,
  phrases: {
    // The fanfare. Both trumpets are sure of every note, and two of them are wrong.
    fanfare: "5,:2 5,:1 5, 1:4 3 5 4:2 4:1 4 !b6:2 6:2 1':8 5:2 5:1 5 7:4 !#1':2 2':6 1':12 r:4",
    tata: '5:2 !#5:2 6:4',
    v1: { line: 'Came to knock up|on your gate', notes: '1:6 2:2 3:6 3:2 6:6 5:2 4:6 r:2' },
    v2: { line: 'Wiped my feet and cleared my throat', notes: '5:6 5:2 2:6 2:2 3:6 2:2 1:6 r:2' },
    v3: { line: 'Knocked so long I grew a beard', notes: "3:6 3:2 5:6 5:2 6:6 7:2 1':6 r:2" },
    v4: { line: "Now it's dang|ling in the moat", notes: "2':6 1':2 7:6 6:2 5:6 4:2 2:6 r:2" },
    v5: { line: 'Sev|en years out|side your door', notes: '1:6 2:2 3:6 3:2 6:6 5:2 4:6 r:2' },
    v6: { line: 'Built a school, a bank, a shop', notes: '5:6 5:2 2:6 2:2 3:6 2:2 1:6 r:2' },
    v7: { line: "Cat|a|pult's a swing set now", notes: "3:6 3:2 5:6 5:2 6:6 7:2 1':6 r:2" },
    v8: { line: 'And my knuck|les want to stop', notes: "2':6 1':2 7:6 6:2 5:6 4:2 2:6 r:2" },
    c1: { line: 'Siege the day', notes: "5:6 6:2 1':16 r:8" },
    c2: { line: "There's a wall in the way of love", pickup: 2, notes: "1':1 1' 1':4 7:2 6 5:6 4:2 2:12 r:4" },
    c3: { line: 'Siege the night, and the day af|ter that', notes: "5:6 6:2 1':6 7:1 6 4:4 6:2 7 1':6 r:2" },
    c4: { line: "Knock, knock. Who's there? Still me.", notes: "5:3 r:1 5:3 r:1 7:2 2':6 3':8 1':6 r:2" },
    b1: { line: 'Some walls keep out the rain', notes: "3:4 3 1':4 7:2 6 6:12 r:4" },
    b2: { line: 'Some walls keep out the sheep', notes: "3:4 3 1':4 2':2 1' 7:12 r:4" },
    b3: { line: 'But your wall keeps out me', notes: "3:4 3 1':4 7:2 6 1':12 r:4" },
    b4: { line: '(And the sheep.)', spoken: true, notes: '5:2 5 3:8 r:4' },
    hearYe: { line: '(Hear ye. The siege goes up a key.)', spoken: true, notes: '5:4 3:8 r:4 5:2 5 5 5 5 3:4 r:2' },
    sameTime: { line: '(Same time to|mor|row, then.)', spoken: true, notes: '5:2 5:4 5:2 5:2 3:4 3:6 r:12' },
  },
};

// ---------------------------------------------------------------------------------------------

const piggy = {
  id: 'piggy',
  title: 'Mud About You',
  artist: 'The Catapults',
  blurb: 'Farmyard bubblegum, recorded in a puddle. The cowbell is still going.',
  bpm: 132, key: 'E', mode: 'major', swing: 0.08,
  followsIntensity: true,
  feature: 'cowbell',   // it should have been stopped. It was not
  patch: { lead: 'saw', pad: 'organ', bass: 'rubber' },
  mix: { level: 0.95, reverb: 0.14, echo: 0.1 },
  sections: {
    intro: { bars: 4, chords: ['I', 'IV', 'V', 'I'], drums: 'stomp', drop: [0], bass: 'oompah', pad: 'offbeat', lead: [[0, 'hook']] },
    verse: {
      bars: 8, chords: ['I', 'IV', 'I', 'V'], drums: 'stompVerse', fill: 'stompFill', bass: 'oompah', pad: 'offbeat',
      vocal: [[0, 'v1'], [2, 'v2'], [4, 'v3'], [6, 'v4']],
    },
    verse2: {
      bars: 8, chords: ['I', 'IV', 'I', 'V'], drums: 'stompVerse', fill: 'stompFill', bass: 'oompah', pad: 'offbeat',
      vocal: [[0, 'v5'], [2, 'v6'], [4, 'v7'], [6, 'v8']],
    },
    chorus: {
      bars: 8, chords: ['I', 'IV', 'V', 'I'], drums: 'stomp', fill: 'stompFill', bass: 'oompahWalk',
      pad: { pattern: 'offbeat', patch: 'saw' }, lead: ['vocal'], vocal: [[0, 'c1'], [2, 'c2'], [4, 'c1'], [6, 'c4']],
    },
    bridge: {
      bars: 4, chords: ['IV', 'I', 'IV', 'V'], drums: 'stompVerse', drop: [0], fill: 'stompFill', bass: 'oompah', pad: 'hold',
      vocal: [[0, 'b1'], [2, 'b2']],
    },
    riot: { bars: 4, chords: ['I', 'I', 'V', 'V'], drums: 'cowbellRiot', crash: false, bass: 'whole', pad: 'hold', vocal: [[0, 'b3'], [2, 'b4']] },
    turnaround: { bars: 2, chords: ['IV', 'V'], drums: 'cowbellOn', crash: false, bass: 'sheepish', vocal: [[0, 'boots']] },
  },
  form: ['intro', 'verse', 'chorus', 'verse2', 'chorus', 'bridge', 'riot', { s: 'chorus', shift: 1 }, 'turnaround'],
  loop: 1,
  phrases: {
    // The hook. A pig could whistle it. One did, and we paid him in turnips. The two wrong notes are his.
    hook: "1':2 r:2 5:2 r:2 1':2 3':2 2':2 1':2 6:2 r:2 4:2 r:2 6:2 1':2 7:2 6:2 " +
      "5:2 r:2 2:2 r:2 5:2 7:2 !b7:2 6:2 5:4 !#4:2 5:2 1':8",
    v1: { line: "Stuck in the mid|dle, the mud's up to here", notes: '5:2 5:1 5 6:2 5:1 4 3:2 3:1 2 1:12 r:8' },
    v2: { line: 'A keep up a|bove me, a keep at the rear', pickup: 1, notes: '5,:1 5:2 5:1 5 6:2 5:1 4 3:2 3:1 4 5:12 r:7' },
    v3: { line: 'A knight on my left and a knight on my right', pickup: 1, notes: "5:1 1':2 1':1 7 6:2 6:1 5 5:2 4:1 5 6:12 r:7" },
    v4: { line: "A pig in my lap, and he's hold|ing on tight", pickup: 1, notes: "5:1 1':2 1':1 7 6:2 6:1 5 5:2 4:1 3 2:12 r:7" },
    v5: { line: 'Lost both my boots, and my socks went as well', notes: '5:2 5:1 5 6:2 5:1 4 3:2 3:1 2 1:12 r:8' },
    v6: { line: "The mud's in my ears, and it's start|ing to smell", pickup: 1, notes: '5,:1 5:2 5:1 5 6:2 5:1 4 3:2 3:1 4 5:12 r:7' },
    v7: { line: 'My feel|ings are safe in a jar on a pig', pickup: 1, notes: "5:1 1':2 1':1 7 6:2 6:1 5 5:2 4:1 5 6:12 r:7" },
    v8: { line: "The pig's name is Clive, and he's aw|ful|ly big", pickup: 1, notes: "5:1 1':2 1':1 7 6:2 6:1 5 5:2 4:1 3 2:12 r:7" },
    c1: { line: "I'm mud a|bout you", pickup: 2, notes: '5,:2 3:6 3:2 5:6 6:14 r:4' },
    c2: { line: "Pig|gy in the mid|dle, what's a pig|gy to do", notes: '5:2 5 4 3 2 2 r:2 3:1 4 5:2 5 4:4 3:6 r:2' },
    c4: { line: 'Up to my knees in my feel|ings for you', notes: "5:2 5 6 7:6 5:2 6 1':4 7:2 6 1':6 r:2" },
    b1: { line: 'Ev|ery|bo|dy in the mid|dle', notes: "4:2 4 6 6 1' 1' 2':4 1':8 r:8" },
    b2: { line: 'Stamp your feet, if you can find them', notes: "4:2 4 6:4 1':2 1' 7 6:4 5:6 r:8" },
    b3: { line: '(Some|bo|dy stop the cow|bell.)', spoken: true, notes: '5:2 5 5 5:4 3:2 5:2 3:8 r:10' },
    b4: { line: '(No|bo|dy can stop the cow|bell.)', spoken: true, notes: '5:2 5 5 5 5:4 3:2 5:2 3:8 r:8' },
    boots: { line: '(Has an|y|one seen my boots?)', spoken: true, notes: '3:2 3 3 3 5:4 5:2 6:6 r:12' },
  },
};

// ---------------------------------------------------------------------------------------------

const shop = {
  id: 'shop',
  title: 'Please Hold (Your Siege Is Important to Us)',
  artist: 'The Catapults',
  blurb: 'The bossa nova button on a very cheap keyboard. Nobody touched the other buttons.',
  bpm: 120, key: 'F', mode: 'major',
  followsIntensity: false,
  patch: { lead: 'vibes', pad: 'organ', bass: 'pluck' },
  mix: { level: 1, reverb: 0.14, echo: 0 },
  sections: {
    count: { bars: 1, chords: ['Imaj7'], drums: 'countIn', crash: false },
    a: {
      bars: 8, chords: ['ii7', 'V7', 'Imaj7', 'vi7', 'ii7', 'V7', 'Imaj7', 'Imaj7'], drums: 'bossa', crash: false,
      bass: 'bossa', pad: 'bossa', lead: [[0, 'tuneA']], vocal: [[0, 'm0']],
    },
    a2: {
      bars: 8, chords: ['ii7', 'V7', 'Imaj7', 'vi7', 'ii7', 'V7', 'Imaj7', 'Imaj7'], drums: 'bossa', crash: false,
      bass: 'bossa', pad: 'bossa', lead: [[0, 'tuneA']], vocal: [[0, 'm1'], [4, 'm2']],
    },
    b: {
      bars: 8, chords: ['IVmaj7', 'iii7', 'vi7', 'II7', 'ii7', 'V7', 'Imaj7', 'V7'], drums: 'bossa', crash: false,
      bass: 'bossa', pad: 'bossa', lead: [[0, 'tuneB']], vocal: [[5, 'scat']],
    },
    a3: {
      bars: 8, chords: ['ii7', 'V7', 'Imaj7', 'vi7', 'ii7', 'V7', 'Imaj7', 'Imaj7'], drums: 'bossa', crash: false,
      bass: 'bossa', pad: 'bossa', lead: [[0, 'tuneA']], vocal: [[0, 'm3'], [4, 'm4']],
    },
  },
  form: ['count', 'a', 'a2', 'b', 'a3'],
  loop: 1,
  phrases: {
    tuneA: '6:6 5:2 4:4 r:4 5:6 4:2 2:4 r:4 3:6 2:2 1:4 3:4 5:12 r:4 ' +
      "6:6 5:2 4:4 6:4 7:6 5:2 2':4 1':4 7:16 r:16",
    tuneB: "3':6 1':2 6:4 r:4 2':6 7:2 5:4 r:4 1':6 6:2 3:4 r:4 6:6 1':2 2':8 " +
      "1':6 6:2 4:4 r:4 2':6 7:2 5:4 4:4 3:16 r:8 5:2 6 7 1'",
    m0: { line: 'Hel|lo. You have reached the band.', spoken: true, notes: '5:2 5:4 5:2 5 5 5 3:6 r:8' },
    m1: { line: 'Your siege is im|por|tant to us.', spoken: true, notes: '5:2 5:4 5:2 5:2 5 5 5 3:6 r:10' },
    m2: { line: 'Please con|tin|ue to hold.', spoken: true, notes: '5:4 5:2 5 5 5 3:10 r:10' },
    m3: { line: 'You are cal|ler num|ber four hun|dred.', spoken: true, notes: '5:2 5 5 5 5 5 5:4 5:2 3:6 r:8' },
    m4: { line: 'Smooth jazz is a choice. We made it.', spoken: true, notes: '5:4 5:4 5:2 5:2 5:4 5:2 5:2 3:4 r:8' },
    scat: { line: '(Ba da ba da.)', notes: '5:3 4:1 2:2 7,:10 r:16' },
  },
};

// ---------------------------------------------------------------------------------------------

const win = {
  id: 'win',
  title: 'Catapult My Heart (Victory Lap)',
  artist: 'The Catapults',
  blurb: 'The same song, but they mean it more.',
  bpm: 124, key: 'Bb', mode: 'major',
  followsIntensity: false,
  patch: { lead: 'saw', pad: 'saw', bass: 'rubber' },
  mix: { level: 1, reverb: 0.22, echo: 0.14 },
  sections: {
    sting: { bars: 2, chords: ['I', 'IV V'], drums: 'sting', bass: 'whole', pad: 'hold', lead: [[0, 'fanfare']], patch: { lead: 'brass' } },
    chorus: anthemChorus(),
    chorusX: anthemChorus([[1.5, 'adBaby'], [3.5, 'adYeah']]),
  },
  // The second chorus goes up a step. Then it loops, and comes back down. Every time.
  form: ['sting', 'chorus', { s: 'chorusX', shift: 1 }],
  loop: 1,
  phrases: {
    fanfare: "5:2 5 5 1':4 3':6 1':4 6:4 7:4 2':4",
    ...ANTHEM_CHORUS,
  },
};

// ---------------------------------------------------------------------------------------------

const lose = {
  id: 'lose',
  title: 'Better Luck Next Siege',
  artist: 'The Catapults',
  blurb: 'Played on a trombone they found behind the stage.',
  bpm: 76, key: 'G', mode: 'major',
  followsIntensity: false,
  leadOctave: -1,
  patch: { lead: 'trombone', pad: 'organ', bass: 'sub' },
  mix: { level: 1, reverb: 0.2, echo: 0 },
  sections: {
    wah: { bars: 3, chords: ['V', 'V', 'I'], drums: 'wah', crash: false, lead: [[0, 'wah']] },
    verse: {
      bars: 8, chords: ['I', 'vi', 'IV', 'V'], drums: 'limp', crash: false, bass: 'limp', pad: 'hold',
      vocal: [[0, 'l1'], [2, 'l2'], [4, 'l3'], [6, 'l4']],
    },
    sigh: {
      bars: 8, chords: ['I', 'vi', 'IV', 'V'], drums: 'limp', crash: false, bass: 'limp', pad: 'hold',
      lead: [[0, 'limpTune']], vocal: [[6, 'ohwell']],
    },
  },
  form: ['wah', 'verse', 'sigh'],
  loop: 1,
  phrases: {
    // Wah. Wah. Wah. Waaaah. The second note is wrong on purpose. So, in a way, are the others.
    wah: '2:4 !#1:4 1:4 7,:20 r:16',
    limpTune: '3:4 2:2 1 1 2 3:4 1:8 r:8 1:2 1 1 2 1 7, 6,:4 5,:8 r:8 ' +
      '3:2 3 2 1 1 2 2 1:10 r:8 1:2 1 6, 6, 1 7, 6, 5,:10 r:8',
    l1: { line: 'Well, that could have gone bet|ter', notes: '3:4 2:2 1 1 2 3:4 1:8 r:8' },
    l2: { line: "I'll write the win|ners a let|ter", notes: '1:2 1 1 2 1 7, 6,:4 5,:8 r:8' },
    l3: { line: 'It says, well done, you won the show', notes: '3:2 3 2 1 1 2 2 1:10 r:8' },
    l4: { line: 'Please tell the band I said hel|lo', notes: '1:2 1 6, 6, 1 7, 6, 5,:10 r:8' },
    ohwell: { line: '(Oh well.)', spoken: true, notes: '3:4 1:8 r:4' },
  },
};

export const TRACKS = { title, meadow, desert, snow, volcano, castle, piggy, shop, win, lose };
export const TRACK_ORDER = ['title', 'meadow', 'desert', 'snow', 'volcano', 'castle', 'piggy', 'shop', 'win', 'lose'];
