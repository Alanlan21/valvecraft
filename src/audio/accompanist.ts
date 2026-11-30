/**
 * Acompanhamento agendado como o metrônomo ("A tale of two clocks"): um timer
 * acorda a cada 25 ms e agenda no relógio do áudio as notas de piano que
 * começam nos próximos 150 ms. Pausa e recomeço cortam o que estava soando.
 */
import type { Midi } from "../core/music";
import type { AudioClock } from "./clock";
import { audio } from "./engine";

const WAKE_MS = 25;
const HORIZON_MS = 150;
/** Depois disso a nota já terminou com folga (abafador incluso): sai da lista. */
const FORGET_AFTER_MS = 1500;

/** Nota em ms da música, em ordem de começo. */
export interface PlannedNote {
  readonly midi: Midi;
  readonly startMs: number;
  readonly durationMs: number;
}

export class Accompanist {
  private timer: ReturnType<typeof setInterval> | null = null;
  private next = 0;
  private voices: { endMs: number; cut: () => void }[] = [];

  constructor(
    private readonly clock: AudioClock,
    private readonly notes: readonly PlannedNote[],
  ) {}

  /** Começa (ou retoma) de onde a música está: notas que já começaram não voltam. */
  start(): void {
    this.stop();
    const now = this.clock.nowMs();
    this.next = this.notes.findIndex((n) => n.startMs >= now - 5);
    if (this.next === -1) this.next = this.notes.length;
    this.timer = setInterval(() => this.pump(), WAKE_MS);
    this.pump();
  }

  /** Fim da peça: para de agendar e deixa o último acorde soar. */
  ring(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.voices = [];
  }

  /** Para de agendar e abafa o que estava soando ou agendado. */
  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const voice of this.voices) voice.cut();
    this.voices = [];
  }

  private pump(): void {
    const now = this.clock.nowMs();
    const horizon = now + HORIZON_MS;
    while (this.next < this.notes.length && this.notes[this.next].startMs <= horizon) {
      const note = this.notes[this.next++];
      const cut = audio.pianoNote(this.clock.contextTimeAt(note.startMs), note.midi, note.durationMs / 1000);
      if (cut) this.voices.push({ endMs: note.startMs + note.durationMs, cut });
    }
    if (this.voices.length > 64) this.voices = this.voices.filter((v) => v.endMs + FORGET_AFTER_MS > now);
  }
}
