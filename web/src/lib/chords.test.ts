import { describe, expect, it } from "vitest";
import {
  chordToNashville,
  extractChordDiagramFiles,
  parseChordLines,
  transposeChordToken,
} from "./chords";

describe("Chord transposition and Nashville parser", () => {
  it("transposes major, minor, sharp, flat, and slash chords cleanly", () => {
    expect(transposeChordToken("G", 2)).toBe("A");
    expect(transposeChordToken("Am", 3)).toBe("Cm");
    expect(transposeChordToken("D/F#", 2)).toBe("E/G#");
    expect(transposeChordToken("Bb", -2)).toBe("Ab");
  });

  it("converts chords to Nashville Number System relative to key", () => {
    expect(chordToNashville("G", "G")).toBe("1");
    expect(chordToNashville("D", "G")).toBe("5");
    expect(chordToNashville("Em", "G")).toBe("6m");
    expect(chordToNashville("C/E", "G")).toBe("4/6");
  });

  it("parses inline bracket chords and diagram filenames", () => {
    const lines = parseChordLines("[C]Amazing [G]grace<br>[F]How sweet", 2);
    expect(lines).toHaveLength(2);
    expect(lines[0][0].chord).toBe("D");
    expect(lines[0][0].text).toBe("Amazing ");
    expect(lines[0][1].chord).toBe("A");
    expect(lines[1][0].chord).toBe("G");

    const files = extractChordDiagramFiles("[C]Test [G#]Line [Csus4]Skip", 0);
    expect(files).toEqual([
      { chord: "C", file: "c.jpg" },
      { chord: "G#", file: "gsharp.jpg" },
    ]);
  });
});
