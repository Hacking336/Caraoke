// Generates original, royalty-free demo karaoke audio (synthesized instrumentals).
// Output: public/audio/*.wav  (22050 Hz, 16-bit mono)
import fs from "node:fs";
import path from "node:path";

const SR = 22050;
const OUT = path.join(process.cwd(), "public", "audio");
fs.mkdirSync(OUT, { recursive: true });

const freq = (m) => 440 * Math.pow(2, (m - 69) / 12);
const CHORD_TYPES = { maj: [0, 4, 7], min: [0, 3, 7] };

function addTone(buf, startSec, durSec, midi, amp, kind = "sine") {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(durSec * SR);
  if (start >= buf.length) return;
  const f = freq(midi);
  const attack = Math.min(0.03, durSec * 0.2);
  const release = Math.min(0.25, durSec * 0.5);
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= buf.length || idx < 0) break;
    const t = i / SR;
    let env = 1;
    if (t < attack) env = t / attack;
    else if (t > durSec - release) env = Math.max(0, (durSec - t) / release);
    const ph = 2 * Math.PI * f * t;
    let s;
    if (kind === "sine") s = Math.sin(ph);
    else if (kind === "triangle") s = (2 / Math.PI) * Math.asin(Math.sin(ph));
    else if (kind === "soft") s = Math.sin(ph) + 0.35 * Math.sin(2 * ph) + 0.12 * Math.sin(3 * ph);
    else if (kind === "pluck") s = (Math.sin(ph) + 0.4 * Math.sin(2 * ph)) * Math.exp(-t * 5);
    else s = Math.sin(ph);
    buf[idx] += s * amp * env;
  }
}

function addKick(buf, startSec, amp = 0.5) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(0.18 * SR);
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= buf.length) break;
    const t = i / SR;
    const f = 110 * Math.exp(-t * 22) + 42;
    buf[idx] += Math.sin(2 * Math.PI * f * t) * amp * Math.exp(-t * 16);
  }
}

function addHat(buf, startSec, amp = 0.08) {
  const start = Math.floor(startSec * SR);
  const len = Math.floor(0.05 * SR);
  let seed = Math.floor(startSec * 1000) + 7;
  for (let i = 0; i < len; i++) {
    const idx = start + i;
    if (idx >= buf.length) break;
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    const noise = (seed / 0x7fffffff) * 2 - 1;
    const t = i / SR;
    buf[idx] += noise * amp * Math.exp(-t * 70);
  }
}

function renderTrack(track) {
  const { duration, bpm, prog, melody = null, drums = true, padKind = "triangle" } = track;
  const buf = new Float32Array(Math.ceil(duration * SR));
  const beat = 60 / bpm;
  const bar = beat * 4;

  // Pads + bass + arpeggio
  let barIndex = 0;
  for (let t = 0; t < duration; t += bar, barIndex++) {
    const [root, type] = prog[barIndex % prog.length];
    const chord = CHORD_TYPES[type];
    const padNotes = chord.map((iv) => root + 12 + iv);
    padNotes.push(root + 24);
    // pad: sustained with soft attack
    padNotes.forEach((m, i) => addTone(buf, t, bar * 0.98, m, 0.055 - i * 0.006, padKind));
    // bass on beats 1 and 3
    addTone(buf, t, beat * 1.7, root - 12, 0.22, "sine");
    addTone(buf, t + beat * 2, beat * 1.7, root - 12, 0.2, "sine");
    // arpeggio in 8th notes
    const arp = [0, 1, 2, 3, 2, 1, 2, 1];
    for (let e = 0; e < 8; e++) {
      const m = padNotes[arp[e] % padNotes.length] + 12;
      addTone(buf, t + e * beat * 0.5, beat * 0.48, m, 0.075, "pluck");
    }
    // drums
    if (drums) {
      addKick(buf, t);
      addKick(buf, t + beat * 2, 0.42);
      for (let e = 0; e < 8; e++) {
        addHat(buf, t + e * beat * 0.5 + (e % 2 ? beat * 0.25 : 0), e % 2 ? 0.05 : 0.075);
      }
    }
  }

  // Lead melody (guide vocal synth) loops over the track
  if (melody) {
    const melodyBeats = Math.max(...melody.map((n) => n[0] + n[2])) + 1;
    const loopSec = melodyBeats * beat;
    for (let base = 0; base < duration; base += loopSec) {
      for (const [startBeat, midi, durBeats] of melody) {
        const st = base + startBeat * beat + beat * 2; // short intro before lead enters
        if (st >= duration - 0.5) continue;
        addTone(buf, st, Math.min(durBeats * beat * 0.95, duration - st - 0.05), midi + 12, 0.15, "soft");
      }
    }
  }

  // Normalize to a comfortable peak and fade out
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  const gain = peak > 0 ? 0.82 / peak : 1;
  const fade = Math.floor(1.2 * SR);
  for (let i = 0; i < buf.length; i++) {
    let g = gain;
    if (i < SR * 0.15) g *= i / (SR * 0.15);
    if (i > buf.length - fade) g *= (buf.length - i) / fade;
    buf[i] *= g;
  }
  return buf;
}

function writeWav(file, buf) {
  const dataLen = buf.length * 2;
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + dataLen, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(dataLen, 40);
  const data = Buffer.alloc(dataLen);
  for (let i = 0; i < buf.length; i++) {
    const s = Math.max(-1, Math.min(1, buf[i]));
    data.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  fs.writeFileSync(file, Buffer.concat([header, data]));
  console.log("wrote", path.basename(file), (buf.length / SR).toFixed(1) + "s");
}

const F = [53, "maj"], C = [48, "maj"], Dm = [50, "min"], Bb = [46, "maj"];
const Am = [45, "min"], G = [43, "maj"], D = [50, "maj"], A = [45, "maj"], Bm = [47, "min"], Em = [52, "min"];

const TRACKS = [
  {
    file: "lilac-lanterns",
    duration: 48,
    bpm: 92,
    prog: [F, C, Dm, Bb],
    melody: [
      [0, 69, 1.5], [1.5, 72, 0.5], [2, 74, 1], [3, 72, 1],
      [4, 69, 1], [5, 67, 1], [6, 65, 2],
      [8, 67, 1], [9, 69, 1], [10, 72, 1.5], [11.5, 74, 0.5],
      [12, 72, 1], [13, 69, 1], [14, 65, 2],
    ],
  },
  {
    file: "lilac-lanterns-guide",
    duration: 48,
    bpm: 92,
    prog: [F, C, Dm, Bb],
    melody: [
      [0, 69, 1.5], [1.5, 72, 0.5], [2, 74, 1], [3, 72, 1],
      [4, 69, 1], [5, 67, 1], [6, 65, 2],
      [8, 67, 1], [9, 69, 1], [10, 72, 1.5], [11.5, 74, 0.5],
      [12, 72, 1], [13, 69, 1], [14, 65, 2],
    ],
  },
  {
    file: "neon-harbor",
    duration: 44,
    bpm: 108,
    prog: [Am, F, C, G],
    melody: [
      [0, 64, 1], [1, 67, 1], [2, 69, 1.5], [3.5, 67, 0.5],
      [4, 65, 1], [5, 64, 1], [6, 62, 2],
      [8, 60, 1], [9, 64, 1], [10, 67, 1.5], [11.5, 64, 0.5],
      [12, 62, 1], [13, 65, 1], [14, 64, 2],
    ],
  },
  {
    file: "paper-moon-parade",
    duration: 40,
    bpm: 120,
    prog: [C, G, Am, F],
    melody: [
      [0, 72, 1], [1, 76, 0.5], [1.5, 74, 0.5], [2, 72, 1], [3, 67, 1],
      [4, 71, 1], [5, 74, 1], [6, 67, 2],
      [8, 69, 1], [9, 72, 1], [10, 76, 1], [11, 74, 1],
      [12, 72, 1], [13, 69, 1], [14, 65, 2],
    ],
  },
  {
    file: "midnight-jeepney",
    duration: 42,
    bpm: 100,
    prog: [Dm, Bb, F, C],
    melody: [
      [0, 62, 1.5], [1.5, 65, 0.5], [2, 69, 1], [3, 67, 1],
      [4, 65, 1], [5, 62, 1], [6, 60, 2],
      [8, 62, 1], [9, 65, 1], [10, 67, 1.5], [11.5, 69, 0.5],
      [12, 67, 1], [13, 64, 1], [14, 62, 2],
    ],
  },
  {
    file: "tahan-na-umaga-na",
    duration: 46,
    bpm: 76,
    prog: [D, A, Bm, G],
    padKind: "soft",
    melody: [
      [0, 66, 1], [1, 69, 1], [2, 74, 2],
      [4, 73, 1], [5, 69, 1], [6, 66, 2],
      [8, 71, 1], [9, 69, 1], [10, 66, 1], [11, 62, 1],
      [12, 64, 1], [13, 67, 1], [14, 66, 2],
    ],
  },
  {
    file: "tahan-na-umaga-na-guide",
    duration: 46,
    bpm: 76,
    prog: [D, A, Bm, G],
    padKind: "soft",
    melody: [
      [0, 66, 1], [1, 69, 1], [2, 74, 2],
      [4, 73, 1], [5, 69, 1], [6, 66, 2],
      [8, 71, 1], [9, 69, 1], [10, 66, 1], [11, 62, 1],
      [12, 64, 1], [13, 67, 1], [14, 66, 2],
    ],
  },
  {
    file: "harbor-lights-instrumental",
    duration: 40,
    bpm: 90,
    prog: [Em, C, G, D],
    drums: true,
  },
];

for (const t of TRACKS) {
  writeWav(path.join(OUT, t.file + ".wav"), renderTrack(t));
}
console.log("done");
