/**
 * Ensaio: o cartão antes de tocar. É o único lugar com opções de prática,
 * porque durante a partida elas ficam travadas e só fariam ruído na tela.
 * "Como tocar" vem aberto na primeira vez e depois fica recolhido.
 */
import { useState } from "react";
import type { AudioStatus } from "../../audio/engine";
import type { Chart } from "../../core/chart";
import { defaultSpelling, noteName, type Midi } from "../../core/music";
import { hex, PARTIAL_COLORS } from "../../render/palette";
import { useStore, type Best } from "../store";
import { Kbd, LevelValves, PrimaryButton, Segmented, Toggle } from "../ui";
import { percent } from "./format";

interface Props {
  /** Só peça do catálogo tem nível. */
  level?: 1 | 2 | 3;
  chart: Chart;
  /** Notas escritas da peça (pra mostrar a extensão). */
  midis: readonly Midi[];
  /** Parciais que a peça usa (legenda de cores). */
  partials: readonly number[];
  best: Best | undefined;
  audio: AudioStatus | null;
  /** A peça tem acompanhamento (outras partes da partitura)? */
  accompanied: boolean;
  onStart: () => void;
}

export function Rehearsal({ level, chart, midis, partials, best, audio, accompanied, onStart }: Props) {
  const { speed, metronome, showNames, autoArticulation, nomenclature, seenIntro, accompanimentVolume, update } = useStore();
  const [howOpen, setHowOpen] = useState(!seenIntro);
  const name = (midi: Midi) => noteName(defaultSpelling(midi), { nomenclature, withOctave: true });

  return (
    // No desktop: duas colunas (opções | como tocar + começar), pra caber na
    // altura do palco sem rolar. No celular, uma coluna só.
    <div className="w-full max-w-[460px] rounded-2xl border border-line/70 bg-stage/95 p-7 text-left shadow-[0_30px_90px_-30px_rgb(0_0_0/0.9)] lg:grid lg:max-w-[880px] lg:grid-cols-2 lg:gap-x-10">
      <div className="flex items-start justify-between gap-4 lg:col-span-2">
        <div className="min-w-0">
          <h2 className="font-display text-[28px] font-bold leading-tight text-cream">{chart.title}</h2>
          <p className="mt-1 text-[14px] text-muted">
            {chart.meter.beats}/{chart.meter.unit}, {chart.bpm} bpm, de {name(Math.min(...midis))} a{" "}
            {name(Math.max(...midis))}
          </p>
        </div>
        {level && <LevelValves level={level} />}
      </div>

      <div className="mt-6 space-y-1 border-t border-line/70 pt-5">
        <label className="block py-1">
          <span className="flex justify-between text-[15px] text-cream">
            Andamento
            <span className="tabular-nums text-muted">
              {Math.round(speed * 100)}% ({Math.round(chart.bpm * speed)} bpm)
            </span>
          </span>
          <input
            type="range"
            min={50}
            max={100}
            step={5}
            value={Math.round(speed * 100)}
            onChange={(e) => update({ speed: Number(e.target.value) / 100 })}
            className="mt-2 w-full accent-[var(--color-brass)]"
          />
        </label>
        <Segmented
          label="Metrônomo"
          value={metronome}
          onChange={(value) => update({ metronome: value })}
          options={[
            { value: "sempre", label: "Sempre" },
            { value: "contagem", label: "Só contagem" },
            { value: "desligado", label: "Desligado" },
          ]}
        />
        {accompanied && (
          <label className="block py-1">
            <span className="flex justify-between text-[15px] text-cream">
              Acompanhamento
              <span className="tabular-nums text-muted">
                {accompanimentVolume === 0 ? "desligado" : `${Math.round(accompanimentVolume * 100)}%`}
              </span>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={10}
              value={Math.round(accompanimentVolume * 100)}
              onChange={(e) => update({ accompanimentVolume: Number(e.target.value) / 100 })}
              className="mt-2 w-full accent-[var(--color-brass)]"
            />
          </label>
        )}
        <Toggle label="Nomes na pauta" checked={showNames} onChange={(value) => update({ showNames: value })} />
        <Toggle
          label="Sopro automático"
          hint="O jogo sopra por você: só troque os dedos no tempo de cada nota."
          checked={autoArticulation}
          onChange={(value) => update({ autoArticulation: value })}
        />
      </div>

      <div className="flex flex-col lg:mt-6 lg:border-t lg:border-line/70 lg:pt-5">
        <details
          open={howOpen}
          onToggle={(e) => setHowOpen(e.currentTarget.open)}
          className="group mt-4 border-t border-line/70 pt-4 lg:mt-0 lg:border-t-0 lg:pt-0"
        >
          <summary className="flex cursor-pointer list-none items-center justify-between text-[15px] text-cream [&::-webkit-details-marker]:hidden">
            Como tocar
            <span aria-hidden="true" className="text-muted transition-transform group-open:rotate-180">
              ▾
            </span>
          </summary>
          <dl className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2.5 text-[14px] leading-snug text-muted">
            <dt className="flex gap-1">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd>
              <Kbd>L</Kbd>
            </dt>
            {autoArticulation ? (
              <dd>válvulas 1, 2 e 3 (ou Q W E). Troque no tempo de cada nota; o jogo sopra por você.</dd>
            ) : (
              <>
                <dd>válvulas 1, 2 e 3 (ou Q W E). O anel mostra quais.</dd>
                <dt>
                  <Kbd>Espaço</Kbd>
                </dt>
                <dd>sopro: aperte quando a barra encher e segure enquanto a nota durar.</dd>
                <dt className="text-[13px] text-cream">Ligado</dt>
                <dd>com o sopro segurado, trocar as válvulas já toca a próxima nota. Mesmo dedilhado de novo: solte e sopre outra vez.</dd>
              </>
            )}
            <dt className="flex gap-1">
              <Kbd>Esc</Kbd>
              <Kbd>R</Kbd>
            </dt>
            <dd>pausa e recomeça.</dd>
            <dt className="flex gap-1">
              {partials.map((p) => (
                <span key={p} className="h-3 w-3 rounded-sm" style={{ background: hex(PARTIAL_COLORS[p]) }} />
              ))}
            </dt>
            <dd>a cor da nota é a região de embocadura (o parcial). Barra larga é nota aberta.</dd>
          </dl>
        </details>
        {/* Recolhido, o essencial continua à vista numa linha. */}
        {!howOpen && (
          <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] text-muted">
            <span className="flex items-center gap-1">
              <Kbd>J</Kbd>
              <Kbd>K</Kbd>
              <Kbd>L</Kbd>
              <span className="ml-1">válvulas</span>
            </span>
            {!autoArticulation && (
              <span className="flex items-center gap-1">
                <Kbd>Espaço</Kbd>
                <span className="ml-1">sopro</span>
              </span>
            )}
            <span className="flex items-center gap-1">
              <Kbd>Esc</Kbd>
              <span className="ml-1">pausa</span>
            </span>
          </p>
        )}

        {/* mt-auto encosta o botão embaixo; pt-6 garante o respiro quando não sobra espaço. */}
        <div className="mt-6 lg:mt-auto lg:pt-6">
          <p className="mb-3 text-[14px] text-cream">
            {best ? (
              <>
                {autoArticulation ? "Seu recorde no sopro automático" : "Seu recorde"}:{" "}
                <span className="font-semibold tabular-nums text-brass-bright">{percent(best.accuracy)}%</span> ({best.grade})
              </>
            ) : (
              <span className="text-muted">
                {autoArticulation ? "Ainda sem recorde no sopro automático." : "Primeira vez nesta peça."}
              </span>
            )}
          </p>
          <PrimaryButton className="w-full" onClick={onStart} disabled={audio === null}>
            {audio === null ? "Carregando o som..." : audio.ok ? "Começar" : "Começar sem o trompete"}
          </PrimaryButton>
          {audio && !audio.ok && (
            <p className="mt-3 text-[13px] leading-snug text-wrong">
              O som do trompete não carregou ({audio.reason}). Metrônomo e pontuação funcionam normalmente.
            </p>
          )}
          <p className="mt-3 text-center text-[13px] text-muted">ou aperte Espaço</p>
        </div>
      </div>
    </div>
  );
}
