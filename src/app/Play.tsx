/** Tela de jogo: pista no centro, pauta embaixo, placar e ajustes de prática nos lados. */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { audio, type AudioStatus } from "../audio/engine";
import { chartOf, playNotes, songById, type Song } from "../core/chart";
import { gradeFor, timingStats, type ScoreSnapshot } from "../core/engine";
import { fingeringsFor, INSTRUMENTS, type ValveNumber } from "../core/music";
import { GameSession, type SessionPhase } from "../game/session";
import { hex, JUDGMENT_COLORS, JUDGMENT_LABELS, PARTIAL_COLORS } from "../render/palette";
import { Playfield } from "../render/playfield";
import { StaffView } from "../render/staff";
import { SettingsDialog } from "./SettingsDialog";
import { useStore, type Best } from "./store";
import { Kbd, Segmented, Toggle, ValvesMark } from "./ui";

/** J K L (mão direita, como no trompete) e Q W E como alternativa. */
const VALVE_KEYS: Record<string, ValveNumber> = { KeyJ: 1, KeyK: 2, KeyL: 3, KeyQ: 1, KeyW: 2, KeyE: 3 };

/**
 * Espaço e Enter também acionam o controle focado (botão, chave liga/desliga).
 * Se o foco chegou pelo teclado (Tab), a tecla é do controle. Se sobrou de um
 * clique, o controle solta o foco e a tecla volta pro jogo: clicar em "Sopro
 * automático" e depois apertar Espaço tem que começar a partida, não desligar
 * a opção. (`:focus-visible` não serve aqui: clicar no rótulo de uma chave
 * conta como foco "visível" no Chrome.)
 */
function keyBelongsToControl(e: KeyboardEvent, focusFromPointer: boolean): boolean {
  const target = e.target;
  if (!(target instanceof HTMLElement) || target === document.body) return false;
  if (target.closest("dialog")) return true;
  if (e.code !== "Space" && e.code !== "Enter") return false;
  const activatable = target.matches("button, a[href], summary, input[type=checkbox], input[type=radio]");
  if (activatable && !focusFromPointer) return true;
  target.blur();
  return false;
}

export function Play() {
  const { id = "" } = useParams();
  const song = songById(id);
  if (!song) return <Navigate to="/" replace />;
  return <PlayScreen key={song.id} song={song} />;
}

function PlayScreen({ song }: { song: Song }) {
  const settings = useStore();
  const chart = chartOf(song);
  const fieldHost = useRef<HTMLDivElement>(null);
  const staffViewport = useRef<HTMLDivElement>(null);
  const staffStrip = useRef<HTMLDivElement>(null);
  const sessionRef = useRef<GameSession | null>(null);
  const [field, setField] = useState<Playfield | null>(null);
  const [phase, setPhase] = useState<SessionPhase>("ready");
  const [score, setScore] = useState<ScoreSnapshot | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [audioStatus, setAudioStatus] = useState<AudioStatus | null>(null);
  const [soundBlocked, setSoundBlocked] = useState(false);
  const best = useStore((s) => s.bests[song.id]);
  // Recorde de antes da rodada atual: é com ele que a tela de resultado compara.
  const [bestBefore, setBestBefore] = useState<Best | undefined>(undefined);
  const total = useMemo(() => playNotes(chart).length, [chart]);

  // Pixi e samples: uma vez por tela.
  useEffect(() => {
    let cancelled = false;
    let created: Playfield | null = null;
    Playfield.create(fieldHost.current!, ["J", "K", "L"]).then((pf) => {
      if (cancelled) pf.destroy();
      else setField((created = pf));
    });
    audio.load().then((status) => !cancelled && setAudioStatus(status));
    return () => {
      cancelled = true;
      created?.destroy();
    };
  }, []);

  // Nova sessão (e pauta redesenhada) quando um ajuste de prática muda.
  const { instrument, speed, metronome, autoArticulation, latencyMs, showNames, nomenclature } = settings;
  useEffect(() => {
    if (!field) return;
    const staff = new StaffView(staffViewport.current!, staffStrip.current!);
    staff.render(chart, { names: showNames, nomenclature });
    const session = new GameSession(
      song,
      { instrument: INSTRUMENTS[instrument], speed, metronome, autoArticulation, latencyMs },
      field,
      staff,
      {
        onScore: setScore,
        onSound: (available) => setSoundBlocked(!available),
        onPhase: (next) => {
          if (next === "countin") setBestBefore(useStore.getState().bests[song.id]);
          setPhase(next);
        },
      },
    );
    sessionRef.current = session;
    // Testes de ponta a ponta (só com ?e2e na URL) acessam a sessão.
    if (new URLSearchParams(window.location.search).has("e2e")) {
      (window as unknown as { __vc: typeof sessionRef }).__vc = sessionRef;
    }
    return () => session.dispose();
  }, [field, song, chart, instrument, speed, metronome, autoArticulation, latencyMs, showNames, nomenclature]);

  // Teclado: timeStamp do evento vai direto pro relógio da partida.
  useEffect(() => {
    const start = () => void sessionRef.current?.start();
    let focusFromPointer = false;
    const onPointer = () => (focusFromPointer = true);
    const onDown = (e: KeyboardEvent) => {
      if (e.code === "Tab") focusFromPointer = false;
      const session = sessionRef.current;
      if (!session || e.metaKey || e.ctrlKey || e.altKey || keyBelongsToControl(e, focusFromPointer)) return;
      const valve = VALVE_KEYS[e.code];
      if (valve) {
        e.preventDefault();
        if (!e.repeat) session.valveDown(valve, e.timeStamp);
      } else if (e.code === "Space") {
        e.preventDefault();
        if (e.repeat) return;
        if (session.phase === "ready" || session.phase === "finished") start();
        else if (session.phase === "paused") session.resume();
        else session.blowDown(e.timeStamp);
      } else if (e.code === "Escape") {
        if (session.phase === "paused") session.resume();
        else session.pause();
      } else if (e.code === "Enter" && (session.phase === "ready" || session.phase === "finished")) {
        start();
      } else if (e.code === "KeyR" && session.phase !== "ready") {
        start();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      const session = sessionRef.current;
      if (!session) return;
      const valve = VALVE_KEYS[e.code];
      if (valve) session.valveUp(valve, e.timeStamp);
      else if (e.code === "Space") session.blowUp(e.timeStamp);
    };
    const onBlur = () => sessionRef.current?.pause();
    window.addEventListener("pointerdown", onPointer, true);
    window.addEventListener("keydown", onDown);
    window.addEventListener("keyup", onUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("pointerdown", onPointer, true);
      window.removeEventListener("keydown", onDown);
      window.removeEventListener("keyup", onUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  // Guarda o melhor resultado ao terminar.
  const recordBest = useStore((s) => s.recordBest);
  useEffect(() => {
    if (phase !== "finished" || !score) return;
    recordBest(song.id, {
      accuracy: score.accuracy,
      score: score.score,
      grade: gradeFor(score.accuracy),
      date: new Date().toISOString(),
    });
  }, [phase, score, recordBest, song.id]);

  const locked = phase === "countin" || phase === "playing";
  const partials = useMemo(
    () =>
      [...new Set(playNotes(chart).map((n) => fingeringsFor(INSTRUMENTS[instrument], n.midi)!.primary.partial))].sort(),
    [chart, instrument],
  );

  return (
    <div className="flex h-svh min-h-[640px] flex-col">
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-line px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 rounded-md text-muted hover:text-cream" aria-label="Voltar pra biblioteca">
          <ValvesMark size={28} />
          <span className="hidden text-[14px] sm:inline">Biblioteca</span>
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate font-display text-lg font-semibold text-cream">{chart.title}</h1>
          <p className="truncate text-[13px] text-muted">{chart.composer}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            sessionRef.current?.pause();
            setSettingsOpen(true);
          }}
          className="rounded-md px-3 py-1.5 text-[14px] text-muted hover:bg-lane hover:text-cream"
        >
          Ajustes
        </button>
      </header>

      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(200px,1fr)_minmax(380px,480px)_minmax(240px,1fr)]">
        <Hud score={score} total={total} best={best} />

        <div className="relative min-h-0">
          <div ref={fieldHost} className="field-fade absolute inset-0" />
          {soundBlocked && (
            <p
              role="status"
              className="pointer-events-none absolute inset-x-6 top-4 z-10 rounded-lg bg-night/90 px-4 py-2 text-center text-[13px] leading-snug text-wrong"
            >
              O navegador não liberou o som, então a partida segue sem áudio. Confira a saída de som e recomece com R.
            </p>
          )}
          {phase === "ready" && (
            <Overlay>
              <ReadyCard audio={audioStatus} onStart={() => void sessionRef.current?.start()} />
            </Overlay>
          )}
          {phase === "paused" && (
            <Overlay>
              <p className="font-display text-3xl font-bold">Pausado</p>
              <div className="mt-6 flex gap-3">
                <PrimaryButton onClick={() => sessionRef.current?.resume()}>Continuar</PrimaryButton>
                <SecondaryButton onClick={() => void sessionRef.current?.start()}>Recomeçar</SecondaryButton>
              </div>
              <p className="mt-4 text-[13px] text-muted">
                Continua um compasso antes de onde parou.
              </p>
            </Overlay>
          )}
          {phase === "finished" && score && (
            <Overlay>
              <Results score={score} previous={bestBefore} onRetry={() => void sessionRef.current?.start()} />
            </Overlay>
          )}
        </div>

        <aside className="hidden min-h-0 overflow-y-auto border-l border-line px-6 py-6 lg:block">
          <h2 className="font-display text-[15px] font-semibold text-cream">Prática</h2>
          <div className="mt-3">
            <label className="block py-2">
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
                disabled={locked}
                onChange={(e) => settings.update({ speed: Number(e.target.value) / 100 })}
                className="mt-2 w-full accent-[var(--color-brass)]"
              />
            </label>
            <Segmented
              label="Metrônomo"
              value={metronome}
              disabled={locked}
              onChange={(value) => settings.update({ metronome: value })}
              options={[
                { value: "sempre", label: "Sempre" },
                { value: "contagem", label: "Só contagem" },
                { value: "desligado", label: "Desligado" },
              ]}
            />
            <Toggle
              label="Nomes na pauta"
              checked={showNames}
              disabled={locked}
              onChange={(value) => settings.update({ showNames: value })}
            />
            <Toggle
              label="Sopro automático"
              hint="Ajuda pra começar: apertar as válvulas já toca. Notas abertas continuam no Espaço."
              checked={autoArticulation}
              disabled={locked}
              onChange={(value) => settings.update({ autoArticulation: value })}
            />
          </div>

          <h2 className="mt-8 font-display text-[15px] font-semibold text-cream">Cores</h2>
          <p className="mt-1 text-[13px] leading-snug text-muted">
            A cor é o parcial: mesma cor, mesma região de embocadura, mesmo com dedilhados iguais.
          </p>
          <ul className="mt-3 space-y-1.5">
            {partials.map((p) => (
              <li key={p} className="flex items-center gap-2 text-[14px] text-cream">
                <span className="h-3 w-6 rounded-sm" style={{ background: hex(PARTIAL_COLORS[p]) }} />
                {p}º parcial
              </li>
            ))}
          </ul>

          <h2 className="mt-8 font-display text-[15px] font-semibold text-cream">Teclas</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-2 text-[14px] text-muted">
            <dt className="flex gap-1"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>L</Kbd></dt>
            <dd>válvulas 1, 2 e 3 (ou Q W E)</dd>
            <dt><Kbd>Espaço</Kbd></dt>
            <dd>sopro: ataca e sustenta</dd>
            <dt><Kbd>Esc</Kbd></dt>
            <dd>pausa</dd>
            <dt><Kbd>R</Kbd></dt>
            <dd>recomeça</dd>
          </dl>
        </aside>
      </main>

      <div ref={staffViewport} className="staff relative h-[150px] shrink-0 overflow-hidden border-t border-line bg-stage/80">
        <div ref={staffStrip} className="absolute left-0 top-0 will-change-transform" />
        <div className="pointer-events-none absolute inset-y-4 left-[28%] w-0.5 rounded bg-brass-bright shadow-[0_0_14px_var(--color-brass)]" />
      </div>

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

const percent = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** "no tempo", "18 ms tarde"... A média sozinha diz pra que lado corrigir. */
function tendencyLabel(meanMs: number): string {
  const ms = Math.round(meanMs);
  if (Math.abs(ms) <= 12) return "no tempo";
  return ms > 0 ? `${ms} ms tarde` : `${-ms} ms cedo`;
}

function Hud({ score, total, best }: { score: ScoreSnapshot | null; total: number; best: Best | undefined }) {
  const s = score;
  const timing = s && s.offsets.length > 0 ? timingStats(s.offsets) : null;
  return (
    <section aria-label="Placar" className="hidden border-r border-line px-6 py-6 lg:block">
      <p className="text-[13px] text-muted">Pontos</p>
      <p className="font-display text-5xl font-bold tabular-nums tracking-tight text-cream">
        {(s?.score ?? 0).toLocaleString("pt-BR")}
      </p>
      <div className="mt-6 grid grid-cols-2 gap-4">
        <div>
          <p className="text-[13px] text-muted">Combo</p>
          <p className="font-display text-2xl font-semibold tabular-nums text-brass-bright">×{s?.combo ?? 0}</p>
        </div>
        <div>
          <p className="text-[13px] text-muted">Precisão</p>
          <p className="font-display text-2xl font-semibold tabular-nums text-cream">{percent(s?.accuracy ?? 100)}%</p>
        </div>
      </div>
      <div className="mt-4">
        <p className="text-[13px] text-muted">Seus ataques</p>
        <p className="font-display text-xl font-semibold tabular-nums text-cream">
          {timing ? tendencyLabel(timing.meanMs) : "ainda sem ataques"}
        </p>
      </div>
      <div className="mt-6">
        <div className="flex justify-between text-[13px] text-muted">
          <span>Notas</span>
          <span className="tabular-nums">
            {s?.judged ?? 0} de {total}
          </span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-lane">
          <div className="h-full rounded-full bg-brass transition-[width]" style={{ width: `${((s?.judged ?? 0) / total) * 100}%` }} />
        </div>
      </div>
      <ul className="mt-6 space-y-1.5 text-[14px]">
        {(["perfect", "great", "good", "miss", "wrong"] as const).map((j) => (
          <li key={j} className="flex justify-between">
            <span style={{ color: hex(JUDGMENT_COLORS[j]) }}>{JUDGMENT_LABELS[j]}</span>
            <span className="tabular-nums text-cream">{s?.counts[j] ?? 0}</span>
          </li>
        ))}
      </ul>
      <div className="mt-8 border-t border-line pt-5">
        <p className="text-[13px] text-muted">Seu recorde nesta peça</p>
        {best ? (
          <p className="font-display text-xl font-semibold tabular-nums text-cream">
            {percent(best.accuracy)}% <span className="text-brass-bright">{best.grade}</span>
          </p>
        ) : (
          <p className="text-[15px] text-cream">primeira vez</p>
        )}
      </div>
    </section>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-night/80 px-6 text-center backdrop-blur-[2px]">
      {children}
    </div>
  );
}

function ReadyCard({ audio: status, onStart }: { audio: AudioStatus | null; onStart: () => void }) {
  return (
    <div className="max-w-sm">
      <p className="font-display text-3xl font-bold text-cream">Como tocar</p>
      <ol className="mt-6 space-y-4 text-left text-[15px] leading-snug text-cream">
        <li className="flex items-start gap-3">
          <span className="flex shrink-0 gap-1"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>L</Kbd></span>
          <span>Aperte as válvulas que o anel pede. Pode apertar antes da nota chegar.</span>
        </li>
        <li className="flex items-start gap-3">
          <span className="shrink-0"><Kbd>Espaço</Kbd></span>
          <span>Sopre quando a barra de sopro encher, e segure enquanto a nota durar.</span>
        </li>
        <li className="flex items-start gap-3">
          <span className="w-[5.5rem] shrink-0 text-center text-muted">aberta</span>
          <span>A barra larga é nota sem válvula: só o sopro.</span>
        </li>
      </ol>
      <PrimaryButton className="mt-8 w-full" onClick={onStart} disabled={status === null}>
        {status === null ? "Carregando o som..." : status.ok ? "Começar" : "Começar sem o trompete"}
      </PrimaryButton>
      {status && !status.ok && (
        <p className="mt-3 text-[13px] leading-snug text-wrong">
          O som do trompete não carregou ({status.reason}). Metrônomo e pontuação funcionam normalmente.
        </p>
      )}
      <p className="mt-3 text-[13px] text-muted">ou aperte Espaço</p>
    </div>
  );
}

function Results({
  score,
  previous,
  onRetry,
}: {
  score: ScoreSnapshot;
  previous: Best | undefined;
  onRetry: () => void;
}) {
  const grade = gradeFor(score.accuracy);
  const record =
    previous === undefined
      ? null
      : score.accuracy > previous.accuracy
        ? `Novo recorde: antes eram ${percent(previous.accuracy)}%`
        : `Seu recorde continua ${percent(previous.accuracy)}%`;
  const timing = timingStats(score.offsets);
  const mean = Math.round(timing.meanMs);
  const tendency =
    score.offsets.length === 0
      ? "Nenhum ataque caiu numa nota."
      : Math.abs(mean) <= 12
        ? "No tempo, em média."
        : mean > 0
          ? `Você tende a atrasar ${mean} ms.`
          : `Você tende a adiantar ${-mean} ms.`;
  return (
    <div className="w-full max-w-sm">
      <p className="font-display text-[88px] font-bold leading-none text-brass-bright">{grade}</p>
      <p className="mt-2 font-display text-2xl font-semibold tabular-nums text-cream">
        {percent(score.accuracy)}% de precisão
      </p>
      {record && <p className="mt-1 text-[14px] text-brass-bright">{record}</p>}
      <p className="mt-1 text-[14px] tabular-nums text-muted">
        {score.score.toLocaleString("pt-BR")} pontos, combo máximo ×{score.maxCombo}
      </p>
      <ul className="mt-6 grid grid-cols-5 gap-2 text-center">
        {(["perfect", "great", "good", "miss", "wrong"] as const).map((j) => (
          <li key={j}>
            <span className="block font-display text-xl font-semibold tabular-nums text-cream">{score.counts[j]}</span>
            <span className="block text-[12px]" style={{ color: hex(JUDGMENT_COLORS[j]) }}>
              {JUDGMENT_LABELS[j]}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-6 text-[15px] text-cream">{tendency}</p>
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
        <Link to="/" className="flex flex-1 items-center justify-center rounded-lg border border-line px-4 py-2.5 text-[15px] text-cream hover:bg-lane">
          Outra peça
        </Link>
      </div>
    </div>
  );
}

function PrimaryButton({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`rounded-lg bg-brass px-5 py-2.5 text-[15px] font-semibold text-night shadow-[0_3px_0_var(--color-brass-dim)] transition-transform hover:bg-brass-bright active:translate-y-0.5 disabled:opacity-60 ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

function SecondaryButton({
  children,
  className = "",
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      className={`rounded-lg border border-line px-5 py-2.5 text-[15px] text-cream hover:bg-lane ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}
