/**
 * Altura musical canônica.
 *
 * Na v1 uma nota era a string "C#4" mais 4 campos derivados (name, octave,
 * vexflowKey, id), e a enarmonia vivia em 3 tabelas diferentes. Aqui a nota é
 * só {step, alter, octave}. MIDI, grafia, enarmonia e frequência são
 * calculados, nunca tabelados.
 */

export type Step = "C" | "D" | "E" | "F" | "G" | "A" | "B";

/** -1 = bemol, 0 = natural, 1 = sustenido. Dobrados ficam fora (o jogo não usa). */
export type Alter = -1 | 0 | 1;

export interface Pitch {
  readonly step: Step;
  readonly alter: Alter;
  /** Oitava em notação científica: Dó central = C4. */
  readonly octave: number;
}

/** Número MIDI (C4 = 60). No trompete, sempre a nota ESCRITA, salvo quando dito. */
export type Midi = number;

export const STEPS: readonly Step[] = ["C", "D", "E", "F", "G", "A", "B"];

const STEP_SEMITONES: Record<Step, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

/** Atalho pra criar uma altura: pitch("C", 4, 1) = Dó#4. */
export function pitch(step: Step, octave: number, alter: Alter = 0): Pitch {
  return { step, alter, octave };
}

export function toMidi(p: Pitch): Midi {
  return (p.octave + 1) * 12 + STEP_SEMITONES[p.step] + p.alter;
}

/** Duas grafias da mesma tecla (Dó#4 e Réb4) são enarmônicas. */
export function isEnharmonic(a: Pitch, b: Pitch): boolean {
  return toMidi(a) === toMidi(b);
}

// ── Texto ⇄ Pitch ───────────────────────────────────────────────────────────

// Passo sempre maiúsculo: assim "Bb4" é Si bemol sem ambiguidade.
const PITCH_PATTERN = /^([A-G])([#♯b♭]?)(-?\d+)$/;

/** Lê "C#4", "Bb3", "D♭5". Devolve null se o texto não for uma altura. */
export function parsePitch(text: string): Pitch | null {
  const match = PITCH_PATTERN.exec(text.trim());
  if (!match) return null;
  const [, step, accidental, octave] = match;
  const alter: Alter =
    accidental === "#" || accidental === "♯"
      ? 1
      : accidental === "b" || accidental === "♭"
        ? -1
        : 0;
  return pitch(step as Step, Number(octave), alter);
}

/** Id no formato da v1 ("C#4", "Eb4"): bom pra chave e pra log. */
export function pitchId(p: Pitch): string {
  const accidental = p.alter === 1 ? "#" : p.alter === -1 ? "b" : "";
  return `${p.step}${accidental}${p.octave}`;
}

// ── MIDI → grafias ──────────────────────────────────────────────────────────

// Para cada classe de altura (0 = Dó ... 11 = Si): grafia natural, ou as
// duas grafias da tecla preta (sustenido a partir de baixo, bemol a partir de cima).
const NATURAL_BY_PC: Partial<Record<number, Step>> = {
  0: "C",
  2: "D",
  4: "E",
  5: "F",
  7: "G",
  9: "A",
  11: "B",
};
const SHARP_BY_PC: Partial<Record<number, Step>> = {
  1: "C",
  3: "D",
  6: "F",
  8: "G",
  10: "A",
};
const FLAT_BY_PC: Partial<Record<number, Step>> = {
  1: "D",
  3: "E",
  6: "G",
  8: "A",
  10: "B",
};

function pitchClass(midi: Midi): number {
  return ((midi % 12) + 12) % 12;
}

function octaveOf(midi: Midi): number {
  return Math.floor(midi / 12) - 1;
}

/**
 * Escreve um MIDI com a preferência pedida. Teclas brancas saem naturais.
 * Nunca gera Dób, Si#, Mi# ou Fáb (o jogo não precisa).
 */
export function spellMidi(midi: Midi, prefer: "sharp" | "flat"): Pitch {
  const pc = pitchClass(midi);
  const octave = octaveOf(midi);
  const natural = NATURAL_BY_PC[pc];
  if (natural) return pitch(natural, octave);
  return prefer === "sharp"
    ? pitch(SHARP_BY_PC[pc]!, octave, 1)
    : pitch(FLAT_BY_PC[pc]!, octave, -1);
}

/** Todas as grafias usuais de um MIDI: 1 (tecla branca) ou 2 (tecla preta). */
export function spellingsOf(midi: Midi): Pitch[] {
  const sharp = spellMidi(midi, "sharp");
  const flat = spellMidi(midi, "flat");
  return sharp.alter === 0 ? [sharp] : [sharp, flat];
}

// Grafia padrão da v1 pras teclas pretas: Dó#, Mib, Fá#, Láb, Sib.
const DEFAULT_PREFERENCE: Partial<Record<number, "sharp" | "flat">> = {
  1: "sharp",
  3: "flat",
  6: "sharp",
  8: "flat",
  10: "flat",
};

/** A grafia "mais comum" de cada tecla, igual à lista canônica da v1. */
export function defaultSpelling(midi: Midi): Pitch {
  return spellMidi(midi, DEFAULT_PREFERENCE[pitchClass(midi)] ?? "sharp");
}

/** A outra grafia da mesma tecla (Dó# ⇄ Réb), ou null pras naturais. */
export function enharmonicOf(p: Pitch): Pitch | null {
  if (p.alter === 0) return null;
  return spellMidi(toMidi(p), p.alter === 1 ? "flat" : "sharp");
}

// ── Som ─────────────────────────────────────────────────────────────────────

/** Frequência em Hz (afinação igual, Lá4 = 440 por padrão). */
export function frequency(midi: Midi, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}
