/**
 * Ponte da v1 pro núcleo.
 *
 * A v1 ainda trabalha com Fingering ({ valves: [b1, b2, b3], slide }). Toda
 * checagem de "dedilhado certo" da v1 passa por aqui e cai na regra única do
 * núcleo (acceptsValves): aceita principal e alternativos e IGNORA o slide,
 * que é afinação, não dedilhado. Antes, o teclado exigia slide e o toque
 * preenchia sozinho: a mesma resposta valia certo no celular e errado no PC.
 *
 * Morre junto com a v1 (Fase 5).
 */
import type { Fingering } from "../types";
import {
  acceptsValves,
  fromBooleans,
  parsePitch,
  toMidi,
  TRUMPET_BB,
} from "../core/music";

export function fingeringMatchesNote(given: Fingering, noteId: string): boolean {
  const p = parsePitch(noteId);
  if (!p) return false;
  // Bb e C usam a mesma tabela escrita: o instrumento aqui não muda o resultado.
  return acceptsValves(TRUMPET_BB, toMidi(p), fromBooleans(given.valves));
}
