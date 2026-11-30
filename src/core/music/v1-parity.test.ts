/**
 * Paridade com a v1, contra um retrato congelado do código dela
 * (__fixtures__/v1.json, gerado de main@aed2b84 antes da v1 ser apagada).
 * Garante que a reconstrução não muda dado musical sem querer.
 * As únicas diferenças permitidas estão escritas aqui, com o motivo.
 */
import { describe, expect, it } from "vitest";
import v1 from "./__fixtures__/v1.json";
import { concertMidi, fingeringsFor, TRUMPET_BB, TRUMPET_C } from "./instrument";
import { noteName } from "./names";
import { defaultSpelling, enharmonicOf, frequency, parsePitch, pitchId, toMidi } from "./pitch";
import { fromBooleans } from "./valves";

const midiOf = (id: string) => toMidi(parsePitch(id)!);
type Triple = [boolean, boolean, boolean];

describe("paridade com a v1", () => {
  it("dedilhado principal = fingeringMap da v1 nas 42 entradas", () => {
    expect(v1.fingerings).toHaveLength(42);
    for (const f of v1.fingerings) {
      expect(fingeringsFor(TRUMPET_BB, midiOf(f.id))?.primary.valves, f.id).toBe(
        fromBooleans(f.valves as Triple),
      );
    }
  });

  it("dica de slide cobre tudo que a v1 exigia e só acrescenta Fá#3/Solb3 (correção)", () => {
    const added: string[] = [];
    for (const f of v1.fingerings) {
      const hint = fingeringsFor(TRUMPET_BB, midiOf(f.id))!.primary.slideHint;
      if (f.slide) expect(hint, f.id).toBe(true);
      if (hint && !f.slide) added.push(f.id);
    }
    expect(added.sort()).toEqual(["F#3", "Gb3"]);
  });

  it("grafia padrão = lista canônica da v1 (31 notas)", () => {
    for (const id of v1.canonical) expect(pitchId(defaultSpelling(midiOf(id)))).toBe(id);
  });

  it("nomes = toDisplayName da v1, anglo e latino", () => {
    for (const [id, names] of Object.entries(v1.names)) {
      const p = parsePitch(id)!;
      expect(noteName(p, { nomenclature: "anglo", accidentals: "ascii" })).toBe(names.anglo);
      expect(noteName(p, { nomenclature: "latin", accidentals: "ascii" })).toBe(names.latin);
    }
  });

  it("enarmonia: igual à v1 onde ela tinha, e cobre as lacunas da tabela dela", () => {
    const gapsFilled: string[] = [];
    for (const [id, expected] of Object.entries(v1.enharmonics)) {
      const mine = enharmonicOf(parsePitch(id)!);
      if (expected) expect(pitchId(mine!), id).toBe(expected);
      else if (mine) gapsFilled.push(id);
    }
    expect(gapsFilled.sort()).toEqual(["Ab5", "Bb3", "Bb4", "Bb5", "F#3"]);
  });

  it("frequência exibida = a da v1, no Bb e no C", () => {
    for (const [id, hz] of Object.entries(v1.frequencies)) {
      const midi = midiOf(id);
      expect(Math.round(frequency(concertMidi(TRUMPET_BB, midi)))).toBe(hz.Bb);
      expect(Math.round(frequency(concertMidi(TRUMPET_C, midi)))).toBe(hz.C);
    }
  });
});
