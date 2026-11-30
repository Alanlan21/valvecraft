/**
 * Série harmônica e parciais.
 *
 * Com as válvulas soltas o trompete só toca os harmônicos da fundamental. Cada
 * combinação de válvulas abaixa essa série inteira. Então dá pra descobrir em
 * qual parcial uma nota soa: altura + abaixamento das válvulas = harmônico aberto.
 * É o "andar" de embocadura, e é o que diferencia notas de mesmo dedilhado
 * (Dó4, Sol4 e Dó5 são todas abertas, em parciais 2, 3 e 4).
 */
import type { Midi } from "./pitch";
import { lowering, type Valves } from "./valves";

/** Maior parcial considerado (o 10º já é Mi6 no trompete). */
export const MAX_PARTIAL = 10;

/**
 * MIDI do n-ésimo harmônico, arredondado pra afinação igual.
 * Calculado, não tabelado: fundamental + 12·log2(n).
 */
export function harmonicMidi(fundamental: Midi, n: number): Midi {
  return Math.round(fundamental + 12 * Math.log2(n));
}

/** Os harmônicos abertos de 1 até MAX_PARTIAL. */
export function harmonicSeries(fundamental: Midi): Midi[] {
  return Array.from({ length: MAX_PARTIAL }, (_, i) =>
    harmonicMidi(fundamental, i + 1),
  );
}

/**
 * Em qual parcial `midi` soa com o dedilhado `v`. Devolve null se a combinação
 * não cai em nenhum harmônico (ou seja: esse dedilhado não produz essa nota).
 */
export function partialOf(
  midi: Midi,
  v: Valves,
  fundamental: Midi,
): number | null {
  const openHarmonic = midi + lowering(v);
  const index = harmonicSeries(fundamental).indexOf(openHarmonic);
  return index === -1 ? null : index + 1;
}
