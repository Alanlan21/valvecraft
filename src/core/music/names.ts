/**
 * Nomes das notas pra exibição. Uma função pra todas as telas: na v1 a pauta
 * do Ritmo ignorava a nomenclatura escolhida porque cada tela formatava do
 * seu jeito.
 */
import type { Alter, Pitch, Step } from "./pitch";

export type Nomenclature = "anglo" | "latin";
/** "ascii" = # e b (igual à v1); "unicode" = ♯ e ♭ (pra UI nova). */
export type AccidentalStyle = "ascii" | "unicode";

const LATIN_NAMES: Record<Step, string> = {
  C: "Dó",
  D: "Ré",
  E: "Mi",
  F: "Fá",
  G: "Sol",
  A: "Lá",
  B: "Si",
};

export function stepName(step: Step, nomenclature: Nomenclature): string {
  return nomenclature === "latin" ? LATIN_NAMES[step] : step;
}

export function accidentalSymbol(alter: Alter, style: AccidentalStyle): string {
  if (alter === 0) return "";
  if (style === "unicode") return alter === 1 ? "♯" : "♭";
  return alter === 1 ? "#" : "b";
}

export interface NoteNameOptions {
  nomenclature?: Nomenclature;
  accidentals?: AccidentalStyle;
  /** Inclui a oitava: "Dó♯4". */
  withOctave?: boolean;
}

/** "C♯", "Dó♯", "Si♭4"... Padrão: anglo, unicode, sem oitava. */
export function noteName(p: Pitch, options: NoteNameOptions = {}): string {
  const {
    nomenclature = "anglo",
    accidentals = "unicode",
    withOctave = false,
  } = options;
  const name =
    stepName(p.step, nomenclature) + accidentalSymbol(p.alter, accidentals);
  return withOctave ? `${name}${p.octave}` : name;
}
