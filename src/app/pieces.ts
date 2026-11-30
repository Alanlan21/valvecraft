/**
 * Peça que a tela de jogo toca: do catálogo ou importada pelo jogador.
 *
 * A Chart vem por função porque depende do trompete escolhido: a partitura
 * importada sabe o som real e vira a escrita do instrumento do jogador.
 * (As do catálogo já são escritas pra trompete e não mudam.)
 */
import {
  accompanimentFor,
  chartOf,
  importMusicXml,
  playableChart,
  playerPart,
  playNotes,
  type Chart,
  type ImportedScore,
  type SoundingNote,
  type Song,
} from "../core/chart";
import type { Instrument } from "../core/music";
import { getScore, type SavedScore } from "../io/scores";

export interface Piece {
  readonly id: string;
  /** Só o catálogo tem nível. */
  readonly level?: 1 | 2 | 3;
  /** O que toca junto, em som real, na régua de tempos da Chart (vazio: trompete sozinho). */
  readonly accompaniment: readonly SoundingNote[];
  chartFor(instrument: Instrument): Chart;
}

const catalog = new Map<string, Piece>();

/** Mesma peça (mesmo objeto) a cada chamada: a tela de jogo depende disso. */
export function catalogPiece(song: Song): Piece {
  let piece = catalog.get(song.id);
  if (!piece) {
    piece = { id: song.id, level: song.level, accompaniment: [], chartFor: () => chartOf(song) };
    catalog.set(song.id, piece);
  }
  return piece;
}

/** A parte escolhida da partitura, com as escolhas salvas, uma Chart por trompete. */
export function importedPiece(meta: SavedScore, score: ImportedScore): Piece {
  const part = playerPart(score, meta.partId);
  const charts = new Map<string, Chart>();
  return {
    id: meta.id,
    // Não depende do trompete: o acompanhamento já está em som real.
    accompaniment: accompanimentFor(score, part.id),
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
