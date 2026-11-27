/**
 * Pauta rolando sob um playhead fixo (VexFlow 5, fonte Bravura embutida).
 *
 * A peça inteira vira uma faixa SVG com compassos de verdade: barras, pausas,
 * colcheias agrupadas, pontos, ligaduras, armadura e acidentes pela regra da
 * tonalidade. O rolar é só translateX, a partir de âncoras (beat → x) tiradas
 * das notas desenhadas.
 */
import {
  Accidental,
  Annotation,
  AnnotationVerticalJustify,
  BarlineType,
  Beam,
  Dot,
  Formatter,
  Renderer,
  Stave,
  StaveNote,
  StaveTie,
  Voice,
} from "vexflow/bravura";
import type { Beats, Chart, ChartEvent } from "../core/chart";
import { noteName, type Nomenclature } from "../core/music";

const DURATIONS: ReadonlyArray<[Beats, string, number]> = [
  [4, "w", 0],
  [3, "h", 1],
  [2, "h", 0],
  [1.5, "q", 1],
  [1, "q", 0],
  [0.75, "8", 1],
  [0.5, "8", 0],
  [0.375, "16", 1],
  [0.25, "16", 0],
];

function vexDuration(beats: Beats): { duration: string; dots: number } {
  // Sem figura exata (tercina, 32ª, pausa de 5/4 inteiro): a mais próxima por
  // baixo. A posição na pauta segue o tempo real; só o desenho é aproximado.
  const found =
    DURATIONS.find(([b]) => Math.abs(b - beats) < 1e-9) ??
    DURATIONS.find(([b]) => b <= beats + 1e-9) ??
    DURATIONS[DURATIONS.length - 1];
  return { duration: found[1], dots: found[2] };
}

export interface StaffOptions {
  readonly names: boolean;
  readonly nomenclature: Nomenclature;
}

export type NoteMark = "hit" | "miss" | null;

const PX_PER_BEAT = 66;
const MIN_PX_PER_EVENT = 34;
const STAFF_Y = 18;

export class StaffView {
  private anchors: Array<{ beat: Beats; x: number }> = [];
  private elements = new Map<number, SVGElement>();
  private current = -1;
  private events: readonly ChartEvent[] = [];
  /** Largura visível, lida só quando muda: ler clientWidth a cada quadro força layout. */
  private width: number;
  private lastBeat = 0;
  private readonly resizeObserver: ResizeObserver;

  /**
   * @param viewport elemento com overflow escondido (largura visível)
   * @param strip elemento que recebe o SVG e é transladado
   * @param playheadRatio onde fica o playhead (fração da largura visível)
   */
  constructor(
    viewport: HTMLElement,
    private readonly strip: HTMLElement,
    private readonly playheadRatio = 0.28,
  ) {
    this.width = viewport.clientWidth;
    this.resizeObserver = new ResizeObserver(() => {
      this.width = viewport.clientWidth;
      this.scrollTo(this.lastBeat);
    });
    this.resizeObserver.observe(viewport);
  }

  /** Solta o observador (a pauta é recriada quando um ajuste muda). */
  dispose(): void {
    this.resizeObserver.disconnect();
  }

  render(chart: Chart, options: StaffOptions): void {
    this.strip.innerHTML = "";
    this.elements.clear();
    this.anchors = [];
    this.current = -1;
    this.events = chart.events;

    const renderer = new Renderer(this.strip as HTMLDivElement, Renderer.Backends.SVG);
    const ctx = renderer.getContext();
    const height = options.names ? 150 : 128;
    renderer.resize(4000, height); // provisório; ajustado no fim

    const timeSpec = `${chart.meter.beats}/${chart.meter.unit}`;
    const staveNotes = new Map<number, StaveNote>();
    let x = 8;

    // Eventos agrupados por compasso uma vez só (peça longa: centenas de compassos).
    const byMeasure = new Map<number, Array<readonly [ChartEvent, number]>>();
    chart.events.forEach((e, i) => {
      const list = byMeasure.get(e.measure) ?? [];
      list.push([e, i]);
      byMeasure.set(e.measure, list);
    });

    chart.measures.forEach((measure, mIndex) => {
      const indexes = byMeasure.get(mIndex) ?? [];

      const stave = new Stave(x, STAFF_Y, 100);
      if (mIndex === 0) stave.addClef("treble").addKeySignature(chart.key.name).addTimeSignature(timeSpec);
      if (mIndex === chart.measures.length - 1) stave.setEndBarType(BarlineType.END);
      const header = stave.getNoteStartX() - x;
      const body = Math.max(measure.duration * PX_PER_BEAT, indexes.length * MIN_PX_PER_EVENT) + 18;
      stave.setWidth(header + body);
      stave.setContext(ctx).draw();

      const notes = indexes.map(([event, eventIndex]) => {
        const { duration, dots } = vexDuration(event.duration);
        const note =
          event.kind === "rest"
            ? new StaveNote({ keys: ["b/4"], duration, dots, type: "r" })
            : new StaveNote({
                keys: [`${event.pitch.step.toLowerCase()}${event.pitch.alter === 1 ? "#" : event.pitch.alter === -1 ? "b" : ""}/${event.pitch.octave}`],
                duration,
                dots,
                autoStem: true,
              });
        if (dots > 0) Dot.buildAndAttach([note], { all: true });
        if (event.kind === "note" && options.names) {
          const label = noteName(event.pitch, { nomenclature: options.nomenclature });
          note.addModifier(
            new Annotation(label)
              .setFont({ family: '"Space Grotesk Variable", system-ui, sans-serif', size: "12px", weight: "500" })
              .setVerticalJustification(AnnotationVerticalJustify.BOTTOM),
            0,
          );
        }
        staveNotes.set(eventIndex, note);
        return note;
      });

      if (notes.length > 0) {
        const voice = new Voice({ numBeats: (measure.duration * chart.meter.unit) / 4, beatValue: chart.meter.unit });
        voice.setStrict(false);
        voice.addTickables(notes);
        Accidental.applyAccidentals([voice], chart.key.name);
        const beams = Beam.generateBeams(notes.filter((n) => !n.isRest()));
        new Formatter().joinVoices([voice]).format([voice], stave.getNoteEndX() - stave.getNoteStartX() - 14);
        voice.draw(ctx, stave);
        beams.forEach((beam) => beam.setContext(ctx).draw());
      }
      x += header + body;
    });

    // Ligaduras (inclusive por cima da barra de compasso).
    chart.events.forEach((event, i) => {
      if (event.kind !== "note" || !event.tieToNext) return;
      const first = staveNotes.get(i);
      const last = staveNotes.get(i + 1);
      if (first && last) {
        new StaveTie({ firstNote: first, lastNote: last, firstIndexes: [0], lastIndexes: [0] }).setContext(ctx).draw();
      }
    });

    renderer.resize(x + 16, height);

    // Âncoras beat → x, a partir de onde cada evento foi desenhado.
    chart.events.forEach((event, i) => {
      const note = staveNotes.get(i)!;
      this.anchors.push({ beat: event.start, x: note.getAbsoluteX() + 6 });
      const el = note.getSVGElement();
      if (el) this.elements.set(i, el);
    });
    this.anchors.push({ beat: chart.totalBeats, x: x - 10 });
    this.scrollTo(0);
  }

  /** Posição horizontal de um instante da música. Antes do início, extrapola. */
  private xAt(beat: Beats): number {
    const a = this.anchors;
    if (a.length === 0) return 0;
    if (beat <= a[0].beat) return a[0].x + (beat - a[0].beat) * PX_PER_BEAT;
    if (beat >= a[a.length - 1].beat) return a[a.length - 1].x;
    // Busca binária: peças longas têm centenas de âncoras e isto roda a cada quadro.
    const i = lastAtOrBefore(a.length, (k) => a[k].beat, beat);
    const k = (beat - a[i].beat) / (a[i + 1].beat - a[i].beat || 1);
    return a[i].x + k * (a[i + 1].x - a[i].x);
  }

  scrollTo(beat: Beats): void {
    this.lastBeat = beat;
    const playheadX = this.width * this.playheadRatio;
    this.strip.style.transform = `translate3d(${(playheadX - this.xAt(beat)).toFixed(1)}px, 0, 0)`;

    // Destaca a nota que está soando no playhead.
    const e = this.events;
    const i = e.length > 0 && beat >= e[0].start ? lastAtOrBefore(e.length, (k) => e[k].start, beat) : -1;
    const now = i >= 0 && e[i].kind === "note" && beat < e[i].start + e[i].duration ? i : -1;
    if (now !== this.current) {
      this.elements.get(this.current)?.classList.remove("is-now");
      this.elements.get(now)?.classList.add("is-now");
      this.current = now;
    }
  }

  mark(eventIndexes: readonly number[], mark: NoteMark): void {
    for (const i of eventIndexes) {
      const el = this.elements.get(i);
      if (!el) continue;
      el.classList.toggle("is-hit", mark === "hit");
      el.classList.toggle("is-miss", mark === "miss");
    }
  }

  clearMarks(): void {
    this.elements.forEach((el) => el.classList.remove("is-hit", "is-miss", "is-now"));
  }
}

/** Maior índice i (0..n-1) com valueAt(i) <= target; valores em ordem crescente e valueAt(0) <= target. */
function lastAtOrBefore(n: number, valueAt: (i: number) => number, target: number): number {
  let lo = 0;
  let hi = n - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (valueAt(mid) <= target) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
