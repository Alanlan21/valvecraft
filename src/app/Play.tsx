/**
 * Tela de jogo. Durante a partida só existe o palco: pista no centro, pauta
 * embaixo e o mínimo de placar. Opções ficam no ensaio (antes de tocar) e os
 * detalhes no resultado (depois).
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { audio, type AudioStatus } from "../audio/engine";
import { playNotes, songById } from "../core/chart";
import { gradeFor, type ScoreSnapshot } from "../core/engine";
import { fingeringsFor, INSTRUMENTS, type ValveNumber } from "../core/music";
import { GameSession, type SessionPhase } from "../game/session";
import { isImportedId } from "../io/scores";
import { Playfield } from "../render/playfield";
import { StaffView } from "../render/staff";
import { Overlay, PausedPanel, Results } from "./play/panels";
import { Rehearsal } from "./play/Rehearsal";
import { StageHud } from "./play/StageHud";
import { catalogPiece, loadImportedPiece, type Piece } from "./pieces";
import { SettingsDialog } from "./SettingsDialog";
import { recordKeyFor, useStore, type Best } from "./store";
import { ValvesMark } from "./ui";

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
  if (song) return <PlayScreen key={id} piece={catalogPiece(song)} />;
  if (isImportedId(id)) return <ImportedPlay key={id} id={id} />;
  return <Navigate to="/" replace />;
}

/** Partitura importada: abre do armazenamento antes de montar o palco. */
function ImportedPlay({ id }: { id: string }) {
  // undefined: abrindo; null: não existe (removida, ou salva em outro navegador).
  const [piece, setPiece] = useState<Piece | null | undefined>(undefined);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    loadImportedPiece(id).then(
      (loaded) => !cancelled && setPiece(loaded),
      (error: unknown) => !cancelled && setFailure(error instanceof Error ? error.message : String(error)),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (failure) {
    return (
      <div className="mx-auto max-w-xl px-6 py-16">
        <p className="text-[15px] leading-relaxed text-wrong">Não deu pra abrir esta partitura: {failure}</p>
        <Link to="/" className="mt-4 inline-block text-[15px] text-cream underline decoration-line underline-offset-4">
          Voltar pra biblioteca
        </Link>
      </div>
    );
  }
  if (piece === null) return <Navigate to="/" replace />;
  if (piece === undefined) return <p className="p-10 text-[15px] text-muted">Abrindo a partitura...</p>;
  return <PlayScreen piece={piece} />;
}

function PlayScreen({ piece }: { piece: Piece }) {
  const settings = useStore();
  // Importada: a escrita muda com o trompete escolhido (Si♭ ou Dó).
  const chart = useMemo(() => piece.chartFor(INSTRUMENTS[settings.instrument]), [piece, settings.instrument]);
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
  const best = useStore((s) => s.bests[recordKeyFor(piece.id, s.autoArticulation)]);
  // Recorde de antes da rodada atual: é com ele que a tela de resultado compara.
  const [bestBefore, setBestBefore] = useState<Best | undefined>(undefined);
  // Onde a rodada atual guarda o recorde (decidido quando ela começa).
  const roundRecordKey = useRef(piece.id);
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
      chart,
      { instrument: INSTRUMENTS[instrument], speed, metronome, autoArticulation, latencyMs, accompaniment: piece.accompaniment },
      field,
      staff,
      {
        onScore: setScore,
        onSound: (available) => setSoundBlocked(!available),
        onPhase: (next) => {
          if (next === "countin") {
            const state = useStore.getState();
            roundRecordKey.current = recordKeyFor(piece.id, autoArticulation);
            setBestBefore(state.bests[roundRecordKey.current]);
            // Depois da primeira partida, o "Como tocar" do ensaio vem recolhido.
            if (!state.seenIntro) state.update({ seenIntro: true });
          }
          setPhase(next);
        },
      },
    );
    sessionRef.current = session;
    // Testes de ponta a ponta (só com ?e2e na URL) acessam a sessão.
    if (new URLSearchParams(window.location.search).has("e2e")) {
      (window as unknown as { __vc: typeof sessionRef }).__vc = sessionRef;
    }
    return () => {
      session.dispose();
      staff.dispose();
    };
  }, [field, piece, chart, instrument, speed, metronome, autoArticulation, latencyMs, showNames, nomenclature]);

  // Acompanhamento: o piano começa a baixar já no ensaio, e o volume vale na hora
  // (mexer no volume não recria a partida).
  const accompanied = piece.accompaniment.length > 0;
  const accompanimentVolume = settings.accompanimentVolume;
  useEffect(() => {
    if (accompanied) void audio.loadPiano();
  }, [accompanied]);
  useEffect(() => {
    audio.setAccompanimentVolume(accompanimentVolume);
  }, [accompanimentVolume]);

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
    recordBest(roundRecordKey.current, {
      accuracy: score.accuracy,
      score: score.score,
      grade: gradeFor(score.accuracy),
      date: new Date().toISOString(),
    });
  }, [phase, score, recordBest]);

  const playing = phase === "countin" || phase === "playing";
  const midis = useMemo(() => playNotes(chart).map((n) => n.midi), [chart]);
  const partials = useMemo(
    () => [...new Set(midis.map((m) => fingeringsFor(INSTRUMENTS[instrument], m)!.primary.partial))].sort(),
    [midis, instrument],
  );
  const start = () => void sessionRef.current?.start();
  const rehearse = () => sessionRef.current?.stop();

  return (
    <div className="flex h-svh min-h-[600px] flex-col">
      <header className="relative z-20 flex h-14 shrink-0 items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 rounded-md text-muted hover:text-cream" aria-label="Voltar pra biblioteca">
          <ValvesMark size={26} />
          <span className="hidden text-[14px] sm:inline">Biblioteca</span>
        </Link>
        <div className="min-w-0 flex-1 text-center">
          <h1 className="truncate font-display text-[17px] font-semibold text-cream">{chart.title}</h1>
          <p className="truncate text-[12px] text-muted">{chart.composer}</p>
        </div>
        <div className="flex items-center gap-1">
          {playing && (
            <button
              type="button"
              onClick={() => sessionRef.current?.pause()}
              title="Pausar (Esc)"
              className="rounded-md px-3 py-1.5 text-[14px] text-muted hover:bg-lane hover:text-cream"
            >
              Pausar
            </button>
          )}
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
        </div>
      </header>

      <main className="relative min-h-0 flex-1 overflow-hidden">
        <div ref={fieldHost} className="absolute inset-0" />
        <StageHud score={score} total={total} visible={playing || phase === "paused"} />
        {soundBlocked && playing && (
          <p
            role="status"
            className="pointer-events-none absolute left-1/2 top-4 z-10 w-[min(92%,520px)] -translate-x-1/2 rounded-lg bg-night/90 px-4 py-2 text-center text-[13px] leading-snug text-wrong"
          >
            O navegador não liberou o som, então a partida segue sem áudio. Confira a saída de som e recomece com R.
          </p>
        )}
        {phase === "ready" && (
          <Overlay>
            <Rehearsal
              level={piece.level}
              chart={chart}
              midis={midis}
              partials={partials}
              best={best}
              audio={audioStatus}
              accompanied={accompanied}
              onStart={start}
            />
          </Overlay>
        )}
        {phase === "paused" && (
          <Overlay>
            <PausedPanel onResume={() => sessionRef.current?.resume()} onRestart={start} onRehearse={rehearse} />
          </Overlay>
        )}
        {phase === "finished" && score && (
          <Overlay>
            <Results score={score} previous={bestBefore} onRetry={start} onRehearse={rehearse} />
          </Overlay>
        )}
      </main>

      <div ref={staffViewport} className="staff relative h-[150px] shrink-0 overflow-hidden border-t border-line/60 bg-stage/70">
        <div ref={staffStrip} className="absolute left-0 top-0 will-change-transform" />
        <div className="pointer-events-none absolute inset-y-4 left-[28%] w-0.5 rounded bg-brass-bright shadow-[0_0_14px_var(--color-brass)]" />
      </div>

      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
