/**
 * Conversão entre tempo musical (beats) e tempo real (ms).
 * Tempo da música: 0 ms = tempo 1 da peça; a pré-contagem fica em ms negativos.
 */
import type { Beats, PlayNote } from "../chart";
import type { Midi } from "../music";

export interface Timeline {
  readonly msPerBeat: number;
  toMs(beat: Beats): number;
  toBeat(ms: number): Beats;
}

/** speed: 1 = andamento original, 0.5 = metade. */
export function timeline(bpm: number, speed = 1): Timeline {
  const msPerBeat = 60_000 / (bpm * speed);
  return {
    msPerBeat,
    toMs: (beat) => beat * msPerBeat,
    toBeat: (ms) => ms / msPerBeat,
  };
}

export interface TimedNote {
  readonly id: number;
  readonly midi: Midi;
  readonly startMs: number;
  readonly durationMs: number;
}

export function timedNotes(notes: readonly PlayNote[], tl: Timeline): TimedNote[] {
  return notes.map((n) => ({
    id: n.id,
    midi: n.midi,
    startMs: tl.toMs(n.start),
    durationMs: tl.toMs(n.duration),
  }));
}
