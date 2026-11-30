/**
 * Uma partida: liga relógio de áudio, entrada, juiz, placar, som, pista e pauta.
 * Fica fora do React: o React só recebe eventos (placar, fase), nunca frames.
 *
 * Domínios de tempo:
 * - desenho e metrônomo: clock.nowMs() (o que está soando);
 * - entrada e juiz: clock.inputMs() (com a calibração do jogador).
 */
import { Accompanist, type PlannedNote } from "../audio/accompanist";
import { audio } from "../audio/engine";
import { AudioClock } from "../audio/clock";
import { Metronome, type ClickPlan } from "../audio/metronome";
import { measureLength, playNotes, type Chart, type PlayNote, type SoundingNote } from "../core/chart";
import {
  breathPlan,
  DEFAULT_WINDOWS,
  InputMachine,
  isHit,
  Judge,
  ScoreKeeper,
  timedNotes,
  timeline,
  type Breath,
  type InputAction,
  type JudgeEvent,
  type ScoreSnapshot,
  type Timeline,
} from "../core/engine";
import {
  acceptsValves,
  closestNoteFor,
  concertMidi,
  fingeringsFor,
  harmonicMidi,
  inRange,
  lowering,
  type Instrument,
  type Midi,
  type ValveNumber,
  type Valves,
} from "../core/music";
import type { FieldBeat, FieldFrame, FieldNote, NoteStatus, Playfield } from "../render/playfield";
import type { StaffView } from "../render/staff";

const VALVE_BIT: Record<ValveNumber, number> = { 1: 1, 2: 2, 3: 4 };

export type MetronomeMode = "sempre" | "contagem" | "desligado";
export type SessionPhase = "ready" | "countin" | "playing" | "paused" | "finished";

export interface SessionOptions {
  readonly instrument: Instrument;
  readonly speed: number;
  readonly metronome: MetronomeMode;
  /** Sopro automático: o jogo dá o ar e a língua; o jogador só dedilha. */
  readonly autoArticulation: boolean;
  readonly latencyMs: number;
  /** Notas do acompanhamento (piano), em som real e em tempos da Chart. */
  readonly accompaniment?: readonly SoundingNote[];
}

export interface SessionCallbacks {
  onScore(snapshot: ScoreSnapshot): void;
  onPhase(phase: SessionPhase): void;
  /** false quando o navegador não liberou o áudio: a partida segue sem som. */
  onSound?(available: boolean): void;
}

export class GameSession {
  readonly chart: Chart;
  readonly tl: Timeline;
  private readonly notes: PlayNote[];
  private readonly fieldNotes: FieldNote[];
  private readonly breaths: Breath[];
  private breathIndex = 0;
  private readonly countInBeats: number;
  private readonly endMs: number;
  private judge!: Judge;
  private input!: InputMachine;
  private keeper!: ScoreKeeper;
  private clock: AudioClock | null = null;
  private metronome: Metronome | null = null;
  private readonly backing: PlannedNote[];
  private accompanist: Accompanist | null = null;
  private nextIndex = 0;
  private raf = 0;
  private phaseValue: SessionPhase = "ready";

  constructor(
    chart: Chart,
    private readonly options: SessionOptions,
    private readonly field: Playfield,
    private readonly staff: StaffView,
    private readonly callbacks: SessionCallbacks,
  ) {
    this.chart = chart;
    this.tl = timeline(this.chart.bpm, options.speed);
    this.notes = playNotes(this.chart);
    const timed = timedNotes(this.notes, this.tl);
    this.breaths = breathPlan(timed);
    this.fieldNotes = timed.map((t, i) => {
      const fingering = fingeringsFor(options.instrument, this.notes[i].midi)!;
      return {
        id: t.id,
        startMs: t.startMs,
        durationMs: t.durationMs,
        valves: fingering.primary.valves,
        partial: fingering.primary.partial,
        slideHint: fingering.primary.slideHint,
      };
    });

    // Pré-contagem: um compasso inteiro antes da grade, e se houver anacruse,
    // os tempos que faltam pra ela cair no lugar certo (ex.: 3/4 com 1 tempo:
    // "1 2 3 | 1 2" e a música entra no 3).
    const bar = measureLength(this.chart.meter);
    this.countInBeats = bar + (this.chart.pickup > 0 ? bar - this.chart.pickup : 0);
    this.endMs = this.tl.toMs(this.chart.totalBeats);
    this.backing = (options.accompaniment ?? []).map((n) => {
      const startMs = this.tl.toMs(n.start);
      return { midi: n.midi, startMs, durationMs: this.tl.toMs(n.start + n.duration) - startMs };
    });

    this.field.setChart(this.fieldNotes, this.buildBeats(), this.tl.msPerBeat);
    this.field.setBreathLabel(options.autoArticulation);
    this.field.setFrameSource(this.frame);
    this.reset();
    this.setPhase("ready");
  }

  get phase(): SessionPhase {
    return this.phaseValue;
  }

  get progress(): number {
    if (!this.clock) return 0;
    return Math.min(1, Math.max(0, this.clock.nowMs() / this.endMs));
  }

  /** Começa do início (precisa vir de um gesto do usuário, por causa do áudio). */
  async start(): Promise<void> {
    const sound = await audio.unlock();
    this.callbacks.onSound?.(sound);
    // Piano só pra peça com acompanhamento; sem ele, a peça segue com o trompete sozinho.
    const piano = sound && this.backing.length > 0 && (await audio.loadPiano()).ok;
    // Recomeçar no meio da partida (R): metrônomo e nota da rodada anterior param
    // aqui, depois do await, pra dois "começar" seguidos não deixarem dois metrônomos.
    this.metronome?.stop();
    this.accompanist?.stop();
    audio.noteOff();
    this.stopLoop();
    this.reset();
    this.field.clearFeedback();
    // Sem áudio liberado, o relógio vira o da página e não há metrônomo.
    this.clock = new AudioClock(sound ? audio.context : null, this.options.latencyMs);
    this.clock.start(-this.tl.toMs(this.countInBeats));
    this.metronome = sound
      ? new Metronome(
          this.clock,
          this.clickPlan(),
          this.options.metronome === "sempre" ? Infinity : this.options.metronome === "contagem" ? -1 : -Infinity,
        )
      : null;
    this.metronome?.start();
    this.accompanist = piano ? new Accompanist(this.clock, this.backing) : null;
    this.accompanist?.start();
    this.setPhase("countin");
    this.loop();
  }

  pause(): void {
    if (this.phaseValue !== "countin" && this.phaseValue !== "playing") return;
    this.clock?.pause();
    this.metronome?.stop();
    this.accompanist?.stop();
    audio.noteOff();
    this.stopLoop();
    this.setPhase("paused");
  }

  resume(): void {
    if (this.phaseValue !== "paused" || !this.clock) return;
    // Volta um compasso, pra dar tempo de se situar.
    this.clock.resume(this.tl.toMs(measureLength(this.chart.meter)));
    this.metronome?.start();
    this.accompanist?.start();
    this.setPhase(this.clock.nowMs() < 0 ? "countin" : "playing");
    this.loop();
  }

  /** Volta pro ensaio: para tudo e deixa a peça no começo, pronta pra tocar. */
  stop(): void {
    this.stopLoop();
    this.metronome?.stop();
    this.metronome = null;
    this.accompanist?.stop();
    this.accompanist = null;
    audio.noteOff();
    this.clock = null;
    this.reset();
    this.field.clearFeedback();
    this.staff.scrollTo(0);
    this.setPhase("ready");
  }

  dispose(): void {
    this.stopLoop();
    this.metronome?.stop();
    this.accompanist?.stop();
    audio.noteOff();
  }

  // ── Entrada (chamada pelo teclado/toque com event.timeStamp) ───────────────

  valveDown(n: ValveNumber, perfMs: number): void {
    if (this.active) this.handle(this.input.valveDown(n, this.catchUp(perfMs)));
    else this.input.trackValves((this.input.currentValves | VALVE_BIT[n]) as Valves);
  }

  valveUp(n: ValveNumber, perfMs: number): void {
    if (this.active) this.handle(this.input.valveUp(n, this.catchUp(perfMs)));
    else this.input.trackValves((this.input.currentValves & ~VALVE_BIT[n]) as Valves);
  }

  blowDown(perfMs: number): void {
    if (this.active) this.handle(this.input.blowDown(this.catchUp(perfMs)));
  }

  blowUp(perfMs: number): void {
    if (this.active) this.handle(this.input.blowUp(this.catchUp(perfMs)));
  }

  // ── Interno ────────────────────────────────────────────────────────────────

  private get active(): boolean {
    return this.phaseValue === "countin" || this.phaseValue === "playing";
  }

  private inputTime(perfMs: number): number {
    return this.clock ? this.clock.inputMs(perfMs) : 0;
  }

  /**
   * Antes de uma tecla, resolve o que aconteceu até o instante dela (o próximo
   * quadro pode demorar): a língua que esperava os dedos e, no automático, o ar
   * de cada nota. Assim a ordem dos eventos é a do tempo, não a dos quadros.
   */
  private catchUp(perfMs: number): number {
    const timeMs = this.inputTime(perfMs);
    this.advanceInput(timeMs);
    return timeMs;
  }

  private reset(): void {
    // Quem já está segurando válvulas antes do começo continua segurando.
    const held = this.input?.currentValves ?? 0;
    this.judge = new Judge(timedNotes(this.notes, this.tl), this.options.instrument, DEFAULT_WINDOWS);
    this.input = new InputMachine({
      autoBreath: this.options.autoArticulation,
      // Dedilhado que a próxima nota pede, no tempo dela, ataca na hora. No sopro
      // automático, só depois do começo da nota: antes, quem dá a língua é o jogo.
      isTarget: (valves, timeMs) => this.judge.expects(timeMs, valves, this.options.autoArticulation),
    });
    this.input.trackValves(held);
    this.breathIndex = 0;
    this.keeper = new ScoreKeeper();
    this.nextIndex = 0;
    this.staff.clearMarks();
    this.callbacks.onScore(this.keeper.snapshot());
  }

  private setPhase(phase: SessionPhase): void {
    this.phaseValue = phase;
    this.callbacks.onPhase(phase);
  }

  private handle(actions: InputAction[]): void {
    for (const action of actions) {
      if (action.type === "attack") {
        const events = this.judge.attack(action.timeMs, action.valves);
        this.playAttack(events, action.valves);
        this.apply(events);
      } else {
        audio.noteOff();
        this.apply(this.judge.release(action.timeMs));
      }
    }
  }

  /** O som segue o dedilhado, como num trompete de verdade. */
  private playAttack(events: JudgeEvent[], valves: Valves): void {
    const judged = events.find((e) => e.type === "judged");
    let written: Midi | null;
    if (judged && judged.type === "judged") {
      if (judged.outcome.judgment !== "wrong") {
        written = judged.note.midi;
      } else {
        // Válvula errada: mesmo parcial (mesma embocadura), outro abaixamento.
        const partial = fingeringsFor(this.options.instrument, judged.note.midi)!.primary.partial;
        const candidate = harmonicMidi(this.options.instrument.fundamental, partial) - lowering(valves);
        written = inRange(this.options.instrument, candidate)
          ? candidate
          : closestNoteFor(this.options.instrument, valves, judged.note.midi);
      }
    } else {
      const near = this.notes[this.nextIndex]?.midi ?? this.notes[this.notes.length - 1].midi;
      written = closestNoteFor(this.options.instrument, valves, near);
    }
    if (written !== null) audio.noteOn(concertMidi(this.options.instrument, written));
  }

  private apply(events: JudgeEvent[]): void {
    if (events.length === 0) return;
    for (const event of events) {
      this.keeper.apply(event);
      if (event.type === "judged") {
        const { judgment, offsetMs, given } = event.outcome;
        this.field.judged(judgment, offsetMs, given ?? 0);
        this.staff.mark(this.notes[event.note.id].eventIndexes, isHit(judgment) ? "hit" : "miss");
      }
    }
    this.callbacks.onScore(this.keeper.snapshot());
  }

  /**
   * O que a entrada tem pra resolver até agora, em ordem de tempo: ataques que
   * esperavam os dedos e, no sopro automático, o ar e a língua de cada nota.
   * A ordem importa num quadro atrasado: o ar que parou antes de um dedilhado
   * assentar cancela a nota ligada que ainda não tinha soado.
   */
  private advanceInput(nowMs: number): void {
    for (;;) {
      const due = this.input.dueMs;
      const breath = this.options.autoArticulation ? this.breaths[this.breathIndex] : undefined;
      const breathMs = breath && breath.timeMs <= nowMs ? breath.timeMs : Infinity;
      if (due <= nowMs && due <= breathMs) {
        this.handle(this.input.flush(due));
      } else if (breath && breathMs !== Infinity) {
        this.breathIndex++;
        if (breath.type === "out") {
          this.handle(this.input.breatheOut(breath.timeMs));
        } else {
          const note = this.notes[breath.noteId];
          const ready =
            !this.judge.outcome(breath.noteId) && acceptsValves(this.options.instrument, note.midi, this.input.currentValves);
          this.handle(this.input.breatheIn(breath.timeMs, ready));
        }
      } else {
        return;
      }
    }
  }

  private loop = (): void => {
    if (!this.clock) return;
    const inputNow = this.clock.inputMs(performance.now());
    this.advanceInput(inputNow);
    this.apply(this.judge.tick(inputNow));

    while (this.nextIndex < this.notes.length && this.judge.outcome(this.nextIndex)) this.nextIndex++;

    const now = this.clock.nowMs();
    this.staff.scrollTo(this.tl.toBeat(now));
    if (this.phaseValue === "countin" && now >= 0) this.setPhase("playing");
    if (this.judge.finished && now > this.endMs + 600) {
      this.finish();
      return;
    }
    this.raf = requestAnimationFrame(this.loop);
  };

  private finish(): void {
    this.stopLoop();
    this.metronome?.stop();
    this.accompanist?.ring();
    audio.noteOff();
    this.setPhase("finished");
  }

  private stopLoop(): void {
    cancelAnimationFrame(this.raf);
  }

  snapshot(): ScoreSnapshot {
    return this.keeper.snapshot();
  }

  /** Pra testes automatizados: o plano da peça e o tempo de entrada agora. */
  debugPlan(): Array<{ startMs: number; durationMs: number; valves: Valves; midi: Midi }> {
    return this.fieldNotes.map((n, i) => ({ startMs: n.startMs, durationMs: n.durationMs, valves: n.valves, midi: this.notes[i].midi }));
  }

  inputNow(): number {
    return this.clock ? this.clock.inputMs(performance.now()) : -Infinity;
  }

  /** O que a pista precisa pra desenhar este quadro. */
  private frame = (): FieldFrame | null => {
    if (!this.clock) {
      return {
        songMs: -this.tl.toMs(this.countInBeats),
        valves: this.input.currentValves,
        blowing: false,
        heldNoteId: null,
        statusOf: () => "pending",
        nextNote: this.fieldNotes[0] ?? null,
        countIn: null,
      };
    }
    const songMs = this.clock.nowMs();
    const statusOf = (id: number): NoteStatus => {
      const outcome = this.judge.outcome(id);
      if (!outcome) return "pending";
      return isHit(outcome.judgment) ? "hit" : "missed";
    };
    let countIn: number | null = null;
    if (songMs < 0) {
      const bar = measureLength(this.chart.meter);
      const beat = Math.floor(this.tl.toBeat(songMs) + 1e-6);
      countIn = ((((beat - this.chart.pickup) % bar) + bar) % bar) + 1;
    }
    return {
      songMs,
      valves: this.input.currentValves,
      blowing: this.input.isBlowing,
      heldNoteId: this.judge.heldNote?.id ?? null,
      statusOf,
      nextNote: this.fieldNotes[this.nextIndex] ?? null,
      countIn,
    };
  };

  private buildBeats(): FieldBeat[] {
    const bar = measureLength(this.chart.meter);
    const beats: FieldBeat[] = [];
    // Pré-contagem: grade regular antes do zero, alinhada pra anacruse cair no tempo certo.
    for (let b = -this.countInBeats; b < 0; b++) {
      const fromGrid = b - this.chart.pickup;
      beats.push({ ms: this.tl.toMs(b), downbeat: ((fromGrid % bar) + bar) % bar === 0 });
    }
    // A peça, compasso a compasso: partitura importada pode ter compasso
    // irregular (OMR, casas de repetição), e a grade tem que seguir as notas.
    let number = 0;
    for (const measure of this.chart.measures) {
      const pickup = measure.index === 0 && this.chart.pickup > 0;
      if (!pickup) number++;
      for (let k = 0; k < measure.duration - 1e-6; k++) {
        const downbeat = !pickup && k === 0;
        beats.push({ ms: this.tl.toMs(measure.start + k), downbeat, measure: downbeat ? number : undefined });
      }
    }
    beats.push({ ms: this.tl.toMs(this.chart.totalBeats), downbeat: true });
    return beats;
  }

  private clickPlan(): ClickPlan {
    const beats = this.buildBeats();
    return { times: beats.map((b) => b.ms), accents: beats.map((b) => b.downbeat) };
  }
}
