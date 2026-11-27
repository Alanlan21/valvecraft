/**
 * Da parte importada pra peça jogável no instrumento do jogador.
 *
 * Partitura de fora pode não caber na extensão do trompete (parte de outro
 * instrumento, oitava trocada no OMR). A primeira ferramenta é a oitava da
 * peça inteira; o que ainda sobrar é dobrado pra oitava mais perto dentro da
 * extensão, nota a nota, e a conferência avisa quantas foram.
 */
import type { Instrument, Midi } from "../music";
import { playNotes, type Chart } from "./chart";
import { adaptPart, type ImportedPart } from "./musicxml";

export interface ImportChoice {
  readonly title: string;
  readonly composer: string | null;
  readonly bpm: number;
  /** Oitavas pra cima (+) ou pra baixo (-), na peça inteira. */
  readonly octave: number;
}

/** Notas jogáveis (ligadura conta uma vez) fora da extensão. */
export function countOutOfRange(chart: Chart, low: Midi, high: Midi): number {
  return playNotes(chart).filter((n) => n.midi < low || n.midi > high).length;
}

/** Dobra cada nota fora da extensão pra oitava mais perto dentro dela. */
export function fitRange(chart: Chart, low: Midi, high: Midi): { chart: Chart; moved: number } {
  const moved = countOutOfRange(chart, low, high);
  if (moved === 0) return { chart, moved };
  const events = chart.events.map((event) => {
    if (event.kind !== "note" || (event.midi >= low && event.midi <= high)) return event;
    let octaves = 0;
    while (event.midi + 12 * octaves > high) octaves--;
    while (event.midi + 12 * octaves < low) octaves++;
    // Oitava não muda a grafia: mesma letra e acidente, só o número.
    return { ...event, midi: event.midi + 12 * octaves, pitch: { ...event.pitch, octave: event.pitch.octave + octaves } };
  });
  return { chart: { ...chart, events }, moved };
}

/**
 * Oitava que deixa a parte mais confortável no instrumento: a que deixa
 * menos notas de fora; empate fica com a escrita original e, depois, com o
 * registro mais perto do meio do trompete (Lá4 escrito).
 */
export function suggestOctave(part: ImportedPart, instrument: Instrument): number {
  const { low, high } = instrument.range;
  const rated = [0, -1, 1, -2, 2].map((octave) => {
    const chart = adaptPart(part, instrument.transposition, octave);
    const midis = playNotes(chart)
      .map((n) => n.midi)
      .sort((a, b) => a - b);
    const median = midis[Math.floor(midis.length / 2)] ?? 69;
    return { octave, out: countOutOfRange(chart, low, high), distance: Math.abs(median - 69) };
  });
  rated.sort((a, b) => a.out - b.out || Math.abs(a.octave) - Math.abs(b.octave) || a.distance - b.distance);
  return rated[0].octave;
}

/** A peça que o jogo toca: escrita do instrumento, extensão, título e andamento escolhidos. */
export function playableChart(part: ImportedPart, instrument: Instrument, choice: ImportChoice): { chart: Chart; moved: number } {
  const adapted = adaptPart(part, instrument.transposition, choice.octave);
  const { chart, moved } = fitRange(adapted, instrument.range.low, instrument.range.high);
  return {
    chart: { ...chart, title: choice.title, composer: choice.composer ?? undefined, bpm: choice.bpm },
    moved,
  };
}
