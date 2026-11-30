/**
 * Preferências e melhores resultados, persistidos no localStorage.
 * Na primeira vez, aproveita o instrumento e a nomenclatura escolhidos na v1.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { Grade } from "../core/engine";
import type { InstrumentId, Nomenclature } from "../core/music";
import type { MetronomeMode } from "../game/session";

export interface Settings {
  instrument: InstrumentId;
  nomenclature: Nomenclature;
  showNames: boolean;
  metronome: MetronomeMode;
  autoArticulation: boolean;
  /** Calibração da entrada (ms). Positivo = o jogador costuma bater atrasado. */
  latencyMs: number;
  /** 0.5 a 1. */
  speed: number;
  /** Volume do piano nas peças com acompanhamento, 0 (desligado) a 1. */
  accompanimentVolume: number;
  /** Já começou alguma partida: o "Como tocar" do ensaio passa a vir recolhido. */
  seenIntro: boolean;
}

export interface Best {
  accuracy: number;
  score: number;
  grade: Grade;
  date: string;
}

interface Store extends Settings {
  bests: Record<string, Best>;
  update: (patch: Partial<Settings>) => void;
  recordBest: (songId: string, best: Best) => void;
  /** Partitura removida: o recorde vai junto. */
  forgetBest: (songId: string) => void;
}

const DEFAULTS: Settings = {
  instrument: "trumpet-bb",
  nomenclature: "latin",
  showNames: true,
  metronome: "sempre",
  autoArticulation: false,
  latencyMs: 0,
  speed: 1,
  accompanimentVolume: 0.8,
  seenIntro: false,
};

/** Lê as chaves da v1 (valores salvos como JSON). */
function fromV1(): Partial<Settings> {
  try {
    const trumpet = JSON.parse(localStorage.getItem("valvecraft:trumpetType") ?? "null");
    const nomenclature = JSON.parse(localStorage.getItem("valvecraft:nomenclature") ?? "null");
    return {
      ...(trumpet === "C" ? { instrument: "trumpet-c" as const } : {}),
      ...(nomenclature === "anglo" || nomenclature === "latin" ? { nomenclature } : {}),
    };
  } catch {
    return {};
  }
}

/** O recorde no sopro automático fica à parte: é outra dificuldade. */
export const recordKeyFor = (pieceId: string, autoBreath: boolean): string => (autoBreath ? `${pieceId}:auto` : pieceId);

export const useStore = create<Store>()(
  persist(
    (set) => ({
      ...DEFAULTS,
      ...fromV1(),
      bests: {},
      update: (patch) => set(patch),
      recordBest: (songId, best) =>
        set((state) => {
          const previous = state.bests[songId];
          if (previous && previous.accuracy >= best.accuracy) return state;
          return { bests: { ...state.bests, [songId]: best } };
        }),
      forgetBest: (songId) =>
        set((state) => {
          const keys = [recordKeyFor(songId, false), recordKeyFor(songId, true)].filter((k) => k in state.bests);
          if (keys.length === 0) return state;
          const bests = { ...state.bests };
          for (const key of keys) delete bests[key];
          return { bests };
        }),
    }),
    {
      name: "valvecraft:v2",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      // Só dados vão pro storage; as ações são recriadas.
      partialize: (state) => {
        const { update, recordBest, forgetBest, ...data } = state;
        void update;
        void recordBest;
        void forgetBest;
        return data;
      },
    },
  ),
);
