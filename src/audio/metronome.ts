/**
 * Metrônomo com agendamento antecipado ("A tale of two clocks", Chris Wilson):
 * um timer acorda a cada 25 ms e agenda no relógio do áudio os cliques que
 * caem nos próximos 120 ms. O som fica preciso mesmo com a tela ocupada.
 */
import { audio } from "./engine";
import type { AudioClock } from "./clock";

const WAKE_MS = 25;
const HORIZON_MS = 120;

export interface ClickPlan {
  /** Instantes (ms da música) de cada clique, em ordem. */
  readonly times: readonly number[];
  /** Mesmo índice: true no tempo 1 do compasso. */
  readonly accents: readonly boolean[];
}

export class Metronome {
  private timer: ReturnType<typeof setInterval> | null = null;
  private next = 0;

  constructor(
    private readonly clock: AudioClock,
    private plan: ClickPlan,
    /** Clica só até este instante (ex.: só a pré-contagem). Infinity = sempre. */
    public untilMs = Infinity,
  ) {}

  start(): void {
    this.stop();
    const now = this.clock.nowMs();
    this.next = this.plan.times.findIndex((t) => t >= now - 5);
    if (this.next === -1) this.next = this.plan.times.length;
    this.timer = setInterval(() => this.pump(), WAKE_MS);
    this.pump();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  private pump(): void {
    const horizon = this.clock.nowMs() + HORIZON_MS;
    while (this.next < this.plan.times.length && this.plan.times[this.next] <= horizon) {
      const t = this.plan.times[this.next];
      if (t <= this.untilMs) audio.click(this.clock.contextTimeAt(t), this.plan.accents[this.next]);
      this.next++;
    }
  }
}
