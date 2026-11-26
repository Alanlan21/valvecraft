import { describe, expect, it } from "vitest";
import {
  defaultSpelling,
  enharmonicOf,
  frequency,
  isEnharmonic,
  parsePitch,
  pitch,
  pitchId,
  spellMidi,
  spellingsOf,
  toMidi,
} from "./pitch";

describe("toMidi", () => {
  it("usa Dó4 = 60 e Lá4 = 69", () => {
    expect(toMidi(pitch("C", 4))).toBe(60);
    expect(toMidi(pitch("A", 4))).toBe(69);
  });

  it("acidente pode cruzar a oitava (Dób4 = Si3, Si#3 = Dó4)", () => {
    expect(toMidi(pitch("C", 4, -1))).toBe(59);
    expect(toMidi(pitch("B", 3, 1))).toBe(60);
  });
});

describe("parsePitch / pitchId", () => {
  it.each(["C4", "C#4", "Db4", "Bb3", "F#5", "C6"])("ida e volta: %s", (id) => {
    expect(pitchId(parsePitch(id)!)).toBe(id);
  });

  it("aceita ♯ e ♭", () => {
    expect(parsePitch("D♭5")).toEqual(pitch("D", 5, -1));
    expect(parsePitch("F♯3")).toEqual(pitch("F", 3, 1));
  });

  it.each(["H4", "c4", "C#", "", "C##4"])("rejeita %j", (text) => {
    expect(parsePitch(text)).toBeNull();
  });
});

describe("grafias", () => {
  it("tecla preta tem duas grafias enarmônicas", () => {
    const [sharp, flat] = spellingsOf(61);
    expect(pitchId(sharp)).toBe("C#4");
    expect(pitchId(flat)).toBe("Db4");
    expect(isEnharmonic(sharp, flat)).toBe(true);
  });

  it("tecla branca tem uma grafia só", () => {
    expect(spellingsOf(60).map(pitchId)).toEqual(["C4"]);
    expect(spellMidi(64, "flat")).toEqual(pitch("E", 4));
  });

  it("enharmonicOf troca sustenido por bemol e vice-versa", () => {
    expect(pitchId(enharmonicOf(pitch("C", 4, 1))!)).toBe("Db4");
    expect(pitchId(enharmonicOf(pitch("B", 4, -1))!)).toBe("A#4");
    expect(enharmonicOf(pitch("C", 4))).toBeNull();
  });

  it("grafia padrão: Dó#, Mib, Fá#, Láb, Sib", () => {
    expect([61, 63, 66, 68, 70].map((m) => pitchId(defaultSpelling(m)))).toEqual([
      "C#4",
      "Eb4",
      "F#4",
      "Ab4",
      "Bb4",
    ]);
  });
});

describe("frequency", () => {
  it("Lá4 = 440 Hz e Dó4 ≈ 261,63 Hz", () => {
    expect(frequency(69)).toBe(440);
    expect(frequency(60)).toBeCloseTo(261.63, 2);
  });
});
