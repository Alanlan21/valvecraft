/**
 * Instrumento como DADO.
 *
 * A tabela guarda só o que é escolha humana: qual dedilhado é o principal e
 * quais alternativos são aceitos. O resto é derivado:
 * - parcial: pela série harmônica (partials.ts);
 * - dica de slide: combinações com as válvulas 1 e 3 juntas soam altas e pedem
 *   o slide da 3ª válvula. Na v1 isso era um campo digitado nota a nota (e o
 *   Fá#3 ficou sem), e ainda era EXIGIDO como parte do dedilhado.
 */
import { parsePitch, toMidi, type Midi } from "./pitch";
import { partialOf } from "./partials";
import { isPressed, parseValves, type Valves } from "./valves";

export interface FingeringOption {
  readonly valves: Valves;
  /** Parcial em que a nota soa com esse dedilhado (derivado). */
  readonly partial: number;
  /** Mostrar "use o slide da 3ª" (derivado). Nunca é requisito pra acertar. */
  readonly slideHint: boolean;
}

export interface NoteFingerings {
  /** Nota escrita. */
  readonly midi: Midi;
  /** O dedilhado que o jogo ensina e mostra. */
  readonly primary: FingeringOption;
  /** Outros dedilhados válidos: aceitos como resposta certa. */
  readonly alternates: readonly FingeringOption[];
}

export type InstrumentId = "trumpet-bb" | "trumpet-c";

export interface Instrument {
  readonly id: InstrumentId;
  readonly name: string;
  /** Semitons do escrito pro som real. Trompete em Si♭: -2. */
  readonly transposition: number;
  /** Fundamental escrita (pedal), base da série harmônica. */
  readonly fundamental: Midi;
  /** Extensão escrita suportada pelo jogo. */
  readonly range: { readonly low: Midi; readonly high: Midi };
  readonly chart: ReadonlyMap<Midi, NoteFingerings>;
}

// ── Dados ───────────────────────────────────────────────────────────────────

/** Fundamental escrita do trompete (Bb e C): Dó3. */
const TRUMPET_FUNDAMENTAL: Midi = 48;

/**
 * [nota escrita, principal, ...alternativos aceitos]. Principal = tabela da v1.
 * Alternativos = os que métodos e tabelas usuais ensinam:
 * - 3 no lugar de 1-2 (mesmo abaixamento de 3 semitons);
 * - Ré5 1-3, Mib5 2-3, Mi5 1-2 ou 3, Sol5 1-3: a mesma nota pelo parcial de cima.
 * O teste de integridade garante que todo dedilhado aqui cai num harmônico.
 */
const TRUMPET_TABLE: ReadonlyArray<readonly [string, string, ...string[]]> = [
  ["F#3", "1-2-3"],
  ["G3", "1-3"],
  ["G#3", "2-3"],
  ["A3", "1-2", "3"],
  ["Bb3", "1"],
  ["B3", "2"],
  ["C4", "0"],
  ["C#4", "1-2-3"],
  ["D4", "1-3"],
  ["Eb4", "2-3"],
  ["E4", "1-2", "3"],
  ["F4", "1"],
  ["F#4", "2"],
  ["G4", "0"],
  ["G#4", "2-3"],
  ["A4", "1-2", "3"],
  ["Bb4", "1"],
  ["B4", "2"],
  ["C5", "0"],
  ["C#5", "1-2", "3"],
  ["D5", "1", "1-3"],
  ["Eb5", "2", "2-3"],
  ["E5", "0", "1-2", "3"],
  ["F5", "1"],
  ["F#5", "2"],
  ["G5", "0", "1-3"],
  ["G#5", "2-3"],
  ["A5", "1-2", "3"],
  ["Bb5", "1"],
  ["B5", "2"],
  ["C6", "0"],
];

function buildOption(noteText: string, midi: Midi, valvesText: string): FingeringOption {
  const v = parseValves(valvesText);
  if (v === null) throw new Error(`Dedilhado inválido "${valvesText}" em ${noteText}`);
  const partial = partialOf(midi, v, TRUMPET_FUNDAMENTAL);
  if (partial === null) {
    throw new Error(`${valvesText} não produz ${noteText} em nenhum parcial`);
  }
  return { valves: v, partial, slideHint: isPressed(v, 1) && isPressed(v, 3) };
}

function buildChart(
  table: typeof TRUMPET_TABLE,
): ReadonlyMap<Midi, NoteFingerings> {
  const chart = new Map<Midi, NoteFingerings>();
  for (const [noteText, primary, ...alternates] of table) {
    const p = parsePitch(noteText);
    if (!p) throw new Error(`Nota inválida na tabela: ${noteText}`);
    const midi = toMidi(p);
    chart.set(midi, {
      midi,
      primary: buildOption(noteText, midi, primary),
      alternates: alternates.map((alt) => buildOption(noteText, midi, alt)),
    });
  }
  return chart;
}

// Bb e C usam a mesma tabela ESCRITA; só o som muda (transposição).
const TRUMPET_CHART = buildChart(TRUMPET_TABLE);
const TRUMPET_RANGE = { low: 54, high: 84 } as const; // Fá#3 a Dó6

export const TRUMPET_BB: Instrument = {
  id: "trumpet-bb",
  name: "Trompete em Si♭",
  transposition: -2,
  fundamental: TRUMPET_FUNDAMENTAL,
  range: TRUMPET_RANGE,
  chart: TRUMPET_CHART,
};

export const TRUMPET_C: Instrument = {
  id: "trumpet-c",
  name: "Trompete em Dó",
  transposition: 0,
  fundamental: TRUMPET_FUNDAMENTAL,
  range: TRUMPET_RANGE,
  chart: TRUMPET_CHART,
};

export const INSTRUMENTS: Readonly<Record<InstrumentId, Instrument>> = {
  "trumpet-bb": TRUMPET_BB,
  "trumpet-c": TRUMPET_C,
};

// ── Consultas ───────────────────────────────────────────────────────────────

export function fingeringsFor(
  instrument: Instrument,
  writtenMidi: Midi,
): NoteFingerings | undefined {
  return instrument.chart.get(writtenMidi);
}

/** Todas as opções da nota, principal primeiro. */
export function optionsFor(instrument: Instrument, writtenMidi: Midi): FingeringOption[] {
  const entry = fingeringsFor(instrument, writtenMidi);
  return entry ? [entry.primary, ...entry.alternates] : [];
}

/**
 * A regra ÚNICA de "dedilhado correto": as válvulas batem com o principal ou
 * com um alternativo. Slide não entra (é afinação), em qualquer dispositivo.
 */
export function acceptsValves(
  instrument: Instrument,
  writtenMidi: Midi,
  given: Valves,
): boolean {
  return optionsFor(instrument, writtenMidi).some((o) => o.valves === given);
}

/** Nota escrita → som real (ex.: Dó4 escrito no Bb soa Sib3). */
export function concertMidi(instrument: Instrument, writtenMidi: Midi): Midi {
  return writtenMidi + instrument.transposition;
}

export function writtenFromConcert(instrument: Instrument, concert: Midi): Midi {
  return concert - instrument.transposition;
}

export function inRange(instrument: Instrument, writtenMidi: Midi): boolean {
  return writtenMidi >= instrument.range.low && writtenMidi <= instrument.range.high;
}

/** Notas (escritas, em ordem) que um dedilhado produz, contando alternativos. */
export function notesPlayableWith(instrument: Instrument, given: Valves): Midi[] {
  return [...instrument.chart.values()]
    .filter((entry) => acceptsValves(instrument, entry.midi, given))
    .map((entry) => entry.midi)
    .sort((a, b) => a - b);
}

/**
 * Pro feedback "você tocou X": a nota desse dedilhado mais perto da que era
 * esperada. Empate vai pra mais grave. Null se o dedilhado não toca nada aqui.
 */
export function closestNoteFor(
  instrument: Instrument,
  given: Valves,
  near: Midi,
): Midi | null {
  const candidates = notesPlayableWith(instrument, given);
  if (candidates.length === 0) return null;
  return candidates.reduce((best, midi) =>
    Math.abs(midi - near) < Math.abs(best - near) ? midi : best,
  );
}
