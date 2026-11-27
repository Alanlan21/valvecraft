/** O que aparece por cima do palco: pausa e resultado (o ensaio fica em Rehearsal). */
import type { ReactNode } from "react";
import { Link } from "react-router";
import { gradeFor, timingStats, type ScoreSnapshot } from "../../core/engine";
import { hex, JUDGMENT_COLORS, JUDGMENT_LABELS } from "../../render/palette";
import type { Best } from "../store";
import { PrimaryButton, SecondaryButton } from "../ui";
import { percent, tendencySentence } from "./format";

/** Escurece o palco sem esconder: a pista continua visível atrás. */
export function Overlay({ children }: { children: ReactNode }) {
  return (
    // m-auto no filho (e não items-center no pai): se o conteúdo passar da
    // altura, ainda dá pra rolar até o topo dele.
    // Sem backdrop-blur: desfocar um canvas que redesenha a 60 fps pesa muito.
    <div className="absolute inset-0 z-10 flex overflow-y-auto bg-night/80 px-5 py-6">
      <div className="m-auto flex w-full justify-center">{children}</div>
    </div>
  );
}

/** Link discreto que volta pro ensaio (é lá que mudam as opções de prática). */
function RehearseLink({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mt-5 text-[14px] text-muted underline decoration-line underline-offset-4 hover:text-cream"
    >
      Ajustar a prática
    </button>
  );
}

export function PausedPanel({ onResume, onRestart, onRehearse }: { onResume: () => void; onRestart: () => void; onRehearse: () => void }) {
  return (
    <div className="text-center">
      <p className="font-display text-4xl font-bold text-cream">Pausado</p>
      <p className="mt-2 text-[14px] text-muted">Continua um compasso antes de onde parou.</p>
      <div className="mt-7 flex justify-center gap-3">
        <PrimaryButton onClick={onResume}>Continuar</PrimaryButton>
        <SecondaryButton onClick={onRestart}>Recomeçar</SecondaryButton>
      </div>
      <RehearseLink onClick={onRehearse} />
    </div>
  );
}

export function Results({
  score,
  previous,
  onRetry,
  onRehearse,
}: {
  score: ScoreSnapshot;
  previous: Best | undefined;
  onRetry: () => void;
  onRehearse: () => void;
}) {
  const timing = timingStats(score.offsets);
  const mean = Math.round(timing.meanMs);
  const record =
    previous === undefined
      ? null
      : score.accuracy > previous.accuracy
        ? `Novo recorde: antes eram ${percent(previous.accuracy)}%`
        : `Seu recorde continua ${percent(previous.accuracy)}%`;
  return (
    <div className="w-full max-w-sm text-center">
      <p className="font-display text-[88px] font-bold leading-none text-brass-bright">{gradeFor(score.accuracy)}</p>
      <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-cream">{percent(score.accuracy)}% de precisão</p>
      {record && <p className="mt-1 text-[14px] text-brass-bright">{record}</p>}
      <p className="mt-1 text-[14px] tabular-nums text-muted">
        {score.score.toLocaleString("pt-BR")} pontos, combo máximo ×{score.maxCombo}
      </p>
      <ul className="mt-6 grid grid-cols-5 gap-2">
        {(["perfect", "great", "good", "miss", "wrong"] as const).map((j) => (
          <li key={j}>
            <span className="block font-display text-xl font-semibold tabular-nums text-cream">{score.counts[j]}</span>
            <span className="block text-[12px]" style={{ color: hex(JUDGMENT_COLORS[j]) }}>
              {JUDGMENT_LABELS[j]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[15px] text-cream">{tendencySentence(timing.meanMs, score.offsets.length)}</p>
      {score.offsets.length > 1 && (
        <p className="mt-1 text-[13px] text-muted">
          Variação típica de ±{Math.round(timing.spreadMs)} ms
          {score.shorts > 0 ? `, ${score.shorts} nota(s) longa(s) solta(s) antes da hora` : ""}.
        </p>
      )}
      {Math.abs(mean) > 30 && (
        <p className="mt-3 text-[13px] leading-snug text-muted">
          Se isso acontece sempre, pode ser atraso do fone ou do teclado: ajuste a latência em Ajustes.
        </p>
      )}
      <div className="mt-8 flex gap-3">
        <PrimaryButton className="flex-1" onClick={onRetry}>
          Tocar de novo
        </PrimaryButton>
        <Link
          to="/"
          className="flex flex-1 items-center justify-center rounded-lg border border-line px-4 py-2.5 text-[15px] text-cream hover:bg-lane"
        >
          Outra peça
        </Link>
      </div>
      <RehearseLink onClick={onRehearse} />
    </div>
  );
}
