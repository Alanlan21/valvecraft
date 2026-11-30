import { describe, expect, it } from "vitest";
import {
  TRUMPET_BB,
  TRUMPET_C,
  acceptsValves,
  closestNoteFor,
  concertMidi,
  fingeringsFor,
  notesPlayableWith,
  optionsFor,
} from "./instrument";
import { formatValves, OPEN, valves } from "./valves";

const allEntries = [...TRUMPET_BB.chart.values()];

describe("tabela do trompete", () => {
  it("cobre Fá#3 a Dó6 sem buracos (31 notas)", () => {
    const midis = allEntries.map((e) => e.midi).sort((a, b) => a - b);
    expect(midis).toHaveLength(31);
    expect(midis).toEqual(Array.from({ length: 31 }, (_, i) => 54 + i));
  });

  // Apêndice A do plano: parcial do dedilhado principal por faixa.
  it.each([
    [2, 54, 60],
    [3, 61, 67],
    [4, 68, 72],
    [5, 73, 76],
    [6, 77, 79],
    [8, 80, 84],
  ])("parcial %i: MIDI %i a %i", (partial, low, high) => {
    for (let midi = low; midi <= high; midi++) {
      expect(fingeringsFor(TRUMPET_BB, midi)?.primary.partial, `MIDI ${midi}`).toBe(partial);
    }
  });

  it("dica de slide aparece em toda combinação com 1 e 3 juntas, e só nelas", () => {
    const withHint = allEntries.flatMap((e) =>
      optionsFor(TRUMPET_BB, e.midi)
        .filter((o) => o.slideHint)
        .map((o) => `${e.midi}:${formatValves(o.valves)}`),
    );
    // Fá#3, Sol3, Dó#4, Ré4 (principais) + Ré5 e Sol5 (alternativos 1-3)
    expect(withHint.sort()).toEqual(
      ["54:1-2-3", "55:1-3", "61:1-2-3", "62:1-3", "74:1-3", "79:1-3"].sort(),
    );
  });
});

describe("acceptsValves (a regra única de dedilhado correto)", () => {
  it("Ré4: 1-3 certo, sem exigir slide", () => {
    expect(acceptsValves(TRUMPET_BB, 62, valves(1, 3))).toBe(true);
    expect(acceptsValves(TRUMPET_BB, 62, valves(1, 2))).toBe(false);
  });

  it("aceita alternativos: Mi5 com 0, 1-2 ou 3", () => {
    expect(acceptsValves(TRUMPET_BB, 76, OPEN)).toBe(true);
    expect(acceptsValves(TRUMPET_BB, 76, valves(1, 2))).toBe(true);
    expect(acceptsValves(TRUMPET_BB, 76, valves(3))).toBe(true);
    expect(acceptsValves(TRUMPET_BB, 76, valves(1))).toBe(false);
  });

  it("nota fora da tabela nunca é aceita", () => {
    expect(acceptsValves(TRUMPET_BB, 40, OPEN)).toBe(false);
  });
});

describe("transposição", () => {
  it("Dó4 escrito soa Sib3 no Bb e Dó4 no C", () => {
    expect(concertMidi(TRUMPET_BB, 60)).toBe(58);
    expect(concertMidi(TRUMPET_C, 60)).toBe(60);
  });

  it("Bb e C compartilham a mesma tabela escrita", () => {
    expect(TRUMPET_C.chart).toBe(TRUMPET_BB.chart);
  });
});

describe("notas por dedilhado", () => {
  it("aberto toca a série: Dó4 Sol4 Dó5 Mi5 Sol5 Dó6", () => {
    expect(notesPlayableWith(TRUMPET_BB, OPEN)).toEqual([60, 67, 72, 76, 79, 84]);
  });

  it("3 sozinha só existe como alternativo de 1-2 (e do Mi5)", () => {
    expect(notesPlayableWith(TRUMPET_BB, valves(3))).toEqual([57, 64, 69, 73, 76, 81]);
  });

  it("feedback 'você tocou X': a nota mais perto da esperada", () => {
    // Esperava Ré4 (62) e apertou 1-2: o mais perto é Mi4 (64).
    expect(closestNoteFor(TRUMPET_BB, valves(1, 2), 62)).toBe(64);
  });
});
