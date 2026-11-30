/**
 * Conferência da partitura importada: as poucas escolhas que o arquivo não
 * resolve sozinho (título, parte, andamento, oitava) e o que ficou de fora.
 * Serve também pra ajustar uma partitura já salva.
 */
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { accompanimentFor, DEFAULT_IMPORT_BPM, playableChart, playerPart, playNotes, suggestOctave, type ImportedScore } from "../../core/chart";
import { defaultSpelling, INSTRUMENTS, noteName } from "../../core/music";
import { titleFromFile } from "../../io/scoreFile";
import { useStore } from "../store";
import { PrimaryButton, Segmented, SecondaryButton } from "../ui";

export interface ReviewChoice {
  title: string;
  partId: string;
  bpm: number;
  octave: number;
}

interface Props {
  fileName: string;
  score: ImportedScore;
  /** Ajustando uma partitura já salva: as escolhas dela. */
  initial?: ReviewChoice;
  onCancel: () => void;
  onConfirm: (choice: ReviewChoice) => void;
}

const MIN_BPM = 30;
const MAX_BPM = 300;

/** "A", "A e B", "A, B e C". */
const joinNames = (names: readonly string[]) =>
  names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`;

const octaveLabel = (octave: number) =>
  octave === 0 ? "Como está" : `${Math.abs(octave)} ${octave < 0 ? "abaixo" : "acima"}`;

export function ImportReview({ fileName, score, initial, onCancel, onConfirm }: Props) {
  const { instrument: instrumentId, nomenclature } = useStore();
  const instrument = INSTRUMENTS[instrumentId];
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const bpmId = useId();

  const [title, setTitle] = useState(initial?.title ?? score.title ?? titleFromFile(fileName));
  const [partId, setPartId] = useState(() => playerPart(score, initial?.partId).id);
  const part = playerPart(score, partId);
  const playable = score.parts.filter((p) => p.playable);
  const [bpmText, setBpmText] = useState(String(initial?.bpm ?? score.bpm ?? DEFAULT_IMPORT_BPM));
  const [octave, setOctave] = useState(() => initial?.octave ?? suggestOctave(part, instrument));

  const bpm = Math.round(Number(bpmText));
  const bpmValid = Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM;
  const { chart, moved } = useMemo(
    () => playableChart(part, instrument, { title, composer: score.composer, bpm: bpmValid ? bpm : DEFAULT_IMPORT_BPM, octave }),
    [part, instrument, title, score.composer, bpm, bpmValid, octave],
  );
  const midis = useMemo(() => playNotes(chart).map((n) => n.midi), [chart]);
  const name = (midi: number) => noteName(defaultSpelling(midi), { nomenclature, withOctave: true });
  const warnings = part.issues.filter((i) => i.level === "warn");
  // Quem toca junto: as outras partes e, da tua, o que não é a melodia.
  const backing = useMemo(() => {
    const others = score.parts.filter((p) => p.id !== part.id);
    const fromOthers = others.reduce((total, p) => total + p.sounding.length, 0);
    const ownRest = accompanimentFor(score, part.id).length > fromOthers;
    const who = [...others.map((p) => p.name), ...(ownRest ? ["o resto da tua parte"] : [])];
    return who.length > 0 ? `No acompanhamento: ${joinNames(who)}.` : null;
  }, [score, part]);
  const octaves = [...new Set([-1, 0, 1, octave])].sort((a, b) => a - b);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  const confirm = () => {
    if (!bpmValid) return;
    onConfirm({ title: title.trim() || titleFromFile(fileName), partId: part.id, bpm, octave });
  };

  return (
    <dialog
      ref={dialog}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      aria-labelledby={`${titleId}-h`}
      className="m-auto max-h-[92svh] w-[min(94vw,520px)] rounded-2xl border border-line bg-stage p-0 text-cream backdrop:bg-night/80"
    >
      <form
        method="dialog"
        className="p-7"
        onSubmit={(e) => {
          e.preventDefault();
          confirm();
        }}
      >
        <h2 id={`${titleId}-h`} className="font-display text-2xl font-bold">
          {initial ? "Ajustar a partitura" : "Conferir a partitura"}
        </h2>
        <p className="mt-1 truncate text-[13px] text-muted">{fileName}</p>

        <div className="mt-6 space-y-4">
          <label htmlFor={titleId} className="block">
            <span className="text-[15px]">Título</span>
            <input
              id={titleId}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              maxLength={80}
              className="mt-2 w-full rounded-lg border border-line bg-lane px-3 py-2 text-[15px] text-cream outline-none focus:border-brass"
            />
          </label>

          {playable.length > 1 && (
            <label className="block">
              <span className="text-[15px]">Parte</span>
              <select
                value={part.id}
                onChange={(e) => {
                  const next = playerPart(score, e.target.value);
                  setPartId(next.id);
                  setOctave(suggestOctave(next, instrument));
                }}
                className="mt-2 w-full rounded-lg border border-line bg-lane px-3 py-2 text-[15px] text-cream outline-none focus:border-brass"
              >
                {playable.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div>
            <label htmlFor={bpmId} className="flex items-center justify-between gap-4">
              <span className="text-[15px]">Andamento</span>
              <span className="flex items-center gap-2 text-[14px] text-muted">
                <input
                  id={bpmId}
                  type="number"
                  inputMode="numeric"
                  min={MIN_BPM}
                  max={MAX_BPM}
                  value={bpmText}
                  onChange={(e) => setBpmText(e.target.value)}
                  aria-invalid={!bpmValid}
                  className="w-20 rounded-lg border border-line bg-lane px-3 py-1.5 text-right text-[15px] tabular-nums text-cream outline-none [appearance:textfield] focus:border-brass aria-[invalid=true]:border-miss [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                bpm
              </span>
            </label>
            {!bpmValid ? (
              <p className="mt-1.5 text-[13px] leading-snug text-miss">Use um andamento entre {MIN_BPM} e {MAX_BPM}.</p>
            ) : (
              score.bpm === null &&
              !initial && (
                <p className="mt-1.5 text-[13px] leading-snug text-muted">
                  A partitura não diz o andamento; {DEFAULT_IMPORT_BPM} é só um ponto de partida.
                </p>
              )
            )}
          </div>

          <div>
            <Segmented
              label="Oitava"
              value={String(octave)}
              onChange={(value) => setOctave(Number(value))}
              options={octaves.map((o) => ({ value: String(o), label: octaveLabel(o) }))}
            />
            <p className="text-[13px] leading-snug text-muted">
              {moved > 0
                ? `${moved} nota${moved > 1 ? "s" : ""} fora da extensão do trompete muda${moved > 1 ? "m" : ""} de oitava sozinha${moved > 1 ? "s" : ""}.`
                : "Tudo dentro da extensão do trompete."}
              {part.transpose !== instrument.transposition && ` A parte foi passada pra escrita do ${instrument.name.toLowerCase()}.`}
            </p>
          </div>
        </div>

        <p className="mt-6 border-t border-line/70 pt-4 text-[14px] text-cream">
          {chart.measures.length} compassos, {midis.length} notas, {chart.meter.beats}/{chart.meter.unit}, de{" "}
          {name(Math.min(...midis))} a {name(Math.max(...midis))}
        </p>

        {backing && <p className="mt-1.5 text-[13px] leading-snug text-muted">{backing}</p>}

        {part.issues.length > 0 && (
          <details className="group mt-3 text-[13px]">
            <summary className={`cursor-pointer list-none ${warnings.length > 0 ? "text-wrong" : "text-muted"} [&::-webkit-details-marker]:hidden`}>
              {warnings.length > 0 ? `${warnings.length} aviso${warnings.length > 1 ? "s" : ""} da importação` : "Detalhes da importação"}
              <span aria-hidden="true" className="ml-1.5 inline-block transition-transform group-open:rotate-180">
                ▾
              </span>
            </summary>
            <ul className="mt-2 space-y-1.5 leading-snug text-muted">
              {[...warnings, ...part.issues.filter((i) => i.level === "info")].map((issue, index) => (
                <li key={index} className={issue.level === "warn" ? "text-cream" : undefined}>
                  {issue.message}
                </li>
              ))}
            </ul>
          </details>
        )}

        <div className="mt-7 flex justify-end gap-3">
          <SecondaryButton onClick={onCancel}>Cancelar</SecondaryButton>
          <PrimaryButton type="submit" disabled={!bpmValid}>
            {initial ? "Salvar" : "Salvar e tocar"}
          </PrimaryButton>
        </div>
      </form>
    </dialog>
  );
}
