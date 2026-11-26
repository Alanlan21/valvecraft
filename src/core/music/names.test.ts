import { describe, expect, it } from "vitest";
import { noteName } from "./names";
import { pitch } from "./pitch";

describe("noteName", () => {
  it("padrão: anglo, ♯/♭, sem oitava", () => {
    expect(noteName(pitch("C", 4, 1))).toBe("C♯");
    expect(noteName(pitch("B", 3, -1))).toBe("B♭");
  });

  it("latino com acidente ascii (formato da v1)", () => {
    expect(noteName(pitch("C", 4, 1), { nomenclature: "latin", accidentals: "ascii" })).toBe("Dó#");
    expect(noteName(pitch("B", 4, -1), { nomenclature: "latin", accidentals: "ascii" })).toBe("Sib");
  });

  it("com oitava", () => {
    expect(noteName(pitch("B", 4, -1), { nomenclature: "latin", withOctave: true })).toBe("Si♭4");
  });
});
