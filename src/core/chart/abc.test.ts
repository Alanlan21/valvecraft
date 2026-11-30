import { describe, expect, it } from "vitest";
import { pitchId } from "../music";
import { AbcError, parseAbc } from "./abc";
import { playNotes, type NoteEvent } from "./chart";

const abc = (body: string, header = "M:4/4\nL:1/4\nK:C") => `T:Teste\n${header}\n${body}`;
const notesOf = (source: string) =>
  parseAbc(source).events.filter((e): e is NoteEvent => e.kind === "note");

describe("parseAbc: alturas", () => {
  it("C = Dó4, c = Dó5, c' = Dó6, C, = Dó3", () => {
    expect(notesOf(abc("C c c' C, |]")).map((n) => n.midi)).toEqual([60, 72, 84, 48]);
  });

  it("armadura de Sol deixa todo Fá sustenido", () => {
    expect(notesOf(abc("F f G A |]", "M:4/4\nL:1/4\nK:G")).map((n) => pitchId(n.pitch))).toEqual([
      "F#4",
      "F#5",
      "G4",
      "A4",
    ]);
  });

  it("acidente vale até o fim do compasso, só na mesma oitava", () => {
    const names = notesOf(abc("^F F f F | F4 |]")).map((n) => pitchId(n.pitch));
    expect(names).toEqual(["F#4", "F#4", "F5", "F#4", "F4"]);
  });

  it("bequadro cancela a armadura", () => {
    expect(pitchId(notesOf(abc("=F4 |]", "M:4/4\nL:1/4\nK:G"))[0].pitch)).toBe("F4");
  });
});

describe("parseAbc: ritmo", () => {
  it("durações: 2, 3/2, /, //, 3/4 com L:1/4", () => {
    const chart = parseAbc(abc("C2 C3/2 C/ | C/ C// C// C3/4 C/4 C2 |]"));
    expect(chart.events.map((e) => e.duration)).toEqual([2, 1.5, 0.5, 0.5, 0.25, 0.25, 0.75, 0.25, 2]);
  });

  it("L:1/8 por padrão em 4/4", () => {
    expect(parseAbc("T:x\nM:4/4\nK:C\nC2 C2 C4 |]").events.map((e) => e.duration)).toEqual([1, 1, 2]);
  });

  it("pausa ocupa tempo e não vira nota", () => {
    const chart = parseAbc(abc("C z C z |]"));
    expect(chart.events.map((e) => [e.kind, e.start])).toEqual([
      ["note", 0],
      ["rest", 1],
      ["note", 2],
      ["rest", 3],
    ]);
  });

  it("ligadura junta duas notas num ataque só", () => {
    const chart = parseAbc(abc("C2 G2- | G2 C2 |]"));
    expect(playNotes(chart).map((n) => [n.midi, n.start, n.duration])).toEqual([
      [60, 0, 2],
      [67, 2, 4],
      [60, 6, 2],
    ]);
  });

  it("anacruse: primeiro compasso curto vira pickup", () => {
    const chart = parseAbc(abc("G | C D E F | G3 |]"));
    expect(chart.pickup).toBe(1);
    expect(chart.measures.map((m) => m.duration)).toEqual([1, 4, 3]);
  });

  it("andamento Q:1/8=120 vira 60 semínimas por minuto", () => {
    expect(parseAbc(abc("C4 |]", "M:4/4\nL:1/4\nQ:1/8=120\nK:C")).bpm).toBe(60);
  });
});

describe("parseAbc: erros explícitos", () => {
  it.each([
    ["compasso do meio incompleto", "C4 | C C C | C4 |]"],
    ["compasso estourado", "C C C C C | C4 |]"],
    ["ligadura entre notas diferentes", "C2- D2 |]"],
    ["repetição", "|: C4 :|"],
    ["acorde", "[CEG]4 |]"],
    ["quiáltera", "(3CDE C2 |]"],
  ])("%s", (_, body) => {
    expect(() => parseAbc(abc(body))).toThrow(AbcError);
  });

  it("sem título", () => {
    expect(() => parseAbc("M:4/4\nK:C\nC4|]")).toThrow(/título/);
  });
});
