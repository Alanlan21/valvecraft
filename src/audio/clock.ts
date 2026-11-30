/**
 * Relógio da música, ancorado no ÁUDIO.
 *
 * Pista, metrônomo e juiz usam o mesmo tempo: o "tempo audível", ou seja, o
 * instante do contexto de áudio que está saindo do alto-falante agora. Um som
 * agendado no tempo T do contexto é ouvido exatamente quando o tempo audível
 * chega em T, então desenho e som não escorregam um do outro e a latência de
 * saída já entra na conta.
 *
 * getOutputTimestamp() dá o par (tempo audível, performance.now). Em alguns
 * Safari ele volta errado; aí caímos pra currentTime - outputLatency.
 *
 * Calibração (offsetMs) vale só pra ENTRADA: é o atraso típico do jogador
 * (teclado, percepção). Positivo = costuma bater atrasado.
 *
 * Sem contexto (ctx = null: o navegador não liberou o áudio), o relógio
 * passa a ser o da página. O jogo continua, só que sem som.
 */
export class AudioClock {
  /** Tempo audível do contexto (s) em que a música está no 0 ms. */
  private origin = 0;
  private pausedAtMs: number | null = null;

  constructor(
    private readonly ctx: AudioContext | null,
    public offsetMs = 0,
  ) {}

  /** Tempo do contexto (s) sendo ouvido no instante performance.now() = perfMs. */
  private audibleAt(perfMs: number): number {
    if (!this.ctx) return perfMs / 1000;
    const ts = this.ctx.getOutputTimestamp?.();
    if (
      ts?.contextTime !== undefined &&
      ts.performanceTime !== undefined &&
      ts.performanceTime > 0 &&
      Math.abs(ts.contextTime - this.ctx.currentTime) < 0.5
    ) {
      return ts.contextTime + (perfMs - ts.performanceTime) / 1000;
    }
    const latency = this.ctx.outputLatency || this.ctx.baseLatency || 0;
    return this.ctx.currentTime - latency + (perfMs - performance.now()) / 1000;
  }

  /**
   * Começa a contar. A música estará em `startMs` daqui a `leadSeconds`
   * (folga pra agendar o primeiro clique).
   */
  start(startMs: number, leadSeconds = 0.15): void {
    this.origin = this.audibleAt(performance.now()) + leadSeconds - startMs / 1000;
    this.pausedAtMs = null;
  }

  pause(): void {
    this.pausedAtMs = this.nowMs();
  }

  /** Retoma `rewindMs` antes de onde parou (dá tempo de se situar). */
  resume(rewindMs = 0): void {
    if (this.pausedAtMs === null) return;
    this.start(this.pausedAtMs - rewindMs);
  }

  get paused(): boolean {
    return this.pausedAtMs !== null;
  }

  /** Tempo da música (ms) que está soando agora. Pra desenhar. */
  nowMs(): number {
    if (this.pausedAtMs !== null) return this.pausedAtMs;
    return (this.audibleAt(performance.now()) - this.origin) * 1000;
  }

  /** Tempo da música de um evento de entrada (event.timeStamp), já calibrado. Pra julgar. */
  inputMs(perfMs: number): number {
    return (this.audibleAt(perfMs) - this.origin) * 1000 - this.offsetMs;
  }

  /** Tempo do contexto (s) pra agendar um som que deve soar em `songMs`. */
  contextTimeAt(songMs: number): number {
    return this.origin + songMs / 1000;
  }
}
