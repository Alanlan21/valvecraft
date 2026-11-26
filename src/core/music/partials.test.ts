import { describe, expect, it } from "vitest";
import { harmonicSeries, partialOf } from "./partials";
import { OPEN, valves } from "./valves";

const TRUMPET_FUNDAMENTAL = 48; // Dó3 escrito

describe("série harmônica", () => {
  it("do trompete (escrito): Dó3 Dó4 Sol4 Dó5 Mi5 Sol5 Sib5 Dó6 Ré6 Mi6", () => {
    expect(harmonicSeries(TRUMPET_FUNDAMENTAL)).toEqual([
      48, 60, 67, 72, 76, 79, 82, 84, 86, 88,
    ]);
  });
});

describe("partialOf", () => {
  it("notas abertas: Dó4 = 2º, Sol4 = 3º, Dó5 = 4º", () => {
    expect(partialOf(60, OPEN, TRUMPET_FUNDAMENTAL)).toBe(2);
    expect(partialOf(67, OPEN, TRUMPET_FUNDAMENTAL)).toBe(3);
    expect(partialOf(72, OPEN, TRUMPET_FUNDAMENTAL)).toBe(4);
  });

  it("mesmo dedilhado, parciais diferentes (1-2: Lá3 = 2º, Mi4 = 3º, Lá4 = 4º)", () => {
    const v = valves(1, 2);
    expect([57, 64, 69].map((m) => partialOf(m, v, TRUMPET_FUNDAMENTAL))).toEqual([2, 3, 4]);
  });

  it("dedilhado que não produz a nota dá null (Ré4 aberto)", () => {
    expect(partialOf(62, OPEN, TRUMPET_FUNDAMENTAL)).toBeNull();
  });
});
