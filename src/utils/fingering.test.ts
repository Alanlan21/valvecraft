import { describe, expect, it } from "vitest";
import type { Fingering } from "../types";
import { fingeringMatchesNote } from "./fingering";

const f = (v1: boolean, v2: boolean, v3: boolean, slide = false): Fingering => ({
  valves: [v1, v2, v3],
  slide,
});

describe("fingeringMatchesNote (ponte v1 → núcleo)", () => {
  it("Ré4 com 1-3 é certo com ou sem slide (antes: errado no PC sem Shift)", () => {
    expect(fingeringMatchesNote(f(true, false, true), "D4")).toBe(true);
    expect(fingeringMatchesNote(f(true, false, true, true), "D4")).toBe(true);
  });

  it("válvulas erradas continuam erradas", () => {
    expect(fingeringMatchesNote(f(true, true, false), "D4")).toBe(false);
  });

  it("aceita alternativo (Mi5 com 1-2) e grafia enarmônica (Réb4 = Dó#4)", () => {
    expect(fingeringMatchesNote(f(true, true, false), "E5")).toBe(true);
    expect(fingeringMatchesNote(f(true, true, true), "Db4")).toBe(true);
  });

  it("id inválido nunca é aceito", () => {
    expect(fingeringMatchesNote(f(false, false, false), "X9")).toBe(false);
  });
});
