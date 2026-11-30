/**
 * O juiz ÚNICO.
 *
 * Regras (na ordem em que valem):
 * 1. Só um ATAQUE julga uma nota. Segurar válvulas sem soprar não vale nada.
 * 2. O ataque vai pra nota pendente mais próxima que aceita aquelas válvulas e
 *    ainda está na janela de acerto. Sem nenhuma assim, vai pra mais próxima
 *    dentro da janela de erro (empate: a mais antiga). Longe de qualquer nota,
 *    é "ataque solto": não pontua e não quebra combo.
 * 3. As válvulas são avaliadas no instante do ataque. Erradas: "dedilhado".
 *    Certas: |offset| decide perfeito / ótimo / bom; além disso, erro de tempo.
 *    O sinal do offset diz se foi cedo (-) ou tarde (+).
 * 4. Nota longa: soltar o sopro antes de SUSTAIN_RATIO da duração marca "curta".
 * 5. Nota sem ataque até o fim da janela: erro.
 * Janelas em ms, não em beats: a dificuldade não muda com o andamento.
 */
import { acceptsValves, type Instrument, type Valves } from "../music";
import type { TimedNote } from "./timing";

export type HitGrade = "perfect" | "great" | "good";
export type Judgment = HitGrade | "miss" | "wrong";

export interface Windows {
  readonly perfect: number;
  readonly great: number;
  readonly good: number;
  /** Até onde um ataque ainda "pertence" à nota. */
  readonly miss: number;
}

/** Generoso pra treino; o osu!mania é bem mais apertado. */
export const DEFAULT_WINDOWS: Windows = { perfect: 40, great: 80, good: 130, miss: 180 };

/** Notas mais curtas que isso não cobram sustentação. */
export const SUSTAIN_MIN_MS = 450;
export const SUSTAIN_RATIO = 0.7;

export function isHit(j: Judgment): j is HitGrade {
  return j === "perfect" || j === "great" || j === "good";
}

export interface NoteOutcome {
  readonly noteId: number;
  readonly judgment: Judgment;
  /** + = atrasado, - = adiantado. Ausente se não houve ataque. */
  readonly offsetMs?: number;
  readonly given?: Valves;
  /** Soltou o sopro cedo numa nota longa. */
  readonly short: boolean;
}

export type JudgeEvent =
  | { readonly type: "judged"; readonly note: TimedNote; readonly outcome: NoteOutcome }
  | { readonly type: "released-early"; readonly note: TimedNote; readonly heldRatio: number }
  | { readonly type: "hold-complete"; readonly note: TimedNote }
  | { readonly type: "stray"; readonly timeMs: number; readonly valves: Valves };

export class Judge {
  private readonly outcomes = new Map<number, NoteOutcome>();
  private holding: TimedNote | null = null;

  constructor(
    private readonly notes: readonly TimedNote[],
    private readonly instrument: Instrument,
    private readonly windows: Windows = DEFAULT_WINDOWS,
  ) {}

  /** Nota sendo sustentada agora (pra pista desenhar a cauda sendo consumida). */
  get heldNote(): TimedNote | null {
    return this.holding;
  }

  outcome(noteId: number): NoteOutcome | undefined {
    return this.outcomes.get(noteId);
  }

  get finished(): boolean {
    return this.outcomes.size === this.notes.length && !this.holding;
  }

  attack(timeMs: number, valves: Valves): JudgeEvent[] {
    const events = [...this.tick(timeMs), ...this.release(timeMs)];
    const note = this.pick(timeMs, valves);
    if (!note) {
      events.push({ type: "stray", timeMs, valves });
      return events;
    }

    const offsetMs = timeMs - note.startMs;
    const judgment = this.classify(note, valves, Math.abs(offsetMs));
    const outcome: NoteOutcome = { noteId: note.id, judgment, offsetMs, given: valves, short: false };
    this.outcomes.set(note.id, outcome);
    if (isHit(judgment)) this.holding = note;
    events.push({ type: "judged", note, outcome });
    return events;
  }

  release(timeMs: number): JudgeEvent[] {
    const note = this.holding;
    if (!note) return [];
    this.holding = null;
    const heldRatio = Math.min(1, Math.max(0, (timeMs - note.startMs) / note.durationMs));
    if (note.durationMs >= SUSTAIN_MIN_MS && heldRatio < SUSTAIN_RATIO) {
      const previous = this.outcomes.get(note.id)!;
      this.outcomes.set(note.id, { ...previous, short: true });
      return [{ type: "released-early", note, heldRatio }];
    }
    return [];
  }

  /** Avança o tempo: fecha sustentações completas e marca notas perdidas. */
  tick(timeMs: number): JudgeEvent[] {
    const events: JudgeEvent[] = [];
    if (this.holding && timeMs >= this.holding.startMs + this.holding.durationMs) {
      events.push({ type: "hold-complete", note: this.holding });
      this.holding = null;
    }
    for (const note of this.notes) {
      if (note.startMs - this.windows.miss > timeMs) break;
      if (!this.outcomes.has(note.id) && timeMs > note.startMs + this.windows.miss) {
        const outcome: NoteOutcome = { noteId: note.id, judgment: "miss", short: false };
        this.outcomes.set(note.id, outcome);
        events.push({ type: "judged", note, outcome });
      }
    }
    return events;
  }

  /**
   * A próxima nota a tocar (a primeira sem julgamento cuja janela de acerto
   * ainda não passou) aceita este dedilhado agora? A entrada usa isso pra não
   * esperar à toa: dedilhado certo ataca na hora. Só a primeira conta, pra um
   * dedilhado de passagem não "adiantar" a nota de depois numa passagem rápida.
   * `lateOnly`: só depois do começo da nota (no sopro automático, quem chega
   * antes espera a língua do jogo, no tempo exato).
   */
  expects(timeMs: number, valves: Valves, lateOnly = false): boolean {
    for (const note of this.notes) {
      if (this.outcomes.has(note.id) || note.startMs + this.windows.good < timeMs) continue;
      const offset = timeMs - note.startMs;
      if (lateOnly && offset < 0) return false;
      return Math.abs(offset) <= this.windows.good && acceptsValves(this.instrument, note.midi, valves);
    }
    return false;
  }

  private classify(note: TimedNote, valves: Valves, absOffset: number): Judgment {
    if (!acceptsValves(this.instrument, note.midi, valves)) return "wrong";
    if (absOffset <= this.windows.perfect) return "perfect";
    if (absOffset <= this.windows.great) return "great";
    if (absOffset <= this.windows.good) return "good";
    return "miss";
  }

  /**
   * Qual nota esse ataque toca. O dedilhado funciona como a coluna num jogo de
   * ritmo: numa passagem rápida, uma semicolcheia tocada 80 ms atrasada continua
   * sendo ela, e não a nota seguinte "adiantada com dedilhado errado".
   */
  private pick(timeMs: number, valves: Valves): TimedNote | null {
    let nearest: TimedNote | null = null;
    let playable: TimedNote | null = null;
    const closer = (a: TimedNote, b: TimedNote | null) =>
      !b || Math.abs(timeMs - a.startMs) < Math.abs(timeMs - b.startMs);
    for (const note of this.notes) {
      if (note.startMs - this.windows.miss > timeMs) break;
      if (this.outcomes.has(note.id)) continue;
      const distance = Math.abs(timeMs - note.startMs);
      if (distance > this.windows.miss) continue;
      if (closer(note, nearest)) nearest = note;
      const fits = distance <= this.windows.good && acceptsValves(this.instrument, note.midi, valves);
      if (fits && closer(note, playable)) playable = note;
    }
    return playable ?? nearest;
  }
}
