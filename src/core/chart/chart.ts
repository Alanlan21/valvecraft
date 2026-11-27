/**
 * Peça: a música como eventos no tempo.
 *
 * Unidade de tempo: semínima = 1 "beat". Uma 3/4 tem compassos de 3 beats,
 * uma 6/8 também (6 colcheias = 3 semínimas). O andamento é sempre em
 * semínimas por minuto.
 */
import type { Midi, Pitch } from "../music";

export type Beats = number;

export interface Meter {
  readonly beats: number;
  readonly unit: number;
}

export interface KeySignature {
  /** Quintas: Sol = 1 (um ♯), Fá = -1 (um ♭), Dó = 0. */
  readonly fifths: number;
  readonly name: string;
}

export interface NoteEvent {
  readonly kind: "note";
  readonly pitch: Pitch;
  readonly midi: Midi;
  readonly start: Beats;
  readonly duration: Beats;
  /** Ligada à próxima nota (mesma altura): soa como uma nota só. */
  readonly tieToNext: boolean;
  readonly measure: number;
}

export interface RestEvent {
  readonly kind: "rest";
  readonly start: Beats;
  readonly duration: Beats;
  readonly measure: number;
}

export type ChartEvent = NoteEvent | RestEvent;

export interface Measure {
  readonly index: number;
  readonly start: Beats;
  readonly duration: Beats;
}

export interface Chart {
  readonly title: string;
  readonly composer?: string;
  readonly meter: Meter;
  readonly key: KeySignature;
  /** Semínimas por minuto. */
  readonly bpm: number;
  readonly events: readonly ChartEvent[];
  readonly measures: readonly Measure[];
  /** Duração da anacruse (0 se a peça começa no tempo 1). */
  readonly pickup: Beats;
  readonly totalBeats: Beats;
}

export function measureLength(meter: Meter): Beats {
  return (meter.beats * 4) / meter.unit;
}

/**
 * Nota jogável: o que o jogador ataca. Notas ligadas viram UMA nota longa
 * (um ataque só), como no instrumento.
 */
export interface PlayNote {
  readonly id: number;
  readonly midi: Midi;
  readonly pitch: Pitch;
  readonly start: Beats;
  readonly duration: Beats;
  /** Índices em chart.events que compõem esta nota (mais de um se houver ligadura). */
  readonly eventIndexes: readonly number[];
}

export function playNotes(chart: Chart): PlayNote[] {
  const result: PlayNote[] = [];
  let pending: { first: NoteEvent; duration: Beats; indexes: number[] } | null = null;

  chart.events.forEach((event, index) => {
    if (event.kind !== "note") return;
    if (pending) {
      // Continuação de uma ligadura: soma a duração na nota que já começou.
      pending.duration += event.duration;
      pending.indexes.push(index);
    } else {
      pending = { first: event, duration: event.duration, indexes: [index] };
    }
    if (!event.tieToNext) {
      result.push({
        id: result.length,
        midi: pending.first.midi,
        pitch: pending.first.pitch,
        start: pending.first.start,
        duration: pending.duration,
        eventIndexes: pending.indexes,
      });
      pending = null;
    }
  });

  return result;
}

/** Durações que a pauta sabe desenhar sem quebrar em ligaduras. */
export const DRAWABLE_DURATIONS: readonly Beats[] = [
  4, 3, 2, 1.5, 1, 0.75, 0.5, 0.375, 0.25,
];

export function isDrawableDuration(duration: Beats): boolean {
  return DRAWABLE_DURATIONS.some((d) => Math.abs(d - duration) < 1e-9);
}
