/**
 * Paridade com a v1: importa o código REAL da v1 e compara com o núcleo.
 * Garante que a reconstrução não muda nenhum dado musical sem querer.
 * As únicas diferenças permitidas estão escritas aqui, com o motivo.
 *
 * Quando a v1 for apagada (Fase 5), estes testes viram fixtures em JSON.
 */
import { describe, expect, it } from "vitest";
import { allNotes, fingeringMap } from "../../data/fingeringMap";
import {
  getEnharmonicNote,
  getQuizDisplayFrequency,
  toDisplayName,
} from "../../utils/noteUtils";
import { concertMidi, fingeringsFor, TRUMPET_BB, TRUMPET_C } from "./instrument";
import { noteName } from "./names";
import { defaultSpelling, enharmonicOf, frequency, parsePitch, pitchId, toMidi } from "./pitch";
import { fromBooleans } from "./valves";

const v1Entries = Object.entries(fingeringMap);
const midiOf = (id: string) => toMidi(parsePitch(id)!);

describe("paridade com a v1", () => {
  it("dedilhado principal = fingeringMap da v1 nas 42 entradas", () => {
    expect(v1Entries).toHaveLength(42);
    for (const [id, f] of v1Entries) {
      expect(fingeringsFor(TRUMPET_BB, midiOf(id))?.primary.valves, id).toBe(
        fromBooleans(f.valves),
      );
    }
  });

  it("dica de slide cobre tudo que a v1 exigia e só acrescenta Fá#3/Solb3 (correção)", () => {
    const added: string[] = [];
    for (const [id, f] of v1Entries) {
      const hint = fingeringsFor(TRUMPET_BB, midiOf(id))!.primary.slideHint;
      if (f.slide) expect(hint, id).toBe(true);
      if (hint && !f.slide) added.push(id);
    }
    expect(added.sort()).toEqual(["F#3", "Gb3"]);
  });

  it("grafia padrão = lista canônica da v1 (31 notas)", () => {
    expect(allNotes).toHaveLength(31);
    for (const note of allNotes) {
      expect(pitchId(defaultSpelling(midiOf(note.id)))).toBe(note.id);
    }
  });

  it("nomes = toDisplayName da v1, anglo e latino", () => {
    for (const [id] of v1Entries) {
      const p = parsePitch(id)!;
      const v1Name = id.replace(/-?\d+$/, "");
      for (const nomenclature of ["anglo", "latin"] as const) {
        expect(noteName(p, { nomenclature, accidentals: "ascii" })).toBe(
          toDisplayName(v1Name, nomenclature),
        );
      }
    }
  });

  it("enarmonia: igual à v1 onde ela tinha, e cobre as lacunas da tabela dela", () => {
    const gapsFilled: string[] = [];
    for (const note of allNotes) {
      const v1 = getEnharmonicNote(note);
      const v2 = enharmonicOf(parsePitch(note.id)!);
      if (v1) expect(pitchId(v2!), note.id).toBe(v1.id);
      else if (v2) gapsFilled.push(note.id);
    }
    // A tabela da v1 (noteUtils.ts:45-66) não tinha estas.
    expect(gapsFilled.sort()).toEqual(["Ab5", "Bb3", "Bb4", "Bb5", "F#3"]);
  });

  it("frequência exibida = getQuizDisplayFrequency da v1, no Bb e no C", () => {
    for (const note of allNotes) {
      const midi = midiOf(note.id);
      expect(Math.round(frequency(concertMidi(TRUMPET_BB, midi)))).toBe(
        getQuizDisplayFrequency(note, "Bb"),
      );
      expect(Math.round(frequency(concertMidi(TRUMPET_C, midi)))).toBe(
        getQuizDisplayFrequency(note, "C"),
      );
    }
  });
});
