const SHARP_SCALE = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const FLAT_SCALE = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

export interface ChordToken {
  chord: string | null;
  text: string;
}

export function transposeChordToken(chord: string, semitones: number): string {
  if (semitones % 12 === 0) return chord;
  if (chord.includes("/")) {
    const [m, b] = chord.split("/");
    return `${transposeChordToken(m, semitones)}/${transposeRoot(b, semitones)}`;
  }
  const m = /^([A-G][b#]?)(.*)$/.exec(chord.trim());
  if (!m) return chord;
  return `${transposeRoot(m[1], semitones)}${m[2]}`;
}

function transposeRoot(root: string, semitones: number): string {
  const useFlats = root.includes("b");
  const scale = useFlats ? FLAT_SCALE : SHARP_SCALE;
  let idx = scale.indexOf(root);
  if (idx < 0) idx = SHARP_SCALE.indexOf(root);
  if (idx < 0) return root;
  const shifted = ((idx + semitones) % 12 + 12) % 12;
  return scale[shifted];
}

export function chordToNashville(chord: string, keyRoot: string): string {
  const cleanKey = keyRoot.replace(/m$/, "").trim();
  let keyIdx = SHARP_SCALE.indexOf(cleanKey);
  if (keyIdx < 0) keyIdx = FLAT_SCALE.indexOf(cleanKey);
  if (keyIdx < 0) return chord;
  if (chord.includes("/")) {
    const [m, b] = chord.split("/");
    return `${chordToNashville(m, cleanKey)}/${chordToNashville(b, cleanKey)}`;
  }
  const match = /^([A-G][b#]?)(.*)$/.exec(chord.trim());
  if (!match) return chord;
  let rIdx = SHARP_SCALE.indexOf(match[1]);
  if (rIdx < 0) rIdx = FLAT_SCALE.indexOf(match[1]);
  if (rIdx < 0) return chord;
  const deg = ["1", "b2", "2", "b3", "3", "4", "#4", "5", "b6", "6", "b7", "7"][((rIdx - keyIdx) % 12 + 12) % 12];
  return `${deg}${match[2]}`;
}

export function parseChordLines(raw: string, semitones = 0, nnsKey?: string): ChordToken[][] {
  const norm = raw.replace(/<br\s*\/?>/gi, "\n").replace(/<slide>/gi, "\n\n");
  return norm.split("\n").map((line) => {
    const segs: ChordToken[] = [];
    const re = /\[([^\]]+)\]/g;
    let last = 0;
    let pendingChord: string | null = null;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const before = line.slice(last, m.index);
      if (before.length > 0 || pendingChord) {
        segs.push({ chord: pendingChord, text: before });
        pendingChord = null;
      }
      let c = transposeChordToken(m[1].trim(), semitones);
      if (nnsKey) c = chordToNashville(c, nnsKey);
      pendingChord = c;
      last = m.index + m[0].length;
    }
    const tail = line.slice(last);
    if (tail.length > 0 || pendingChord || segs.length === 0) {
      segs.push({ chord: pendingChord, text: tail });
    }
    return segs;
  });
}

export function extractChordDiagramFiles(raw: string, semitones = 0): { chord: string; file: string }[] {
  const re = /\[([^\]]+)\]/g;
  const seen = new Set<string>();
  const out: { chord: string; file: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw)) !== null) {
    const c = transposeChordToken(m[1].trim(), semitones);
    if (!c || /sus4|dim|m7/i.test(c) || seen.has(c)) continue;
    seen.add(c);
    const fname = c.replace(/#/g, "sharp").replace(/sus/g, "").toLowerCase() + ".jpg";
    out.push({ chord: c, file: fname });
  }
  return out;
}
