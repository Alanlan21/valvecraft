/**
 * Cores do jogo. Fonte única: CSS (tokens no index.css) e Pixi leem daqui.
 *
 * Cor das notas = parcial (o "andar" de embocadura), mesma ideia do canal de
 * referência. O 4º parcial é o dourado da marca.
 */
import type { Judgment } from "../core/engine";

export const PARTIAL_COLORS: Record<number, number> = {
  2: 0x4c7dff, // azul
  3: 0x45d3ff, // ciano
  4: 0xf3c94f, // ouro
  5: 0xff8c61, // coral
  6: 0xff6aa8, // rosa
  7: 0xc79bff,
  8: 0xb08cff, // violeta
};

export const JUDGMENT_COLORS: Record<Judgment, number> = {
  perfect: 0xf6d77e,
  great: 0x45d3ff,
  good: 0x8fe38a,
  miss: 0xff5c6c,
  wrong: 0xff9d4d,
};

export const JUDGMENT_LABELS: Record<Judgment, string> = {
  perfect: "Perfeito",
  great: "Ótimo",
  good: "Bom",
  miss: "Errou",
  wrong: "Dedilhado",
};

export const UI = {
  night: 0x090a1a,
  stage: 0x0e1026,
  lane: 0x161a3a,
  line: 0x2a3060,
  brass: 0xd9ad55,
  brassBright: 0xf3d27a,
  cream: 0xfff8e8,
  muted: 0x8c90b8,
} as const;

export function hex(color: number): string {
  return `#${color.toString(16).padStart(6, "0")}`;
}

/** Mistura com branco (0..1): usada na "cabeça" das notas. */
export function lighten(color: number, amount: number): number {
  const r = (color >> 16) & 255;
  const g = (color >> 8) & 255;
  const b = color & 255;
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  return (mix(r) << 16) | (mix(g) << 8) | mix(b);
}
