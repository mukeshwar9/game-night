// The six Christmas loops (COSY JUMPER's festive sound). The same six slots as the
// regular loops in musicTracks.js, re-skinned: music.js swaps one for the other with
// FESTIVE_TRACK (musicLogic.js) while festive sound is on. Melodies are public domain
// (Jingle Bells 1857, O Tannenbaum, Dance of the Sugar Plum Fairy 1892, Shchedryk 1916,
// Deck the Halls, We Wish You a Merry Christmas); the arrangements are new. Shchedryk is
// the melody only (the English "Carol of the Bells" words are still in copyright), and
// We Wish You uses the traditional tune, not the 1935 choral arrangement.
//
// Beyond the regular pattern language: `steps` per bar (default 16; 12 makes a waltz),
// several chord symbols in a bar ('F C' shares the bar evenly), `voice: 'bell'` (music
// box lead), a 'sleigh' drum lane and `ambience: 'hearth'` (musicAmbience.js) under the notes.

const XMAS_TRACKS = {
  // ── FESTIVE: the same six slots, re-skinned. Melodies are public domain. ────────────────
  // Lobby, game list, menus. Jingle Bells chorus (J. L. Pierpont, 1857). An eighth note is two steps.
  jingle: { name: 'JINGLE COIN', festive: true, bpm: 104, swing: 0, lead: 0.25,
    chords: ['C', 'C', 'F C', 'D7 G', 'C', 'C', 'F C', 'G C'], bass: 'oct8', arp: 'up16soft',
    melody: ['E5 - E5 - E5 - - - E5 - E5 - E5 - - -', 'E5 - G5 - C5 - - D5 E5 - - - - - - -', 'F5 - F5 - F5 - - F5 F5 - E5 - E5 - E5 E5', 'E5 - D5 - D5 - E5 - D5 - - - G5 - - -', 'E5 - E5 - E5 - - - E5 - E5 - E5 - - -', 'E5 - G5 - C5 - - D5 E5 - - - - - - -', 'F5 - F5 - F5 - - F5 F5 - E5 - E5 - E5 E5', 'G5 - G5 - F5 - D5 - C5 - - - - - . .'],
    drums: { kick: 'x... .... x... ....', snare: '.... o... .... o...', sleigh: 'x.o. x.o. x.o. x.o.' } },
  // Waiting room. O Christmas Tree (O Tannenbaum, German traditional) as a music box in 3/4 over a hearth.
  hearth: { name: 'HEARTH', festive: true, bpm: 96, steps: 12, swing: 0, lead: 0.5, voice: 'bell', ambience: 'hearth',
    chords: ['C', 'C', 'Dm Dm G', 'G C C', 'C', 'C', 'Dm Dm G', 'G C C', 'C', 'G7', 'G7', 'G C C', 'C', 'C', 'Dm Dm G', 'G C C'], bass: 'whole', arp: 'bell8',
    melody: ['C5 - - C5 C5 - - - - - D5 -', 'E5 - - E5 E5 - - - - - E5 -', 'D5 - E5 - F5 - - - B4 - - -', 'D5 - - - C5 - - - - - G4 -', 'C5 - - C5 C5 - - - - - D5 -', 'E5 - - E5 E5 - - - - - E5 -', 'D5 - E5 - F5 - - - B4 - - -', 'D5 - - - C5 - - - - - G5 -', 'G5 - E5 - A5 - - - - - G5 -', 'G5 - F5 - F5 - - - - - F5 -', 'F5 - D5 - G5 - - - - - F5 -', 'F5 - E5 - E5 - - - . . G4 -', 'C5 - - C5 C5 - - - - - D5 -', 'E5 - - E5 E5 - - - - - E5 -', 'D5 - E5 - F5 - - - B4 - - -', 'D5 - - - C5 - - - - - G4 -'],
    drums: {}, delay: 0.3 },
  // Board, word, memory and dice games. After Tchaikovsky's Dance of the Sugar Plum Fairy (1892); bars 5 to 8 are ours.
  sugar: { name: 'SUGAR PLUM', festive: true, bpm: 72, swing: 0, lead: 0.5, voice: 'bell',
    chords: ['Em', 'Em A7', 'Am Em', 'B7', 'Em', 'Am Em', 'B7', 'Em'], bass: 'half', arp: 'none', pad: true,
    melody: ['. . G5 E5 G5 - F#5 - D#5 - E5 - . . . .', 'D5 D5 D5 - . . . . C#5 C#5 C#5 - . . . .', 'C5 C5 C5 - . . . . B4 - E5 - C5 - E5 -', 'B4 - - - . . . . . . . . . . . .', '. . G5 E5 G5 - F#5 - D#5 - E5 - . . . .', 'A5 A5 A5 - . . . . G5 G5 G5 - . . . .', 'F#5 F#5 F#5 - . . . . E5 - G5 - F#5 - D#5 -', 'E5 - - - . . . . . . . . . . . .'],
    drums: {}, delay: 0.34 },
  // Reflex and real-time games. Shchedryk (M. Leontovych, 1916), the four-note figure known as Carol of the Bells. 3/4.
  bells: { name: 'RING RUSH', festive: true, bpm: 172, steps: 12, swing: 0, lead: 0.5,
    chords: ['Gm', 'Gm', 'Gm', 'Gm', 'Gm', 'F', 'Eb', 'Dm', 'Gm', 'F', 'Eb', 'Dm', 'Gm', 'Gm', 'Eb', 'Dm'], bass: 'drive16', arp: 'none',
    melody: ['Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'D5 - - - C5 - D5 - Bb4 - - -', 'D5 - - - C5 - D5 - Bb4 - - -', 'D5 - - - C5 - D5 - Bb4 - - -', 'D5 - - - C5 - D5 - Bb4 - - -', 'G5 - - - F5 - G5 - D5 - - -', 'G5 - - - F5 - G5 - D5 - - -', 'Bb4 - - - A4 - Bb4 - G4 - - -', 'A4 - - - - - - - D5 - - -'],
    drums: { kick: 'x... ..x. ....', snare: '.... .... x...', hat: 'o.o. o.o. o.o.', sleigh: 'x... .... ....' } },
  // Party games. Deck the Halls (Welsh air Nos Galan, 16th century).
  deck: { name: 'DECK THE HALL', festive: true, bpm: 126, swing: 0, lead: 0.125,
    chords: ['C', 'C', 'G G C G', 'C G C C', 'C', 'C', 'G G C G', 'C G C C', 'G', 'C C C G', 'Em G D D7', 'G D G G', 'C', 'C', 'F F C G7', 'C G C C'], bass: 'bounce', arp: 'stab',
    melody: ['G5 - - - - - F5 - E5 - - - D5 - - -', 'C5 - - - D5 - - - E5 - - - C5 - - -', 'D5 - E5 - F5 - D5 - E5 - - - - - D5 -', 'C5 - - - B4 - - - C5 - - - - - - -', 'G5 - - - - - F5 - E5 - - - D5 - - -', 'C5 - - - D5 - - - E5 - - - C5 - - -', 'D5 - E5 - F5 - D5 - E5 - - - - - D5 -', 'C5 - - - B4 - - - C5 - - - - - - -', 'D5 - - - - - E5 - F5 - - - D5 - - -', 'E5 - - - - - F5 - G5 - - - D5 - - -', 'E5 - F#5 - G5 - - - A5 - B5 - C6 - - -', 'B5 - - - A5 - - - G5 - - - - - - -', 'G5 - - - - - F5 - E5 - - - D5 - - -', 'C5 - - - D5 - - - E5 - - - C5 - - -', 'A5 - A5 - A5 - A5 - G5 - - - - - F5 -', 'E5 - - - D5 - - - C5 - - - - - - -'],
    drums: { kick: 'x... ..x. x... ..x.', snare: '.... x... .... x...', sleigh: 'x.x. x.x. x.x. x.x.' } },
  // Results. We Wish You a Merry Christmas (English traditional). 3/4.
  wish: { name: 'MERRY HIGH SCORE', festive: true, bpm: 150, steps: 12, swing: 0, lead: 0.25,
    chords: ['C', 'F', 'D7', 'G', 'E7', 'Am', 'Dm G G', 'C'], bass: 'oct8', arp: 'up16soft',
    melody: ['C5 - - - C5 - D5 - C5 - B4 -', 'A4 - - - A4 - - - A4 - - -', 'D5 - - - D5 - E5 - D5 - C5 -', 'B4 - - - G4 - - - G4 - - -', 'E5 - - - E5 - F5 - E5 - D5 -', 'C5 - - - A4 - - - G4 - G4 -', 'A4 - - - D5 - - - B4 - - -', 'C5 - - - - - - - G4 - - -'],
    drums: { kick: 'x... .... ....', snare: '.... o... o...', sleigh: 'x... x... x...' } },
}

export default XMAS_TRACKS
