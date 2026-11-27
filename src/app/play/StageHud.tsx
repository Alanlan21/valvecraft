/**
 * O mínimo durante a partida: combo à esquerda da pista, precisão à direita e
 * uma linha de progresso no topo. Contagens, tendência e recorde ficam pro
 * resultado; aqui eles só disputariam o olho com as notas.
 */
import type { ScoreSnapshot } from "../../core/engine";
import { percent } from "./format";

export function StageHud({ score, total, visible }: { score: ScoreSnapshot | null; total: number; visible: boolean }) {
  const combo = score?.combo ?? 0;
  const judged = score?.judged ?? 0;
  return (
    <div
      aria-hidden={!visible}
      className={`pointer-events-none absolute inset-0 transition-opacity duration-500 ${visible ? "opacity-100" : "opacity-0"}`}
    >
      <div className="absolute inset-x-0 top-0 h-[3px] bg-line/40">
        <div
          className="h-full bg-brass transition-[width] duration-300 ease-out"
          style={{ width: `${(judged / Math.max(1, total)) * 100}%` }}
        />
      </div>

      {/* A coluna do meio é a pista; os números ficam nas laterais, rente a ela. */}
      <div className="absolute inset-x-0 top-[32%] grid grid-cols-[1fr_minmax(440px,520px)_1fr] items-start max-lg:top-5 max-lg:grid-cols-2 max-lg:px-5">
        <div className="justify-self-end text-right max-lg:justify-self-start max-lg:text-left">
          {/* key: cada mudança remonta o número e o "pop" toca de novo. */}
          <p
            key={combo}
            className={`font-display text-6xl font-bold leading-none tracking-tight tabular-nums max-lg:text-4xl ${
              combo > 0 ? "animate-pop text-brass-bright motion-reduce:animate-none" : "text-muted/50"
            }`}
          >
            ×{combo}
          </p>
          <p className="mt-2 text-[13px] text-muted">combo</p>
        </div>
        <div className="max-lg:hidden" />
        <div className="justify-self-start max-lg:justify-self-end max-lg:text-right">
          <p className="font-display text-4xl font-semibold leading-none tabular-nums text-cream max-lg:text-3xl">
            {percent(score?.accuracy ?? 100)}%
          </p>
          <p className="mt-2 text-[13px] text-muted">precisão</p>
        </div>
      </div>
    </div>
  );
}
