/**
 * Entrada do jogador → ações musicais (ataque e soltura), como no trompete:
 * - as válvulas (dedos) escolhem a nota;
 * - o ar sustenta, e a língua (apertar o sopro) começa uma nota;
 * - com o ar passando, trocar pro dedilhado que a próxima nota pede, no tempo
 *   dela, já toca a nota: é a nota LIGADA, como o hammer-on do Guitar Hero.
 *   Qualquer outro movimento de dedo com o ar passando é só preparação e não
 *   muda nada (de 1-2 pra 2-3 a mão passa por "2" ou "1-2-3" sem soar nota
 *   fantasma; quem prepara bem antes e dá língua no tempo continua valendo).
 *   Repetir o mesmo dedilhado pede língua de novo, como no trompete.
 *
 * A língua espera até TONGUE_GRACE_MS pelos dedos que chegam logo depois dela,
 * e o ataque fica com o tempo da língua. Se o dedilhado já é o que a próxima
 * nota pede (isTarget), não há o que esperar: o ataque sai na hora.
 *
 * Sopro automático (ajuda): o jogo dá o ar durante as notas da peça e a
 * língua no começo de cada uma, se os dedos já estiverem certos. O jogador só
 * troca os dedos a tempo; o Espaço não faz nada.
 */
import type { ValveNumber, Valves } from "../music";

/** Dedos que chegam logo depois da língua ainda entram no ataque. */
export const TONGUE_GRACE_MS = 50;

export type InputAction =
  | { readonly type: "attack"; readonly timeMs: number; readonly valves: Valves; readonly slur: boolean }
  | { readonly type: "release"; readonly timeMs: number };

export interface InputOptions {
  /** Sopro automático: o jogo dá o ar e a língua; o jogador só dedilha. */
  readonly autoBreath?: boolean;
  /** A próxima nota pede este dedilhado agora? (Quem sabe é o juiz.) */
  readonly isTarget?: (valves: Valves, timeMs: number) => boolean;
}

const BIT: Record<ValveNumber, number> = { 1: 1, 2: 2, 3: 4 };

export class InputMachine {
  private valves: Valves = 0;
  private air = false;
  /** Dedilhado da nota soando agora; null em silêncio. */
  private sounding: Valves | null = null;
  /** Língua esperando os dedos (com o tempo dela). */
  private tongue: { readonly timeMs: number } | null = null;

  constructor(private readonly options: InputOptions = {}) {}

  get currentValves(): Valves {
    return this.valves;
  }

  /** Ar passando: Espaço segurado, ou o jogo soprando no automático. */
  get isBlowing(): boolean {
    return this.air;
  }

  /** Quando a língua que espera os dedos ataca sozinha (Infinity: nenhuma). */
  get dueMs(): number {
    return this.tongue ? this.tongue.timeMs + TONGUE_GRACE_MS : Infinity;
  }

  /** Com o jogo parado: só registra as válvulas (pra mostrar), sem gerar ação. */
  trackValves(v: Valves): void {
    this.valves = v;
  }

  valveDown(n: ValveNumber, timeMs: number): InputAction[] {
    return this.setValves((this.valves | BIT[n]) as Valves, timeMs);
  }

  valveUp(n: ValveNumber, timeMs: number): InputAction[] {
    return this.setValves((this.valves & ~BIT[n]) as Valves, timeMs);
  }

  /** Espaço apertado: língua. */
  blowDown(timeMs: number): InputAction[] {
    if (this.options.autoBreath || this.air) return [];
    this.air = true;
    this.tongue = { timeMs };
    return this.target(this.valves, timeMs) ? this.commit() : [];
  }

  /** Espaço solto: o ar para. */
  blowUp(timeMs: number): InputAction[] {
    if (this.options.autoBreath || !this.air) return [];
    return this.stopAir(timeMs);
  }

  /**
   * Sopro automático, começo de nota: o ar passa e, se os dedos já servem pra
   * ela (`ready`), a língua bate no tempo exato. Se não servem, o ar fica
   * passando e a nota sai quando os dedos chegarem (atrasada).
   */
  breatheIn(timeMs: number, ready: boolean): InputAction[] {
    if (!this.options.autoBreath) return [];
    this.air = true;
    if (!ready) return [];
    this.tongue = { timeMs };
    return this.commit();
  }

  /** Sopro automático, fim de nota antes de uma pausa: o ar para. */
  breatheOut(timeMs: number): InputAction[] {
    if (!this.options.autoBreath || !this.air) return [];
    return this.stopAir(timeMs);
  }

  /** Chamar a cada quadro: a língua que esperava os dedos ataca com o que tiver. */
  flush(nowMs: number): InputAction[] {
    return nowMs >= this.dueMs ? this.commit() : [];
  }

  private setValves(next: Valves, timeMs: number): InputAction[] {
    if (next === this.valves) return [];
    // Língua que já devia ter atacado (quadro atrasado): ataca com os dedos de antes.
    const actions = this.tongue && timeMs >= this.dueMs ? this.commit() : [];
    this.valves = next;
    if (!this.air) return actions; // sem ar, o dedo só prepara

    if (this.tongue) {
      // Dedo que chega logo depois da língua: mesmo ataque, no tempo dela.
      return this.target(next, this.tongue.timeMs) ? [...actions, ...this.commit()] : actions;
    }
    // Ar passando: só o dedilhado que a próxima nota pede, no tempo dela, toca (ligada).
    return next !== this.sounding && this.target(next, timeMs) ? [...actions, ...this.attack(timeMs, true)] : actions;
  }

  private stopAir(timeMs: number): InputAction[] {
    this.air = false;
    // Língua rápida, sem tempo de os dedos chegarem: ainda é uma nota (curta).
    return [...this.commit(), ...this.release(timeMs)];
  }

  private commit(): InputAction[] {
    const tongue = this.tongue;
    if (!tongue) return [];
    this.tongue = null;
    return this.attack(tongue.timeMs, false);
  }

  private attack(timeMs: number, slur: boolean): InputAction[] {
    this.sounding = this.valves;
    return [{ type: "attack", timeMs, valves: this.valves, slur }];
  }

  private release(timeMs: number): InputAction[] {
    if (this.sounding === null) return [];
    this.sounding = null;
    return [{ type: "release", timeMs }];
  }

  private target(valves: Valves, timeMs: number): boolean {
    return this.options.isTarget?.(valves, timeMs) ?? false;
  }
}
