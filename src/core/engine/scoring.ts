/**
 * Pontuação, combo e precisão: UMA definição pro jogo inteiro.
 * (Na v1 havia 3 sistemas de pontos e a precisão era calculada em 5 lugares.)
 */
import { isHit, type JudgeEvent, type Judgment } from "./judge";

const POINTS: Record<Judgment, number> = { perfect: 300, great: 200, good: 100, miss: 0, wrong: 0 };

/** Peso de cada julgamento na precisão. */
const ACCURACY_WEIGHT: Record<Judgment, number> = {
  perfect: 1,
  great: 0.8,
  good: 0.5,
  miss: 0,
  wrong: 0,
};

/** Nota longa solta antes da hora vale menos. */
const SHORT_FACTOR = 0.6;

export type Grade = "S" | "A" | "B" | "C" | "D";

export interface ScoreSnapshot {
  readonly score: number;
  readonly combo: number;
  readonly maxCombo: number;
  readonly counts: Readonly<Record<Judgment, number>>;
  readonly shorts: number;
  readonly judged: number;
  /** 0 a 100. */
  readonly accuracy: number;
  /** ms (+ = atrasado) dos ataques que caíram numa nota. */
  readonly offsets: readonly number[];
}

export class ScoreKeeper {
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private shorts = 0;
  private weightSum = 0;
  private readonly counts: Record<Judgment, number> = { perfect: 0, great: 0, good: 0, miss: 0, wrong: 0 };
  private readonly offsets: number[] = [];
  /** Pontos e peso dados a cada nota, pra descontar se ela ficar "curta". */
  private readonly awarded = new Map<number, { points: number; weight: number }>();

  apply(event: JudgeEvent): void {
    if (event.type === "judged") {
      const { judgment, offsetMs, noteId } = event.outcome;
      this.counts[judgment]++;
      if (offsetMs !== undefined && judgment !== "wrong") this.offsets.push(offsetMs);
      if (isHit(judgment)) {
        this.combo++;
        this.maxCombo = Math.max(this.maxCombo, this.combo);
        // Combo multiplica até 2x (a partir de 30 seguidas).
        const points = Math.round(POINTS[judgment] * (1 + Math.min(this.combo, 30) / 30));
        const weight = ACCURACY_WEIGHT[judgment];
        this.score += points;
        this.weightSum += weight;
        this.awarded.set(noteId, { points, weight });
      } else {
        this.combo = 0;
      }
    } else if (event.type === "released-early") {
      const given = this.awarded.get(event.note.id);
      if (!given) return;
      this.shorts++;
      this.score -= Math.round(given.points * (1 - SHORT_FACTOR));
      this.weightSum -= given.weight * (1 - SHORT_FACTOR);
    }
  }

  snapshot(): ScoreSnapshot {
    const judged = Object.values(this.counts).reduce((a, b) => a + b, 0);
    return {
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      counts: { ...this.counts },
      shorts: this.shorts,
      judged,
      accuracy: judged === 0 ? 100 : (this.weightSum / judged) * 100,
      offsets: [...this.offsets],
    };
  }
}

export function gradeFor(accuracy: number): Grade {
  if (accuracy >= 95) return "S";
  if (accuracy >= 85) return "A";
  if (accuracy >= 70) return "B";
  if (accuracy >= 50) return "C";
  return "D";
}

export interface TimingStats {
  /** Média com sinal: + = tende a atrasar. */
  readonly meanMs: number;
  /** Desvio padrão: consistência. */
  readonly spreadMs: number;
  readonly early: number;
  readonly late: number;
}

export function timingStats(offsets: readonly number[]): TimingStats {
  if (offsets.length === 0) return { meanMs: 0, spreadMs: 0, early: 0, late: 0 };
  const mean = offsets.reduce((a, b) => a + b, 0) / offsets.length;
  const variance = offsets.reduce((a, b) => a + (b - mean) ** 2, 0) / offsets.length;
  return {
    meanMs: mean,
    spreadMs: Math.sqrt(variance),
    early: offsets.filter((o) => o < 0).length,
    late: offsets.filter((o) => o > 0).length,
  };
}
