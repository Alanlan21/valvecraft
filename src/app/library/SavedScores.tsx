/**
 * "Suas partituras": importar (botão ou arrastar o arquivo), conferir,
 * tocar, ajustar e remover. Tudo fica no IndexedDB deste navegador.
 *
 * Com partitura salva, a seção vem antes do repertório (é o que a pessoa
 * mais toca); vazia, vira o convite pra importar, depois do repertório.
 */
import { useEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { importMusicXml, MusicXmlError, playableChart, XmlError, type ImportedScore } from "../../core/chart";
import { defaultSpelling, INSTRUMENTS, noteName } from "../../core/music";
import { readScoreFile, ScoreFileError } from "../../io/scoreFile";
import { deleteScore, getScore, listScores, newScoreId, saveScore, type SavedScore } from "../../io/scores";
import { scoreSummary } from "../pieces";
import { useStore } from "../store";
import { SecondaryButton } from "../ui";
import { ImportReview, type ReviewChoice } from "./ImportReview";

type Review =
  | { mode: "new"; fileName: string; source: string; score: ImportedScore }
  | { mode: "edit"; meta: SavedScore; score: ImportedScore };

const ACCEPT = ".mxl,.musicxml,.xml";

/**
 * Última lista lida: voltando do jogo, a biblioteca já abre com ela (sem a
 * seção "pular" pra cima depois que o IndexedDB responde).
 */
let lastList: SavedScore[] | null = null;
const remember = (list: SavedScore[]) => {
  lastList = list;
};

const addedOn = (iso: string) => `Importada em ${new Date(iso).toLocaleDateString("pt-BR", { day: "numeric", month: "short" })}`;

/** Mensagem pro jogador: as nossas já vêm em português; o resto vira genérica. */
function explain(error: unknown): string {
  if (error instanceof ScoreFileError || error instanceof MusicXmlError) return error.message;
  if (error instanceof XmlError) return "O arquivo parece MusicXML, mas está corrompido.";
  console.error(error);
  return error instanceof Error && error.message ? error.message : "Erro inesperado.";
}

export function SavedScores({ catalog }: { catalog: ReactNode }) {
  const navigate = useNavigate();
  const instrumentId = useStore((s) => s.instrument);
  const nomenclature = useStore((s) => s.nomenclature);
  const bests = useStore((s) => s.bests);
  const forgetBest = useStore((s) => s.forgetBest);
  const [saved, setSavedState] = useState<SavedScore[] | null>(lastList);
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [confirming, setConfirming] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const setSaved = (list: SavedScore[]) => {
    remember(list);
    setSavedState(list);
  };

  const reload = () =>
    listScores().then(setSaved, (e: unknown) => {
      setSaved([]);
      setError(explain(e));
    });

  useEffect(() => {
    let cancelled = false;
    listScores().then(
      (list) => !cancelled && setSaved(list),
      (e: unknown) => {
        if (cancelled) return;
        setSaved([]);
        setError(explain(e));
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  async function open(file: File) {
    setError(null);
    setBusy(true);
    try {
      const source = await readScoreFile(file);
      setReview({ mode: "new", fileName: file.name, source, score: importMusicXml(source) });
    } catch (e) {
      setError(`Não deu pra importar "${file.name}". ${explain(e)}`);
    } finally {
      setBusy(false);
    }
  }

  async function adjust(id: string) {
    setError(null);
    try {
      const found = await getScore(id);
      if (found) setReview({ mode: "edit", meta: found.meta, score: importMusicXml(found.source) });
      else await reload();
    } catch (e) {
      setError(explain(e));
    }
  }

  async function confirm(choice: ReviewChoice) {
    if (!review) return;
    const instrument = INSTRUMENTS[instrumentId];
    const part = review.score.parts.find((p) => p.id === choice.partId) ?? review.score.parts[0];
    const composer = review.mode === "new" ? review.score.composer : review.meta.composer;
    const summary = scoreSummary(playableChart(part, instrument, { ...choice, composer }).chart, instrument);
    const meta: SavedScore =
      review.mode === "new"
        ? { id: newScoreId(), fileName: review.fileName, addedAt: new Date().toISOString(), composer, ...choice, ...summary }
        : { ...review.meta, ...choice, ...summary };
    try {
      await saveScore(meta, review.mode === "new" ? review.source : undefined);
      setReview(null);
      if (review.mode === "new") navigate(`/tocar/${meta.id}`);
      else await reload();
    } catch (e) {
      setReview(null);
      setError(`Não consegui salvar. ${explain(e)}`);
    }
  }

  async function remove(id: string) {
    setConfirming(null);
    try {
      await deleteScore(id);
      forgetBest(id);
    } catch (e) {
      setError(explain(e));
    }
    await reload();
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) void open(file);
  };
  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    setDragging(true);
  };

  const instrument = INSTRUMENTS[instrumentId];
  const name = (concert: number) => noteName(defaultSpelling(concert - instrument.transposition), { nomenclature, withOctave: true });
  const pick = () => input.current?.click();

  const dropProps = {
    onDragOver,
    onDragLeave: (e: DragEvent) => !e.currentTarget.contains(e.relatedTarget as Node | null) && setDragging(false),
    onDrop,
  };
  const ring = dragging ? "shadow-[0_0_0_2px_var(--color-brass)]" : "";
  const alert = error && (
    <p role="alert" className="mt-4 text-[14px] leading-snug text-wrong">
      {error}
    </p>
  );
  const heading = (
    <h2 id="suas-partituras" className="font-display text-2xl font-bold tracking-tight text-cream">
      Suas partituras
    </h2>
  );

  return (
    <>
      {saved && saved.length > 0 && (
        <section aria-labelledby="suas-partituras" {...dropProps} className={`mt-14 rounded-2xl transition-shadow ${ring}`}>
          <div className="flex items-end justify-between gap-4">
            {heading}
            <SecondaryButton onClick={pick} disabled={busy} className="px-4 py-2 text-[14px]">
              {busy ? "Lendo..." : "Importar partitura"}
            </SecondaryButton>
          </div>
          <ol className="mt-5 divide-y divide-line border-y border-line">
            {saved.map((score) => {
              const best = bests[score.id];
              return (
                <li key={score.id} className="flex items-center">
                  <Link
                    to={`/tocar/${score.id}`}
                    className="group grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-2 py-5 transition-colors hover:bg-lane/60 sm:grid-cols-[1fr_7rem_5rem] sm:px-4"
                  >
                    <span className="min-w-0">
                      <span className="block truncate font-display text-xl font-semibold text-cream group-hover:text-brass-bright">{score.title}</span>
                      <span className="mt-0.5 block truncate text-[14px] text-muted">{score.composer ?? addedOn(score.addedAt)}</span>
                    </span>
                    <span className="hidden text-[14px] text-muted sm:block">
                      {score.meter.beats}/{score.meter.unit}, {score.bpm} bpm
                      <span className="block">
                        {name(score.concertLow)} a {name(score.concertHigh)}
                      </span>
                    </span>
                    <span className="text-right font-display text-lg font-semibold tabular-nums text-cream">
                      {best ? `${Math.round(best.accuracy)}%` : <span className="text-[14px] font-normal text-muted">nova</span>}
                    </span>
                  </Link>
                  <span className="flex shrink-0 items-center gap-1 pl-2 text-[13px]">
                    {confirming === score.id ? (
                      <>
                        <span className="hidden text-muted sm:inline">Remover de vez?</span>
                        <button type="button" onClick={() => void remove(score.id)} className="rounded-md px-2.5 py-1.5 text-miss hover:bg-lane">
                          Remover
                        </button>
                        <button type="button" onClick={() => setConfirming(null)} className="rounded-md px-2.5 py-1.5 text-muted hover:bg-lane hover:text-cream">
                          Manter
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={() => void adjust(score.id)} className="rounded-md px-2.5 py-1.5 text-muted hover:bg-lane hover:text-cream">
                          Ajustar
                        </button>
                        <button type="button" onClick={() => setConfirming(score.id)} className="rounded-md px-2.5 py-1.5 text-muted hover:bg-lane hover:text-cream">
                          Remover
                        </button>
                      </>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
          {alert}
        </section>
      )}

      {catalog}

      {saved && saved.length === 0 && (
        <section aria-labelledby="suas-partituras" {...dropProps} className="mt-16">
          {heading}
          <button
            type="button"
            onClick={pick}
            disabled={busy}
            className={`mt-5 block w-full rounded-2xl border-2 border-dashed border-line px-6 py-9 text-center transition-colors hover:border-brass hover:bg-lane/40 ${dragging ? "border-brass bg-lane/40" : ""}`}
          >
            <span className="block font-display text-xl font-semibold text-cream">{busy ? "Lendo a partitura..." : "Importar uma partitura"}</span>
            <span className="mx-auto mt-2 block max-w-md text-[14px] leading-relaxed text-muted">
              Arquivo .mxl ou .musicxml do MuseScore (ou de outro editor). Arraste pra cá ou clique pra escolher. Fica salva neste navegador.
            </span>
          </button>
          {alert}
        </section>
      )}

      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = ""; // escolher o mesmo arquivo de novo também dispara
          if (file) void open(file);
        }}
      />

      {review && (
        <ImportReview
          fileName={review.mode === "new" ? review.fileName : review.meta.fileName}
          score={review.score}
          initial={review.mode === "edit" ? review.meta : undefined}
          onCancel={() => setReview(null)}
          onConfirm={(choice) => void confirm(choice)}
        />
      )}
    </>
  );
}
