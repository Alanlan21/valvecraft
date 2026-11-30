/**
 * Peça que a tela de jogo toca: do catálogo ou importada pelo jogador.
 *
 * A Chart vem por função porque depende do trompete escolhido: a partitura
 * importada sabe o som real e vira a escrita do instrumento do jogador.
 * (As do catálogo já são escritas pra trompete e não mudam.)
 */
import { chartOf, importMusicXml, playableChart, playNotes, type Chart, type ImportedScore, type Song } from "../core/chart";
import type { Instrument } from "../core/music";
import { getScore, type SavedScore } from "../io/scores";

export interface Piece {
  readonly id: string;
  /** Só o catálogo tem nível. */
  readonly level?: 1 | 2 | 3;
  chartFor(instrument: Instrument): Chart;
}

const catalog = new Map<string, Piece>();

/** Mesma peça (mesmo objeto) a cada chamada: a tela de jogo depende disso. */
export function catalogPiece(song: Song): Piece {
  let piece = catalog.get(song.id);
  if (!piece) {
    piece = { id: song.id, level: song.level, chartFor: () => chartOf(song) };
    catalog.set(song.id, piece);
  }
  return piece;
}

/** A parte escolhida da partitura, com as escolhas salvas, uma Chart por trompete. */
export function importedPiece(meta: SavedScore, score: ImportedScore): Piece {
  const part = score.parts.find((p) => p.id === meta.partId) ?? score.parts[0];
  const charts = new Map<string, Chart>();
  return {
    id: meta.id,
    chartFor(instrument) {
      let chart = charts.get(instrument.id);
      if (!chart) {
        chart = playableChart(part, instrument, meta).chart;
        charts.set(instrument.id, chart);
      }
      return chart;
    },
  };
}

/** Abre do armazenamento. null se a partitura não existe mais. */
export async function loadImportedPiece(id: string): Promise<Piece | null> {
  const saved = await getScore(id);
  return saved ? importedPiece(saved.meta, importMusicXml(saved.source)) : null;
}

/** O que a biblioteca mostra de uma peça, calculado uma vez ao salvar. */
export function scoreSummary(chart: Chart, instrument: Instrument): Pick<SavedScore, "meter" | "measures" | "notes" | "concertLow" | "concertHigh"> {
  const midis = playNotes(chart).map((n) => n.midi);
  return {
    meter: chart.meter,
    measures: chart.measures.length,
    notes: midis.length,
    concertLow: Math.min(...midis) + instrument.transposition,
    concertHigh: Math.max(...midis) + instrument.transposition,
  };
}
