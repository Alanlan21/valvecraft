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

/** Sopro automático: quando o jogo dá o ar (começo de nota) e quando para (antes de pausa). */
export type Breath = { readonly type: "in"; readonly timeMs: number; readonly noteId: number } | { readonly type: "out"; readonly timeMs: number };

export function breathPlan(notes: readonly TimedNote[]): Breath[] {
  const plan: Breath[] = [];
  notes.forEach((note, i) => {
    plan.push({ type: "in", timeMs: note.startMs, noteId: note.id });
    const end = note.startMs + note.durationMs;
    const next = notes[i + 1];
    // Nota emendada na seguinte: o ar segue, e a língua da próxima resolve.
    if (!next || next.startMs > end + 1) plan.push({ type: "out", timeMs: end });
  });
  return plan;
}
