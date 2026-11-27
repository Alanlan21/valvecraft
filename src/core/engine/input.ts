/**
 * Entrada do jogador → ações musicais (ataque e soltura).
 *
 * Dois canais, como no trompete:
 * - válvulas (dedos): só preparam;
 * - sopro (língua/ar): dispara a nota no ataque e a sustenta até soltar.
 *
 * Teclas de um acorde nunca chegam juntas (1-3 vira "1" e "3" com alguns ms
 * de diferença). Por isso o ataque espera CHORD_GRACE_MS: válvulas que mudam
 * nessa janela entram no mesmo ataque, que fica com o tempo do primeiro gesto.
 *
 * "Sopro automático" é uma AJUDA: mudar as válvulas para uma combinação não
 * vazia já ataca (nota aberta continua precisando do sopro).
 */
import type { ValveNumber, Valves } from "../music";

export const CHORD_GRACE_MS = 25;

export type InputAction =
  | { readonly type: "attack"; readonly timeMs: number; readonly valves: Valves }
  | { readonly type: "release"; readonly timeMs: number };

const BIT: Record<ValveNumber, number> = { 1: 1, 2: 2, 3: 4 };

export class InputMachine {
  private valves: Valves = 0;
  private blowing = false;
  private sounding = false;
  private pending: { timeMs: number; valves: Valves } | null = null;

  constructor(public autoArticulation = false) {}

  get currentValves(): Valves {
    return this.valves;
  }

  get isBlowing(): boolean {
    return this.blowing;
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

  blowDown(timeMs: number): InputAction[] {
    if (this.blowing) return [];
    this.blowing = true;
    const actions = this.sounding ? this.releaseNow(timeMs) : [];
    this.pending = { timeMs, valves: this.valves };
    return actions;
  }

  blowUp(timeMs: number): InputAction[] {
    if (!this.blowing) return [];
    this.blowing = false;
    return [...this.commit(), ...this.releaseNow(timeMs)];
  }

  /** Chamar a cada frame: confirma o ataque quando a janela de acorde passa. */
  flush(nowMs: number): InputAction[] {
    if (this.pending && nowMs - this.pending.timeMs >= CHORD_GRACE_MS) {
      return this.commit();
    }
    return [];
  }

  private setValves(next: Valves, timeMs: number): InputAction[] {
    if (next === this.valves) return [];
    this.valves = next;

    // Dentro da janela de acorde: a mudança entra no ataque que está saindo.
    if (this.pending) {
      this.pending = { ...this.pending, valves: next };
      if (this.autoArticulation && next === 0 && !this.blowing) {
        // Tocou e soltou rápido demais: ainda vale como ataque curto.
        return [...this.commit(), ...this.releaseNow(timeMs)];
      }
      return [];
    }

    if (!this.autoArticulation || this.blowing) return [];

    // Sopro automático: nova combinação = nova nota.
    const actions = this.sounding ? this.releaseNow(timeMs) : [];
    if (next !== 0) this.pending = { timeMs, valves: next };
    return actions;
  }

  private commit(): InputAction[] {
    if (!this.pending) return [];
    const { timeMs, valves } = this.pending;
    this.pending = null;
    this.sounding = true;
    return [{ type: "attack", timeMs, valves }];
  }

  private releaseNow(timeMs: number): InputAction[] {
    if (!this.sounding) return [];
    this.sounding = false;
    return [{ type: "release", timeMs }];
  }
}
